"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { saveCampaign } from "@/lib/automation/campaign-actions";

type Segment = {
  id: string;
  name: string;
  status: string;
};

type Template = {
  id: string;
  name: string;
  channel: string;
  version: number;
};

type Campaign = {
  id: string;
  name: string;
  description: string | null;
  segment_id: string;
  channel: string;
  template_id: string;
  revision: number;
  scheduled_at: string | null;
};

const inputClass = "w-full rounded-lg border bg-white px-3 py-2 text-sm";

function SaveButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();

  return (
    <button
      disabled={disabled || pending}
      className="rounded-lg bg-[#253471] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
    >
      {pending ? "Saving..." : "Save campaign draft"}
    </button>
  );
}

export function CampaignForm({
  campaign,
  segments,
  templates,
}: {
  campaign?: Campaign;
  segments: Segment[];
  templates: Template[];
}) {
  const [channel, setChannel] = useState(campaign?.channel ?? "email");

  const activeSegments = segments.filter(
    (segment) => segment.status === "active",
  );

  const channelTemplates = templates.filter(
    (template) => template.channel === channel,
  );

  return (
    <form action={saveCampaign} className="space-y-4">
      <input type="hidden" name="id" value={campaign?.id ?? ""} />
      <input type="hidden" name="revision" value={campaign?.revision ?? ""} />

      <label className="block space-y-1 text-sm font-medium">
        Campaign name
        <input
          name="name"
          required
          maxLength={150}
          defaultValue={campaign?.name}
          className={inputClass}
        />
      </label>

      <label className="block space-y-1 text-sm font-medium">
        Description
        <textarea
          name="description"
          maxLength={5000}
          rows={3}
          defaultValue={campaign?.description ?? ""}
          className={inputClass}
        />
      </label>

      <label className="block space-y-1 text-sm font-medium">
        Audience segment
        <select
          name="segment_id"
          required
          defaultValue={campaign?.segment_id ?? ""}
          className={inputClass}
        >
          <option value="">Select segment</option>
          {activeSegments.map((segment) => (
            <option key={segment.id} value={segment.id}>
              {segment.name}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-1 text-sm font-medium">
        Channel
        <select
          name="channel"
          value={channel}
          onChange={(event) => setChannel(event.target.value)}
          className={inputClass}
        >
          <option value="email">Email</option>
          <option value="sms">SMS</option>
        </select>
      </label>

      <label className="block space-y-1 text-sm font-medium">
        Marketing template
        <select
          key={channel}
          name="template_id"
          required
          defaultValue={
            campaign?.channel === channel
              ? campaign.template_id
              : ""
          }
          className={inputClass}
        >
          <option value="">Select template</option>
          {channelTemplates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.name} - v{template.version}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-1 text-sm font-medium">
        Planned schedule (UTC, optional)
        <input
          name="scheduled_at"
          defaultValue={
            campaign?.scheduled_at
              ? new Date(campaign.scheduled_at).toISOString()
              : ""
          }
          placeholder="2027-01-15T16:00:00Z"
          className={inputClass}
        />
        <span className="block text-xs font-normal text-slate-500">
          Planning only. This does not schedule delivery.
        </span>
      </label>

      {(!activeSegments.length || !channelTemplates.length) && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          An active segment and an active marketing template are required.
        </p>
      )}

      <SaveButton
        disabled={!activeSegments.length || !channelTemplates.length}
      />
    </form>
  );
}