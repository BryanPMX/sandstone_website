"use client";

import { useFormStatus } from "react-dom";

import {
  recordCommunicationConsent,
  recordCommunicationOptOut,
} from "@/lib/communications/consent-actions";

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
      className={`rounded-lg px-5 py-3 text-sm font-semibold text-white disabled:opacity-50 ${
        danger ? "bg-red-700" : "bg-[#253471]"
      }`}
    >
      {pending ? "Saving..." : label}
    </button>
  );
}

export function ConsentManagementForms({
  contactId,
  email,
  phone,
}: {
  contactId: string;
  email: string | null;
  phone: string | null;
}) {
  const hasDestination = Boolean(email || phone);

  if (!hasDestination) {
    return (
      <div className="rounded-xl border bg-white p-6 text-sm text-gray-600">
        Add a valid email address or phone number to this CRM
        contact before recording destination-specific consent.
      </div>
    );
  }

  function ChannelOptions() {
    return (
      <>
        {email && <option value="email">Email</option>}
        {phone && <option value="sms">SMS</option>}
      </>
    );
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <form
        action={recordCommunicationConsent}
        className="space-y-4 rounded-xl border bg-white p-6"
      >
        <input type="hidden" name="contact_id" value={contactId} />

        <h2 className="text-lg font-semibold text-[#253471]">
          Record recipient consent
        </h2>

        <p className="text-sm leading-relaxed text-gray-500">
          Record an actual authorization or revocation received
          from the recipient. Do not infer consent from an existing
          CRM record.
        </p>

        <label className="block text-sm font-medium">
          Communication channel
          <select name="channel" required className={inputClass}>
            <ChannelOptions />
          </select>
        </label>

        <label className="block text-sm font-medium">
          Communication purpose
          <select name="purpose" required className={inputClass}>
            <option value="transactional">Transactional</option>
            <option value="marketing">Marketing</option>
          </select>
        </label>

        <label className="block text-sm font-medium">
          Consent action
          <select name="action" required className={inputClass}>
            <option value="revoked">Revoke consent</option>
            <option value="granted">Grant consent</option>
          </select>
        </label>

        <label className="block text-sm font-medium">
          Authorization source
          <select name="source" required className={inputClass}>
            <option value="">Select documented source</option>
            <option value="written_authorization">Written authorization</option>
            <option value="signed_agreement">Signed agreement</option>
            <option value="recipient_request">Recipient request</option>
            <option value="documented_verbal_authorization">Documented verbal authorization</option>
            <option value="other_documented_source">Other documented source</option>
          </select>
        </label>

        <label className="block text-sm font-medium">
          Evidence reference
          <textarea
            name="evidence"
            required
            minLength={10}
            maxLength={2000}
            rows={4}
            placeholder="Document reference, authorization date and applicable scope"
            className={inputClass}
          />
        </label>

        <label className="flex items-start gap-3 text-sm leading-relaxed text-gray-600">
          <input
            type="checkbox"
            name="attestation"
            value="yes"
            required
            className="mt-1"
          />

          I confirm this accurately records the recipient's
          authorization or revocation.
        </label>

        <p className="text-xs leading-relaxed text-gray-500">
          A consent record does not remove an existing opt-out,
          override a suppression or activate outbound delivery.
        </p>

        <SubmitButton label="Save consent record" />
      </form>

      <form
        action={recordCommunicationOptOut}
        className="space-y-4 rounded-xl border border-red-200 bg-white p-6"
      >
        <input type="hidden" name="contact_id" value={contactId} />

        <h2 className="text-lg font-semibold text-red-800">
          Register recipient opt-out
        </h2>

        <p className="text-sm leading-relaxed text-gray-500">
          Record a recipient's request to stop receiving
          communications through the selected channel.
        </p>

        <label className="block text-sm font-medium">
          Communication channel
          <select name="channel" required className={inputClass}>
            <ChannelOptions />
          </select>
        </label>

        <label className="block text-sm font-medium">
          Opt-out scope
          <select name="scope" required className={inputClass}>
            <option value="all">All outbound communications</option>
            <option value="marketing">Marketing only</option>
          </select>
        </label>

        <label className="block text-sm font-medium">
          Reason or request reference
          <textarea
            name="reason"
            required
            minLength={3}
            maxLength={500}
            rows={4}
            className={inputClass}
          />
        </label>

        <label className="flex items-start gap-3 text-sm leading-relaxed text-gray-600">
          <input
            type="checkbox"
            name="confirmation"
            value="yes"
            required
            className="mt-1"
          />

          Confirm this opt-out request should be recorded.
        </label>

        <SubmitButton label="Register opt-out" danger />
      </form>
    </div>
  );
}