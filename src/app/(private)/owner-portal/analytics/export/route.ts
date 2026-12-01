import { getAnalyticsOverview, getAnalyticsAgents } from "@/lib/analytics/data";
import { getAdvancedAnalytics } from "@/lib/analytics/advanced-data";
import { parsePeriod, parseAgentId } from "@/lib/analytics/period";
import { analyticsCsv } from "@/lib/analytics/csv";
import { advancedCsv } from "@/lib/analytics/advanced-csv";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);

  const period = parsePeriod(
    url.searchParams.get("start") ?? undefined,
    url.searchParams.get("end") ?? undefined
  );

  const rawAgent = url.searchParams.get("agent");
  const agentId = parseAgentId(rawAgent ?? undefined);

  const agents = await getAnalyticsAgents();

  if (
    rawAgent &&
    (!agentId || !agents.some((agent) => agent.user_id === agentId))
  ) {
    return new Response("Invalid agent selection", {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const [overview, advanced] = await Promise.all([
    getAnalyticsOverview("owner", period, agentId),
    getAdvancedAnalytics("owner", period, agentId),
  ]);

  const csv = [
    analyticsCsv(overview).trimEnd(),
    advancedCsv(advanced),
  ].join("\r\n");

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        `attachment; filename="sandstone-owner-${period.start}-${period.end}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}