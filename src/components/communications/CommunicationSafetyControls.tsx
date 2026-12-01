"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { ShieldAlert, Save } from "lucide-react";

import {
  updateCommunicationRateLimit,
  emergencyCommunicationShutdown,
} from "@/lib/communications/settings-actions";

function SaveLimitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex items-center gap-2 rounded-lg bg-[#253471] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
    >
      <Save className="h-4 w-4" />
      {pending ? "Saving..." : "Save limit"}
    </button>
  );
}

function ShutdownButton({ confirmed }: { confirmed: boolean }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={!confirmed || pending}
      className="inline-flex items-center gap-2 rounded-lg bg-red-700 px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
    >
      <ShieldAlert className="h-4 w-4" />
      {pending ? "Disabling delivery..." : "Disable all outbound delivery"}
    </button>
  );
}

export function CommunicationSafetyControls({
  hourlyLimit,
}: {
  hourlyLimit: number;
}) {
  const [confirmation, setConfirmation] = useState("");

  return (
    <div className="space-y-6">
      <form
        action={updateCommunicationRateLimit}
        className="space-y-4 rounded-xl border bg-white p-6"
      >
        <h2 className="text-lg font-semibold text-[#253471]">
          Delivery rate limit
        </h2>

        <p className="text-sm leading-relaxed text-gray-500">
          Limit the total number of delivery attempts the
          communication worker may start within a rolling hour.
        </p>

        <label className="block text-sm font-medium text-[#253471]">
          Maximum hourly attempts

          <input
            type="number"
            name="hourly_limit"
            min={1}
            max={10000}
            step={1}
            required
            defaultValue={hourlyLimit}
            className="mt-2 block w-full max-w-xs rounded-lg border px-3 py-3 text-sm"
          />
        </label>

        <SaveLimitButton />
      </form>

      <form
        action={emergencyCommunicationShutdown}
        className="space-y-4 rounded-xl border border-red-200 bg-white p-6"
      >
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-6 w-6 text-red-700" />

          <h2 className="text-lg font-semibold text-red-800">
            Emergency shutdown
          </h2>
        </div>

        <p className="text-sm leading-relaxed text-gray-600">
          Disable email, SMS and marketing delivery at the
          database level and restore development mode.
          Existing communication records and queued messages
          are preserved.
        </p>

        <p className="text-xs leading-relaxed text-gray-500">
          Messages already accepted by an external provider
          cannot be recalled. An in-flight provider request
          may still complete.
        </p>

        <label className="block text-sm font-medium text-gray-700">
          Type DISABLE to confirm

          <input
            name="confirmation"
            autoComplete="off"
            value={confirmation}
            onChange={event => setConfirmation(event.target.value)}
            className="mt-2 block w-full max-w-xs rounded-lg border px-3 py-3 text-sm"
          />
        </label>

        <ShutdownButton confirmed={confirmation === "DISABLE"} />
      </form>
    </div>
  );
}