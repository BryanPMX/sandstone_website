import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { requireAgentSession } from "@/lib/supabase/agent-session";

import type {
  AnalyticsScope,
  AnalyticsPeriod,
} from "./types";

import type {
  AdvancedAnalytics,
} from "./advanced-types";

export async function getAdvancedAnalytics(
  scope: AnalyticsScope,
  period: AnalyticsPeriod,
  agentId: string | null = null
): Promise<AdvancedAnalytics> {
  const session =
    scope === "owner"
      ? await requireOwnerSession()
      : await requireAgentSession();

  const { data, error } = await session.supabase.rpc(
    "analytics_advanced",
    {
      p_start: period.start,
      p_end: period.end,
      p_scope: scope,
      p_agent_id: scope === "owner" ? agentId : null,
    }
  );

  if (error || !data) {
    console.error(
      "Advanced analytics failed",
      error?.code
    );

    throw new Error(
      "Unable to load advanced analytics."
    );
  }

  const report = data as AdvancedAnalytics;

  if (
    report.scope !== scope ||
    (scope === "agent" && "owner" in report)
  ) {
    throw new Error(
      "Invalid analytics authorization."
    );
  }

  return report;
}