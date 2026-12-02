import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { parsePeriod } from "@/lib/analytics/period";

export const dynamic = "force-dynamic";

type CampaignReport = {
  start: string;
  end: string;
  schedulesCreated: number;
  preparedSchedules: number;
  cancelledSchedules: number;
  invalidatedSchedules: number;
  overduePreparedSchedules: number;
};

export default async function CampaignAnalyticsPage({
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
    "analytics_campaign_preparation",
    {
      p_start: period.start,
      p_end: period.end,
    }
  );

  if (error || !data) {
    throw new Error("Unable to load campaign preparation analytics.");
  }

  const report = data as CampaignReport;

  const metrics = [
    ["Schedules created", report.schedulesCreated],
    ["Currently prepared", report.preparedSchedules],
    ["Cancelled", report.cancelledSchedules],
    ["Invalidated", report.invalidatedSchedules],
    ["Overdue prepared", report.overduePreparedSchedules],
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
        <h1 className="text-2xl font-bold">
          Campaign preparation analytics
        </h1>
        <p className="mt-2 text-sm">
          Review campaign scheduling preparation and current status.
        </p>
      </header>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
        Marketing delivery is disabled. These metrics do not represent
        delivered messages, conversions or campaign revenue.
        Schedule preparation is not yet available to application users.
      </div>

      <form className="flex flex-wrap items-end gap-4 rounded-xl border bg-white p-5">
        <label className="space-y-2">
          <span className="block text-sm font-medium">
            Start date
          </span>
          <input
            type="date"
            name="start"
            defaultValue={period.start}
            required
            className="rounded-lg border p-3"
          />
        </label>

        <label className="space-y-2">
          <span className="block text-sm font-medium">
            End date
          </span>
          <input
            type="date"
            name="end"
            defaultValue={period.end}
            required
            className="rounded-lg border p-3"
          />
        </label>

        <button className="rounded-lg bg-[#253471] px-5 py-3 font-semibold text-white">
          Update report
        </button>
      </form>

      <p className="text-sm text-gray-600">
        Date filters select schedules by creation date in Mountain Time.
        Status counts reflect their current state, not their historical
        state at the end of the selected period.
      </p>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4">
        <div>
          <p className="font-semibold text-[#253471]">
            Export campaign preparation report
          </p>
          <p className="mt-1 text-xs text-gray-600">
            Download aggregate results for the selected dates.
          </p>
        </div>

        <a
          href={`/owner-portal/analytics/campaigns/export?start=${encodeURIComponent(period.start)}&end=${encodeURIComponent(period.end)}`}
          className="rounded-lg bg-[#253471] px-4 py-2 text-sm font-semibold text-white"
        >
          Download CSV
        </a>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map(([label, value]) => (
          <article
            key={label}
            className="rounded-xl border bg-white p-5"
          >
            <p className="text-sm text-gray-600">{label}</p>
            <p className="mt-2 text-3xl font-bold text-[#253471]">
              {value.toLocaleString("en-US")}
            </p>
          </article>
        ))}
      </section>

      {report.schedulesCreated === 0 && (
        <p className="rounded-xl border bg-white p-5 text-sm">
          No campaign schedules were recorded during this period.
        </p>
      )}
    </div>
  );
}