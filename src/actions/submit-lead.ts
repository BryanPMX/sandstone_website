"use server";

import { LeadSchema } from "@/schemas";
import { getTurnstileSecretKey } from "@/config";
import { captchaVerificationService } from "@/services";
import { submitNativeLead } from "@/services/native-lead.service";
import { readLeadSource } from "@/lib/lead-source-validation";

import type { LeadFormType, SubmitLeadState } from "@/types";

import { zodIssuesToFieldErrors } from "@/lib/zod";

/**
 * Server Action: validate lead form, then submit to the native CRM.
 * Single responsibility: orchestrate validation + submission; delegates to schema and service.
 */
export async function submitLeadForForm(
  formType: LeadFormType,
  _prevState: SubmitLeadState | null,
  formData: FormData
): Promise<SubmitLeadState> {
  const allowedFormTypes: readonly string[] = [
    "contact",
    "sell",
    "rent",
    "join",
    "giveaway",
    "pcs",
  ];

  if (!allowedFormTypes.includes(formType)) {
    return {
      success: false,
      error: "Invalid form type.",
    };
  }

  const raw = {
    firstName: formData.get("firstName") ?? "",
    lastName: formType === "contact"
      ? String(formData.get("lastName") ?? "").trim() || "N/A"
      : formData.get("lastName") ?? "",
    email: formData.get("email") ?? "",
    phone: formData.get("phone") ?? "",
    address: formData.get("address") ?? "",
    message: formData.get("message") ?? "",
    mappingReference:
      String(formData.get("mappingReference") ?? formData.get("mapping_reference") ?? ""),
    acceptTransactionalSms: formData.get("acceptTransactionalSms") === "on",
    acceptMarketingSms: formData.get("acceptMarketingSms") === "on",
  };
  const captchaToken = formData.get("cf-turnstile-response");

  const parsed = LeadSchema.safeParse(raw);

  if (!parsed.success) {
    return {
      success: false,
      error: "Please fix the errors below.",
      fieldErrors: zodIssuesToFieldErrors(parsed.error.issues),
    };
  }

  const requiresAddress = formType === "sell" || formType === "rent";
  if (requiresAddress && !parsed.data.address.trim()) {
    return {
      success: false,
      error: "Please fix the errors below.",
      fieldErrors: {
        address: ["Address is required."],
      },
    };
  }

  if (
    typeof captchaToken !== "string" ||
    !captchaToken.trim() ||
    captchaToken.length > 2048
  ) {
    return {
      success: false,
      error: "Please complete the captcha before submitting.",
      fieldErrors: {
        captcha: ["Please complete the captcha before submitting."],
      },
    };
  }

  const turnstileSecretKey = getTurnstileSecretKey();

  if (!turnstileSecretKey) {
    console.error("TURNSTILE_SECRET_KEY is not set");
    return {
      success: false,
      error: "Captcha is not configured. Please try again later.",
      fieldErrors: {
        captcha: ["Captcha is not configured."],
      },
    };
  }

  const captchaResult = await captchaVerificationService.verify(
    captchaToken,
    turnstileSecretKey
  );

  if (!captchaResult.ok) {
    return {
      success: false,
      error: captchaResult.error ?? "Captcha verification failed. Please try again.",
      fieldErrors: {
        captcha: [captchaResult.error ?? "Captcha verification failed."],
      },
    };
  }

  const requestKey = String(formData.get("requestKey") ?? "");

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestKey)) {
    return {
      success: false,
      error: "Please refresh the page and try again.",
    };
  }

  const rawCallPreference = formData.get("phoneCallPreference");

  if (
    rawCallPreference !== null &&
    rawCallPreference !== "" &&
    rawCallPreference !== "allow" &&
    rawCallPreference !== "deny"
  ) {
    return {
      success: false,
      error: "Invalid phone call preference.",
    };
  }

  const phoneCallPreference =
    rawCallPreference === "allow" || rawCallPreference === "deny"
      ? rawCallPreference
      : "unspecified";

  const result = await submitNativeLead(
    formType,
    {
      firstName: parsed.data.firstName.trim(),
      phoneCallPreference,
      sourceTracking: readLeadSource(formData),
      lastName: parsed.data.lastName.trim(),
      email: parsed.data.email.trim(),
      phone: parsed.data.phone.trim(),
      address: parsed.data.address.trim(),
      message: parsed.data.message.trim(),
      mappingReference: parsed.data.mappingReference?.trim() ?? "",
      acceptTransactionalSms: parsed.data.acceptTransactionalSms,
      acceptMarketingSms: parsed.data.acceptMarketingSms,
    },
    requestKey
  );

  if (!result.ok) {
    return {
      success: false,
      error: result.error ?? "Something went wrong. Please try again later.",
    };
  }

  return { success: true, message: "Thank you. We'll be in touch soon." };
}

export async function submitLead(
  prevState: SubmitLeadState | null,
  formData: FormData
): Promise<SubmitLeadState> {
  return submitLeadForForm("contact", prevState, formData);
}

export async function submitGiveawayLead(
  prevState: SubmitLeadState | null,
  formData: FormData
): Promise<SubmitLeadState> {
  return submitLeadForForm("giveaway", prevState, formData);
}
