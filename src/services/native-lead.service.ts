import "server-only";

import { createClient } from "@supabase/supabase-js";
import type { LeadFormType } from "@/types";
import type { LeadSourceMetadata } from "@/lib/lead-source-validation";

export type NativeLeadFormType =
  | LeadFormType
  | "listing_inquiry";

export interface NativeLeadPayload {
  sourceTracking?: LeadSourceMetadata;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address?: string;
  message?: string;
  mappingReference?: string;
  fullName?: string;
  inquiryType?: string;
  listingTitle?: string;
  listingRouteId?: string;
  listingNumber?: string;
  listingSparkId?: string;
  listingPath?: string;
  listingPrice?: string;
  listingAgentName?: string;
  phoneCallPreference?: "allow" | "deny" | "unspecified";
  acceptTransactionalSms: boolean;
  acceptMarketingSms: boolean;
}

export interface NativeLeadSubmissionResult {
  ok: boolean;
  submissionId?: string;
  error?: string;
}

const submissionError =
  "We couldn't confirm your submission. Please contact us directly, or try again shortly.";

export async function submitNativeLead(
  formType: NativeLeadFormType,
  payload: NativeLeadPayload,
  requestKey: string
): Promise<NativeLeadSubmissionResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secret || !secret.startsWith("sb_secret_")) {
    console.error("[NativeLead] Server configuration unavailable.");

    return {
      ok: false,
      error: submissionError,
    };
  }

  try {
    const supabase = createClient(url, secret, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });

    const { data, error } = await supabase.rpc(
      "submit_website_lead",
      {
        p_request_key: requestKey,
        p_form_type: formType,
        p_payload: payload,
        p_transactional_sms: payload.acceptTransactionalSms,
        p_marketing_sms: payload.acceptMarketingSms,
      }
    );

    if (error || typeof data !== "string") {
      console.error("[NativeLead] Submission failed.", {
        formType,
        code: error?.code ?? "INVALID_RESPONSE",
      });

      return {
        ok: false,
        error: submissionError,
      };
    }

    return {
      ok: true,
      submissionId: data,
    };
  } catch {
    console.error("[NativeLead] Submission request failed.", {
      formType,
    });

    return {
      ok: false,
      error: submissionError,
    };
  }
}