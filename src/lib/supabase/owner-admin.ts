import "server-only";

import { createClient } from "@supabase/supabase-js";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { hasBusinessAdminAccess } from "@/lib/supabase/business-admin-access";

export async function requireOwnerAdmin() {
  const { user, supabase } = await requireOwnerSession();

  if (!(await hasBusinessAdminAccess(supabase))) {
    throw new Error("Business administrator authorization required.");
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
