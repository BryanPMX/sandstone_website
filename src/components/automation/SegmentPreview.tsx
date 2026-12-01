"use client";

import { useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import {
  previewSegment,
  type SegmentPreviewResult,
} from "@/lib/automation/segment-preview";

const labels: Record<string, string> = {
  matched: "Matched contacts",
  eligible: "Eligible recipients",
  excluded: "Excluded contacts",
  matched_count: "Matched contacts",
  eligible_count: "Eligible recipients",
  excluded_count: "Excluded contacts",
  missing_destination: "Missing destination",
  invalid_destination: "Invalid destination",
  missing_consent: "Missing consent",
  consent_unavailable: "Consent unavailable",
  no_consent: "No consent",
  suppressed: "Suppressed",
  opted_out: "Opted out",
  total_contacts: "Total contacts",
};

export function SegmentPreview({
  segmentId,
}: {
  segmentId: string;
}) {
  const [channel, setChannel] = useState("email");

  const [result, setResult] =
    useState<SegmentPreviewResult | null>(null);

  const [pending, startTransition] = useTransition();

  function runPreview() {
    setResult(null);

    startTransition(async () => {
      try {
        const response = await previewSegment(
          segmentId,
          channel,
        );

        setResult(response);
      } catch {
        setResult({
          success: false,
          message: "Audience preview could not be completed.",
        });
      }
    });
  }

  return (
    <section className="space-y-4 rounded-xl border bg-[#f8f6f3] p-4">
      <div>
        <h3 className="font-semibold text-[#253471]">
          Audience preview
        </h3>

        <p className="mt-1 text-sm text-slate-600">
          Estimate current audience eligibility before preparing
          a campaign. No messages will be sent.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <select
          aria-label="Preview communication channel"
          value={channel}
          disabled={pending}
          onChange={(event) => {
            setChannel(event.target.value);
            setResult(null);
          }}
          className="rounded-lg border bg-white px-3 py-2 text-sm"
        >
          <option value="email">Email</option>
          <option value="sms">SMS</option>
        </select>

        <button
          type="button"
          disabled={pending}
          onClick={runPreview}
          className="inline-flex items-center gap-2 rounded-lg bg-[#253471] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          <RefreshCw
            size={16}
            className={pending ? "animate-spin" : ""}
          />

          {pending ? "Checking audience..." : "Preview audience"}
        </button>
      </div>

      {result && !result.success && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          {result.message}
        </p>
      )}

      {result?.success && (
        <div role="status" className="space-y-3">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {Object.entries(result.data).map(([key, value]) => (
              <div
                key={key}
                className="rounded-lg border bg-white p-4"
              >
                <p className="text-xs text-slate-500">
                  {labels[key] ?? key}
                </p>

                <p className="mt-2 text-2xl font-semibold text-[#253471]">
                  {value.toLocaleString()}
                </p>
              </div>
            ))}
          </div>

          <p className="text-xs text-slate-500">
            Preview results reflect the current database state.
            Eligibility may change before campaign preparation
            or future delivery.
          </p>
        </div>
      )}
    </section>
  );
}