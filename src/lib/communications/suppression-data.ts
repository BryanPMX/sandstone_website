import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

export async function loadSuppressions(filters: {
  channel?: string;
  status?: string;
  q?: string;
}) {
  const { supabase } = await requireOwnerSession();

  let query = supabase
    .from("communication_suppressions")
    .select(
      "id,channel,destination,scope,reason,source,active,created_at,lifted_at"
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (filters.channel === "email" || filters.channel === "sms") {
    query = query.eq("channel", filters.channel);
  }

  if (filters.status !== "all") {
    query = query.eq("active", filters.status !== "inactive");
  }

  const search = typeof filters.q === "string"
    ? filters.q.trim().slice(0, 254)
    : "";

  if (search) {
    query = query.ilike(
      "destination",
      `%${search.replace(/[%_\\]/g, "\\$&")}%`
    );
  }

  const [records, active, email, sms] = await Promise.all([
    query,

    supabase
      .from("communication_suppressions")
      .select("id", { count: "exact", head: true })
      .eq("active", true),

    supabase
      .from("communication_suppressions")
      .select("id", { count: "exact", head: true })
      .eq("active", true)
      .eq("channel", "email"),

    supabase
      .from("communication_suppressions")
      .select("id", { count: "exact", head: true })
      .eq("active", true)
      .eq("channel", "sms"),
  ]);

  if (records.error || active.error || email.error || sms.error) {
    throw new Error("Unable to load suppression register.");
  }

  return {
    records: records.data ?? [],
    counts: {
      active: active.count ?? 0,
      email: email.count ?? 0,
      sms: sms.count ?? 0,
    },
  };
}