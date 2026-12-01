"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { saveSegment } from "@/lib/automation/campaign-actions";
import {
  validateConditionConfiguration,
  type ConditionConfiguration,
} from "@/lib/automation/conditions";
import { ConditionEditor } from "./ConditionEditor";

type Segment = {
  id: string;
  name: string;
  description: string | null;
  configuration: Record<string, unknown>;
  revision: number;
};

const inputClass = "w-full rounded-lg border bg-white px-3 py-2 text-sm";

function SaveButton({ valid }: { valid: boolean }) {
  const { pending } = useFormStatus();

  return (
    <button
      disabled={!valid || pending}
      className="rounded-lg bg-[#253471] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
    >
      {pending ? "Saving..." : "Save segment"}
    </button>
  );
}

export function SegmentForm({ segment }: { segment?: Segment }) {
  const [configuration, setConfiguration] = useState<Record<string, unknown>>(
    segment?.configuration ?? {
      match: "all",
      conditions: [{ field: "contact.email", operator: "exists" }],
    },
  );

  const valid =
    validateConditionConfiguration(configuration) &&
    (configuration as unknown as ConditionConfiguration)
      .conditions.every((condition) =>
        condition.field.startsWith("contact."),
      );

  return (
    <form action={saveSegment} className="space-y-4">
      <input type="hidden" name="id" value={segment?.id ?? ""} />
      <input type="hidden" name="revision" value={segment?.revision ?? ""} />
      <input type="hidden" name="configuration" value={JSON.stringify(configuration)} />

      <label className="block space-y-1 text-sm font-medium">
        Segment name
        <input
          name="name"
          required
          maxLength={150}
          defaultValue={segment?.name}
          className={inputClass}
        />
      </label>

      <label className="block space-y-1 text-sm font-medium">
        Description
        <textarea
          name="description"
          maxLength={5000}
          defaultValue={segment?.description ?? ""}
          className={inputClass}
          rows={3}
        />
      </label>

      <ConditionEditor
        value={configuration}
        onChange={setConfiguration}
        contactOnly
      />

      {!valid && (
        <p className="text-sm text-red-700">
          Add valid contact conditions before saving.
        </p>
      )}

      <SaveButton valid={valid} />
    </form>
  );
}