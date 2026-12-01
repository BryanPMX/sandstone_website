"use client";

import { useState } from "react";

import type { AdvancedAnalytics } from "@/lib/analytics/advanced-types";

import {
  formatNumber,
  formatCurrency,
  formatPercent,
  formatLabel,
} from "@/lib/analytics/format";

import { MetricCard } from "./metric-card";
import { ReportChart } from "./report-chart";
import { ReportTable } from "./report-table";

export function AdvancedDashboard({
  report,
}: {
  report: AdvancedAnalytics;
}) {
  const [source, setSource] = useState("");
  const [pipeline, setPipeline] = useState("");
  const [transactionStatus, setTransactionStatus] = useState("");

  const owner = report.scope === "owner"
    ? report.owner
    : undefined;

  const sources = report.leadSources.filter(
    (item) => !source || item.label === source
  );

  const pipelines = report.pipelineOutcomes.filter(
    (item) => !pipeline || item.label === pipeline
  );

  const transactions = owner?.transactionStatuses.filter(
    (item) => !transactionStatus ||
      item.label === transactionStatus
  ) ?? [];

  const selectClass =
    "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

  return (
    <div className="space-y-6">
      <header className="border-t border-slate-200 pt-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#8b7355]">
          Business Intelligence
        </p>

        <h2 className="mt-2 text-2xl font-semibold text-[#253471]">
          Advanced reporting
        </h2>

        <p className="mt-2 text-sm text-slate-500">
          Reporting period: {report.start} through {report.end}.
          Section filters affect individual tables only.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard
          label="Opportunities won"
          value={formatNumber(report.opportunityOutcomes.won)}
          description="Closed as won during the selected period"
        />

        <MetricCard
          label="Opportunities lost"
          value={formatNumber(report.opportunityOutcomes.lost)}
          description="Closed as lost during the selected period"
        />

        <MetricCard
          label="Period win rate"
          value={formatPercent(report.opportunityOutcomes.winRate)}
          description="Won divided by won and lost opportunities"
        />
      </div>

      <div className="flex flex-wrap items-end gap-4 rounded-xl border bg-[#f8f6f3] p-4">
        <label className="grid gap-1 text-sm font-medium">
          Lead source
          <select
            className={selectClass}
            value={source}
            onChange={(event) => setSource(event.target.value)}
          >
            <option value="">All sources</option>
            {report.leadSources.map((item) => (
              <option key={item.label} value={item.label}>
                {formatLabel(item.label)}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1 text-sm font-medium">
          Pipeline
          <select
            className={selectClass}
            value={pipeline}
            onChange={(event) => setPipeline(event.target.value)}
          >
            <option value="">All pipelines</option>
            {Array.from(new Set(
              report.pipelineOutcomes.map((item) => item.label)
            )).map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
        </label>

        {owner && (
          <label className="grid gap-1 text-sm font-medium">
            Transaction status
            <select
              className={selectClass}
              value={transactionStatus}
              onChange={(event) =>
                setTransactionStatus(event.target.value)
              }
            >
              <option value="">All statuses</option>
              {owner.transactionStatuses.map((item) => (
                <option key={item.label} value={item.label}>
                  {formatLabel(item.label)}
                </option>
              ))}
            </select>
          </label>
        )}

        <button
          type="button"
          className="rounded-lg border bg-white px-4 py-2 text-sm"
          onClick={() => {
            setSource("");
            setPipeline("");
            setTransactionStatus("");
          }}
        >
          Clear section filters
        </button>
      </div>

      <ReportTable
        title="Lead conversion by source"
        description="Current conversion outcomes of leads created during the reporting period."
        columns={[
          "Source",
          "Leads",
          "Converted",
          "Conversion rate",
        ]}
        rows={sources.map((item) => [
          formatLabel(item.label),
          formatNumber(item.total),
          formatNumber(item.converted),
          formatPercent(item.rate),
        ])}
      />

      <ReportTable
        title="Pipeline outcomes"
        description="Opportunities closed during the selected period."
        columns={[
          "Pipeline",
          "Closed",
          "Won",
          "Lost",
          "Win rate",
        ]}
        rows={pipelines.map((item) => [
          item.label,
          formatNumber(item.total),
          formatNumber(item.won),
          formatNumber(item.lost),
          formatPercent(item.rate),
        ])}
      />

      <ReportChart
        title="CRM activity"
        description="Recorded activity for contacts within the authorized reporting scope."
        data={report.activities}
      />

      {owner && (
        <>
          <header className="border-t pt-6">
            <h2 className="text-xl font-semibold text-[#253471]">
              Brokerage performance
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Restricted to authorized owner accounts.
            </p>
          </header>

          <div className="grid gap-4 sm:grid-cols-2">
            <MetricCard
              label="Pending transactions"
              value={formatNumber(
                owner.transactionStatuses.find(
                  (item) => item.label === "pending"
                )?.value ?? 0
              )}
              description="Current transaction inventory"
            />

            <MetricCard
              label="Under contract"
              value={formatNumber(
                owner.transactionStatuses.find(
                  (item) => item.label === "under_contract"
                )?.value ?? 0
              )}
              description="Current transaction inventory"
            />
          </div>

          <ReportChart
            title="Transaction inventory"
            description="Current statuses, independent of the selected date range."
            data={transactions}
          />

          <ReportTable
            title="Monthly transaction performance"
            description="Closed transactions within the selected period. Gross commission is not net brokerage revenue."
            columns={[
              "Month",
              "Closed",
              "Sale volume",
              "Gross commission",
            ]}
            rows={owner.transactionTrend.map((item) => [
              item.label,
              formatNumber(item.closed),
              formatCurrency(item.volume),
              formatCurrency(item.commission),
            ])}
          />

          <ReportTable
            title="Agent performance comparison"
            description="Contacts reflect current assignments. Leads, wins, task completions and closings reflect the reporting period."
            columns={[
              "Agent",
              "Status",
              "Contacts",
              "New leads",
              "Wins",
              "Tasks completed",
              "Transactions closed",
            ]}
            rows={owner.agentPerformance.map((item) => [
              formatLabel(item.label),
              item.active ? "Active" : "Inactive",
              formatNumber(item.contacts),
              formatNumber(item.leads),
              formatNumber(item.won),
              formatNumber(item.tasks),
              formatNumber(item.closed),
            ])}
          />

          <header className="border-t pt-6">
            <h2 className="text-xl font-semibold text-[#253471]">
              Marketing intelligence
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Brokerage-wide metrics. Agent selection does not
              restrict these reports.
            </p>
          </header>

          <div className="grid gap-4 sm:grid-cols-3">
            <MetricCard
              label="Audience snapshots"
              value={formatNumber(owner.campaignAudience.snapshots)}
            />

            <MetricCard
              label="Matched audience entries"
              value={formatNumber(owner.campaignAudience.matched)}
            />

            <MetricCard
              label="Eligible audience entries"
              value={formatNumber(owner.campaignAudience.eligible)}
            />
          </div>

          <p className="rounded-lg bg-[#f8f6f3] p-4 text-sm text-slate-600">
            Audience entries can repeat across snapshots.
            Eligibility and preparation do not indicate actual
            campaign delivery.
          </p>

          <div className="grid gap-5 lg:grid-cols-2">
            <ReportChart
              title="Campaign preparation"
              description="Current statuses of campaigns created during the selected period."
              data={owner.campaigns}
            />

            <ReportChart
              title="Monthly CRM contact acquisition"
              description="New non-archived contacts, not marketing subscriptions."
              data={owner.audienceGrowth}
            />
          </div>
        </>
      )}
    </div>
  );
}