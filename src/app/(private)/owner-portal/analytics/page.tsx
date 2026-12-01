import { getAnalyticsOverview, getAnalyticsAgents } from "@/lib/analytics/data";
import { getAdvancedAnalytics } from "@/lib/analytics/advanced-data";
import { parsePeriod, parseAgentId } from "@/lib/analytics/period";

import { AnalyticsDashboard } from "@/components/analytics/analytics-dashboard";
import { AdvancedDashboard } from "@/components/analytics/advanced-dashboard";

import { ReportFilters } from "@/components/analytics/report-filters";

export const dynamic = "force-dynamic";

type SearchParams = {
  start?: string;
  end?: string;
  agent?: string;
};

export default async function OwnerAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const period = parsePeriod(params.start, params.end);
  const agentId = parseAgentId(params.agent);

  const agents = await getAnalyticsAgents();

  if (
    params.agent &&
    (!agentId || !agents.some((agent) => agent.user_id === agentId))
  ) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-[#253471]">
          Invalid agent selection
        </h1>
        <a
          href="/owner-portal/analytics"
          className="text-sm underline"
        >
          Reset reporting filters
        </a>
      </div>
    );
  }

  const [report, advanced] = await Promise.all([
    getAnalyticsOverview("owner", period, agentId),
    getAdvancedAnalytics("owner", period, agentId),
  ]);

  return (
    <div className="space-y-7">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#8b7355]">
          Owner Portal
        </p>

        <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
          Analytics &amp; Business Intelligence
        </h1>

        <p className="mt-2 text-sm text-slate-500">
          Brokerage performance, conversion, transactions,
          agent productivity and marketing intelligence.
        </p>
      </header>

      <ReportFilters
        scope="owner"
        period={period}
        agentId={agentId}
        agents={agents}
      />

      <AnalyticsDashboard report={report} />



      <AdvancedDashboard
        key={`${period.start}:${period.end}:${agentId}`}
        report={advanced}
      />
    </div>
  );
}