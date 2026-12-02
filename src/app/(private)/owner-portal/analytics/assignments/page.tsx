import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { parsePeriod } from "@/lib/analytics/period";

export const dynamic = "force-dynamic";

type AssignmentReport = {
  start: string;
  end: string;
  captureStartedAt: string;
  completePeriod: boolean;
  assignmentChanges: number;
  newContactsCaptured: number;
  reassignments: number;
  assignments: number;
  unassignments: number;
};

export default async function AssignmentAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{
    start?: string;
    end?: string;
  }>;
}) {
  const { supabase } = await requireOwnerSession();
  const params = await searchParams;
  const period = parsePeriod(params.start, params.end);

  const { data, error } = await supabase.rpc(
    "analytics_assignment_changes",
    {
      p_start: period.start,
      p_end: period.end,
    }
  );

  if (error || !data) {
    throw new Error("Unable to load assignment analytics.");
  }

  const report = data as AssignmentReport;

  const metrics = [
    ["Assignment changes", report.assignmentChanges],
    ["New contacts captured", report.newContactsCaptured],
    ["Reassignments", report.reassignments],
    ["Assignments", report.assignments],
    ["Unassignments", report.unassignments],
  ] as const;

  return (
    <div className="space-y-6">
      <Link
        href="/owner-portal/analytics"
        className="text-sm font-semibold text-[#253471]"
      >
        Back to analytics
      </Link>

      <header className="rounded-2xl bg-[#253471] p-6 text-white">
        <h1 className="text-2xl font-bold">Assignment history</h1>
        <p className="mt-2 text-sm">
          Captured CRM assignment changes across the brokerage.
        </p>
      </header>

      <form className="flex flex-wrap items-end gap-4 rounded-xl border bg-white p-5">
        <label className="space-y-2">
          <span className="block text-sm font-medium">Start date</span>
          <input
            type="date"
            name="start"
            defaultValue={period.start}
            required
            className="rounded-lg border p-3"
          />
        </label>

        <label className="space-y-2">
          <span className="block text-sm font-medium">End date</span>
          <input
            type="date"
            name="end"
            defaultValue={period.end}
            required
            className="rounded-lg border p-3"
          />
        </label>

        <button className="rounded-lg bg-[#253471] px-5 py-3 text-white">
          Update report
        </button>
      </form>

      <section className="rounded-xl border bg-white p-5 text-sm">
        <h2 className="font-semibold text-[#253471]">
          Reporting coverage
        </h2>
        <p className="mt-2">
          Capture started: {new Date(report.captureStartedAt).toLocaleString(
            "en-US",
            { timeZone: "America/Denver", timeZoneName: "short" }
          )}
        </p>

        <p className="mt-2">
          {report.completePeriod
            ? "Selected dates fall within the elapsed capture period."
            : "Selected dates include time before capture began or a period that has not ended."}
        </p>

        <p className="mt-2 text-gray-600">
          Historical assignments before capture began are not reconstructed.
          Deleted contacts may remove associated history.
          This report measures recorded events, not historical sales attribution.
        </p>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4">
        <div>
          <p className="font-semibold text-[#253471]">
            Export assignment report
          </p>
          <p className="text-xs text-gray-600">
            Download aggregate results for the selected dates.
          </p>
        </div>

        <a
          href={`/owner-portal/analytics/assignments/export?start=${encodeURIComponent(period.start)}&end=${encodeURIComponent(period.end)}`}
          className="rounded-lg bg-[#253471] px-4 py-2 text-sm font-semibold text-white"
        >
          Download CSV
        </a>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map(([label, value]) => (
          <article key={label} className="rounded-xl border bg-white p-5">
            <p className="text-sm text-gray-600">{label}</p>
            <p className="mt-2 text-3xl font-bold text-[#253471]">
              {value.toLocaleString("en-US")}
            </p>
          </article>
        ))}
      </section>
    </div>
  );
}