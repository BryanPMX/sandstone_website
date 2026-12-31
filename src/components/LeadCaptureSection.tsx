"use client";

import { collectLeadSource } from "@/lib/lead-source-tracking";
import { PhoneCallPreference } from "@/components/PhoneCallPreference";

import { useActionState, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { submitLeadForForm } from "@/actions/submit-lead";
import type { LeadFormType, SubmitLeadState } from "@/types";
import {
  FORM_MARKETING_SMS_COPY,
  FORM_PHONE_SMS_NOTICE,
  FORM_TRANSACTIONAL_SMS_COPY,
  PRIVACY_POLICY_LABEL,
  PRIVACY_POLICY_HREF,
  SMS_DISCLOSURE_BRAND,
  TERMS_AND_CONDITIONS_LABEL,
  TERMS_AND_CONDITIONS_HREF,
  SITE_CONTACT,
} from "@/constants/site";

const initialState: SubmitLeadState | null = null;

export interface LeadCaptureSectionProps {
  formType: LeadFormType;
  sectionId?: string;
  heading: string;
  headingTag?: "h1" | "h2";
  subheading: string;
  showHeader?: boolean;
  showAside?: boolean;
  ctaLabel: string;
  messagePlaceholder?: string;
  asideEyebrow?: string;
  asideTitle?: string;
  asideDescription?: string;
  asideCtaLabel?: string;
  asideCtaHref?: string;
  asideImage?: string;
  asideImageAlt?: string;
  asideLayout?: "default" | "agent-profile";
  hero?: boolean;
  heroBackgroundUrl?: string;
  heroBackgroundAlt?: string;
  heroCtaLabel?: string;
  heroCtaHref?: string;
  mappingReference?: string;
  turnstileSiteKey?: string;
}

export function LeadCaptureSection({
  formType,
  sectionId,
  heading,
  headingTag = "h2",
  subheading,
  showHeader = true,
  showAside = true,
  ctaLabel,
  messagePlaceholder = "Tell us about your real estate goals...",
  asideEyebrow = "Luxury. Lifestyle. Legacy.",
  asideTitle = "Ready to Make Your Next Move?",
  asideDescription = "Schedule a consultation and get a personalized strategy for your property.",
  asideCtaLabel = "Schedule a Consultation",
  asideCtaHref = `tel:${SITE_CONTACT.phoneRaw}`,
  asideImage,
  asideImageAlt = "",
  asideLayout = "default",
  hero = false,
  heroBackgroundUrl,
  heroBackgroundAlt = "",
  heroCtaLabel,
  heroCtaHref,
  mappingReference,
  turnstileSiteKey = "",
}: LeadCaptureSectionProps) {
  const action = submitLeadForForm.bind(null, formType);
  const [state, formAction, isPending] = useActionState(action, initialState);
  const [smsExpanded, setSmsExpanded] = useState(false);
  const startedRef = useRef(false);
  const [captchaVersion, setCaptchaVersion] = useState(0);
  const [previousResult, setPreviousResult] = useState({ state, formType });

  // Reset Turnstile when a failed submission result changes.
  if (previousResult.state !== state || previousResult.formType !== formType) {
    setPreviousResult({ state, formType });
    if (state) {
      setCaptchaVersion((version) => version + 1);
    }
  }
  const track = (event: string, extra: Record<string, string> = {}) => {
    const w = window as typeof window & { gtag?: (...args: unknown[]) => void };
    w.gtag?.("event", event, { form_type: formType, ...extra });
  };
  const submissionRef = useRef<{
    key: string;
    fingerprint: string;
  } | null>(null);

  useEffect(() => {
    if (state?.success) {
      submissionRef.current = null;
    }
  }, [state]);

  const submitWithRequestKey = (formData: FormData) => {
    collectLeadSource(formData);
    const fingerprint = JSON.stringify(
      Array.from(formData.entries()).filter(
        ([name]) =>
          !name.startsWith("$ACTION_") &&
          name !== "cf-turnstile-response" &&
          name !== "requestKey"
      )
    );

    if (
      !submissionRef.current ||
      submissionRef.current.fingerprint !== fingerprint
    ) {
      submissionRef.current = {
        key: crypto.randomUUID(),
        fingerprint,
      };
    }

    formData.set("requestKey", submissionRef.current.key);
    formAction(formData);
  };

  const hasCaptchaError =
    state?.success === false && Boolean(state.fieldErrors?.captcha);
  const id = (field: string) => `${formType}-${field}`;
  useEffect(() => {
    if (!state) return;
    const w = window as typeof window & { gtag?: (...args: unknown[]) => void };
    w.gtag?.("event", state.success ? "generate_lead" : "lead_form_error", {
      form_type: formType,
      ...(state.success
        ? {}
        : {
            error_type: state.fieldErrors?.captcha
              ? "captcha"
              : state.fieldErrors
                ? "validation"
                : "delivery",
          }),
    });
  }, [state, formType]);
  const requiresAddress = formType === "sell" || formType === "rent";
  const showMessageField = formType !== "join";
  const isSellerForm = formType === "sell";
  const hideMessageField = isSellerForm;
  const isHero = hero && Boolean(heroBackgroundUrl);
  const HeadingTag = headingTag;
  const isContactForm = formType === "contact";

  const securityCheck = (
    <>
    {hasCaptchaError && (
      <div
        role="alert"
        aria-live="assertive"
        className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
      >
        {state.fieldErrors?.captcha?.[0]}
      </div>
    )}

    <div className="space-y-1.5">
      <p className={isContactForm ? "text-sm font-semibold text-[var(--sandstone-navy)]" : "text-sm font-semibold uppercase tracking-[0.12em] text-[var(--sandstone-navy)]"}>
        Security Check
      </p>

      {turnstileSiteKey ? (
        <TurnstileWidget
          key={`${formType}-turnstile-${captchaVersion}`}
          formType={formType}
          siteKey={turnstileSiteKey}
          fitContainer={isContactForm}
        />
      ) : (
        <p className="text-sm leading-5 text-red-700">
          Security verification is temporarily unavailable. Please contact
          us directly.
        </p>
      )}
    </div>
    </>
  );

  const formCard = (
    <div className={isContactForm ? "min-w-0 rounded-2xl border border-[var(--sandstone-navy)]/10 bg-white p-4 shadow-[0_14px_40px_-24px_rgba(37,52,113,0.30)] sm:p-6" : "rounded-2xl border border-white/70 bg-white/80 p-4 shadow-[0_20px_40px_-26px_rgba(37,52,113,0.45)] ring-1 ring-white/70 backdrop-blur-sm sm:p-5 md:p-6"}>
      <form
        action={submitWithRequestKey}
        className={`[&_input:not([type=checkbox]):not([type=radio]):not([type=hidden])]:min-h-12 [&_input:not([type=checkbox]):not([type=radio]):not([type=hidden])]:text-base [&_input]:placeholder:text-slate-600 [&_textarea]:text-base [&_textarea]:placeholder:text-slate-600 ${isContactForm ? "space-y-4 sm:space-y-5" : isHero ? "space-y-3.5" : "space-y-4"}`}
        onFocus={() => {
          if (!startedRef.current) {
            startedRef.current = true;
            track("lead_form_start");
          }
        }}
        onSubmit={() => track("lead_form_attempt")}
      >
        {mappingReference ? (
          <>
            <input
              type="hidden"
              name="mappingReference"
              value={mappingReference}
            />
            <input
              type="hidden"
              name="mapping_reference"
              value={mappingReference}
            />
          </>
        ) : null}
        {state?.success === true && (
          <p className="rounded-lg bg-green-100 px-4 py-3 text-sm font-medium text-green-800">
            {state.message}
          </p>
        )}

        {state?.success === false && state.error && (
          <p className="rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
            {state.error}
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <div className="space-y-1">
            <Label
              className="text-sm font-semibold leading-5 text-[var(--sandstone-navy)]"
              htmlFor={id("firstName")}
            >
              First Name
            </Label>
            <Input
              id={id("firstName")}
              name="firstName"
              autoComplete="given-name"
              placeholder="Jane"
              required
              disabled={isPending}
              className={
                state?.success === false && state.fieldErrors?.firstName
                  ? "border-red-500"
                  : ""
              }
            />
            {state?.success === false && state.fieldErrors?.firstName && (
              <p className="text-sm leading-5 text-red-700">
                {state.fieldErrors.firstName[0]}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <Label
              className="text-sm font-semibold leading-5 text-[var(--sandstone-navy)]"
              htmlFor={id("lastName")}
            >
              Last Name{formType === "contact" ? " (optional)" : ""}
            </Label>
            <Input
              id={id("lastName")}
              name="lastName"
              autoComplete="family-name"
              placeholder="Smith"
              required={formType !== "contact"}
              disabled={isPending}
              className={
                state?.success === false && state.fieldErrors?.lastName
                  ? "border-red-500"
                  : ""
              }
            />
            {state?.success === false && state.fieldErrors?.lastName && (
              <p className="text-sm leading-5 text-red-700">
                {state.fieldErrors.lastName[0]}
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <div className="space-y-1">
            <Label
              className="text-sm font-semibold leading-5 text-[var(--sandstone-navy)]"
              htmlFor={id("email")}
            >
              Email
            </Label>
            <Input
              id={id("email")}
              name="email"
              autoComplete="email"
              type="email"
              placeholder="jane@example.com"
              required
              disabled={isPending}
              className={
                state?.success === false && state.fieldErrors?.email
                  ? "border-red-500"
                  : ""
              }
            />
            {state?.success === false && state.fieldErrors?.email && (
              <p className="text-sm leading-5 text-red-700">
                {state.fieldErrors.email[0]}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <Label
              className="text-sm font-semibold leading-5 text-[var(--sandstone-navy)]"
              htmlFor={id("phone")}
            >
              {formType === "join" ? "Phone Number" : "Phone"}
            </Label>
            <Input
              id={id("phone")}
              name="phone"
              autoComplete="tel"
              type="tel"
              aria-describedby={isContactForm ? id("phone-sms-notice") : undefined}
              placeholder="(555) 123-4567"
              required
              disabled={isPending}
              className={
                state?.success === false && state.fieldErrors?.phone
                  ? "border-red-500"
                  : ""
              }
            />
            {state?.success === false && state.fieldErrors?.phone && (
              <p className="text-sm leading-5 text-red-700">
                {state.fieldErrors.phone[0]}
              </p>
            )}
            {!isContactForm && (
              <p className="text-sm leading-6 text-[var(--sandstone-charcoal)]/90">
                {FORM_PHONE_SMS_NOTICE}
              </p>
            )}
          </div>
        </div>

        {requiresAddress ? (
          <div className="space-y-1">
            <Label
              className="text-sm font-semibold leading-5 text-[var(--sandstone-navy)]"
              htmlFor={id("address")}
            >
              Address
            </Label>
            <Input
              id={id("address")}
              name="address"
              placeholder="123 Main St, El Paso, TX"
              required
              disabled={isPending}
              className={
                state?.success === false && state.fieldErrors?.address
                  ? "border-red-500"
                  : ""
              }
            />
            {state?.success === false && state.fieldErrors?.address && (
              <p className="text-sm leading-5 text-red-700">
                {state.fieldErrors.address[0]}
              </p>
            )}
          </div>
        ) : null}

        {showMessageField ? (
          <div className={`space-y-1 ${hideMessageField ? "hidden" : ""}`}>
            <Label
              className="text-sm font-semibold leading-5 text-[var(--sandstone-navy)]"
              htmlFor={id("message")}
            >
              Message
            </Label>
            <Textarea
              id={id("message")}
              name="message"
              placeholder={messagePlaceholder}
              rows={2}
              disabled={isPending}
              defaultValue=""
              className={`${
                state?.success === false && state.fieldErrors?.message
                  ? "border-red-500"
                  : ""
              } min-h-[88px]`}
            />
            {state?.success === false && state.fieldErrors?.message && (
              <p className="text-sm leading-5 text-red-700">
                {state.fieldErrors.message[0]}
              </p>
            )}
          </div>
        ) : null}

        <div className={isContactForm ? "overflow-hidden rounded-xl border border-[var(--sandstone-navy)]/15 bg-[var(--sandstone-off-white)]" : "space-y-2.5 rounded-xl border border-[var(--sandstone-navy)]/12 bg-white/88 p-3.5 sm:p-4"}>
          {!isContactForm && securityCheck}

          {isContactForm ? (
            <div className="space-y-1 px-3.5 pt-3.5 sm:px-4">
              <h3 className="text-sm font-semibold text-[var(--sandstone-navy)]">
                Contact preferences <span className="font-normal text-[var(--sandstone-charcoal)]">(optional)</span>
              </h3>
              <p id={id("phone-sms-notice")} className="text-xs leading-5 text-[var(--sandstone-charcoal)]/90">
                {FORM_PHONE_SMS_NOTICE}
              </p>
              <button
                type="button"
                aria-expanded={smsExpanded}
                aria-controls={`${formType}-sms-preferences`}
                onClick={() => setSmsExpanded((prev) => !prev)}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg text-left text-sm font-semibold text-sandstone-navy transition hover:text-sandstone-bronze focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sandstone-navy"
              >
                SMS preferences
                <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 transition-transform ${smsExpanded ? "rotate-180" : ""}`} />
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm leading-6 text-[var(--sandstone-charcoal)]/90">
              <span>
                Text updates are optional. Choose your preferences below.
              </span>
              <button
                type="button"
                aria-expanded={smsExpanded}
                aria-controls={`${formType}-sms-preferences`}
                onClick={() => setSmsExpanded((prev) => !prev)}
                className="inline-flex min-h-11 items-center font-medium text-sandstone-navy underline underline-offset-2 hover:text-sandstone-bronze"
              >
                {smsExpanded
                  ? "Hide SMS preferences"
                  : "SMS preferences (optional)"}
              </button>
            </div>
          )}
          <div
            id={`${formType}-sms-preferences`}
            className={!smsExpanded ? "hidden" : isContactForm ? "border-t border-[var(--sandstone-navy)]/10 px-3.5 pb-4 pt-3 sm:px-4" : ""}
          >
            <fieldset className="space-y-2.5">
              <legend className="text-sm font-semibold uppercase tracking-[0.12em] text-[var(--sandstone-navy)]">
                Text Message Preferences
              </legend>
              <p className="text-sm leading-6 text-[var(--sandstone-charcoal)]/90">
                Choose which SMS messages you want from {SMS_DISCLOSURE_BRAND}.
                Both options are optional and do not block form submission.
              </p>

              <div className={isContactForm ? "grid gap-2.5" : "grid gap-2.5 md:grid-cols-2 md:gap-3"}>
                <label className="flex h-full cursor-pointer items-start gap-3 rounded-lg border border-[var(--sandstone-navy)]/10 bg-[var(--sandstone-off-white)]/75 p-3 text-sm leading-6 text-[var(--sandstone-charcoal)]">
                  <input
                    type="checkbox"
                    name="acceptTransactionalSms"
                    value="on"
                    disabled={isPending}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-sandstone-brown/50 text-sandstone-navy focus:ring-sandstone-bronze"
                  />
                  <span>
                    <span className="block font-semibold text-[var(--sandstone-navy)]">
                      Transactional SMS updates
                    </span>
                    <span className="mt-1 block">
                      {FORM_TRANSACTIONAL_SMS_COPY}
                    </span>
                  </span>
                </label>

                <label className="flex h-full cursor-pointer items-start gap-3 rounded-lg border border-[var(--sandstone-navy)]/10 bg-[var(--sandstone-off-white)]/75 p-3 text-sm leading-6 text-[var(--sandstone-charcoal)]">
                  <input
                    type="checkbox"
                    name="acceptMarketingSms"
                    value="on"
                    disabled={isPending}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-sandstone-brown/50 text-sandstone-navy focus:ring-sandstone-bronze"
                  />
                  <span>
                    <span className="flex flex-wrap items-center gap-2 font-semibold text-[var(--sandstone-navy)]">
                      <span>Marketing SMS updates</span>
                      <span className="rounded-full bg-[var(--sandstone-sand-gold)]/15 px-2 py-0.5 text-xs uppercase tracking-[0.12em] text-[var(--sandstone-navy)]">
                        Optional
                      </span>
                    </span>
                    <span className="mt-1 block">
                      {FORM_MARKETING_SMS_COPY}
                    </span>
                  </span>
                </label>
              </div>

              <p className="text-sm leading-6 text-[var(--sandstone-charcoal)]/90">
                Review our{" "}
                <Link
                  href={PRIVACY_POLICY_HREF}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-sandstone-navy underline underline-offset-2 hover:text-sandstone-bronze"
                >
                  {PRIVACY_POLICY_LABEL}
                </Link>{" "}
                and{" "}
                <Link
                  href={TERMS_AND_CONDITIONS_HREF}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-sandstone-navy underline underline-offset-2 hover:text-sandstone-bronze"
                >
                  {TERMS_AND_CONDITIONS_LABEL}
                </Link>
                . Mobile opt-in data is not shared with third parties for
                marketing purposes.
              </p>
            </fieldset>
          </div>
          {isContactForm && <PhoneCallPreference disabled={isPending} compact />}
        </div>

        {isContactForm ? (
          <div className="min-w-0 space-y-2">{securityCheck}</div>
        ) : (
          <PhoneCallPreference disabled={isPending} />
        )}

        <Button
          type="submit"
          size="lg"
          className={isContactForm ? "h-auto min-h-12 w-full whitespace-normal rounded-xl bg-[var(--sandstone-navy)] px-5 py-3 text-center text-base font-semibold leading-6 text-white transition hover:bg-[var(--sandstone-navy-deep)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]" : "h-auto min-h-12 w-full whitespace-normal rounded-full text-center leading-6 bg-[var(--sandstone-sand-gold)] px-6 py-3 font-semibold uppercase tracking-wide text-[var(--sandstone-navy-deep)] transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)]"}
          disabled={isPending}
        >
          {isPending ? "Sending..." : ctaLabel}
        </Button>

        {/* TODO: add honeypot + rate limiting as a second anti-bot layer. */}
      </form>
    </div>
  );

  return (
    <section
      id={sectionId}
      className={`relative scroll-mt-20 ${
        isHero
          ? "overflow-hidden py-10 md:py-12 lg:py-16"
          : "bg-gradient-to-b from-[#f6f2ec] to-white py-14 md:py-16"
      }`}
    >

      {isHero ? (
        <>
          <div aria-hidden className="absolute inset-0">
            <Image
              src={heroBackgroundUrl as string}
              alt={heroBackgroundAlt}
              fill
              priority
              sizes="100vw"
              className="object-cover"
            />
          </div>
          <div
            aria-hidden
            className="absolute inset-0 bg-[linear-gradient(115deg,rgba(17,24,61,0.88)_0%,rgba(17,24,61,0.66)_48%,rgba(17,24,61,0.38)_100%)]"
          />
          <div aria-hidden className="absolute inset-0 bg-black/10" />
        </>
      ) : null}

      <div className="relative container mx-auto max-w-6xl px-4">
        {isHero ? (
          <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(340px,0.85fr)] xl:gap-10">
            <div className="max-w-2xl text-white">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--sandstone-sand-gold)] sm:text-sm">
                Sandstone Seller Strategy
              </p>
              <HeadingTag className="mt-4 font-heading text-4xl font-bold leading-tight sm:text-5xl lg:text-6xl">
                {heading}
              </HeadingTag>
              <p className="mt-4 max-w-xl text-sm leading-6 text-white/88 sm:text-base sm:leading-7">
                {subheading}
              </p>

              {heroCtaLabel && heroCtaHref ? (
                <Link
                  href={heroCtaHref}
                  className="mt-6 inline-flex min-h-12 w-full items-center justify-center text-center sm:w-auto rounded-full border border-white/30 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/18"
                >
                  {heroCtaLabel}
                </Link>
              ) : null}
            </div>

            {formCard}
          </div>
        ) : (
          <>
            {showHeader ? (
              <div className="text-center">
                <HeadingTag className={isContactForm ? "font-heading text-2xl font-bold leading-tight text-[var(--sandstone-navy)] sm:text-3xl md:text-4xl" : "font-heading text-3xl font-bold text-[var(--sandstone-navy)] md:text-4xl"}>
                  {heading}
                </HeadingTag>
                <p className="mx-auto mt-3 max-w-2xl text-sm text-[var(--sandstone-charcoal)]/80">
                  {subheading}
                </p>
              </div>
            ) : (
              <div className="mx-auto max-w-3xl text-center">
                <div
                  aria-hidden
                  className="mx-auto h-px w-28 bg-gradient-to-r from-transparent via-[var(--sandstone-sand-gold)] to-transparent"
                />
                <p className="mt-4 text-sm text-[var(--sandstone-charcoal)]/80 md:text-[15px]">
                  {subheading}
                </p>
              </div>
            )}

            <div
              className={
                showAside
                  ? `${showHeader ? "mt-8" : "mt-6"} grid gap-6 ${isContactForm ? "lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]" : "lg:grid-cols-[minmax(0,1.08fr)_minmax(320px,0.82fr)]"} lg:items-start xl:gap-8`
                  : `${showHeader ? "mt-8" : "mt-6"} mx-auto max-w-2xl`
              }
            >
              {formCard}

              {showAside ? (
                asideLayout === "agent-profile" && asideImage ? (
                  <aside className="overflow-hidden rounded-2xl border border-[var(--sandstone-navy)]/10 bg-white shadow-[0_24px_40px_-24px_rgba(37,52,113,0.45)] lg:sticky lg:top-24 lg:max-w-[420px] lg:justify-self-end">
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--sandstone-off-white)]">
                      <Image
                        src={asideImage}
                        alt={asideImageAlt}
                        fill
                        sizes="(max-width: 1024px) 100vw, 420px"
                        className="object-cover object-top"
                      />
                    </div>

                    <div className="p-6 md:p-7">
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--sandstone-sand-gold)]">
                        {asideEyebrow}
                      </p>
                      <h3 className="mt-2 font-heading text-3xl font-bold leading-tight text-[var(--sandstone-navy)] md:text-4xl">
                        {asideTitle}
                      </h3>
                      <p className="mt-3 max-w-sm text-sm leading-6 text-[var(--sandstone-charcoal)]/90">
                        {asideDescription}
                      </p>
                      <Link
                        href={asideCtaHref}
                        className="mt-6 inline-flex min-h-12 w-full items-center justify-center text-center sm:w-fit rounded-full bg-[var(--sandstone-sand-gold)] px-5 py-2.5 text-sm font-semibold text-[var(--sandstone-navy-deep)] transition hover:opacity-95"
                      >
                        {asideCtaLabel}
                      </Link>
                    </div>
                  </aside>
                ) : (
                  <aside className="relative isolate min-h-[320px] overflow-hidden rounded-2xl border border-[var(--sandstone-navy)]/10 bg-[var(--sandstone-navy)] shadow-[0_24px_40px_-24px_rgba(37,52,113,0.45)] lg:sticky lg:top-24 lg:min-h-[420px] lg:max-w-[420px] lg:justify-self-end xl:min-h-[460px]">
                    <div
                      aria-hidden
                      className="absolute inset-0 bg-cover bg-center"
                      style={{
                        backgroundImage:
                          "linear-gradient(to top, rgba(37,52,113,0.74) 8%, rgba(37,52,113,0.34) 50%, rgba(37,52,113,0.08) 100%), linear-gradient(135deg, rgba(37,52,113,0.12), rgba(183,150,120,0.14)), url('/house2.webp')",
                      }}
                    />
                    <div
                      aria-hidden
                      className="absolute right-[-12%] top-[-8%] h-36 w-36 rounded-full bg-[var(--sandstone-sand-gold)]/20 blur-3xl"
                    />
                    <div className="relative flex min-h-[320px] flex-col justify-end p-6 text-white md:p-7 lg:min-h-[420px] xl:min-h-[460px]">
                      <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--sandstone-sand-gold)]">
                        {asideEyebrow}
                      </p>
                      <h3 className="mt-2 font-heading text-3xl font-bold leading-tight md:text-4xl">
                        {asideTitle}
                      </h3>
                      <p className="mt-3 max-w-sm text-sm text-white/85">
                        {asideDescription}
                      </p>
                      <Link
                        href={asideCtaHref}
                        className="mt-6 inline-flex min-h-12 w-full items-center justify-center text-center sm:w-fit rounded-full bg-[var(--sandstone-sand-gold)] px-5 py-2.5 text-sm font-semibold text-[var(--sandstone-navy-deep)] transition hover:opacity-95"
                      >
                        {asideCtaLabel}
                      </Link>
                    </div>
                  </aside>
                )
              ) : null}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
