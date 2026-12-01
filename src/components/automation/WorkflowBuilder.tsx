"use client";

import { useState, useTransition } from "react";
import { ConditionEditor } from "./ConditionEditor";
import {
  Plus,
  Trash2,
  Save,
  GitBranch,
  Workflow,
} from "lucide-react";
import {
  workflowStepTypes,
  workflowTriggerTypes,
  type WorkflowGraph,
  type WorkflowStep,
  type WorkflowStepType,
  type WorkflowTriggerType,
  type WorkflowEdge,
} from "@/lib/automation/types";
import { validateWorkflowGraph } from "@/lib/automation/graph-validation";
import {
  saveWorkflowGraph,
  publishWorkflowVersion,
} from "@/lib/automation/portal-actions";

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";

const secondaryButton =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-50";

function RawConfigurationEditor({
  value,
  onChange,
}: {
  value: Record<string, unknown>;
  onChange: (value: Record<string, unknown>) => void;
}) {
  const [text, setText] = useState(JSON.stringify(value, null, 2));
  const [error, setError] = useState("");

  return (
    <div className="space-y-2">
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={5}
        className={`${inputClass} font-mono`}
        spellCheck={false}
        aria-label="Configuration JSON"
      />

      <button
        type="button"
        className={secondaryButton}
        onClick={() => {
          try {
            const parsed: unknown = JSON.parse(text);

            if (
              !parsed ||
              typeof parsed !== "object" ||
              Array.isArray(parsed)
            ) {
              throw new Error("Object required");
            }

            onChange(parsed as Record<string, unknown>);
            setError("");
          } catch {
            setError("Configuration must be a valid JSON object.");
          }
        }}
      >
        Apply configuration
      </button>

      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

function ConfigurationEditor({
  value,
  onChange,
}: {
  value: Record<string, unknown>;
  onChange: (value: Record<string, unknown>) => void;
}) {
  return (
    <div className="space-y-3">
      <ConditionEditor
        value={value}
        onChange={onChange}
      />

      <details className="rounded-lg border border-slate-200 p-3">
        <summary className="cursor-pointer text-xs font-medium text-slate-600">
          Advanced JSON configuration
        </summary>

        <div className="mt-3">
          <RawConfigurationEditor
            key={JSON.stringify(value)}
            value={value}
            onChange={onChange}
          />
        </div>
      </details>
    </div>
  );
}
export function WorkflowBuilder({
  workflowId,
  versionId,
  initialRevision,
  initialGraph,
  editable,
}: {
  workflowId: string;
  versionId: string;
  initialRevision: number;
  initialGraph: WorkflowGraph;
  editable: boolean;
}) {
  const [graph, setGraph] = useState(initialGraph);
  const [revision, setRevision] = useState(initialRevision);
  const [selected, setSelected] = useState(
    initialGraph.steps[0]?.key ?? "",
  );
  const [newType, setNewType] = useState<WorkflowStepType>("delay");
  const [summary, setSummary] = useState("");
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const [success, setSuccess] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [pending, startTransition] = useTransition();

  const errors = validateWorkflowGraph(graph);
  const current = graph.steps.find((step) => step.key === selected);
  const locked = !editable || pending;

  function change(next: WorkflowGraph) {
    setGraph(next);
    setDirty(true);
    setNotice("");
  }

  function updateStep(patch: Partial<WorkflowStep>) {
    change({
      ...graph,
      steps: graph.steps.map((step) =>
        step.key === selected ? { ...step, ...patch } : step,
      ),
    });
  }

  function addStep() {
    if (graph.steps.length >= 100) return;

    const key = `step_${crypto.randomUUID().replaceAll("-", "")}`;

    const step: WorkflowStep = {
      key,
      name: newType.replaceAll("_", " "),
      type: newType,
      configuration: {},
      x: 0,
      y: graph.steps.length * 160,
    };

    change({
      ...graph,
      steps: [...graph.steps, step],
    });

    setSelected(key);
  }

  function removeStep() {
    if (!current || current.type === "start") return;

    change({
      ...graph,
      steps: graph.steps.filter((step) => step.key !== selected),
      edges: graph.edges.filter(
        (edge) => edge.source !== selected && edge.target !== selected,
      ),
    });

    setSelected(graph.steps.find((step) => step.type === "start")?.key ?? "");
  }

  function setConnection(
    branch: WorkflowEdge["branch"],
    target: string,
  ) {
    const edges = graph.edges.filter(
      (edge) => !(edge.source === selected && edge.branch === branch),
    );

    if (target) {
      edges.push({ source: selected, target, branch });
    }

    change({ ...graph, edges });
  }

  function save() {
    if (locked || errors.length) return;

    startTransition(async () => {
      try {
        const result = await saveWorkflowGraph({
          workflowId,
          versionId,
          revision,
          graph,
          changeSummary: summary,
        });

        setNotice(result.message);
        setSuccess(result.success);

        if (result.success && result.revision) {
          setRevision(result.revision);
          setDirty(false);
        }
      } catch {
        setSuccess(false);
        setNotice("Unable to save workflow. Your edits are still present.");
      }
    });
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold text-[#253471]">
            <Workflow size={22} />
            Workflow builder
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Revision {revision} · {graph.steps.length} steps
            {dirty ? " · Unsaved changes" : ""}
          </p>
        </div>

        {editable && (
          <button
            type="button"
            onClick={save}
            disabled={pending || errors.length > 0 || !dirty}
            className="flex items-center gap-2 rounded-lg bg-[#253471] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
          >
            <Save size={16} />
            {pending ? "Saving..." : "Save draft"}
          </button>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className={`rounded-lg border p-3 text-sm ${
            success
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {notice}
        </div>
      )}

      {!editable && (
        <div className="rounded-lg bg-slate-100 p-3 text-sm text-slate-600">
          This workflow version is read-only.
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="font-semibold text-[#253471]">Triggers</h3>

        <fieldset disabled={locked} className="mt-4 space-y-3">
          {graph.triggers.map((trigger, index) => (
            <div key={index} className="space-y-3 rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={trigger.type}
                  className={inputClass}
                  aria-label="Trigger type"
                  onChange={(event) =>
                    change({
                      ...graph,
                      triggers: graph.triggers.map((item, i) =>
                        i === index
                          ? {
                              ...item,
                              type: event.target.value as WorkflowTriggerType,
                              configuration: {},
                            }
                          : item,
                      ),
                    })
                  }
                >
                  {workflowTriggerTypes.map((type) => (
                    <option key={type} value={type}>
                      {type.replaceAll("_", " ")}
                    </option>
                  ))}
                </select>

                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={trigger.enabled}
                    onChange={(event) =>
                      change({
                        ...graph,
                        triggers: graph.triggers.map((item, i) =>
                          i === index
                            ? { ...item, enabled: event.target.checked }
                            : item,
                        ),
                      })
                    }
                  />
                  Enabled
                </label>

                {editable && (
                  <button
                    type="button"
                    className="text-sm text-red-700"
                    onClick={() =>
                      change({
                        ...graph,
                        triggers: graph.triggers.filter((_, i) => i !== index),
                      })
                    }
                  >
                    Remove
                  </button>
                )}
              </div>

              <details>
                <summary className="cursor-pointer text-sm text-slate-600">
                  Trigger configuration
                </summary>

                <div className="mt-3">
                  <ConfigurationEditor
                    key={`${index}-${trigger.type}`}
                    value={trigger.configuration}
                    onChange={(configuration) =>
                      change({
                        ...graph,
                        triggers: graph.triggers.map((item, i) =>
                          i === index ? { ...item, configuration } : item,
                        ),
                      })
                    }
                  />
                </div>
              </details>
            </div>
          ))}

          {editable && (
            <button
              type="button"
              disabled={graph.triggers.length >= 10}
              className={secondaryButton}
              onClick={() =>
                change({
                  ...graph,
                  triggers: [
                    ...graph.triggers,
                    { type: "manual", enabled: true, configuration: {} },
                  ],
                })
              }
            >
              Add trigger
            </button>
          )}
        </fieldset>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-[#f8f6f3] p-5">
          <h3 className="font-semibold text-[#253471]">Workflow steps</h3>

          <div className="mt-4 space-y-3">
            {graph.steps.map((step) => (
              <button
                key={step.key}
                type="button"
                onClick={() => setSelected(step.key)}
                className={`block w-full rounded-xl border p-4 text-left transition ${
                  selected === step.key
                    ? "border-[#253471] bg-white ring-2 ring-[#253471]/10"
                    : "border-slate-200 bg-white"
                }`}
              >
                <span className="text-xs font-semibold uppercase tracking-wide text-[#8b7355]">
                  {step.type.replaceAll("_", " ")}
                </span>

                <span className="mt-1 block font-semibold text-[#253471]">
                  {step.name}
                </span>

                {graph.edges
                  .filter((edge) => edge.source === step.key)
                  .map((edge) => (
                    <span
                      key={edge.branch}
                      className="mt-2 flex items-center gap-2 text-xs text-slate-500"
                    >
                      <GitBranch size={13} />
                      {edge.branch}:{" "}
                      {graph.steps.find((item) => item.key === edge.target)?.name ??
                        "Missing step"}
                    </span>
                  ))}
              </button>
            ))}
          </div>

          {editable && (
            <fieldset disabled={locked} className="mt-5 flex gap-2">
              <select
                value={newType}
                aria-label="New step type"
                className={inputClass}
                onChange={(event) =>
                  setNewType(event.target.value as WorkflowStepType)
                }
              >
                {workflowStepTypes
                  .filter((type) => type !== "start")
                  .map((type) => (
                    <option key={type} value={type}>
                      {type.replaceAll("_", " ")}
                    </option>
                  ))}
              </select>

              <button
                type="button"
                onClick={addStep}
                disabled={graph.steps.length >= 100}
                className="flex items-center gap-1 rounded-lg bg-[#253471] px-3 text-sm text-white"
              >
                <Plus size={16} /> Add
              </button>
            </fieldset>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="font-semibold text-[#253471]">Step configuration</h3>

          {current && (
            <fieldset disabled={locked} className="mt-4 space-y-4">
              <label className="block space-y-1 text-sm font-medium">
                Step name
                <input
                  value={current.name}
                  maxLength={150}
                  className={inputClass}
                  onChange={(event) => updateStep({ name: event.target.value })}
                />
              </label>

              <p className="text-sm text-slate-500">
                Type: {current.type.replaceAll("_", " ")}
              </p>

              <ConfigurationEditor
                key={current.key}
                value={current.configuration}
                onChange={(configuration) => updateStep({ configuration })}
              />

              {(
                current.type === "end"
                  ? []
                  : current.type === "condition"
                    ? ["true", "false"] as const
                    : ["next"] as const
              ).map((branch) => (
                <label key={branch} className="block space-y-1 text-sm font-medium">
                  {branch} connection
                  <select
                    className={inputClass}
                    value={
                      graph.edges.find(
                        (edge) =>
                          edge.source === selected && edge.branch === branch,
                      )?.target ?? ""
                    }
                    onChange={(event) => setConnection(branch, event.target.value)}
                  >
                    <option value="">Select destination</option>

                    {graph.steps
                      .filter(
                        (step) => step.key !== selected && step.type !== "start",
                      )
                      .map((step) => (
                        <option key={step.key} value={step.key}>
                          {step.name}
                        </option>
                      ))}
                  </select>
                </label>
              ))}

              {editable && current.type !== "start" && (
                <button
                  type="button"
                  onClick={removeStep}
                  className="flex items-center gap-2 text-sm font-medium text-red-700"
                >
                  <Trash2 size={16} />
                  Remove step
                </button>
              )}
            </fieldset>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="font-semibold text-[#253471]">Graph validation</h3>

        {errors.length ? (
          <ul className="mt-3 space-y-1 text-sm text-red-700">
            {errors.map((error) => (
              <li key={error}>- {error}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-emerald-700">
            Graph structure is valid.
          </p>
        )}

        {editable && (
          <label className="mt-4 block space-y-1 text-sm font-medium">
            Change summary
            <textarea
              value={summary}
              disabled={pending}
              maxLength={2000}
              rows={2}
              className={inputClass}
              onChange={(event) => {
                setSummary(event.target.value);
                setDirty(true);
              }}
            />
          </label>
        )}
      </div>

      {editable && (
        <form
          action={publishWorkflowVersion}
          className="space-y-4 rounded-xl border border-[#d0ae8c] bg-[#f8f6f3] p-5"
        >
          <h3 className="font-semibold text-[#253471]">Publish version</h3>

          <p className="text-sm text-slate-600">
            Publication makes the saved version immutable. It does not
            activate execution or send messages. Unsupported configurations
            will be rejected by the database.
          </p>

          <input type="hidden" name="workflow_id" value={workflowId} />
          <input type="hidden" name="version_id" value={versionId} />
          <input type="hidden" name="revision" value={revision} />

          <input
            name="confirmation"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            placeholder="Type PUBLISH"
            aria-label="Publication confirmation"
            className={inputClass}
          />

          <button
            disabled={
              pending ||
              dirty ||
              errors.length > 0 ||
              confirmation !== "PUBLISH"
            }
            className="rounded-lg bg-[#253471] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
          >
            Publish saved version
          </button>
        </form>
      )}
    </section>
  );
}