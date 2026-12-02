import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

export async function loadSuppressions(filters: {
  channel?: string;
  status?: string;
  q?: string;
  page?: string;
}) {
  const { supabase } = await requireOwnerSession();

  const pageSize = 50;
  const requested = Number(filters.page ?? "1");

  const page =
    Number.isSafeInteger(requested) && requested > 0
      ? Math.min(requested, 10000)
      : 1;

  let query = supabase
    .from("communication_suppressions")
    .select(
      "id,channel,destination,scope,reason,source,active,created_at,lifted_at",
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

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
    query.range((page - 1) * pageSize, page * pageSize - 1),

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
    pagination: {
      page,
      total: records.count ?? 0,
      pages: Math.max(
        1,
        Math.min(10000, Math.ceil((records.count ?? 0) / pageSize))
      ),
    },
    counts: {
      active: active.count ?? 0,
      email: email.count ?? 0,
      sms: sms.count ?? 0,
    },
  };
}