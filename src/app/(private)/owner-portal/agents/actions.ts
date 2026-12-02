"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAgentBySlug } from "@/data/agents";
import { requireOwnerAdmin } from "@/lib/supabase/owner-admin";

type AdminContext = Awaited<ReturnType<typeof requireOwnerAdmin>>;

const passwordSchema = z.string()
  .min(12)
  .max(128)
  .regex(/[A-Z]/)
  .regex(/[a-z]/)
  .regex(/[0-9]/);

const creationSchema = z.object({
  slug: z.string().min(1).max(100),
  email: z.string().trim().email().max(254),
  password: passwordSchema,
  confirmation: z.string(),
}).refine(
  (data) => data.password === data.confirmation
);

async function audit(
  context: AdminContext,
  action: string,
  targetUserId: string | null,
  slug: string
) {
  const { error } = await context.admin
    .from("owner_audit_log")
    .insert({
      actor_id: context.ownerId,
      target_user_id: targetUserId,
      action,
      details: { agent_slug: slug },
    });

  if (error) {
    throw new Error("Unable to record administrative audit event.");
  }
}

function finish(message: string): never {
  revalidatePath("/owner-portal");
  revalidatePath("/owner-portal/agents");
  revalidatePath("/owner-portal/audit");
  redirect(
    `/owner-portal/agents?status=${encodeURIComponent(message)}`
  );
}

async function getManagedAccount(
  context: AdminContext,
  slug: string
) {
  if (!getAgentBySlug(slug)) {
    throw new Error("Invalid agent profile.");
  }

  const { data, error } = await context.admin
    .from("agent_accounts")
    .select(
      "agent_slug, user_id, active, removed_at, must_change_password, password_reset_version"
    )
    .eq("agent_slug", slug)
    .maybeSingle();

  if (error || !data || data.user_id === context.ownerId) {
    throw new Error("Agent account unavailable.");
  }

  const role = await context.admin
    .from("user_roles")
    .select("role")
    .eq("user_id", data.user_id)
    .maybeSingle();

  if (role.error || role.data?.role !== "agent") {
    throw new Error("Target is not an employee account.");
  }

  return data;
}

export async function createAgentAccount(formData: FormData) {
  const context = await requireOwnerAdmin();

  const parsed = creationSchema.safeParse({
    slug: formData.get("slug"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmation: formData.get("confirmation"),
  });

  if (!parsed.success) {
    finish("invalid-input");
  }

  const { slug, email, password } = parsed.data;
  const agent = getAgentBySlug(slug);

  if (!agent) {
    finish("invalid-agent");
  }

  const existing = await context.admin
    .from("agent_accounts")
    .select("user_id")
    .eq("agent_slug", slug)
    .maybeSingle();

  if (existing.error) {
    throw new Error("Unable to check existing account.");
  }

  if (existing.data) {
    finish("account-exists");
  }

  const [firstName, ...lastNames] = agent.name.split(" ");

  await audit(context, "agent_creation_requested", null, slug);

  const { data, error } = await context.admin.auth.admin.createUser({
    email: email.toLowerCase(),
    password,
    email_confirm: true,
    app_metadata: {
      sandstone_employee_slug: slug,
    },
    user_metadata: {
      first_name: firstName,
      last_name: lastNames.join(" "),
    },
  });

  if (error || !data.user) {
    await audit(context, "agent_creation_failed", null, slug);
    finish("creation-failed");
  }

  const account = await getManagedAccount(context, slug);

  if (
    account.user_id !== data.user.id ||
    account.active ||
    !account.must_change_password
  ) {
    throw new Error("Employee provisioning verification failed.");
  }

  await audit(
    context,
    "agent_account_created",
    account.user_id,
    slug
  );

  finish("created");
}

export async function suspendAgentAccount(
  slug: string,
  formData: FormData
) {
  const context = await requireOwnerAdmin();
  const account = await getManagedAccount(context, slug);

  if (formData.get("confirm") !== "on") {
    finish("suspension-confirmation-required");
  }

  if (account.removed_at) {
    finish("removed");
  }

  await audit(
    context,
    "agent_suspension_requested",
    account.user_id,
    slug
  );

  const result = await context.admin
    .from("agent_accounts")
    .update({ active: false })
    .eq("agent_slug", slug)
    .eq("user_id", account.user_id)
    .is("removed_at", null)
    .select("user_id")
    .single();

  if (result.error) {
    throw new Error("Unable to suspend employee access.");
  }

  const ban = await context.admin.auth.admin.updateUserById(
    account.user_id,
    { ban_duration: "876000h" }
  );

  if (ban.error) {
    throw new Error("Portal access disabled; Auth suspension needs attention.");
  }

  await audit(context, "agent_suspended", account.user_id, slug);

  finish("suspended");
}

export async function reactivateAgentAccount(slug: string) {
  const context = await requireOwnerAdmin();
  const account = await getManagedAccount(context, slug);

  if (account.removed_at) {
    finish("removed");
  }

  await audit(
    context,
    "agent_reactivation_requested",
    account.user_id,
    slug
  );

  const unban = await context.admin.auth.admin.updateUserById(
    account.user_id,
    { ban_duration: "none" }
  );

  if (unban.error) {
    throw new Error("Unable to restore employee sign-in.");
  }

  const result = await context.admin
    .from("agent_accounts")
    .update({
      active: true,
      must_change_password: true,
      password_reset_version: account.password_reset_version + 1,
    })
    .eq("agent_slug", slug)
    .eq("user_id", account.user_id)
    .eq("password_reset_version", account.password_reset_version)
    .is("removed_at", null)
    .select("user_id")
    .single();

  if (result.error) {
    throw new Error("Unable to reactivate employee account.");
  }

  await audit(context, "agent_reactivated", account.user_id, slug);

  finish("reactivated");
}

export async function resetAgentPassword(
  slug: string,
  formData: FormData
) {
  const context = await requireOwnerAdmin();
  const account = await getManagedAccount(context, slug);

  if (account.removed_at) {
    finish("removed");
  }

  const password = passwordSchema.safeParse(
    formData.get("password")
  );

  if (
    !password.success ||
    password.data !== formData.get("confirmation")
  ) {
    finish("invalid-input");
  }

  await audit(
    context,
    "agent_password_reset_requested",
    account.user_id,
    slug
  );

  const lock = await context.admin
    .from("agent_accounts")
    .update({
      active: false,
      must_change_password: true,
      password_reset_version: account.password_reset_version + 1,
    })
    .eq("agent_slug", slug)
    .eq("user_id", account.user_id)
    .eq("password_reset_version", account.password_reset_version)
    .is("removed_at", null)
    .select("user_id")
    .single();

  if (lock.error) {
    throw new Error("Unable to lock employee account.");
  }

  const reset = await context.admin.auth.admin.updateUserById(
    account.user_id,
    { password: password.data }
  );

  if (reset.error) {
    throw new Error("Password reset failed. Employee access remains locked.");
  }

  await audit(
    context,
    "agent_password_reset",
    account.user_id,
    slug
  );

  finish("password-reset");
}

export async function removeAgentAccount(
  slug: string,
  formData: FormData
) {
  const context = await requireOwnerAdmin();
  const account = await getManagedAccount(context, slug);

  if (formData.get("confirm") !== "on") {
    finish("confirmation-required");
  }

  if (account.removed_at) {
    finish("removed");
  }

  await audit(
    context,
    "agent_removal_requested",
    account.user_id,
    slug
  );

  const result = await context.admin
    .from("agent_accounts")
    .update({
      active: false,
      must_change_password: true,
      removed_at: new Date().toISOString(),
      password_reset_version: account.password_reset_version + 1,
    })
    .eq("agent_slug", slug)
    .eq("user_id", account.user_id)
    .eq("password_reset_version", account.password_reset_version)
    .is("removed_at", null)
    .select("user_id")
    .single();

  if (result.error) {
    throw new Error("Unable to remove employee access.");
  }

  const ban = await context.admin.auth.admin.updateUserById(
    account.user_id,
    { ban_duration: "876000h" }
  );

  if (ban.error) {
    throw new Error("Portal access removed; Auth suspension needs attention.");
  }

  await audit(context, "agent_account_removed", account.user_id, slug);

  finish("removed");
}