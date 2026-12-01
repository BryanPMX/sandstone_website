import { getAnalyticsOverview } from "@/lib/analytics/data";
import { getAdvancedAnalytics } from "@/lib/analytics/advanced-data";
import { parsePeriod } from "@/lib/analytics/period";

import { AnalyticsDashboard } from "@/components/analytics/analytics-dashboard";
import { AdvancedDashboard } from "@/components/analytics/advanced-dashboard";

import { ReportFilters } from "@/components/analytics/report-filters";

export const dynamic = "force-dynamic";

export default async function AgentAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{
    start?: string;
    end?: string;
  }>;
}) {
  const params = await searchParams;
  const period = parsePeriod(params.start, params.end);

  const [report, advanced] = await Promise.all([
    getAnalyticsOverview("agent", period),
    getAdvancedAnalytics("agent", period),
  ]);

  return (
    <div className="space-y-7">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#8b7355]">
          Agent Portal
        </p>

        <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
          My Analytics
        </h1>

        <p className="mt-2 text-sm text-slate-500">
          Your assigned contacts, leads, opportunities,
          communications and productivity.
        </p>
      </header>

      <ReportFilters scope="agent" period={period} />

      <AnalyticsDashboard report={report} />



      <AdvancedDashboard
        key={`${period.start}:${period.end}`}
        report={advanced}
      />
    </div>
  );
}