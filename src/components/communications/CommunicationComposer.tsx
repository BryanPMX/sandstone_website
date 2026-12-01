"use client";

import { useState } from "react";

import {
  renderContactTemplate,
  type CommunicationTemplate,
} from "@/lib/communications/template-library";
import { useFormStatus } from "react-dom";
import { Mail, MessageSquare, FileText } from "lucide-react";

import { createCommunicationDraft } from "@/lib/communications/portal-actions";

import type {
  CommunicationRole,
  CommunicationContact,
} from "@/lib/communications/portal-data";

const fieldClass =
  "mt-2 w-full rounded-lg border border-gray-200 bg-white px-3 py-3 text-sm outline-none focus:border-[#253471]";

function SaveButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={disabled || pending}
      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#253471] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1d2858] disabled:cursor-not-allowed disabled:opacity-50"
    >
      <FileText className="h-4 w-4" />
      {pending ? "Saving draft..." : "Save draft"}
    </button>
  );
}

export function CommunicationComposer({
  role,
  contacts,
  templates,
  selectedContact,
  requestId,
}: {
  role: CommunicationRole;
  contacts: CommunicationContact[];
  templates: CommunicationTemplate[];
  selectedContact?: string;
  requestId: string;
}) {
  const [contactId, setContactId] = useState(
    contacts.some(contact => contact.id === selectedContact)
      ? selectedContact!
      : ""
  );

  const [channel, setChannel] = useState<"email" | "sms">("email");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [templateError, setTemplateError] = useState("");

  const contact = contacts.find(item => item.id === contactId);

  const destination = channel === "email"
    ? contact?.email
    : contact?.phone;

  const limit = channel === "sms" ? 1600 : 100000;

  const availableTemplates = templates.filter(
    template => template.channel === channel
  );

  function applyTemplate() {
    const template = availableTemplates.find(
      item => item.id === templateId
    );

    if (!template || !contact) return;

    if ((subject || body) && !window.confirm(
      "Replace the current message with this template?"
    )) {
      return;
    }

    try {
      const nextSubject = renderContactTemplate(
        template.subject ?? "",
        contact
      );

      const nextBody = renderContactTemplate(
        template.body,
        contact
      );

      if (
        nextBody.length > limit ||
        (channel === "email" &&
          (!nextSubject.trim() ||
            nextSubject.length > 500 ||
            /[\r\n]/.test(nextSubject)))
      ) {
        throw new Error("Rendered template exceeds message limits.");
      }

      setSubject(nextSubject);
      setBody(nextBody);
      setTemplateError("");
    } catch {
      setTemplateError(
        "This template could not be applied. Check its variables and message length."
      );
    }
  }

  const canSave = Boolean(
    contactId &&
    destination &&
    body.trim() &&
    body.length <= limit &&
    (channel === "sms" || subject.trim())
  );

  return (
    <form
      action={createCommunicationDraft}
      className="space-y-6 rounded-xl border bg-white p-5 sm:p-7"
    >
      <input type="hidden" name="role" value={role} />
      <input type="hidden" name="request_id" value={requestId} />
      <input type="hidden" name="channel" value={channel} />

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          aria-pressed={channel === "email"}
          onClick={() => {
            if (channel === "email") return;
            setChannel("email");
            setTemplateId("");
            setTemplateError("");
          }}
          className={`flex items-center justify-center gap-2 rounded-xl border p-4 text-sm font-medium ${
            channel === "email"
              ? "border-[#253471] bg-[#253471]/5 text-[#253471]"
              : "text-gray-500"
          }`}
        >
          <Mail className="h-5 w-5" />
          Email
        </button>

        <button
          type="button"
          aria-pressed={channel === "sms"}
          onClick={() => {
            if (channel === "sms") return;
            setChannel("sms");
            setTemplateId("");
            setTemplateError("");
          }}
          className={`flex items-center justify-center gap-2 rounded-xl border p-4 text-sm font-medium ${
            channel === "sms"
              ? "border-[#253471] bg-[#253471]/5 text-[#253471]"
              : "text-gray-500"
          }`}
        >
          <MessageSquare className="h-5 w-5" />
          SMS
        </button>
      </div>

      <label className="block text-sm font-medium text-[#253471]">
        CRM contact

        <select
          required
          name="contact_id"
          value={contactId}
          onChange={event => {
            if ((subject || body) && !window.confirm(
              "Changing the recipient will clear the current message. Continue?"
            )) return;

            setContactId(event.target.value);
            setSubject("");
            setBody("");
            setTemplateId("");
            setTemplateError("");
          }}
          className={fieldClass}
        >
          <option value="">Select a contact</option>

          {contacts.map(item => (
            <option key={item.id} value={item.id}>
              {item.first_name} {item.last_name}
              {item.email ? ` - ${item.email}` : ""}
            </option>
          ))}
        </select>
      </label>

      {contact && (
        <div className="rounded-lg bg-[#f8f6f3] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8b7355]">
            Recipient
          </p>

          <p className="mt-1 break-all text-sm text-[#253471]">
            {destination || `No ${channel === "email" ? "email address" : "phone number"} on file`}
          </p>

          <p className="mt-2 text-xs text-gray-500">
            The destination is taken directly from the CRM contact.
          </p>
        </div>
      )}

      {availableTemplates.length > 0 && (
        <section className="space-y-3 rounded-xl border bg-[#f8f6f3] p-4">
          <p className="text-sm font-semibold text-[#253471]">
            Use a saved template
          </p>

          <div className="flex flex-wrap gap-2">
            <select
              value={templateId}
              onChange={event => {
                setTemplateId(event.target.value);
                setTemplateError("");
              }}
              className="min-w-0 flex-1 rounded-lg border bg-white px-3 py-2.5 text-sm"
            >
              <option value="">Select a template</option>

              {availableTemplates.map(template => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={applyTemplate}
              disabled={!contact || !availableTemplates.some(
                template => template.id === templateId
              )}
              className="rounded-lg bg-[#253471] px-4 py-2.5 text-sm text-white disabled:opacity-50"
            >
              Apply template
            </button>
          </div>

          {templateError && (
            <p role="alert" className="text-xs text-red-700">
              {templateError}
            </p>
          )}

          <p className="text-xs text-gray-500">
            Review personalized content before saving the draft.
          </p>
        </section>
      )}

      {channel === "email" && (
        <label className="block text-sm font-medium text-[#253471]">
          Subject

          <input
            name="subject"
            required
            maxLength={500}
            value={subject}
            onChange={event => setSubject(event.target.value)}
            placeholder="Enter email subject"
            className={fieldClass}
          />
        </label>
      )}

      <label className="block text-sm font-medium text-[#253471]">
        Message

        <textarea
          name="body"
          required
          rows={channel === "sms" ? 6 : 12}
          maxLength={limit}
          value={body}
          onChange={event => setBody(event.target.value)}
          placeholder="Write your message..."
          className={fieldClass}
        />
      </label>

      <p className="text-right text-xs text-gray-500">
        {body.length.toLocaleString()} / {limit.toLocaleString()} characters
      </p>

      <div className="rounded-lg border border-[#b79678]/30 bg-[#f8f6f3] p-4 text-xs leading-relaxed text-gray-600">
        This composer creates transactional drafts only.
        Saving a draft does not send a message.
        Queue submission requires valid recipient consent,
        and actual delivery remains subject to system controls.
      </div>

      <div className="flex justify-end">
        <SaveButton disabled={!canSave} />
      </div>
    </form>
  );
}