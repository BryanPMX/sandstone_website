import "server-only";
import { cache } from "react";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { requireAgentSession } from "@/lib/supabase/agent-session";

import type {
  AnalyticsOverview,
  AnalyticsPeriod,
  AnalyticsScope,
} from "./types";

export async function getAnalyticsOverview(
  scope: AnalyticsScope,
  period: AnalyticsPeriod,
  agentId: string | null = null
): Promise<AnalyticsOverview> {
  return loadAnalyticsOverview(
    scope,
    period.start,
    period.end,
    scope === "owner" ? agentId : null,
  );
}

const loadAnalyticsOverview = cache(async (
  scope: AnalyticsScope,
  start: string,
  end: string,
  agentId: string | null,
): Promise<AnalyticsOverview> => {
  const session =
    scope === "owner"
      ? await requireOwnerSession()
      : await requireAgentSession();

  const { data, error } = await session.supabase.rpc(
    "analytics_overview",
    {
      p_start: start,
      p_end: end,
      p_scope: scope,
      p_agent_id: scope === "owner" ? agentId : null,
    }
  );

  if (error || !data) {
    console.error("Analytics overview failed", error?.code);
    throw new Error("Unable to load analytics.");
  }

  const report = data as AnalyticsOverview;

  if (report.scope !== scope) {
    throw new Error("Invalid analytics response.");
  }

  if (
    scope === "agent" &&
    ("financial" in report || "automation" in report)
  ) {
    throw new Error("Invalid analytics authorization.");
  }

  return report;
});

export const getAnalyticsAgents = cache(async () => {
  const { supabase } = await requireOwnerSession();

  const { data, error } = await supabase
    .from("agent_accounts")
    .select("user_id, agent_slug, active")
    .is("removed_at", null)
    .order("agent_slug");

  if (error) {
    throw new Error("Unable to load reporting agents.");
  }

  return data ?? [];
});