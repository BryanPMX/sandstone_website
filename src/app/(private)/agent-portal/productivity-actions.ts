"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import {
  requireAssignedClient,
  isClientUuid,
} from "@/lib/supabase/agent-clients";

const taskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000),
  priority: z.enum(["low", "normal", "high", "urgent"]),
  dueAt: z.string().max(40),
});

function refreshWorkspace() {
  revalidatePath("/agent-portal");
  revalidatePath("/agent-portal/tasks");
  revalidatePath("/agent-portal/calendar");
  revalidatePath("/agent-portal/notifications");
  revalidatePath("/agent-portal/settings");
}

function parseTask(formData: FormData) {
  const parsed = taskSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    priority: formData.get("priority"),
    dueAt: formData.get("dueAt") ?? "",
  });

  if (!parsed.success) {
    throw new Error("Invalid task information.");
  }

  let dueAt: string | null = null;

  if (parsed.data.dueAt) {
    const date = new Date(parsed.data.dueAt);

    if (
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(
        parsed.data.dueAt
      ) ||
      !Number.isFinite(date.getTime())
    ) {
      throw new Error("Invalid task deadline.");
    }

    dueAt = date.toISOString();
  }

  return {
    title: parsed.data.title,
    description: parsed.data.description || null,
    priority: parsed.data.priority,
    due_at: dueAt,
  };
}

export async function createTask(formData: FormData) {
  const { supabase, user } = await requireAgentSession();

  const clientId = String(formData.get("clientId") ?? "");

  if (clientId) {
    await requireAssignedClient(clientId);
  }

  const { error } = await supabase
    .from("agent_tasks")
    .insert({
      ...parseTask(formData),
      agent_id: user.id,
      client_id: clientId || null,
      status: "pending",
    });

  if (error) {
    throw new Error("Unable to create task.");
  }

  refreshWorkspace();
}

export async function editTask(
  taskId: string,
  expectedUpdatedAt: string,
  formData: FormData
) {
  const { supabase, user } = await requireAgentSession();

  if (!isClientUuid(taskId)) {
    throw new Error("Invalid task.");
  }

  const { data, error } = await supabase
    .from("agent_tasks")
    .update(parseTask(formData))
    .eq("id", taskId)
    .eq("agent_id", user.id)
    .eq("updated_at", expectedUpdatedAt)
    .in("status", ["pending", "in_progress"])
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error("Task changed or is unavailable.");
  }

  refreshWorkspace();
}

export async function changeTaskStatus(
  taskId: string,
  expectedStatus: string,
  nextStatus: string,
  formData: FormData
) {
  const { supabase, user } = await requireAgentSession();

  const transitions: Record<string, string[]> = {
    pending: ["in_progress", "completed", "cancelled"],
    in_progress: ["pending", "completed", "cancelled"],
    completed: ["pending"],
    cancelled: ["pending"],
  };

  if (
    !isClientUuid(taskId) ||
    !transitions[expectedStatus]?.includes(nextStatus)
  ) {
    throw new Error("Invalid task transition.");
  }

  if (
    nextStatus === "cancelled" &&
    formData.get("confirm") !== "on"
  ) {
    throw new Error("Confirm task cancellation.");
  }

  const { data, error } = await supabase
    .from("agent_tasks")
    .update({ status: nextStatus })
    .eq("id", taskId)
    .eq("agent_id", user.id)
    .eq("status", expectedStatus)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error("Task changed or is unavailable.");
  }

  refreshWorkspace();
}

export async function markNotificationRead(id: string) {
  const { supabase, user } = await requireAgentSession();

  if (!isClientUuid(id)) {
    throw new Error("Invalid notification.");
  }

  const { error } = await supabase
    .from("agent_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .eq("agent_id", user.id)
    .is("read_at", null);

  if (error) {
    throw new Error("Unable to update notification.");
  }

  refreshWorkspace();
}

export async function markAllNotificationsRead() {
  const { supabase, user } = await requireAgentSession();

  const { error } = await supabase
    .from("agent_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("agent_id", user.id)
    .is("read_at", null);

  if (error) {
    throw new Error("Unable to update notifications.");
  }

  refreshWorkspace();
}

export async function saveAgentPreferences(formData: FormData) {
  const { supabase, user } = await requireAgentSession();

  const values = {
    message_notifications:
      formData.get("message_notifications") === "on",
    showing_notifications:
      formData.get("showing_notifications") === "on",
    assignment_notifications:
      formData.get("assignment_notifications") === "on",
    task_notifications:
      formData.get("task_notifications") === "on",
  };

  const existing = await supabase
    .from("agent_preferences")
    .select("agent_id")
    .eq("agent_id", user.id)
    .maybeSingle();

  if (existing.error) {
    throw new Error("Unable to load preferences.");
  }

  const result = existing.data
    ? await supabase
        .from("agent_preferences")
        .update(values)
        .eq("agent_id", user.id)
    : await supabase
        .from("agent_preferences")
        .insert(values);

  if (result.error) {
    throw new Error("Unable to save preferences.");
  }

  refreshWorkspace();
}