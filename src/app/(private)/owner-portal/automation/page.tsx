import Link from "next/link";
import { Workflow, Plus, ShieldCheck, ArrowRight } from "lucide-react";
import { loadAutomationDashboard } from "@/lib/automation/portal-data";
import { WorkflowMetadataForm } from "@/components/automation/WorkflowMetadataForm";
import { AutomationNotice } from "@/components/automation/AutomationNotice";

export const dynamic = "force-dynamic";

export default async function AutomationPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const params = await searchParams;
  const { workflows, settings } = await loadAutomationDashboard();

  const statistics = [
    { label: "Total workflows", value: workflows.length },
    {
      label: "Draft",
      value: workflows.filter((item) => item.status === "draft").length,
    },
    {
      label: "Active",
      value: workflows.filter((item) => item.status === "active").length,
    },
    {
      label: "Paused",
      value: workflows.filter((item) => item.status === "paused").length,
    },
  ];

  return (
    <main className="space-y-6">
      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <Workflow size={30} className="text-[#d0ae8c]" />

        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-[#d0ae8c]">
          Sandstone Real Estate Group
        </p>

        <h1 className="mt-2 text-3xl font-semibold">Marketing automation</h1>
        <Link
          href="/owner-portal/automation/schedules"
          className="mt-4 inline-flex rounded-lg border border-white/40 px-4 py-2 text-sm font-semibold"
        >
          Workflow schedules
        </Link>

        <p className="mt-2 text-sm text-white/75">
          Design follow-up workflows, manage versions and prepare automated operations.
        </p>
      </header>

      <AutomationNotice notice={params.notice} />

      <div className="grid gap-4 md:grid-cols-3">
        <Link
          href="/owner-portal/automation/enrollments"
          className="rounded-xl border bg-white p-5 hover:border-[#b79678]"
        >
          <h2 className="font-semibold text-[#253471]">Enrollments</h2>
          <p className="mt-2 text-sm text-slate-500">
            Manage contact participation.
          </p>
        </Link>

        <Link
          href="/owner-portal/automation/activity"
          className="rounded-xl border bg-white p-5 hover:border-[#b79678]"
        >
          <h2 className="font-semibold text-[#253471]">Activity</h2>
          <p className="mt-2 text-sm text-slate-500">
            Review execution and audit history.
          </p>
        </Link>

        <Link
          href="/owner-portal/automation/settings"
          className="rounded-xl border bg-white p-5 hover:border-[#b79678]"
        >
          <h2 className="font-semibold text-[#253471]">Settings</h2>
          <p className="mt-2 text-sm text-slate-500">
            Manage limits and safety controls.
          </p>
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Link
          href="/owner-portal/automation/segments"
          className="rounded-xl border bg-white p-5 hover:border-[#b79678]"
        >
          <h2 className="font-semibold text-[#253471]">Audience segments</h2>
          <p className="mt-2 text-sm text-slate-500">
            Build reusable contact audiences.
          </p>
        </Link>

        <Link
          href="/owner-portal/automation/campaigns"
          className="rounded-xl border bg-white p-5 hover:border-[#b79678]"
        >
          <h2 className="font-semibold text-[#253471]">Marketing campaigns</h2>
          <p className="mt-2 text-sm text-slate-500">
            Prepare campaigns and review recipient eligibility.
          </p>
        </Link>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-[#d0ae8c] bg-[#f8f6f3] p-4">
        <ShieldCheck className="shrink-0 text-[#8b7355]" />

        <div>
          <p className="font-semibold text-[#253471]">Execution safety</p>

          <p className="mt-1 text-sm text-slate-600">
            Execution: {settings.execution_enabled ? "Enabled" : "Disabled"}
            {" · "}
            Marketing: {settings.marketing_enabled ? "Enabled" : "Disabled"}
            {" · "}
            Development mode: {settings.development_mode ? "On" : "Off"}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {statistics.map((stat) => (
          <div key={stat.label} className="rounded-xl border bg-white p-5">
            <p className="text-sm text-slate-500">{stat.label}</p>
            <p className="mt-2 text-3xl font-semibold text-[#253471]">
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      <details className="rounded-xl border bg-white p-5">
        <summary className="flex cursor-pointer items-center gap-2 font-semibold text-[#253471]">
          <Plus size={20} />
          Create workflow
        </summary>

        <div className="mt-5">
          <WorkflowMetadataForm />
        </div>
      </details>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[#253471]">Workflows</h2>

        {workflows.length === 0 && (
          <div className="rounded-xl border border-dashed bg-white p-10 text-center">
            <Workflow size={36} className="mx-auto text-slate-400" />
            <p className="mt-4 font-semibold text-[#253471]">No workflows yet</p>
            <p className="mt-2 text-sm text-slate-500">
              Create your first workflow to begin building automation.
            </p>
          </div>
        )}

        {workflows.map((workflow) => (
          <Link
            key={workflow.id}
            href={`/owner-portal/automation/${workflow.id}`}
            className="flex items-center justify-between gap-4 rounded-xl border bg-white p-5 hover:border-[#b79678]"
          >
            <div className="min-w-0">
              <h3 className="font-semibold text-[#253471]">{workflow.name}</h3>

              <p className="mt-1 text-sm text-slate-500">
                {workflow.category.replaceAll("_", " ")}
                {" · "}
                {workflow.status}
              </p>

              {workflow.description && (
                <p className="mt-2 line-clamp-2 text-sm text-slate-600">
                  {workflow.description}
                </p>
              )}
            </div>

            <ArrowRight className="shrink-0 text-[#8b7355]" size={20} />
          </Link>
        ))}
      </section>
    </main>
  );
}