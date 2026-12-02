"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getAgentBySlug } from "@/data/agents";

const path = "/owner-portal/settings/invitations";

const invitationSchema = z.object({
  email: z.string().trim().email().max(254),
  accountType: z.enum(["client", "agent"]),
  agentSlug: z.string().max(100),
});

function finish(status: string): never {
  revalidatePath(path);
  revalidatePath("/owner-portal/audit");
  redirect(`${path}?status=${status}`);
}

export async function prepareInvitation(formData: FormData) {
  const { supabase } = await requireOwnerSession();

  const parsed = invitationSchema.safeParse({
    email: formData.get("email"),
    accountType: formData.get("account_type"),
    agentSlug: formData.get("agent_slug") ?? "",
  });

  if (!parsed.success) {
    finish("invalid");
  }

  const { email, accountType, agentSlug } = parsed.data;

  if (accountType === "agent" && !getAgentBySlug(agentSlug)) {
    finish("invalid");
  }

  if (accountType === "client" && agentSlug) {
    finish("invalid");
  }

  const { error } = await supabase.rpc(
    "prepare_account_invitation",
    {
      p_email: email.toLowerCase(),
      p_account_type: accountType,
      p_agent_slug: accountType === "agent" ? agentSlug : null,
    }
  );

  if (error) {
    finish(error.code === "23505" ? "duplicate" : "unavailable");
  }

  finish("prepared");
}

export async function cancelInvitation(formData: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = z.string().uuid().safeParse(
    formData.get("invitation_id")
  );

  if (!id.success || formData.get("confirm") !== "on") {
    finish("invalid");
  }

  const { error } = await supabase.rpc(
    "cancel_account_invitation",
    { p_invitation_id: id.data }
  );

  if (error) {
    finish("unavailable");
  }

  finish("cancelled");
}