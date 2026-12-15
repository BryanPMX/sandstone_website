import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasAccountAccess } from "@/lib/supabase/account-access";
import { hasBusinessAdminAccess } from "@/lib/supabase/business-admin-access";

export const requireOwnerSession = cache(async () => {
  const supabase = await createClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user || user.is_anonymous || !user.email_confirmed_at) {
    redirect("/login");
  }

  if (!(await hasAccountAccess(supabase))) {
    redirect("/login");
  }

  if (!(await hasBusinessAdminAccess(supabase))) {
    redirect("/agent-access");
  }

  return { supabase, user };
});
