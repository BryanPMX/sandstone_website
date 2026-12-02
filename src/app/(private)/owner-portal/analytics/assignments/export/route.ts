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

function escapeCell(value: string | number | boolean) {
  let text = String(value);

  if (/^[\s]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const { supabase } = await requireOwnerSession();

  const url = new URL(request.url);

  const period = parsePeriod(
    url.searchParams.get("start") ?? undefined,
    url.searchParams.get("end") ?? undefined
  );

  const { data, error } = await supabase.rpc(
    "analytics_assignment_changes",
    {
      p_start: period.start,
      p_end: period.end,
    }
  );

  if (error || !data) {
    return new Response("Unable to export assignment history.", {
      status: 500,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  }

  const report = data as AssignmentReport;

  const rows: Array<Array<string | number | boolean>> = [
    ["Metric", "Value"],
    ["Start date", report.start],
    ["End date", report.end],
    ["Reporting timezone", "America/Denver"],
    ["Capture started", report.captureStartedAt],
    ["Within elapsed capture period", report.completePeriod],
    ["Assignment changes", report.assignmentChanges],
    ["New contacts captured", report.newContactsCaptured],
    ["Reassignments", report.reassignments],
    ["Assignments", report.assignments],
    ["Unassignments", report.unassignments],
    [
      "Reporting limitation",
      "Prospective captured events only. Deleted contacts may remove history.",
    ],
    [
      "Attribution limitation",
      "Not historical transaction or revenue attribution.",
    ],
  ];

  const csv =
    "\uFEFF" +
    rows
      .map((row) => row.map(escapeCell).join(","))
      .join("\r\n");

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        `attachment; filename="sandstone-assignments-${period.start}-${period.end}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}