import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";

import { loadCommunicationTemplates } from "@/lib/communications/template-data";

import { CommunicationTemplateEditor } from "@/components/communications/CommunicationTemplateEditor";

export const dynamic = "force-dynamic";

export default async function CommunicationTemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const templates = await loadCommunicationTemplates("owner");
  const { notice } = await searchParams;

  const messages: Record<string, string> = {
    template_saved: "Template saved successfully.",
    invalid_template: "Check the template fields and supported variables.",
    template_rejected: "Template could not be saved. Check the unique key or refresh the current version.",
  };

  const message =
    typeof notice === "string" && Object.hasOwn(messages, notice)
      ? messages[notice]
      : "";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link
        href="/owner-portal/communications"
        className="inline-flex items-center gap-2 text-sm font-medium text-[#253471]"
      >
        <ArrowLeft className="h-4 w-4" />
        Communication Center
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <FileText className="h-7 w-7 text-[#d0ae8c]" />

        <h1 className="mt-4 text-3xl font-semibold">
          Communication templates
        </h1>

        <p className="mt-2 text-sm text-white/75">
          Manage reusable transactional email and SMS content.
        </p>
      </header>

      {message && (
        <div
          role="status"
          className="rounded-lg border bg-white p-4 text-sm text-[#253471]"
        >
          {message}
        </div>
      )}

      <details className="rounded-xl border bg-white">
        <summary className="cursor-pointer p-5 font-semibold text-[#253471]">
          Create new template
        </summary>

        <div className="px-4 pb-4">
          <CommunicationTemplateEditor />
        </div>
      </details>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[#253471]">
          Saved templates ({templates.length})
        </h2>

        {templates.length === 0 && (
          <div className="rounded-xl border bg-white p-10 text-center text-sm text-gray-500">
            No templates have been created.
          </div>
        )}

        {templates.map(template => (
          <details
            key={template.id}
            className="rounded-xl border bg-white"
          >
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-5">
              <div>
                <p className="font-semibold text-[#253471]">
                  {template.name}
                </p>

                <p className="mt-1 text-xs text-gray-500">
                  {template.channel.toUpperCase()} / Version {template.version}
                </p>
              </div>

              <span className={`rounded-full px-3 py-1 text-xs ${
                template.active
                  ? "bg-emerald-50 text-emerald-800"
                  : "bg-gray-100 text-gray-600"
              }`}>
                {template.active ? "Active" : "Inactive"}
              </span>
            </summary>

            <div className="px-4 pb-4">
              {template.purpose === "transactional" ? (
                <CommunicationTemplateEditor
                  key={`${template.id}:${template.version}`}
                  template={template}
                />
              ) : (
                <p className="p-4 text-sm text-gray-500">
                  Marketing template management is reserved for
                  the marketing automation phase.
                </p>
              )}
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}