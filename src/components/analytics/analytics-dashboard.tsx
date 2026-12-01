import { ChannelReport } from "./channel-report";
import type {
  AnalyticsOverview,
} from "@/lib/analytics/types";

import {
  formatNumber,
  formatCurrency,
  formatPercent,
} from "@/lib/analytics/format";

import { MetricCard } from "./metric-card";
import { ReportChart } from "./report-chart";
import { GrowthChart } from "./growth-chart";

export function AnalyticsDashboard({
  report,
}: {
  report: AnalyticsOverview;
}) {
  const activeLeads = report.leads.statuses
    .filter((item) =>
      ["new", "contacted", "qualified"].includes(item.label)
    )
    .reduce((total, item) => total + item.value, 0);

  const openOpportunities =
    report.opportunities.statuses.find(
      (item) => item.label === "open"
    )?.value ?? 0;

  const convertedLeads =
    report.leads.statuses.find(
      (item) => item.label === "converted"
    )?.value ?? 0;

  const won =
    report.opportunities.statuses.find(
      (item) => item.label === "won"
    )?.value ?? 0;

  const lost =
    report.opportunities.statuses.find(
      (item) => item.label === "lost"
    )?.value ?? 0;

  const conversion =
    report.leads.total > 0
      ? (convertedLeads / report.leads.total) * 100
      : null;

  const winRate =
    won + lost > 0
      ? (won / (won + lost)) * 100
      : null;

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-4 text-lg font-semibold text-[#253471]">
          Current CRM overview
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Total contacts"
            value={formatNumber(report.contacts.total)}
            description="Currently non-archived contacts"
          />
          <MetricCard
            label="Active leads"
            value={formatNumber(activeLeads)}
            description="New, contacted and qualified"
          />
          <MetricCard
            label="Open opportunities"
            value={formatNumber(openOpportunities)}
          />
          <MetricCard
            label="Linked portal clients"
            value={formatNumber(report.contacts.linkedClients)}
          />
          <MetricCard
            label="Lead conversion"
            value={formatPercent(conversion)}
            description="Converted / all current scoped leads"
          />
          <MetricCard
            label="Opportunity win rate"
            value={formatPercent(winRate)}
            description="Won / won and lost opportunities"
          />
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-lg font-semibold text-[#253471]">
          Selected period activity
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="New contacts"
            value={formatNumber(report.contacts.new)}
          />
          <MetricCard
            label="New leads"
            value={formatNumber(report.leads.new)}
          />
          <MetricCard
            label="New opportunities"
            value={formatNumber(report.opportunities.new)}
          />
          <MetricCard
            label="Follow-ups scheduled"
            value={formatNumber(report.leads.followUpsDue)}
            description="Current follow-up dates within period"
          />
          <MetricCard
            label="Tasks created"
            value={formatNumber(report.tasks.created)}
          />
          <MetricCard
            label="Tasks completed"
            value={formatNumber(report.tasks.completed)}
          />
          <MetricCard
            label="Task completion rate"
            value={formatPercent(report.tasks.cohortCompletionRate)}
            description="Tasks created in period and completed by its end"
          />
        </div>
      </section>

      {report.scope === "owner" && report.financial && (
        <section>
          <h2 className="mb-4 text-lg font-semibold text-[#253471]">
            Financial performance
          </h2>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <MetricCard
              label="Closed transactions"
              value={formatNumber(report.financial.closedTransactions)}
            />
            <MetricCard
              label="Closed sales volume"
              value={formatCurrency(report.financial.transactionVolume)}
              description={`${report.financial.reportedSalePrices} recorded sale prices`}
            />
            <MetricCard
              label="Gross commission"
              value={formatCurrency(report.financial.grossCommission)}
              description={`${report.financial.reportedCommissions} reported commissions; not net revenue`}
            />
          </div>
        </section>
      )}

      <GrowthChart data={report.contactGrowth} />

      <div className="grid gap-5 lg:grid-cols-2">
        <ReportChart
          title="Lead sources"
          description="Leads created in the selected period"
          data={report.leads.sources}
        />
        <ReportChart
          title="Lead status"
          description="Current lead distribution"
          data={report.leads.statuses}
        />
        <ReportChart
          title="Pipeline distribution"
          description="Current opportunity stages"
          data={report.opportunities.pipeline}
        />
        <ReportChart
          title="Opportunity outcomes"
          description="Current opportunity status"
          data={report.opportunities.statuses}
        />
        <ReportChart
          title="Task status"
          description="Current task distribution"
          data={report.tasks.statuses}
        />
        <ReportChart
          title="Communication status"
          description="Records created in the selected period"
          data={report.communications.statuses}
        />
      </div>

      <section className="rounded-xl border border-[#b79678]/20 bg-white p-6 shadow-sm">
        <h2 className="font-semibold text-[#253471]">
          Email and SMS performance
        </h2>

        <p className="mt-1 text-xs text-gray-500">
          Outbound records created in the selected period,
          using recorded delivery timestamps.
        </p>

        <div className="mt-5 overflow-x-auto">
          <ChannelReport channels={report.communications.channels} />
        </div>
      </section>

      {report.scope === "owner" && report.automation && (
        <section>
          <h2 className="mb-4 text-lg font-semibold text-[#253471]">
            Automation performance
          </h2>

          <div className="grid gap-4 sm:grid-cols-3">
            <MetricCard
              label="Workflow enrollments"
              value={formatNumber(report.automation.enrollments)}
            />
            <MetricCard
              label="Completed enrollments"
              value={formatNumber(report.automation.completed)}
            />
            <MetricCard
              label="Completion rate"
              value={formatPercent(report.automation.completionRate)}
            />
          </div>
        </section>
      )}

      <p className="text-xs text-gray-500">
        Reports use recorded database activity. Historical
        attribution is based on current assignments.
      </p>
    </div>
  );
}