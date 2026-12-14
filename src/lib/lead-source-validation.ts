import "server-only";

function readField(
  formData: FormData,
  name: string,
  maxLength: number
): string {
  const value = formData.get(name);

  if (typeof value !== "string") return "";

  return value
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, maxLength);
}

export interface LeadSourceMetadata {
  pagePath: string;
  pageTitle: string;
  referrerDomain: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  utmTerm: string;
}

export function readLeadSource(
  formData: FormData
): LeadSourceMetadata {
  const path = readField(formData, "sourcePagePath", 500);
  const domain = readField(
    formData,
    "sourceReferrerDomain",
    253
  ).toLowerCase();

  return {
    pagePath:
      path.startsWith("/") &&
      !path.startsWith("//") &&
      !/[?#\\]/.test(path)
        ? path
        : "",
    pageTitle: readField(formData, "sourcePageTitle", 250),
    referrerDomain:
      /^[a-z0-9.-]+$/.test(domain) ? domain : "",
    utmSource: readField(formData, "utm_source", 200),
    utmMedium: readField(formData, "utm_medium", 200),
    utmCampaign: readField(formData, "utm_campaign", 200),
    utmContent: readField(formData, "utm_content", 200),
    utmTerm: readField(formData, "utm_term", 200),
  };
}