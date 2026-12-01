import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { stageMigrationUpload } from "@/lib/migration/upload";

export const runtime = "nodejs";

const base = "/owner-portal/migration";
const maxRequestBytes = 6 * 1024 * 1024;

export async function POST(request: Request) {
  await requireOwnerSession();

  const origin = request.headers.get("origin");
  const url = new URL(request.url);

  if (!origin || origin !== url.origin) {
    return new Response("Forbidden", { status: 403 });
  }

  const contentType = request.headers.get("content-type") ?? "";
  const contentLength = request.headers.get("content-length");

  if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
    return new Response("Unsupported content type", { status: 415 });
  }

  if (
    contentLength !== null &&
    (!/^\d+$/.test(contentLength) ||
      Number(contentLength) > maxRequestBytes)
  ) {
    return new Response("Request too large", { status: 413 });
  }

  if (!request.body) {
    return new Response("Missing request body", { status: 400 });
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      size += value.byteLength;

      if (size > maxRequestBytes) {
        await reader.cancel();
        return new Response("Request too large", { status: 413 });
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(size);
  let offset = 0;

  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const formData = await new Response(body, {
      headers: { "content-type": contentType },
    }).formData();

    const batchId = await stageMigrationUpload(formData);

    return NextResponse.redirect(
      new URL(`${base}/${batchId}`, url),
      303,
    );
  } catch {
    return NextResponse.redirect(
      new URL(`${base}?error=upload`, url),
      303,
    );
  }
}