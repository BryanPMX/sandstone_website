import {
  workflowStepTypes,
  workflowTriggerTypes,
  type WorkflowGraph,
} from "./types";

export function validateWorkflowGraph(
  graph: WorkflowGraph,
): string[] {
  const errors: string[] = [];

  if (graph.steps.length < 2 || graph.steps.length > 100) {
    errors.push("A workflow requires 2 to 100 steps.");
  }

  if (graph.edges.length > 200) {
    errors.push("A workflow cannot exceed 200 connections.");
  }

  if (
    graph.triggers.length < 1 ||
    graph.triggers.length > 10 ||
    !graph.triggers.some((trigger) => trigger.enabled)
  ) {
    errors.push("Configure at least one enabled trigger.");
  }

  for (const trigger of graph.triggers) {
    if (!workflowTriggerTypes.includes(trigger.type)) {
      errors.push("Unsupported trigger type.");
    }
  }

  const steps = new Map(
    graph.steps.map((step) => [step.key, step]),
  );

  if (steps.size !== graph.steps.length) {
    errors.push("Step identifiers must be unique.");
  }

  const starts = graph.steps.filter(
    (step) => step.type === "start",
  );

  if (starts.length !== 1) {
    errors.push("Exactly one start step is required.");
  }

  if (!graph.steps.some((step) => step.type === "end")) {
    errors.push("At least one end step is required.");
  }

  for (const step of graph.steps) {
    if (
      !/^[a-zA-Z0-9_-]{1,80}$/.test(step.key) ||
      !step.name.trim() ||
      step.name.trim().length > 150 ||
      !workflowStepTypes.includes(step.type)
    ) {
      errors.push("A step contains invalid information.");
    }

    const outgoing = graph.edges
      .filter((edge) => edge.source === step.key)
      .map((edge) => edge.branch)
      .sort();

    const expected =
      step.type === "end"
        ? []
        : step.type === "condition"
          ? ["false", "true"]
          : ["next"];

    if (
      outgoing.length !== expected.length ||
      outgoing.some(
        (branch, index) => branch !== expected[index],
      )
    ) {
      errors.push(
        `Invalid outgoing connections: ${step.name}.`,
      );
    }
  }

  for (const edge of graph.edges) {
    if (
      !steps.has(edge.source) ||
      !steps.has(edge.target)
    ) {
      errors.push("A connection references a missing step.");
    }

    if (
      starts.length === 1 &&
      edge.target === starts[0].key
    ) {
      errors.push("The start step cannot have incoming connections.");
    }
  }

  const visited = new Set<string>();
  const visiting = new Set<string>();

  function visit(key: string): void {
    if (visiting.has(key)) {
      errors.push("Workflow cycles are not permitted.");
      return;
    }

    if (visited.has(key) || !steps.has(key)) {
      return;
    }

    visiting.add(key);

    for (const edge of graph.edges) {
      if (edge.source === key) {
        visit(edge.target);
      }
    }

    visiting.delete(key);
    visited.add(key);
  }

  if (starts.length === 1) {
    visit(starts[0].key);

    if (visited.size !== steps.size) {
      errors.push("Every step must be reachable from the start.");
    }
  }

  return [...new Set(errors)];
}