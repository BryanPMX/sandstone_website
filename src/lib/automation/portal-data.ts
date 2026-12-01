import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import {
  isAutomationId,
  type AutomationWorkflow,
  type AutomationVersion,
  type WorkflowGraph,
  type WorkflowStep,
  type WorkflowEdge,
  type WorkflowTrigger,
} from "./types";

export async function loadAutomationDashboard() {
  const { supabase } = await requireOwnerSession();

  const [workflows, settings] = await Promise.all([
    supabase
      .from("automation_workflows")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(500),

    supabase
      .from("automation_settings")
      .select("execution_enabled,marketing_enabled,development_mode")
      .eq("id", 1)
      .single(),
  ]);

  if (workflows.error || settings.error) {
    throw new Error("Unable to load automation dashboard.");
  }

  return {
    workflows: (workflows.data ?? []) as AutomationWorkflow[],
    settings: settings.data,
  };
}

export async function loadWorkflow(
  workflowId: string,
  requestedVersion?: string,
) {
  const { supabase } = await requireOwnerSession();

  if (!isAutomationId(workflowId)) {
    return null;
  }

  const [workflowResult, versionResult] = await Promise.all([
    supabase
      .from("automation_workflows")
      .select("*")
      .eq("id", workflowId)
      .maybeSingle(),

    supabase
      .from("automation_workflow_versions")
      .select("*")
      .eq("workflow_id", workflowId)
      .order("version_number", { ascending: false }),
  ]);

  if (workflowResult.error || versionResult.error) {
    throw new Error("Unable to load workflow.");
  }

  if (!workflowResult.data) {
    return null;
  }

  const workflow = workflowResult.data as AutomationWorkflow;
  const versions = (versionResult.data ?? []) as AutomationVersion[];

  const version =
    versions.find((item) => item.id === requestedVersion) ??
    versions.find((item) => item.status === "draft") ??
    versions.find((item) => item.status === "published") ??
    versions[0];

  if (!version) {
    return { workflow, versions, version: null, graph: null };
  }

  const [steps, edges, triggers] = await Promise.all([
    supabase
      .from("automation_steps")
      .select("*")
      .eq("version_id", version.id)
      .order("position_y"),

    supabase
      .from("automation_step_edges")
      .select("*")
      .eq("version_id", version.id),

    supabase
      .from("automation_triggers")
      .select("*")
      .eq("version_id", version.id),
  ]);

  if (steps.error || edges.error || triggers.error) {
    throw new Error("Unable to load workflow graph.");
  }

  const stepRows = steps.data ?? [];

  const keys = new Map<string, string>(
    stepRows.map((step) => [
      String(step.id),
      String(step.step_key),
    ]),
  );

  const graph: WorkflowGraph = {
    steps: stepRows.map((step) => ({
      key: step.step_key,
      name: step.name,
      type: step.step_type,
      configuration: step.configuration ?? {},
      x: step.position_x,
      y: step.position_y,
    })) as WorkflowStep[],

    edges: (edges.data ?? []).map((edge) => ({
      source: keys.get(edge.source_step_id) ?? "",
      target: keys.get(edge.target_step_id) ?? "",
      branch: edge.branch_key,
    })) as WorkflowEdge[],

    triggers: (triggers.data ?? []).map((trigger) => ({
      type: trigger.trigger_type,
      configuration: trigger.configuration ?? {},
      enabled: trigger.enabled,
    })) as WorkflowTrigger[],
  };

  return { workflow, versions, version, graph };
}