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

function escapeCell(value: string | number) {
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
    "analytics_campaign_preparation",
    {
      p_start: period.start,
      p_end: period.end,
    }
  );

  if (error || !data) {
    return new Response("Unable to export campaign analytics.", {
      status: 500,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  }

  const report = data as CampaignReport;

  const rows: Array<Array<string | number>> = [
    ["Metric", "Value"],
    ["Start date", report.start],
    ["End date", report.end],
    ["Reporting timezone", "America/Denver"],
    ["Schedules created", report.schedulesCreated],
    ["Currently prepared", report.preparedSchedules],
    ["Cancelled", report.cancelledSchedules],
    ["Invalidated", report.invalidatedSchedules],
    ["Overdue prepared", report.overduePreparedSchedules],
    [
      "Reporting basis",
      "Current schedule status for the selected creation-date cohort",
    ],
    [
      "Delivery status",
      "Marketing delivery remains disabled",
    ],
    [
      "Reporting limitation",
      "Does not represent deliveries, conversions, revenue or ROI",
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
        `attachment; filename="sandstone-campaigns-${period.start}-${period.end}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}