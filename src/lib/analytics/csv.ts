import "server-only";

import type { AnalyticsOverview } from "./types";

type Cell = string | number | null;

function escapeCell(value: Cell): string {
  if (value === null) {
    return '"Unavailable"';
  }

  let text = String(value);

  if (
    typeof value === "string" &&
    /^[\s\u0000-\u001f]*[=+\-@]/.test(text)
  ) {
    text = `'${text}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export function analyticsCsv(
  report: AnalyticsOverview
): string {
  const rows: Cell[][] = [
    ["Section", "Metric", "Value"],
    ["Report", "Scope", report.scope],
    ["Report", "Start", report.start],
    ["Report", "End", report.end],
    ["Report", "Generated", report.generatedAt],
    ["Contacts", "Current total", report.contacts.total],
    ["Contacts", "New", report.contacts.new],
    ["Contacts", "Linked clients", report.contacts.linkedClients],
    ["Leads", "Current total", report.leads.total],
    ["Leads", "New", report.leads.new],
    ["Leads", "Scheduled follow-ups", report.leads.followUpsDue],
    ["Opportunities", "Current total", report.opportunities.total],
    ["Opportunities", "New", report.opportunities.new],
    ["Tasks", "Created", report.tasks.created],
    ["Tasks", "Completed", report.tasks.completed],
    ["Tasks", "Cohort completion rate", report.tasks.cohortCompletionRate],
  ];

  const groups = [
    ["Lead statuses", report.leads.statuses],
    ["Lead sources", report.leads.sources],
    ["Opportunity statuses", report.opportunities.statuses],
    ["Pipeline", report.opportunities.pipeline],
    ["Task statuses", report.tasks.statuses],
    ["Communication statuses", report.communications.statuses],
    ["Daily contact growth", report.contactGrowth],
  ] as const;

  for (const [section, items] of groups) {
    for (const item of items) {
      rows.push([section, item.label, item.value]);
    }
  }

  for (const item of report.communications.channels) {
    rows.push(
      ["Communications", `${item.label} created`, item.value],
      ["Communications", `${item.label} sent`, item.sent],
      ["Communications", `${item.label} delivered`, item.delivered]
    );
  }

  if (report.scope === "owner") {
    if (report.financial) {
      for (const [key, value] of Object.entries(report.financial)) {
        rows.push(["Financial", key, value]);
      }
    }

    if (report.automation) {
      for (const [key, value] of Object.entries(report.automation)) {
        rows.push(["Automation", key, value]);
      }
    }
  }

  return (
    "\uFEFF" +
    rows
      .map((row) => row.map(escapeCell).join(","))
      .join("\r\n")
  );
}