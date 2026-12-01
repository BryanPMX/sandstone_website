import "server-only";

import type { AdvancedAnalytics } from "./advanced-types";

type Cell = string | number | boolean | null;

function escapeCell(value: Cell): string {
  let text = value === null
    ? "Unavailable"
    : String(value);

  if (
    typeof value === "string" &&
    /^[\s\u0000-\u001f]*[=+\-@]/.test(text)
  ) {
    text = "'" + text;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export function advancedCsv(
  report: AdvancedAnalytics
): string {
  const rows: Cell[][] = [];

  function add(
    section: string,
    metric: string,
    value: Cell
  ) {
    rows.push([section, metric, value]);
  }

  add("Reporting", "Scope", report.scope);
  add("Reporting", "Start", report.start);
  add("Reporting", "End", report.end);

  for (const item of report.leadSources) {
    add("Lead sources", `${item.label}: leads`, item.total);
    add("Lead sources", `${item.label}: converted`, item.converted);
    add("Lead sources", `${item.label}: conversion %`, item.rate);
  }

  add("Opportunity outcomes", "Won", report.opportunityOutcomes.won);
  add("Opportunity outcomes", "Lost", report.opportunityOutcomes.lost);
  add("Opportunity outcomes", "Win rate %", report.opportunityOutcomes.winRate);

  for (const item of report.pipelineOutcomes) {
    add("Pipeline outcomes", `${item.label}: closed`, item.total);
    add("Pipeline outcomes", `${item.label}: won`, item.won);
    add("Pipeline outcomes", `${item.label}: lost`, item.lost);
    add("Pipeline outcomes", `${item.label}: win rate %`, item.rate);
  }

  for (const item of report.activities) {
    add("CRM activities", item.label, item.value);
  }

  if (report.scope === "owner" && report.owner) {
    const owner = report.owner;

    for (const item of owner.transactionStatuses) {
      add("Current transaction inventory", item.label, item.value);
    }

    for (const item of owner.transactionTrend) {
      add("Monthly transactions", `${item.label}: closed`, item.closed);
      add("Monthly transactions", `${item.label}: sale volume`, item.volume);
      add("Monthly transactions", `${item.label}: gross commission`, item.commission);
    }

    for (const item of owner.agentPerformance) {
      add("Agent performance", `${item.label}: active`, item.active);
      add("Agent performance", `${item.label}: contacts`, item.contacts);
      add("Agent performance", `${item.label}: new leads`, item.leads);
      add("Agent performance", `${item.label}: wins`, item.won);
      add("Agent performance", `${item.label}: completed tasks`, item.tasks);
      add("Agent performance", `${item.label}: closed transactions`, item.closed);
    }

    for (const item of owner.campaigns) {
      add("Brokerage campaigns", item.label, item.value);
    }

    add("Brokerage campaign audience", "Snapshots", owner.campaignAudience.snapshots);
    add("Brokerage campaign audience", "Matched entries", owner.campaignAudience.matched);
    add("Brokerage campaign audience", "Eligible entries", owner.campaignAudience.eligible);

    for (const item of owner.audienceGrowth) {
      add("Brokerage contact acquisition", item.label, item.value);
    }
  }

  return rows
    .map((row) => row.map(escapeCell).join(","))
    .join("\r\n");
}