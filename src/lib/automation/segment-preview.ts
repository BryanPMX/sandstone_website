"use server";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { isAutomationId } from "./types";

export type SegmentPreviewResult =
  | {
      success: true;
      data: Record<string, number>;
    }
  | {
      success: false;
      message: string;
    };

export async function previewSegment(
  segmentId: string,
  channel: string,
): Promise<SegmentPreviewResult> {
  const { supabase } = await requireOwnerSession();

  if (
    !isAutomationId(segmentId) ||
    !["email", "sms"].includes(channel)
  ) {
    return {
      success: false,
      message: "Invalid segment or channel.",
    };
  }

  const { data, error } = await supabase.rpc(
    "automation_preview_segment",
    {
      p_segment_id: segmentId,
      p_channel: channel,
    },
  );

  if (error || !data) {
    return {
      success: false,
      message: "Unable to preview this segment.",
    };
  }

  const source = Array.isArray(data) ? data[0] : data;

  if (
    !source ||
    typeof source !== "object" ||
    Array.isArray(source)
  ) {
    return {
      success: false,
      message: "Unexpected preview response.",
    };
  }

  const allowedFields = [
    "matched",
    "eligible",
    "excluded",
    "matched_count",
    "eligible_count",
    "excluded_count",
    "missing_destination",
    "invalid_destination",
    "missing_consent",
    "consent_unavailable",
    "no_consent",
    "suppressed",
    "opted_out",
    "total_contacts",
  ];

  const counts: Record<string, number> = {};

  for (const key of allowedFields) {
    const value = source[key];

    if (
      typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= 0
    ) {
      counts[key] = value;
    }
  }

  if (!Object.keys(counts).length) {
    return {
      success: false,
      message: "No recognized audience counts were returned.",
    };
  }

  return {
    success: true,
    data: counts,
  };
}