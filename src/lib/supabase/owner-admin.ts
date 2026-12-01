import "server-only";

import { createClient } from "@supabase/supabase-js";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export async function requireOwnerAdmin() {
  const { user, supabase } = await requireOwnerSession();

  const { data: owner, error } = await supabase
    .from("owner_administrators")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error || owner?.user_id !== user.id) {
    throw new Error("Owner authorization required.");
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secret || !secret.startsWith("sb_secret_")) {
    throw new Error("Administrative server configuration is unavailable.");
  }

  const admin = createClient(url, secret, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  return { admin, ownerId: user.id };
}