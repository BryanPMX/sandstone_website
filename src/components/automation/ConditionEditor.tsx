"use client";

import {
  conditionFields,
  conditionFieldLabels,
  conditionOperatorLabels,
  changedContactFields,
  getConditionOperators,
  validateConditionConfiguration,
  type ConditionField,
  type ConditionOperator,
  type WorkflowCondition,
  type ConditionConfiguration,
} from "@/lib/automation/conditions";

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";

const buttonClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-50";

function newCondition(
  field: ConditionField = "contact.status",
): WorkflowCondition {
  const operator = getConditionOperators(field)[0];

  if (operator === "exists" || operator === "missing") {
    return { field, operator };
  }

  return {
    field,
    operator,
    value: field === "event.changed_fields" ? "status" : "",
  };
}

function readConfiguration(
  value: Record<string, unknown>,
): ConditionConfiguration | null {
  if (
    (value.match !== "all" && value.match !== "any") ||
    !Array.isArray(value.conditions) ||
    value.conditions.length > 20
  ) {
    return null;
  }

  for (const condition of value.conditions) {
    if (
      !condition ||
      typeof condition !== "object" ||
      !conditionFields.includes(condition.field) ||
      !getConditionOperators(condition.field).includes(
        condition.operator,
      )
    ) {
      return null;
    }
  }

  return {
    match: value.match,
    conditions: value.conditions as WorkflowCondition[],
  };
}

export function ConditionEditor({
  value,
  onChange,
  contactOnly = false,
}: {
  value: Record<string, unknown>;
  onChange: (value: Record<string, unknown>) => void;
  contactOnly?: boolean;
}) {
  const configuration = readConfiguration(value);

  const empty = Object.keys(value).length === 0;

  function save(next: ConditionConfiguration) {
    onChange({
      match: next.match,
      conditions: next.conditions,
    });
  }

  function updateCondition(
    index: number,
    condition: WorkflowCondition,
  ) {
    if (!configuration) return;

    save({
      ...configuration,
      conditions: configuration.conditions.map(
        (item, itemIndex) =>
          itemIndex === index ? condition : item,
      ),
    });
  }

  if (!configuration) {
    return (
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <p className="text-sm font-semibold text-slate-800">
          Workflow conditions
        </p>

        <p className="text-xs text-slate-600">
          {empty
            ? "No conditions configured."
            : "This configuration uses an unsupported format."}
        </p>

        <button
          type="button"
          className={buttonClass}
          onClick={() => {
            if (
              !empty &&
              !window.confirm(
                "Replace the existing configuration with conditions?",
              )
            ) {
              return;
            }

            save({
              match: "all",
              conditions: [newCondition()],
            });
          }}
        >
          Add conditions
        </button>
      </div>
    );
  }

  const valid = validateConditionConfiguration(value);

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div>
        <p className="text-sm font-semibold text-slate-800">
          Workflow conditions
        </p>

        <p className="mt-1 text-xs text-slate-600">
          Choose the rules that must match before continuing.
        </p>
      </div>

      <label className="block space-y-1 text-sm">
        <span className="font-medium">Matching logic</span>

        <select
          className={inputClass}
          value={configuration.match}
          onChange={(event) =>
            save({
              ...configuration,
              match:
                event.target.value === "any"
                  ? "any"
                  : "all",
            })
          }
        >
          <option value="all">ALL conditions (AND)</option>
          <option value="any">ANY condition (OR)</option>
        </select>
      </label>

      {configuration.conditions.map((condition, index) => {
        const operators = getConditionOperators(
          condition.field,
        );

        const requiresValue =
          condition.operator !== "exists" &&
          condition.operator !== "missing";

        return (
          <div
            key={index}
            className="space-y-3 rounded-lg border border-slate-200 bg-white p-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Condition {index + 1}
              </span>

              <button
                type="button"
                className="text-xs font-medium text-red-700"
                onClick={() =>
                  save({
                    ...configuration,
                    conditions:
                      configuration.conditions.filter(
                        (_, itemIndex) =>
                          itemIndex !== index,
                      ),
                  })
                }
              >
                Remove
              </button>
            </div>

            <label className="block space-y-1 text-sm">
              <span>Field</span>

              <select
                className={inputClass}
                value={condition.field}
                onChange={(event) =>
                  updateCondition(
                    index,
                    newCondition(
                      event.target.value as ConditionField,
                    ),
                  )
                }
              >
                {conditionFields.filter((field) => !contactOnly || field.startsWith("contact.")).map((field) => (
                  <option key={field} value={field}>
                    {conditionFieldLabels[field]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-sm">
              <span>Operator</span>

              <select
                className={inputClass}
                value={condition.operator}
                onChange={(event) => {
                  const operator =
                    event.target.value as ConditionOperator;

                  if (
                    operator === "exists" ||
                    operator === "missing"
                  ) {
                    updateCondition(index, {
                      field: condition.field,
                      operator,
                    });

                    return;
                  }

                  updateCondition(index, {
                    field: condition.field,
                    operator,
                    value: condition.value ?? "",
                  });
                }}
              >
                {operators.map((operator) => (
                  <option key={operator} value={operator}>
                    {conditionOperatorLabels[operator]}
                  </option>
                ))}
              </select>
            </label>

            {requiresValue && (
              <label className="block space-y-1 text-sm">
                <span>Value</span>

                {condition.field === "event.changed_fields" ? (
                  <select
                    className={inputClass}
                    value={condition.value ?? ""}
                    onChange={(event) =>
                      updateCondition(index, {
                        ...condition,
                        value: event.target.value,
                      })
                    }
                  >
                    {changedContactFields.map((field) => (
                      <option key={field} value={field}>
                        {field.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    className={inputClass}
                    maxLength={150}
                    value={condition.value ?? ""}
                    placeholder="Exact matching value"
                    onChange={(event) =>
                      updateCondition(index, {
                        ...condition,
                        value: event.target.value,
                      })
                    }
                  />
                )}
              </label>
            )}
          </div>
        );
      })}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClass}
          disabled={configuration.conditions.length >= 20}
          onClick={() =>
            save({
              ...configuration,
              conditions: [
                ...configuration.conditions,
                newCondition(),
              ],
            })
          }
        >
          + Add condition
        </button>

        <button
          type="button"
          className={buttonClass}
          onClick={() => {
            if (
              window.confirm(
                "Remove all configured conditions?",
              )
            ) {
              onChange({});
            }
          }}
        >
          Clear conditions
        </button>
      </div>

      <p
        role="status"
        className={`text-xs ${
          valid ? "text-emerald-700" : "text-amber-700"
        }`}
      >
        {valid
          ? "Condition configuration is valid."
          : "Complete every condition before publishing."}
      </p>

      <p className="text-xs text-slate-500">
        Email and phone rules check availability only.
        Financial information is not available to conditions.
      </p>
    </div>
  );
}