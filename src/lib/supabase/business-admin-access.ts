import "server-only";

import type { createClient } from "@/lib/supabase/server";

type ServerSupabaseClient = Awaited<ReturnType<typeof createClient>>;

export async function hasBusinessAdminAccess(
  supabase: ServerSupabaseClient,
): Promise<boolean> {
  const { data, error } = await supabase.rpc(
    "business_admin_authorized",
  );

  return !error && data === true;
}