"use client";

import { useFormStatus } from "react-dom";

import {
  enqueueCommunication,
  cancelCommunication,
} from "@/lib/communications/portal-actions";

import type { CommunicationRole } from "@/lib/communications/portal-data";

function ActionButton({
  label,
  primary = false,
}: {
  label: string;
  primary?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      disabled={pending}
      type="submit"
      className={`rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50 ${
        primary
          ? "bg-[#253471] text-white"
          : "border border-gray-300 bg-white text-gray-700"
      }`}
    >
      {pending ? "Processing..." : label}
    </button>
  );
}

export function CommunicationRecordActions({
  role,
  id,
  contactId,
  status,
  direction,
  canManage,
}: {
  role: CommunicationRole;
  id: string;
  contactId: string | null;
  status: string;
  direction: string;
  canManage: boolean;
}) {
  if (
    !canManage ||
    direction !== "outbound" ||
    !["draft", "queued"].includes(status)
  ) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-3 border-t pt-4">
      {status === "draft" && (
        <form
          action={enqueueCommunication}
          onSubmit={event => {
            if (!window.confirm(
              "Submit this draft to the delivery queue? Delivery requires consent and enabled system controls."
            )) {
              event.preventDefault();
            }
          }}
        >
          <input type="hidden" name="role" value={role} />
          <input type="hidden" name="communication_id" value={id} />
          <input type="hidden" name="contact_id" value={contactId ?? ""} />

          <ActionButton label="Submit to queue" primary />
        </form>
      )}

      <form
        action={cancelCommunication}
        onSubmit={event => {
          if (!window.confirm("Cancel this message?")) {
            event.preventDefault();
          }
        }}
      >
        <input type="hidden" name="role" value={role} />
        <input type="hidden" name="communication_id" value={id} />
        <input type="hidden" name="contact_id" value={contactId ?? ""} />

        <ActionButton label="Cancel message" />
      </form>
    </div>
  );
}