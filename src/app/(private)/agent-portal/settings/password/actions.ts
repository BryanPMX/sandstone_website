"use server";

import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { requireAgentSession } from "@/lib/supabase/agent-session";

const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  password: z.string()
    .min(12)
    .max(128)
    .regex(/[A-Z]/)
    .regex(/[a-z]/)
    .regex(/[0-9]/),
  confirmation: z.string().max(128),
}).refine(
  (data) =>
    data.password === data.confirmation &&
    data.password !== data.currentPassword
);

function fail(status: string): never {
  redirect(
    `/agent-portal/settings/password?status=${encodeURIComponent(status)}`
  );
}

export async function changeOwnPassword(formData: FormData) {
  const { supabase, user } =
    await requireAgentSession();

  const parsed = passwordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    password: formData.get("password"),
    confirmation: formData.get("confirmation"),
  });

  if (!parsed.success) {
    fail("invalid-password");
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY;

  if (!url || !publishable || !secret || !user.email) {
    throw new Error("Password service unavailable.");
  }

  const verification = createClient(url, publishable, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const admin = createClient(url, secret, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const initial = await admin.from("agent_accounts")
    .select("password_reset_version, active, removed_at, must_change_password")
    .eq("user_id", user.id).maybeSingle();
  if (initial.error || !initial.data || !initial.data.active || initial.data.removed_at || initial.data.must_change_password) fail("account-changed");
  const account = initial.data;
  const verified = await verification.auth.signInWithPassword({
    email: user.email,
    password: parsed.data.currentPassword,
  });

  if (
    verified.error ||
    verified.data.user?.id !== user.id ||
    !verified.data.session
  ) {
    fail("incorrect-password");
  }

  const latest = await admin
    .from("agent_accounts")
    .select("user_id, active, removed_at, must_change_password, password_reset_version")
    .eq("user_id", user.id)
    .maybeSingle();

  if (
    latest.error ||
    !latest.data ||
    !latest.data.active ||
    latest.data.removed_at ||
    latest.data.must_change_password ||
    latest.data.password_reset_version !== account.password_reset_version
  ) {
    await verification.auth.signOut({ scope: "local" });
    fail("account-changed");
  }

  const freshAuthorization = await supabase.rpc(
    "account_access_authorized"
  );

  if (
    freshAuthorization.error ||
    freshAuthorization.data !== true
  ) {
    await verification.auth.signOut({ scope: "local" });
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login");
  }

  const changed = await verification.auth.updateUser({
    password: parsed.data.password,
  });

  if (changed.error) {
    await verification.auth.signOut({ scope: "local" });
    fail("update-failed");
  }

  const revoked = await verification.auth.signOut({
    scope: "global",
  });

  if (revoked.error) {
    fail("session-revocation-failed");
  }

  const unlocked = await admin
    .from("agent_accounts")
    .update({
      must_change_password: false,
      password_reset_version: account.password_reset_version + 1,
    })
    .eq("user_id", user.id)
    .eq("active", true)
    .eq("must_change_password", false)
    .eq("password_reset_version", account.password_reset_version)
    .is("removed_at", null)
    .select("user_id")
    .maybeSingle();

  if (unlocked.error || !unlocked.data) {
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login");
  }

  await supabase.auth.signOut({ scope: "local" });

  redirect("/login");
}