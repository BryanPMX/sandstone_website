import Link from "next/link";
import { FileText, Download, LockKeyhole } from "lucide-react";

import { requireAgentSession } from "@/lib/supabase/agent-session";
import DocumentUpload from "./DocumentUpload";
import { updateDocument } from "./actions";

export const dynamic = "force-dynamic";

const categories = [
  "purchase_agreement",
  "listing_agreement",
  "disclosure",
  "inspection",
  "financing",
  "closing",
  "other",
];

export default async function AgentDocumentsPage() {
  const { supabase, agent } = await requireAgentSession();

  const assignments = await supabase
    .from("client_agent_assignments")
    .select("user_id")
    .eq("agent_slug", agent.slug);

  if (assignments.error) {
    throw new Error("Unable to load assigned clients.");
  }

  const ids = (assignments.data ?? []).map(
    (assignment) => assignment.user_id
  );

  const [profiles, documents] = ids.length
    ? await Promise.all([
        supabase
          .from("profiles")
          .select("id, first_name, last_name")
          .in("id", ids)
          .order("first_name"),

        supabase
          .from("client_documents")
          .select(
            "id, user_id, title, description, category, file_name, file_size, status, created_at"
          )
          .in("user_id", ids)
          .order("created_at", { ascending: false })
          .limit(200),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];

  if (profiles.error || documents.error) {
    throw new Error("Unable to load client documents.");
  }

  const clients = (profiles.data ?? []).map((profile) => ({
    id: profile.id as string,
    name: `${profile.first_name} ${profile.last_name}`,
  }));

  const records = documents.data ?? [];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-[#253471] p-7 text-white">
        <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
          Sandstone Agent Portal
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          Client Documents
        </h1>

        <p className="mt-3 text-sm text-white/80">
          Manage real estate documents for your assigned clients.
        </p>
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        {[
          ["Documents", records.length],
          ["Needs review", records.filter(
            (document) => document.status === "needs_review"
          ).length],
          ["Completed", records.filter(
            (document) => document.status === "completed"
          ).length],
        ].map(([label, value]) => (
          <section
            key={label}
            className="rounded-xl border bg-white p-5"
          >
            <p className="text-sm text-gray-500">{label}</p>
            <p className="mt-2 text-3xl font-bold text-[#253471]">
              {value}
            </p>
          </section>
        ))}
      </div>

      <DocumentUpload clients={clients} />

      <div className="flex items-center gap-2 text-sm text-gray-500">
        <LockKeyhole className="h-4 w-4" />
        Private documents for assigned clients only.
      </div>

      {!records.length && (
        <section className="rounded-xl border bg-white p-10 text-center">
          <FileText className="mx-auto mb-4 h-10 w-10 text-gray-400" />
          <h2 className="font-semibold text-[#253471]">
            No client documents
          </h2>
          <p className="mt-2 text-sm text-gray-500">
            Uploaded documents will appear here.
          </p>
        </section>
      )}

      {records.map((document) => (
        <section
          key={document.id}
          className="space-y-4 rounded-xl border bg-white p-5"
        >
          <div className="flex items-start gap-3">
            <FileText className="mt-1 h-7 w-7 text-[#b79678]" />

            <div className="min-w-0 flex-1">
              <h2 className="font-bold text-[#253471]">
                {document.title}
              </h2>

              <Link
                href={`/agent-portal/clients/${document.user_id}`}
                className="text-sm text-gray-600 hover:underline"
              >
                {clients.find(
                  (client) => client.id === document.user_id
                )?.name ?? "Assigned client"}
              </Link>

              <p className="mt-1 break-all text-xs text-gray-500">
                {document.file_name}
              </p>

              <p className="mt-1 text-xs capitalize text-gray-500">
                {document.category.replaceAll("_", " ")}
                {" - "}
                {(document.file_size / 1048576).toFixed(2)} MiB
              </p>
            </div>

            <span className="rounded-full bg-gray-100 px-3 py-2 text-xs capitalize">
              {document.status.replaceAll("_", " ")}
            </span>
          </div>

          {document.description && (
            <p className="whitespace-pre-wrap text-sm text-gray-600">
              {document.description}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <a
              href={`/api/agent-portal/documents/${document.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border px-4 py-2 text-sm font-medium"
            >
              View PDF
            </a>

            <a
              href={`/api/agent-portal/documents/${document.id}?download=1`}
              className="rounded-lg bg-[#253471] px-4 py-2 text-sm text-white"
            >
              <Download className="mr-2 inline h-4 w-4" />
              Download
            </a>
          </div>

          <details className="rounded-lg border p-4">
            <summary className="cursor-pointer text-sm font-semibold">
              Manage Document
            </summary>

            <form
              action={updateDocument.bind(
                null,
                document.user_id,
                document.id
              )}
              className="mt-4 space-y-3"
            >
              <label className="block text-sm">
                Title
                <input
                  name="title"
                  defaultValue={document.title}
                  required
                  maxLength={200}
                  className="mt-1 w-full rounded-lg border p-3"
                />
              </label>

              <label className="block text-sm">
                Description
                <textarea
                  name="description"
                  defaultValue={document.description ?? ""}
                  maxLength={2000}
                  rows={3}
                  className="mt-1 w-full rounded-lg border p-3"
                />
              </label>

              <label className="block text-sm">
                Category
                <select
                  name="category"
                  defaultValue={document.category}
                  className="mt-1 w-full rounded-lg border p-3"
                >
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category.replaceAll("_", " ")}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                Status
                <select
                  name="status"
                  defaultValue={document.status}
                  className="mt-1 w-full rounded-lg border p-3"
                >
                  <option value="available">Available</option>
                  <option value="needs_review">Needs Review</option>
                  <option value="completed">Completed</option>
                </select>
              </label>

              <button className="rounded-lg bg-[#253471] px-4 py-3 text-sm text-white">
                Save Document Details
              </button>
            </form>
          </details>
        </section>
      ))}

      <p className="text-xs text-gray-500">
        Showing up to 200 recent documents.
      </p>
    </div>
  );
}