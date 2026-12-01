"use server";

import { redirect } from "next/navigation";
import { logoutAccount } from "@/lib/supabase/auth";

export async function agentLogout() {
  const { error } = await logoutAccount();

  if (error) {
    throw new Error("Unable to sign out.");
  }

  redirect("/login");
}