import { getAnalyticsOverview } from "@/lib/analytics/data";
import { getAdvancedAnalytics } from "@/lib/analytics/advanced-data";
import { parsePeriod } from "@/lib/analytics/period";
import { analyticsCsv } from "@/lib/analytics/csv";
import { advancedCsv } from "@/lib/analytics/advanced-csv";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);

  const period = parsePeriod(
    url.searchParams.get("start") ?? undefined,
    url.searchParams.get("end") ?? undefined
  );

  const [overview, advanced] = await Promise.all([
    getAnalyticsOverview("agent", period),
    getAdvancedAnalytics("agent", period),
  ]);

  const csv = [
    analyticsCsv(overview).trimEnd(),
    advancedCsv(advanced),
  ].join("\r\n");

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        `attachment; filename="sandstone-agent-${period.start}-${period.end}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}