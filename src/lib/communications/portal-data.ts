import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { requireAgentSession } from "@/lib/supabase/agent-session";

export type CommunicationRole = "owner" | "agent";

export type CommunicationFilters = {
  channel?: string;
  direction?: string;
  status?: string;
  contact?: string;
  page?: string;
  notice?: string;
  purpose?: string;
  order?: string;
};

export type CommunicationRecord = {
  id: string;
  contact_id: string | null;
  channel: string;
  direction: string;
  purpose: string;
  subject: string | null;
  body: string;
  sender_address: string | null;
  recipient_address: string;
  status: string;
  created_at: string;
  sent_at: string | null;
  delivered_at: string | null;
  created_by: string | null;
};

export type CommunicationContact = {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
};

export const communicationStatuses = [
  "draft",
  "queued",
  "processing",
  "submitted",
  "sent",
  "delivered",
  "received",
  "failed",
  "bounced",
  "complained",
  "suppressed",
  "cancelled",
  "uncertain",
] as const;

const PAGE_SIZE = 25;

export function isCommunicationId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

export async function requireCommunicationSession(
  role: CommunicationRole
) {
  if (role === "owner") {
    return requireOwnerSession();
  }

  return requireAgentSession();
}

export async function loadCommunicationDashboard(
  role: CommunicationRole,
  input: CommunicationFilters
) {
  const { supabase, user } =
    await requireCommunicationSession(role);

  const channel = ["email", "sms"].includes(input.channel ?? "")
    ? input.channel!
    : "";

  const direction = ["inbound", "outbound"].includes(
    input.direction ?? ""
  ) ? input.direction! : "";

  const status = communicationStatuses.find(
    item => item === input.status
  ) ?? "";

  const contact = isCommunicationId(input.contact)
    ? input.contact
    : "";

  const purpose = ["transactional", "marketing"].includes(
    input.purpose ?? ""
  ) ? input.purpose! : "";

  const order = input.order === "oldest" ? "oldest" : "newest";

  const requestedPage = Number(input.page ?? "1");

  const page = Number.isSafeInteger(requestedPage)
    ? Math.max(1, Math.min(10000, requestedPage))
    : 1;

  const offset = (page - 1) * PAGE_SIZE;

  let query = supabase
    .from("communication_records")
    .select(
      "id,contact_id,channel,direction,purpose,subject,body,sender_address,recipient_address,status,created_at,sent_at,delivered_at,created_by",
      { count: "exact" }
    );

  if (channel) query = query.eq("channel", channel);
  if (direction) query = query.eq("direction", direction);
  if (status) query = query.eq("status", status);
  if (contact) query = query.eq("contact_id", contact);
  if (purpose) query = query.eq("purpose", purpose);

  const recordsResult = await query
    .order("created_at", { ascending: order === "oldest" })
    .order("id", { ascending: order === "oldest" })
    .range(offset, offset + PAGE_SIZE - 1);

  if (recordsResult.error) {
    throw new Error("Unable to load communications.");
  }

  const records =
    (recordsResult.data ?? []) as CommunicationRecord[];

  const contactIds = Array.from(
    new Set(
      records
        .map(record => record.contact_id)
        .filter(isCommunicationId)
    )
  );

  if (contact && !contactIds.includes(contact)) {
    contactIds.push(contact);
  }

  let contacts: CommunicationContact[] = [];

  if (contactIds.length) {
    let contactQuery = supabase
      .from("crm_contacts")
      .select("id,first_name,last_name,email,phone")
      .in("id", contactIds);

    if (role === "agent") {
      contactQuery = contactQuery.eq(
        "assigned_agent_id",
        user.id
      );
    }

    const result = await contactQuery;

    if (result.error) {
      throw new Error("Unable to load communication contacts.");
    }

    contacts = (result.data ?? []) as CommunicationContact[];
  }

  const counts = await Promise.all([
    supabase
      .from("communication_records")
      .select("id", { count: "exact", head: true }),

    supabase
      .from("communication_records")
      .select("id", { count: "exact", head: true })
      .eq("direction", "inbound"),

    supabase
      .from("communication_records")
      .select("id", { count: "exact", head: true })
      .eq("status", "queued"),

    supabase
      .from("communication_records")
      .select("id", { count: "exact", head: true })
      .eq("status", "draft"),
  ]);

  if (counts.some(result => result.error)) {
    throw new Error("Unable to load communication totals.");
  }

  const total = recordsResult.count ?? 0;

  return {
    records,
    currentUserId: user.id,
    contacts,
    total,
    page,
    totalPages: Math.max(
      1,
      Math.min(10000, Math.ceil(total / PAGE_SIZE))
    ),
    filters: { channel, direction, status, contact, purpose, order },
    statistics: {
      total: counts[0].count ?? 0,
      inbound: counts[1].count ?? 0,
      queued: counts[2].count ?? 0,
      drafts: counts[3].count ?? 0,
    },
  };
}