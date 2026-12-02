import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasAccountAccess } from "@/lib/supabase/account-access";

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

  const [roleResult, ownerResult] = await Promise.all([
    supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle(),

    supabase
      .from("owner_administrators")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  if (roleResult.error || ownerResult.error) {
    throw new Error("Unable to verify owner authorization.");
  }

  if (
    roleResult.data?.role !== "admin" ||
    ownerResult.data?.user_id !== user.id
  ) {
    redirect("/agent-access");
  }

  return { supabase, user };
});