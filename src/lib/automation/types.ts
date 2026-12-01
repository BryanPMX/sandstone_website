export const workflowCategories = [
  "general",
  "lead_nurture",
  "client_follow_up",
  "transaction",
  "marketing",
  "internal",
] as const;

export const workflowStepTypes = [
  "start",
  "condition",
  "delay",
  "create_task",
  "send_email",
  "send_sms",
  "update_contact",
  "end",
] as const;

export const workflowTriggerTypes = [
  "manual",
  "contact_created",
  "contact_updated",
  "lead_created",
  "lead_status_changed",
  "transaction_status_changed",
  "scheduled",
  "segment_entered",
] as const;

export type WorkflowCategory =
  (typeof workflowCategories)[number];

export type WorkflowStepType =
  (typeof workflowStepTypes)[number];

export type WorkflowTriggerType =
  (typeof workflowTriggerTypes)[number];

export type WorkflowStatus =
  | "draft"
  | "active"
  | "paused"
  | "archived";

export type WorkflowVersionStatus =
  | "draft"
  | "published"
  | "retired";

export type WorkflowConfiguration =
  Record<string, unknown>;

export interface WorkflowStep {
  key: string;
  name: string;
  type: WorkflowStepType;
  configuration: WorkflowConfiguration;
  x: number;
  y: number;
}

export interface WorkflowEdge {
  source: string;
  target: string;
  branch: "next" | "true" | "false";
}

export interface WorkflowTrigger {
  type: WorkflowTriggerType;
  configuration: WorkflowConfiguration;
  enabled: boolean;
}

export interface WorkflowGraph {
  steps: WorkflowStep[];
  edges: WorkflowEdge[];
  triggers: WorkflowTrigger[];
}

export interface AutomationWorkflow {
  id: string;
  name: string;
  description: string | null;
  category: WorkflowCategory;
  status: WorkflowStatus;
  revision: number;
  allow_reenrollment: boolean;
  created_at: string;
  updated_at: string;
}

export interface AutomationVersion {
  id: string;
  workflow_id: string;
  version_number: number;
  status: WorkflowVersionStatus;
  revision: number;
  change_summary: string | null;
  created_at: string;
  published_at: string | null;
}

export function isAutomationId(
  value: unknown,
): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}