"use server";

import { z } from "zod";
import { createClient as createVerificationClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { hasAccountAccess } from "@/lib/supabase/account-access";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { redirect } from "next/navigation";

type AccountRole = "client" | "owner";

type PasswordState = {
  success: boolean;
  message: string;
} | null;

const schema = z.object({
  currentPassword: z.string().min(1).max(128),
  password: z.string()
    .min(12)
    .max(128)
    .regex(/[A-Z]/)
    .regex(/[a-z]/)
    .regex(/[0-9]/),
  confirmation: z.string().max(128),
}).refine(
  (value) =>
    value.password === value.confirmation &&
    value.password !== value.currentPassword
);

function failure(message: string): PasswordState {
  return { success: false, message };
}

async function requireAccount(role: AccountRole) {
  if (role === "owner") {
    return requireOwnerSession();
  }

  const supabase = await createClient();

  const { data: { user }, error } =
    await supabase.auth.getUser();

  if (
    error ||
    !user ||
    user.is_anonymous ||
    !user.email_confirmed_at
  ) {
    redirect("/login");
  }

  if (!(await hasAccountAccess(supabase))) {
    redirect("/login");
  }

  const result = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (result.error || result.data?.role !== "client") {
    redirect("/agent-access");
  }

  return { supabase, user };
}

async function changePassword(
  role: AccountRole,
  formData: FormData
): Promise<PasswordState> {
  const { supabase, user } = await requireAccount(role);

  const parsed = schema.safeParse({
    currentPassword: formData.get("currentPassword"),
    password: formData.get("password"),
    confirmation: formData.get("confirmation"),
  });

  if (!parsed.success) {
    return failure(
      "Choose a different password with at least 12 characters, uppercase and lowercase letters, and a number. Both new passwords must match."
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key || !user.email) {
    return failure("Password management is unavailable.");
  }

  const verification = createVerificationClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const verified = await verification.auth.signInWithPassword({
    email: user.email,
    password: parsed.data.currentPassword,
  });

  if (
    verified.error ||
    verified.data.user?.id !== user.id ||
    !verified.data.session
  ) {
    await verification.auth.signOut({ scope: "local" });
    return failure("Unable to verify your current password.");
  }

  try {
    const latest = await requireAccount(role);

    if (latest.user.id !== user.id) {
      return failure("Your account session has changed.");
    }

    const changed = await verification.auth.updateUser({
      password: parsed.data.password,
    });

    if (changed.error) {
      return failure("Unable to change your password.");
    }

    const revoked = await verification.auth.signOut({
      scope: "global",
    });

    if (revoked.error) {
      await supabase.auth.signOut({ scope: "local" });

      return {
        success: true,
        message:
          "Your password was changed, but signing out all sessions could not be confirmed. Sign in again and contact support if necessary.",
      };
    }

    const local = await supabase.auth.signOut({
      scope: "local",
    });

    if (local.error) {
      return {
        success: true,
        message:
          "Your password was changed. Please sign out and sign in again.",
      };
    }
  } finally {
    await verification.auth.signOut({ scope: "local" });
  }

  redirect("/login");
}

export async function changeClientPassword(
  _previous: PasswordState,
  formData: FormData
): Promise<PasswordState> {
  return changePassword("client", formData);
}

export async function changeOwnerPassword(
  _previous: PasswordState,
  formData: FormData
): Promise<PasswordState> {
  return changePassword("owner", formData);
}