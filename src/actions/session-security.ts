"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasAccountAccess } from "@/lib/supabase/account-access";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

type SessionState = {
  success: boolean;
  message: string;
} | null;

type Role = "client" | "agent" | "owner";

async function requireSession(role: Role) {
  if (role === "agent") {
    return requireAgentSession();
  }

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

async function revokeSessions(
  role: Role,
  formData: FormData
): Promise<SessionState> {
  const { supabase } = await requireSession(role);

  if (formData.get("confirmation") !== "on") {
    return {
      success: false,
      message: "Confirm that you want to sign out all devices.",
    };
  }

  try {
    const { error } = await supabase.auth.signOut({
      scope: "global",
    });

    if (error) {
      return {
        success: false,
        message: "Unable to revoke all sessions. Please try again.",
      };
    }
  } catch {
    return {
      success: false,
      message: "Session management is temporarily unavailable.",
    };
  }

  redirect("/login");
}

export async function revokeClientSessions(
  _previous: SessionState,
  formData: FormData
): Promise<SessionState> {
  return revokeSessions("client", formData);
}

export async function revokeAgentSessions(
  _previous: SessionState,
  formData: FormData
): Promise<SessionState> {
  return revokeSessions("agent", formData);
}

export async function revokeOwnerSessions(
  _previous: SessionState,
  formData: FormData
): Promise<SessionState> {
  return revokeSessions("owner", formData);
}