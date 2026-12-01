"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

import {
  prepareDocumentUpload,
  finalizeDocumentUpload,
} from "./actions";

export default function DocumentUpload({
  clients,
}: {
  clients: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function upload(formData: FormData) {
    setBusy(true);
    setMessage("");

    try {
      const clientId = String(formData.get("clientId") ?? "");
      const file = formData.get("file");

      if (
        !(file instanceof File) ||
        file.size < 5 ||
        file.size > 26214400 ||
        !file.name.toLowerCase().endsWith(".pdf")
      ) {
        throw new Error("Select a PDF no larger than 25 MiB.");
      }

      const signature = new TextDecoder().decode(
        await file.slice(0, 5).arrayBuffer()
      );

      if (signature !== "%PDF-") {
        throw new Error("Select a valid PDF document.");
      }

      const prepared = await prepareDocumentUpload(
        clientId,
        {
          title: String(formData.get("title") ?? ""),
          description: String(formData.get("description") ?? ""),
          category: String(formData.get("category") ?? ""),
          fileName: file.name,
          fileSize: file.size,
        }
      );

      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
      );

      const result = await supabase.storage
        .from("client-documents")
        .upload(prepared.path, file, {
          contentType: "application/pdf",
          upsert: false,
        });

      if (result.error) {
        throw new Error("PDF transfer failed. Please retry.");
      }

      await finalizeDocumentUpload(clientId, prepared.id);

      setMessage("Document uploaded successfully.");
      router.refresh();

    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to upload document."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      action={upload}
      className="space-y-4 rounded-xl border bg-white p-6"
    >
      <h2 className="text-lg font-bold text-[#253471]">
        Upload Client Document
      </h2>

      <p className="text-sm text-gray-500">
        Private PDF documents up to 25 MiB.
      </p>

      <fieldset disabled={busy} className="space-y-4">
        <label className="block text-sm font-medium">
          Assigned client
          <select
            name="clientId"
            required
            className="mt-2 w-full rounded-lg border p-3"
          >
            <option value="">Select client</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm font-medium">
          Document title
          <input
            name="title"
            required
            maxLength={200}
            className="mt-2 w-full rounded-lg border p-3"
          />
        </label>

        <label className="block text-sm font-medium">
          Category
          <select
            name="category"
            defaultValue="other"
            className="mt-2 w-full rounded-lg border p-3"
          >
            {[
              "purchase_agreement",
              "listing_agreement",
              "disclosure",
              "inspection",
              "financing",
              "closing",
              "other",
            ].map((category) => (
              <option key={category} value={category}>
                {category.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm font-medium">
          Description
          <textarea
            name="description"
            rows={3}
            maxLength={2000}
            className="mt-2 w-full rounded-lg border p-3"
          />
        </label>

        <label className="block text-sm font-medium">
          PDF file
          <input
            type="file"
            name="file"
            accept=".pdf,application/pdf"
            required
            className="mt-2 block w-full rounded-lg border p-3 text-sm"
          />
        </label>

        <button
          disabled={!clients.length || busy}
          className="w-full rounded-lg bg-[#253471] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Uploading document..." : "Upload Document"}
        </button>
      </fieldset>

      {message && (
        <p role="status" className="rounded-lg bg-gray-50 p-3 text-sm">
          {message}
        </p>
      )}
    </form>
  );
}