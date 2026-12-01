import { WorkflowActivation } from "@/components/automation/WorkflowActivation";
import { LifecycleNotice } from "@/components/automation/LifecycleNotice";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { loadWorkflow } from "@/lib/automation/portal-data";
import {
  createDraftVersion,
  pauseWorkflow,
  archiveWorkflow,
} from "@/lib/automation/portal-actions";
import { WorkflowBuilder } from "@/components/automation/WorkflowBuilder";
import { WorkflowMetadataForm } from "@/components/automation/WorkflowMetadataForm";
import { AutomationNotice } from "@/components/automation/AutomationNotice";

export const dynamic = "force-dynamic";

export default async function WorkflowPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ version?: string; notice?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const data = await loadWorkflow(id, query.version);

  if (!data) notFound();

  const { workflow, versions, version, graph } = data;

  const canEditMetadata = ["draft", "paused"].includes(workflow.status);

  return (
    <main className="space-y-6">
      <Link
        href="/owner-portal/automation"
        className="inline-flex items-center gap-2 text-sm font-medium text-[#253471]"
      >
        <ArrowLeft size={16} /> All workflows
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#d0ae8c]">
          {workflow.category.replaceAll("_", " ")}
        </p>

        <h1 className="mt-2 text-3xl font-semibold">{workflow.name}</h1>

        <p className="mt-2 text-sm text-white/75">
          Status: {workflow.status} · Revision {workflow.revision}
        </p>

        {workflow.description && (
          <p className="mt-4 whitespace-pre-wrap text-sm text-white/80">
            {workflow.description}
          </p>
        )}
      </header>

      <AutomationNotice notice={query.notice === "activated" ? undefined : query.notice} />

      {query.notice === "activated" && (
        <LifecycleNotice notice={query.notice} />
      )}

      {workflow.status === "paused" &&
        versions.some((item) => item.status === "published") && (
          <WorkflowActivation
            workflowId={workflow.id}
            revision={workflow.revision}
          />
        )}

      {canEditMetadata && (
        <details className="rounded-xl border bg-white p-5">
          <summary className="cursor-pointer font-semibold text-[#253471]">
            Workflow details
          </summary>

          <div className="mt-5">
            <WorkflowMetadataForm workflow={workflow} />
          </div>
        </details>
      )}

      <section className="rounded-xl border bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-[#253471]">Version history</h2>

          {workflow.status !== "archived" &&
            !versions.some((item) => item.status === "draft") && (
              <form action={createDraftVersion}>
                <input type="hidden" name="workflow_id" value={workflow.id} />

                <button className="rounded-lg bg-[#253471] px-4 py-2 text-sm text-white">
                  Create new draft
                </button>
              </form>
            )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {versions.map((item) => (
            <Link
              key={item.id}
              href={`/owner-portal/automation/${workflow.id}?version=${item.id}`}
              className={`rounded-lg border px-4 py-2 text-sm ${
                item.id === version?.id
                  ? "border-[#253471] bg-[#253471] text-white"
                  : "border-slate-200 text-slate-700"
              }`}
            >
              Version {item.version_number} · {item.status}
            </Link>
          ))}
        </div>
      </section>

      {version && graph && (
        <WorkflowBuilder
          key={`${version.id}:${version.revision}`}
          workflowId={workflow.id}
          versionId={version.id}
          initialRevision={version.revision}
          initialGraph={graph}
          editable={
            version.status === "draft" &&
            workflow.status !== "archived"
          }
        />
      )}

      {workflow.status === "active" && (
        <form action={pauseWorkflow} className="rounded-xl border bg-white p-5">
          <input type="hidden" name="workflow_id" value={workflow.id} />
          <input type="hidden" name="revision" value={workflow.revision} />

          <button className="rounded-lg bg-[#8b7355] px-4 py-2 text-sm text-white">
            Pause workflow
          </button>
        </form>
      )}

      {canEditMetadata && (
        <details className="rounded-xl border border-red-200 bg-white p-5">
          <summary className="cursor-pointer font-semibold text-red-700">
            Archive workflow
          </summary>

          <form action={archiveWorkflow} className="mt-4 space-y-3">
            <input type="hidden" name="workflow_id" value={workflow.id} />
            <input type="hidden" name="revision" value={workflow.revision} />

            <p className="text-sm text-slate-600">
              Archiving preserves historical records and cancels pending
              automation jobs. Independently queued communications are not recalled.
            </p>

            <textarea
              name="reason"
              required
              minLength={3}
              maxLength={500}
              placeholder="Reason for archiving"
              className="w-full rounded-lg border p-3 text-sm"
            />

            <input
              name="confirmation"
              required
              pattern="ARCHIVE"
              placeholder="Type ARCHIVE"
              className="w-full rounded-lg border p-3 text-sm"
            />

            <button className="rounded-lg bg-red-700 px-4 py-2 text-sm text-white">
              Archive permanently
            </button>
          </form>
        </details>
      )}
    </main>
  );
}