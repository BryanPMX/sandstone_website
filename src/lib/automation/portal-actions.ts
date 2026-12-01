"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import {
  isAutomationId,
  workflowCategories,
  type WorkflowCategory,
  type WorkflowGraph,
} from "./types";
import { validateWorkflowGraph } from "./graph-validation";

const base = "/owner-portal/automation";

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

function finish(
  workflowId: string | null,
  notice: string,
  versionId?: string,
): never {
  revalidatePath(base);

  const params = new URLSearchParams({ notice });

  if (versionId && isAutomationId(versionId)) {
    params.set("version", versionId);
  }

  if (workflowId && isAutomationId(workflowId)) {
    revalidatePath(`${base}/${workflowId}`);
    redirect(`${base}/${workflowId}?${params}`);
  }

  redirect(`${base}?${params}`);
}

function metadata(form: FormData) {
  const name = field(form, "name").trim();
  const description = field(form, "description").trim();
  const category = field(form, "category") as WorkflowCategory;

  if (
    !name ||
    name.length > 150 ||
    description.length > 5000 ||
    !workflowCategories.includes(category)
  ) {
    return null;
  }

  return {
    p_name: name,
    p_description: description || null,
    p_category: category,
    p_allow_reenrollment: form.get("allow_reenrollment") === "on",
  };
}

export async function createWorkflow(form: FormData) {
  const { supabase } = await requireOwnerSession();
  const values = metadata(form);

  if (!values) {
    finish(null, "invalid");
  }

  const { data, error } = await supabase.rpc(
    "automation_create_workflow",
    values,
  );

  if (error || !isAutomationId(data)) {
    finish(null, "rejected");
  }

  finish(data, "created");
}

export async function updateWorkflow(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = field(form, "workflow_id");
  const revision = Number(field(form, "revision"));
  const values = metadata(form);

  if (
    !isAutomationId(id) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    !values
  ) {
    finish(id, "invalid");
  }

  const { error } = await supabase.rpc(
    "automation_update_workflow",
    {
      p_workflow_id: id,
      p_expected_revision: revision,
      ...values,
    },
  );

  finish(id, error ? "rejected" : "updated");
}

export async function createDraftVersion(form: FormData) {
  const { supabase } = await requireOwnerSession();
  const id = field(form, "workflow_id");

  if (!isAutomationId(id)) {
    finish(null, "invalid");
  }

  const { data, error } = await supabase.rpc(
    "automation_create_draft_version",
    { p_workflow_id: id },
  );

  if (error || !isAutomationId(data)) {
    finish(id, "rejected");
  }

  finish(id, "draft_created", data);
}

export async function saveWorkflowGraph(input: {
  workflowId: string;
  versionId: string;
  revision: number;
  graph: WorkflowGraph;
  changeSummary: string;
}): Promise<{
  success: boolean;
  message: string;
  revision?: number;
}> {
  const { supabase } = await requireOwnerSession();

  if (
    !input ||
    !isAutomationId(input.workflowId) ||
    !isAutomationId(input.versionId) ||
    !Number.isSafeInteger(input.revision) ||
    input.revision < 1 ||
    typeof input.changeSummary !== "string" ||
    input.changeSummary.length > 2000
  ) {
    return { success: false, message: "Invalid graph request." };
  }

  try {
    if (
      !input.graph ||
      !Array.isArray(input.graph.steps) ||
      !Array.isArray(input.graph.edges) ||
      !Array.isArray(input.graph.triggers) ||
      JSON.stringify(input.graph).length > 650000
    ) {
      return { success: false, message: "Invalid graph payload." };
    }

    const errors = validateWorkflowGraph(input.graph);

    if (errors.length) {
      return { success: false, message: errors[0] };
    }
  } catch {
    return { success: false, message: "Invalid graph structure." };
  }

  const { data: version, error: versionError } = await supabase
    .from("automation_workflow_versions")
    .select("id")
    .eq("id", input.versionId)
    .eq("workflow_id", input.workflowId)
    .maybeSingle();

  if (versionError || !version) {
    return { success: false, message: "Version unavailable." };
  }

  const { data, error } = await supabase.rpc(
    "automation_save_graph",
    {
      p_version_id: input.versionId,
      p_expected_revision: input.revision,
      p_steps: input.graph.steps,
      p_edges: input.graph.edges,
      p_triggers: input.graph.triggers,
      p_change_summary: input.changeSummary,
    },
  );

  if (error || typeof data !== "number") {
    return {
      success: false,
      message: "Save rejected. Check configuration or reload the latest revision.",
    };
  }

  revalidatePath(`${base}/${input.workflowId}`);

  return {
    success: true,
    message: "Workflow draft saved.",
    revision: data,
  };
}

export async function publishWorkflowVersion(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = field(form, "workflow_id");
  const versionId = field(form, "version_id");
  const revision = Number(field(form, "revision"));

  if (
    !isAutomationId(id) ||
    !isAutomationId(versionId) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    field(form, "confirmation") !== "PUBLISH"
  ) {
    finish(id, "invalid", versionId);
  }

  const { data: version, error: versionError } = await supabase
    .from("automation_workflow_versions")
    .select("id")
    .eq("id", versionId)
    .eq("workflow_id", id)
    .maybeSingle();

  if (versionError || !version) {
    finish(id, "rejected", versionId);
  }

  const { error } = await supabase.rpc(
    "automation_publish_version",
    {
      p_version_id: versionId,
      p_expected_revision: revision,
    },
  );

  finish(id, error ? "publish_rejected" : "published", versionId);
}

export async function pauseWorkflow(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = field(form, "workflow_id");
  const revision = Number(field(form, "revision"));

  if (
    !isAutomationId(id) ||
    !Number.isSafeInteger(revision) ||
    revision < 1
  ) {
    finish(id, "invalid");
  }

  const { error } = await supabase.rpc(
    "automation_pause_workflow",
    {
      p_workflow_id: id,
      p_expected_revision: revision,
    },
  );

  finish(id, error ? "rejected" : "paused");
}

export async function archiveWorkflow(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = field(form, "workflow_id");
  const revision = Number(field(form, "revision"));
  const reason = field(form, "reason").trim();

  if (
    !isAutomationId(id) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    reason.length < 3 ||
    reason.length > 500 ||
    field(form, "confirmation") !== "ARCHIVE"
  ) {
    finish(id, "invalid");
  }

  const { error } = await supabase.rpc(
    "automation_archive_workflow",
    {
      p_workflow_id: id,
      p_expected_revision: revision,
      p_reason: reason,
    },
  );

  finish(id, error ? "rejected" : "archived");
}