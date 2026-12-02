import "server-only";

import type { createClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export async function hasAccountAccess(
  supabase: ServerClient
): Promise<boolean> {
  const { data, error } = await supabase.rpc(
    "account_access_authorized"
  );

  return !error && data === true;
}