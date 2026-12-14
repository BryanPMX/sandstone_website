const campaignParameters = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
] as const;

export function collectLeadSource(formData: FormData) {
  if (typeof window === "undefined") return;

  const url = new URL(window.location.href);

  formData.set("sourcePagePath", url.pathname.slice(0, 500));
  formData.set("sourcePageTitle", document.title.slice(0, 250));

  let referrerDomain = "";

  try {
    if (document.referrer) {
      const referrer = new URL(document.referrer);

      if (referrer.origin !== url.origin) {
        referrerDomain = referrer.hostname.slice(0, 253);
      }
    }
  } catch {
    referrerDomain = "";
  }

  formData.set("sourceReferrerDomain", referrerDomain);

  for (const parameter of campaignParameters) {
    formData.set(
      parameter,
      (url.searchParams.get(parameter) ?? "").slice(0, 200)
    );
  }
}