import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

export interface WebsiteLeadSource {
  lead_id: string;
  form_type: string;
  page_path: string | null;
  page_title: string | null;
  mapping_reference: string | null;
  listing_title: string | null;
  referrer_domain: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  submitted_at: string;
}

export const websiteFormLabels: Record<string, string> = {
  contact: "Contact Us",
  sell: "Seller Inquiry",
  rent: "Rental Inquiry",
  join: "Agent Recruitment",
  giveaway: "Giveaway Registration",
  pcs: "Military PCS Inquiry",
  listing_inquiry: "Property Listing Inquiry",
};

export function getWebsiteFormLabel(
  source: WebsiteLeadSource
): string {
  return websiteFormLabels[source.form_type]
    ?? source.form_type;
}

export function getWebsitePageLabel(
  source: WebsiteLeadSource
): string {
  if (source.page_path === "/") {
    return "Homepage";
  }

  if (source.listing_title) {
    return source.listing_title;
  }

  if (source.page_title) {
    return source.page_title;
  }

  if (source.page_path) {
    return source.page_path;
  }

  return "Page not recorded";
}

export function getOriginatingAgent(
  source: WebsiteLeadSource
): string | null {
  const reference = source.mapping_reference;

  if (!reference?.startsWith("agent-")) {
    return null;
  }

  return reference
    .slice(6)
    .split("-")
    .filter(Boolean)
    .map(word =>
      word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(" ") || null;
}

export async function getWebsiteLeadSources(
  leadIds: string[]
): Promise<Map<string, WebsiteLeadSource>> {
  const { supabase } = await requireOwnerSession();

  const ids = [...new Set(leadIds)];

  const sources = new Map<string, WebsiteLeadSource>();

  for (let index = 0; index < ids.length; index += 100) {
    const { data, error } = await supabase.rpc(
      "crm_website_lead_sources",
      {
        p_lead_ids: ids.slice(index, index + 100),
      }
    );

    if (error) {
      throw new Error("Unable to load website lead sources.");
    }

    for (const source of (data ?? []) as WebsiteLeadSource[]) {
      sources.set(source.lead_id, source);
    }
  }

  return sources;
}