export const conditionFields = [
  "contact.status",
  "contact.contact_type",
  "contact.source",
  "contact.assigned_agent",
  "contact.email",
  "contact.phone",
  "event.status",
  "event.previous_status",
  "event.changed_fields",
] as const;

export const conditionOperators = [
  "equals",
  "not_equals",
  "exists",
  "missing",
  "contains",
] as const;

export const changedContactFields = [
  "status",
  "contact_type",
  "assigned_agent_id",
  "source",
  "email",
  "phone",
  "name",
  "company",
  "archived_at",
  "client_user_id",
] as const;

export type ConditionField =
  (typeof conditionFields)[number];

export type ConditionOperator =
  (typeof conditionOperators)[number];

export interface WorkflowCondition {
  field: ConditionField;
  operator: ConditionOperator;
  value?: string;
}

export interface ConditionConfiguration {
  match: "all" | "any";
  conditions: WorkflowCondition[];
}

export const conditionFieldLabels:
  Record<ConditionField, string> = {
    "contact.status": "Contact status",
    "contact.contact_type": "Contact type",
    "contact.source": "Contact source",
    "contact.assigned_agent": "Assigned agent",
    "contact.email": "Email availability",
    "contact.phone": "Phone availability",
    "event.status": "Event status",
    "event.previous_status": "Previous event status",
    "event.changed_fields": "Changed contact field",
  };

export const conditionOperatorLabels:
  Record<ConditionOperator, string> = {
    equals: "Equals",
    not_equals: "Does not equal",
    exists: "Exists",
    missing: "Missing",
    contains: "Contains",
  };

export function getConditionOperators(
  field: ConditionField,
): readonly ConditionOperator[] {
  if (
    field === "contact.assigned_agent" ||
    field === "contact.email" ||
    field === "contact.phone"
  ) {
    return ["exists", "missing"];
  }

  if (field === "event.changed_fields") {
    return ["contains"];
  }

  return ["equals", "not_equals"];
}

function isObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

export function validateConditionConfiguration(
  input: unknown,
): input is ConditionConfiguration {
  if (!isObject(input)) return false;

  if (
    Object.keys(input).some(
      (key) => key !== "match" && key !== "conditions",
    )
  ) {
    return false;
  }

  if (
    input.match !== "all" &&
    input.match !== "any"
  ) {
    return false;
  }

  if (
    !Array.isArray(input.conditions) ||
    input.conditions.length < 1 ||
    input.conditions.length > 20
  ) {
    return false;
  }

  return input.conditions.every((condition: unknown) => {
    if (!isObject(condition)) return false;

    if (
      Object.keys(condition).some(
        (key) =>
          key !== "field" &&
          key !== "operator" &&
          key !== "value",
      )
    ) {
      return false;
    }

    if (
      typeof condition.field !== "string" ||
      !conditionFields.includes(
        condition.field as ConditionField,
      )
    ) {
      return false;
    }

    const field = condition.field as ConditionField;

    if (
      typeof condition.operator !== "string" ||
      !getConditionOperators(field).includes(
        condition.operator as ConditionOperator,
      )
    ) {
      return false;
    }

    if (
      condition.operator === "exists" ||
      condition.operator === "missing"
    ) {
      return !Object.hasOwn(condition, "value");
    }

    if (
      typeof condition.value !== "string" ||
      condition.value.length < 1 ||
      condition.value.length > 150
    ) {
      return false;
    }

    if (field === "event.changed_fields") {
      return changedContactFields.includes(
        condition.value as
          (typeof changedContactFields)[number],
      );
    }

    return true;
  });
}