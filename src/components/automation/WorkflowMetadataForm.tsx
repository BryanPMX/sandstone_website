"use client";

import { useFormStatus } from "react-dom";
import {
  workflowCategories,
  type AutomationWorkflow,
} from "@/lib/automation/types";
import {
  createWorkflow,
  updateWorkflow,
} from "@/lib/automation/portal-actions";

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";

function Submit({ editing }: { editing: boolean }) {
  const { pending } = useFormStatus();

  return (
    <button
      disabled={pending}
      className="rounded-lg bg-[#253471] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
    >
      {pending
        ? "Saving..."
        : editing
          ? "Save workflow details"
          : "Create workflow"}
    </button>
  );
}

export function WorkflowMetadataForm({
  workflow,
}: {
  workflow?: AutomationWorkflow;
}) {
  return (
    <form
      action={workflow ? updateWorkflow : createWorkflow}
      className="space-y-4"
    >
      {workflow && (
        <>
          <input type="hidden" name="workflow_id" value={workflow.id} />
          <input type="hidden" name="revision" value={workflow.revision} />
        </>
      )}

      <label className="block space-y-1 text-sm font-medium">
        Workflow name
        <input
          name="name"
          required
          maxLength={150}
          defaultValue={workflow?.name ?? ""}
          placeholder="New lead follow-up"
          className={inputClass}
        />
      </label>

      <label className="block space-y-1 text-sm font-medium">
        Description
        <textarea
          name="description"
          rows={3}
          maxLength={5000}
          defaultValue={workflow?.description ?? ""}
          className={inputClass}
        />
      </label>

      <label className="block space-y-1 text-sm font-medium">
        Category
        <select
          name="category"
          defaultValue={workflow?.category ?? "general"}
          className={inputClass}
        >
          {workflowCategories.map((category) => (
            <option key={category} value={category}>
              {category.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="allow_reenrollment"
          defaultChecked={workflow?.allow_reenrollment ?? false}
        />
        Allow contacts to enroll again after completion
      </label>

      <Submit editing={Boolean(workflow)} />
    </form>
  );
}