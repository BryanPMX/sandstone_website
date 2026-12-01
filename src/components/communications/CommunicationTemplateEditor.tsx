"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

import { saveCommunicationTemplate } from "@/lib/communications/template-actions";

import {
  contactTemplateVariables,
  type CommunicationTemplate,
} from "@/lib/communications/template-library";

const fieldClass =
  "mt-2 w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm";

function SaveTemplateButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-[#253471] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
    >
      {pending ? "Saving..." : "Save template"}
    </button>
  );
}

export function CommunicationTemplateEditor({
  template,
}: {
  template?: CommunicationTemplate;
}) {
  const [channel, setChannel] = useState(
    template?.channel ?? "email"
  );

  return (
    <form
      action={saveCommunicationTemplate}
      className="space-y-5 rounded-xl border bg-white p-5"
    >
      <input type="hidden" name="id" value={template?.id ?? ""} />
      <input type="hidden" name="version" value={template?.version ?? 0} />

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium text-[#253471]">
          Template name
          <input
            name="name"
            required
            maxLength={150}
            defaultValue={template?.name}
            placeholder="Appointment confirmation"
            className={fieldClass}
          />
        </label>

        <label className="text-sm font-medium text-[#253471]">
          Unique template key
          <input
            name="template_key"
            required
            maxLength={80}
            pattern="[a-z][a-z0-9_]{1,79}"
            defaultValue={template?.template_key}
            placeholder="appointment_confirmation"
            className={fieldClass}
          />
        </label>
      </div>

      <label className="block text-sm font-medium text-[#253471]">
        Channel
        <select
          name="channel"
          value={channel}
          onChange={event => setChannel(event.target.value as "email" | "sms")}
          className={fieldClass}
        >
          <option value="email">Email</option>
          <option value="sms">SMS</option>
        </select>
      </label>

      {channel === "email" && (
        <label className="block text-sm font-medium text-[#253471]">
          Subject
          <input
            name="subject"
            required
            maxLength={500}
            defaultValue={template?.subject ?? ""}
            className={fieldClass}
          />
        </label>
      )}

      <label className="block text-sm font-medium text-[#253471]">
        Message body
        <textarea
          name="body"
          required
          rows={8}
          maxLength={channel === "sms" ? 1600 : 100000}
          defaultValue={template?.body ?? ""}
          className={fieldClass}
        />
      </label>

      <div className="rounded-lg bg-[#f8f6f3] p-4">
        <p className="text-xs font-semibold text-[#253471]">
          Available contact variables
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          {contactTemplateVariables.map(variable => (
            <code
              key={variable}
              className="rounded border bg-white px-2 py-1 text-xs"
            >
              {`{{${variable}}}`}
            </code>
          ))}
        </div>

        <p className="mt-3 text-xs text-gray-500">
          Variables are replaced with contact information when
          a template is applied in the composer.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            name="active"
            defaultChecked={template?.active ?? false}
          />
          Active and available to agents
        </label>

        <SaveTemplateButton />
      </div>
    </form>
  );
}