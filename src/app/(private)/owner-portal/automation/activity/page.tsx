import Link from "next/link";
import { Activity } from "lucide-react";
import { loadAutomationActivity } from "@/lib/automation/lifecycle-data";

export const dynamic = "force-dynamic";

type ActivityRow = {
  id: string;
  label: string;
  status: string;
  date: string;
  detail?: string | null;
};

function ActivityTable({
  title,
  rows,
}: {
  title: string;
  rows: ActivityRow[];
}) {
  return (
    <section className="space-y-4 rounded-xl border bg-white p-5">
      <h2 className="font-semibold text-[#253471]">{title}</h2>

      {!rows.length ? (
        <p className="py-6 text-center text-sm text-slate-500">
          No activity recorded.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="p-3">Activity</th>
                <th className="p-3">Status</th>
                <th className="p-3">Time (UTC)</th>
                <th className="p-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b">
                  <td className="p-3">{row.label}</td>
                  <td className="p-3 capitalize">{row.status}</td>
                  <td className="p-3 whitespace-nowrap">
                    {new Date(row.date).toISOString()}
                  </td>
                  <td className="p-3">{row.detail ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default async function AutomationActivityPage() {
  const { jobs, executions, events, audit } =
    await loadAutomationActivity();

  return (
    <main className="space-y-6">
      <Link
        href="/owner-portal/automation"
        className="text-sm font-medium text-[#253471]"
      >
        Back to automation
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <Activity size={30} className="text-[#d0ae8c]" />
        <h1 className="mt-4 text-3xl font-semibold">
          Automation activity
        </h1>
        <p className="mt-2 text-sm text-white/75">
          Monitor jobs, executions, CRM events and administrative activity.
        </p>
      </header>

      <p className="text-sm text-slate-500">
        Each section displays up to 100 recent records.
      </p>

      <ActivityTable
        title="Execution jobs"
        rows={jobs.map((job) => ({
          id: job.id,
          label: `Job ${job.id.slice(0, 8)}`,
          status: job.status,
          date: job.created_at,
          detail: job.last_error_code ??
            `Attempts: ${job.attempt_count}/${job.max_attempts}`,
        }))}
      />

      <ActivityTable
        title="Execution attempts"
        rows={executions.map((execution) => ({
          id: execution.id,
          label: `Attempt ${execution.attempt_number}`,
          status: execution.status,
          date: execution.started_at,
          detail: execution.error_code,
        }))}
      />

      <ActivityTable
        title="CRM events"
        rows={events.map((event) => ({
          id: event.id,
          label: event.event_type.replaceAll("_", " "),
          status: event.status,
          date: event.occurred_at,
          detail: event.error_code,
        }))}
      />

      <ActivityTable
        title="Administrative audit"
        rows={audit.map((entry) => ({
          id: entry.id,
          label: entry.action.replaceAll("_", " "),
          status: "Recorded",
          date: entry.created_at,
          detail: entry.entity_type,
        }))}
      />
    </main>
  );
}