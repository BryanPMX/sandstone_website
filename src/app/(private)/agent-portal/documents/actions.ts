"use server";

import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import {
  requireAssignedClient,
  isClientUuid,
} from "@/lib/supabase/agent-clients";

const categories = [
  "purchase_agreement",
  "listing_agreement",
  "disclosure",
  "inspection",
  "financing",
  "closing",
  "other",
] as const;

const metadataSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000),
  category: z.enum(categories),
});

const uploadSchema = metadataSchema.extend({
  fileName: z.string()
    .min(5)
    .max(255)
    .regex(/\.pdf$/i)
    .refine((value) => !/[\u0000-\u001f\u007f/\\]/.test(value)),
  fileSize: z.number().int().min(5).max(26214400),
});

function refresh(clientId: string) {
  revalidatePath("/agent-portal");
  revalidatePath("/agent-portal/documents");
  revalidatePath(`/agent-portal/clients/${clientId}`);
  revalidatePath("/portal");
  revalidatePath("/portal/documents");
}

export async function prepareDocumentUpload(
  clientId: string,
  input: unknown
) {
  const { supabase } = await requireAssignedClient(clientId);

  const parsed = uploadSchema.safeParse(input);

  if (!parsed.success) {
    throw new Error("Invalid document information.");
  }

  const values = parsed.data;

  const { data, error } = await supabase
    .from("agent_document_uploads")
    .insert({
      client_id: clientId,
      title: values.title,
      description: values.description || null,
      category: values.category,
      file_name: values.fileName,
      file_size: values.fileSize,
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error("Unable to prepare document upload.");
  }

  return {
    id: data.id as string,
    path: `${clientId}/${data.id}.pdf`,
  };
}

export async function finalizeDocumentUpload(
  clientId: string,
  uploadId: string
) {
  const { supabase, user } =
    await requireAssignedClient(clientId);

  if (!isClientUuid(uploadId)) {
    throw new Error("Invalid upload.");
  }

  const { data: upload, error } = await supabase
    .from("agent_document_uploads")
    .select("*")
    .eq("id", uploadId)
    .eq("client_id", clientId)
    .eq("agent_id", user.id)
    .maybeSingle();

  if (
    error ||
    !upload ||
    upload.finalized_at ||
    new Date(upload.expires_at).getTime() <= Date.now()
  ) {
    throw new Error("Upload unavailable or expired.");
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secret || !secret.startsWith("sb_secret_")) {
    throw new Error("Document service unavailable.");
  }

  const admin = createClient(url, secret, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const path = `${clientId}/${uploadId}.pdf`;

  const { data: file, error: fileError } = await admin.storage
    .from("client-documents")
    .download(path);

  if (
    fileError ||
    !file ||
    file.size !== upload.file_size ||
    file.size > 26214400
  ) {
    throw new Error("Uploaded file could not be verified.");
  }

  const signature = new TextDecoder().decode(
    await file.slice(0, 5).arrayBuffer()
  );

  if (signature !== "%PDF-") {
    await admin.storage
      .from("client-documents")
      .remove([path]);

    throw new Error("The uploaded file is not a valid PDF.");
  }

  const access = await supabase
    .from("agent_document_uploads")
    .select("id")
    .eq("id", uploadId)
    .eq("agent_id", user.id)
    .is("finalized_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();

  if (access.error || !access.data) {
    throw new Error("Document authorization changed.");
  }

  const result = await admin
    .from("client_documents")
    .insert({
      id: uploadId,
      user_id: clientId,
      title: upload.title,
      description: upload.description,
      category: upload.category,
      storage_path: path,
      file_name: upload.file_name,
      file_size: upload.file_size,
      mime_type: "application/pdf",
      status: "available",
    });

  if (result.error) {
    throw new Error("Unable to publish document.");
  }

  const finalized = await admin
    .from("agent_document_uploads")
    .update({
      finalized_at: new Date().toISOString(),
    })
    .eq("id", uploadId)
    .is("finalized_at", null);

  if (finalized.error) {
    throw new Error("Document published but upload tracking failed.");
  }

  refresh(clientId);
}

export async function updateDocument(
  clientId: string,
  documentId: string,
  formData: FormData
) {
  const { supabase } = await requireAssignedClient(clientId);

  if (!isClientUuid(documentId)) {
    throw new Error("Invalid document.");
  }

  const parsed = metadataSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description"),
    category: formData.get("category"),
  });

  const status = formData.get("status");

  if (
    !parsed.success ||
    typeof status !== "string" ||
    !["available", "needs_review", "completed"].includes(status)
  ) {
    throw new Error("Invalid document details.");
  }

  const { data, error } = await supabase
    .from("client_documents")
    .update({
      title: parsed.data.title,
      description: parsed.data.description || null,
      category: parsed.data.category,
      status,
    })
    .eq("id", documentId)
    .eq("user_id", clientId)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error("Unable to update document.");
  }

  refresh(clientId);
}