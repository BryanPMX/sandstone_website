import { requireAgentSession } from "@/lib/supabase/agent-session";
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
  "Content-Security-Policy": "default-src 'none'; sandbox; frame-ancestors 'none'",
  Vary: "Cookie",
};

function failure(message: string, status: number) {
  return Response.json(
    { error: message },
    {
      status,
      headers: privateHeaders,
    }
  );
}

function contentDisposition(fileName: string, download: boolean) {
  const fallback = fileName
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .slice(0, 255);

  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (character) =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );

  return `${download ? "attachment" : "inline"}; filename="${fallback || "document.pdf"}"; filename*=UTF-8''${encoded}`;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAgentSession();

    if (!session) {
      return failure("Authentication required.", 401);
    }

    const { supabase } = session;
    const { id } = await context.params;

    if (!isDocumentId(id)) {
      return failure("Document not found.", 404);
    }

    const { data: document, error } = await supabase
      .from("client_documents")
      .select("id, user_id, storage_path, file_name, file_size, mime_type")
      .eq("id", id)

      .maybeSingle();

    if (error) {
      return failure("Unable to retrieve document.", 500);
    }

    if (!document) {
      return failure("Document not found.", 404);
    }

    const expectedPath = `${document.user_id}/${document.id}.pdf`;

    if (
      document.storage_path !== expectedPath ||
      document.mime_type !== "application/pdf" ||
      !Number.isSafeInteger(document.file_size) ||
      document.file_size < 1 ||
      document.file_size > MAX_DOCUMENT_SIZE
    ) {
      return failure("Document unavailable.", 404);
    }

    const { data: file, error: storageError } = await supabase.storage
      .from(DOCUMENT_BUCKET)
      .download(expectedPath);

    if (storageError || !file) {
      return failure("Document unavailable.", 404);
    }

    if (
      file.size !== document.file_size ||
      file.size > MAX_DOCUMENT_SIZE
    ) {
      return failure("Document unavailable.", 404);
    }

    const signature = new Uint8Array(
      await file.slice(0, 5).arrayBuffer()
    );

    const isPdf =
      signature.length === 5 &&
      signature[0] === 37 &&
      signature[1] === 80 &&
      signature[2] === 68 &&
      signature[3] === 70 &&
      signature[4] === 45;

    if (!isPdf) {
      return failure("Document unavailable.", 404);
    }

    // Recheck authorization and metadata after storage retrieval.
    const { data: currentDocument, error: currentError } =
      await supabase
        .from("client_documents")
        .select("id, user_id, storage_path, file_name, file_size, mime_type")
        .eq("id", document.id)
        .eq("user_id", document.user_id)
        .maybeSingle();

    if (
      currentError ||
      !currentDocument ||
      currentDocument.storage_path !== expectedPath ||
      currentDocument.file_name !== document.file_name ||
      currentDocument.file_size !== file.size ||
      currentDocument.mime_type !== "application/pdf"
    ) {
      return failure("Document unavailable.", 404);
    }

    const { data: accessAllowed, error: accessError } =
      await supabase.rpc("account_access_authorized");

    if (accessError || accessAllowed !== true) {
      return failure("Authentication required.", 401);
    }

    const download =
      new URL(request.url).searchParams.get("download") === "1";

    return new Response(file.stream(), {
      status: 200,
      headers: {
        ...privateHeaders,
        "Content-Type": "application/pdf",
        "Content-Length": String(file.size),
        "Content-Disposition": contentDisposition(
          document.file_name,
          download
        ),
      },
    });
  } catch {
    return failure("Unable to retrieve document.", 500);
  }
}