import { NextResponse } from "next/server";
import { requireOwnerAdmin } from "@/lib/supabase/owner-admin";
import { createClient } from "@/lib/supabase/server";
import {
    DOCUMENT_BUCKET,
    MAX_DOCUMENT_SIZE,
    isDocumentId,
} from "@/lib/supabase/documents";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const privateHeaders = {
    "Cache-Control": "private, no-store, max-age=0, must-revalidate",
    Pragma: "no-cache",
    Expires: "0",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Content-Security-Policy":
        "default-src 'none'; sandbox; frame-ancestors 'none'",
    Vary: "Cookie",
};

function failure(message: string, status: number) {
    return new NextResponse(message, {
        status,
        headers: privateHeaders,
    });
}

async function ownerStillAuthorized(ownerId: string) {
    const supabase = await createClient();

    const {
        data: { user },
        error,
    } = await supabase.auth.getUser();

    if (
        error ||
        !user ||
        user.id !== ownerId ||
        user.is_anonymous ||
        !user.email_confirmed_at
    ) {
        return false;
    }

    const [access, role, owner] = await Promise.all([
        supabase.rpc("account_access_authorized"),

        supabase
            .from("user_roles")
            .select("role")
            .eq("user_id", ownerId)
            .maybeSingle(),

        supabase
            .from("owner_administrators")
            .select("user_id")
            .eq("user_id", ownerId)
            .maybeSingle(),
    ]);

    return (
        !access.error &&
        access.data === true &&
        !role.error &&
        role.data?.role === "admin" &&
        !owner.error &&
        owner.data?.user_id === ownerId
    );
}

export async function GET(
    _request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const { admin, ownerId } = await requireOwnerAdmin();
    const { id } = await context.params;

    if (!isDocumentId(id)) {
        return failure("Not found", 404);
    }

    if (!(await ownerStillAuthorized(ownerId))) {
        return failure("Unauthorized", 403);
    }

    const document = await admin
        .from("client_documents")
        .select("id, user_id, storage_path, file_name, file_size, mime_type")
        .eq("id", id)
        .maybeSingle();

    if (document.error) {
        return failure("Document unavailable", 500);
    }

    if (!document.data) {
        return failure("Not found", 404);
    }

    const metadata = document.data;
    const expectedPath = `${metadata.user_id}/${metadata.id}.pdf`;

    if (
        !isDocumentId(metadata.user_id) ||
        metadata.storage_path !== expectedPath ||
        metadata.mime_type !== "application/pdf" ||
        !Number.isSafeInteger(metadata.file_size) ||
        metadata.file_size < 1 ||
        metadata.file_size > MAX_DOCUMENT_SIZE
    ) {
        return failure("Document unavailable", 404);
    }

    const file = await admin.storage
        .from(DOCUMENT_BUCKET)
        .download(expectedPath);

    if (file.error || !file.data) {
        return failure("Document unavailable", 404);
    }

    if (
        file.data.size !== metadata.file_size ||
        file.data.size > MAX_DOCUMENT_SIZE
    ) {
        return failure("Document unavailable", 404);
    }

    const signature = new Uint8Array(
        await file.data.slice(0, 5).arrayBuffer()
    );

    const isPdf =
        signature.length === 5 &&
        signature[0] === 37 &&
        signature[1] === 80 &&
        signature[2] === 68 &&
        signature[3] === 70 &&
        signature[4] === 45;

    if (!isPdf) {
        return failure("Document unavailable", 404);
    }

    if (!(await ownerStillAuthorized(ownerId))) {
        return failure("Unauthorized", 403);
    }

    const current = await admin
        .from("client_documents")
        .select("id, user_id, storage_path, file_name, file_size, mime_type")
        .eq("id", id)
        .eq("user_id", metadata.user_id)
        .maybeSingle();

    if (
        current.error ||
        !current.data ||
        current.data.storage_path !== expectedPath ||
        current.data.file_name !== metadata.file_name ||
        current.data.file_size !== file.data.size ||
        current.data.mime_type !== "application/pdf"
    ) {
        return failure("Document unavailable", 404);
    }

    const audit = await admin
        .from("owner_audit_log")
        .insert({
            actor_id: ownerId,
            target_user_id: metadata.user_id,
            action: "client_document_downloaded",
            details: {
                document_id: id,
            },
        });

    if (audit.error) {
        return failure("Unable to authorize download", 500);
    }

    const safeName = (
        metadata.file_name || "document.pdf"
    )
        .replace(/[^a-zA-Z0-9._-]/g, "_")
        .slice(0, 200);

    return new Response(file.data.stream(), {
        status: 200,
        headers: {
            ...privateHeaders,
            "Content-Type": "application/pdf",
            "Content-Length": String(file.data.size),
            "Content-Disposition":
                `attachment; filename="${safeName || "document.pdf"}"`,
        },
    });
}