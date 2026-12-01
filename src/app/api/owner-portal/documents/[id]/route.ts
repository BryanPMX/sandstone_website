import { NextResponse } from "next/server";
import { requireOwnerAdmin } from "@/lib/supabase/owner-admin";

export const dynamic = "force-dynamic";

export async function GET(
    _request: Request,
    context: { params: Promise<{ id: string }> }
) {
    const { admin, ownerId } = await requireOwnerAdmin();
    const { id } = await context.params;

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        return new NextResponse("Not found", { status: 404 });
    }

    const document = await admin.from("client_documents")
        .select("id, user_id, storage_path, file_name, mime_type")
        .eq("id", id)
        .maybeSingle();

    if (document.error) {
        return new NextResponse("Document unavailable", {
            status: 500,
        });
    }

    if (!document.data) {
        return new NextResponse("Not found", { status: 404 });
    }

    if (document.data.mime_type !== "application/pdf") {
        return new NextResponse("Unsupported document type", {
            status: 415,
        });
    }

    const file = await admin.storage
        .from("client-documents")
        .download(document.data.storage_path);

    if (file.error || !file.data) {
        return new NextResponse("Document unavailable", {
            status: 404,
        });
    }

    const audit = await admin.from("owner_audit_log")
        .insert({
            actor_id: ownerId,
            target_user_id: document.data.user_id,
            action: "client_document_downloaded",
            details: {
                document_id: id,
            },
        });

    if (audit.error) {
        return new NextResponse("Unable to authorize download", {
            status: 500,
        });
    }

    const safeName = (
        document.data.file_name || "document.pdf"
    ).replace(/[^a-zA-Z0-9._-]/g, "_");

    return new NextResponse(await file.data.arrayBuffer(), {
        headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="${safeName}"`,
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    });
}