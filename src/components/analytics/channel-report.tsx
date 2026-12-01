"use client";

import { useState } from "react";
import type { CommunicationMetric } from "@/lib/analytics/types";

import {
  formatNumber,
  formatPercent,
  formatLabel,
} from "@/lib/analytics/format";

import { ReportTable } from "./report-table";

export function ChannelReport({
  channels,
}: {
  channels: CommunicationMetric[];
}) {
  const [channel, setChannel] = useState("");

  const filtered = channels.filter(
    (item) => !channel || item.label === channel
  );

  return (
    <section className="space-y-4">
      <label className="grid max-w-xs gap-1 text-sm font-medium">
        Communication channel
        <select
          className="rounded-lg border border-slate-300 bg-white px-3 py-2"
          value={channel}
          onChange={(event) => setChannel(event.target.value)}
        >
          <option value="">All channels</option>

          {channels.map((item) => (
            <option key={item.label} value={item.label}>
              {formatLabel(item.label)}
            </option>
          ))}
        </select>
      </label>

      <ReportTable
        title="Communication channel performance"
        description="Outbound records created in the selected period and their recorded delivery outcomes."
        columns={[
          "Channel",
          "Created",
          "Sent",
          "Delivered",
          "Delivery rate",
        ]}
        rows={filtered.map((item) => [
          formatLabel(item.label),
          formatNumber(item.value),
          formatNumber(item.sent),
          formatNumber(item.delivered),
          formatPercent(
            item.sent > 0
              ? item.delivered / item.sent * 100
              : null
          ),
        ])}
      />
    </section>
  );
}