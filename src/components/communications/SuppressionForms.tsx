"use client";

import { useFormStatus } from "react-dom";
import {
  addManualSuppression,
  liftManualSuppression,
} from "@/lib/communications/suppression-actions";

const inputClass =
  "mt-2 block w-full rounded-lg border border-gray-200 bg-white px-3 py-3 text-sm";

function SubmitButton({
  label,
  danger = false,
}: {
  label: string;
  danger?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className={`rounded-lg px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 ${
        danger ? "bg-red-700" : "bg-[#253471]"
      }`}
    >
      {pending ? "Saving..." : label}
    </button>
  );
}

export function AddSuppressionForm() {
  return (
    <form
      action={addManualSuppression}
      className="space-y-4 rounded-xl border bg-white p-6"
    >
      <h2 className="text-lg font-semibold text-[#253471]">
        Add manual suppression
      </h2>

      <p className="text-sm leading-relaxed text-gray-500">
        Restrict outbound communications to an email address
        or phone number, including destinations not associated
        with a CRM contact.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Channel
          <select name="channel" required className={inputClass}>
            <option value="email">Email</option>
            <option value="sms">SMS</option>
          </select>
        </label>

        <label className="block text-sm font-medium">
          Scope
          <select name="scope" required className={inputClass}>
            <option value="all">All outbound communications</option>
            <option value="marketing">Marketing only</option>
          </select>
        </label>
      </div>

      <label className="block text-sm font-medium">
        Destination
        <input
          name="destination"
          required
          maxLength={254}
          placeholder="Email address or phone number"
          className={inputClass}
        />
      </label>

      <label className="block text-sm font-medium">
        Reason for restriction
        <textarea
          name="note"
          required
          minLength={3}
          maxLength={500}
          rows={3}
          className={inputClass}
        />
      </label>

      <label className="flex items-start gap-3 text-sm text-gray-600">
        <input
          type="checkbox"
          name="confirmation"
          value="yes"
          required
          className="mt-1"
        />
        Confirm this destination should be restricted.
      </label>

      <SubmitButton label="Add suppression" danger />
    </form>
  );
}

export function LiftSuppressionForm({
  suppressionId,
}: {
  suppressionId: string;
}) {
  return (
    <details className="mt-4 rounded-lg border bg-[#f8f6f3] p-4">
      <summary className="cursor-pointer text-sm font-semibold text-[#253471]">
        Review manual restriction
      </summary>

      <form action={liftManualSuppression} className="mt-4 space-y-3">
        <input
          type="hidden"
          name="suppression_id"
          value={suppressionId}
        />

        <p className="text-xs leading-relaxed text-gray-600">
          Removing this manual restriction does not restore
          consent, remove other suppressions, reactivate
          blocked messages or enable delivery.
        </p>

        <label className="block text-sm font-medium">
          Review justification
          <textarea
            name="note"
            required
            minLength={10}
            maxLength={500}
            rows={3}
            className={inputClass}
          />
        </label>

        <label className="flex items-start gap-3 text-xs text-gray-600">
          <input
            type="checkbox"
            name="confirmation"
            value="yes"
            required
          />
          I confirm that this manual restriction is no longer required.
        </label>

        <SubmitButton label="Lift manual restriction" />
      </form>
    </details>
  );
}