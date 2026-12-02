import "server-only";

import { requireOwnerSession } from "./owner-session";

type Contact = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  status: string;
};

type DuplicateGroup = {
  kind: "email" | "phone";
  value: string;
  contacts: Contact[];
};

function normalizeEmail(value: string | null) {
  const email = value?.trim().toLowerCase() ?? "";

  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : "";
}

function normalizePhone(value: string | null) {
  const phone = value?.trim() ?? "";

  if (!/^\+?[\d\s().-]+$/.test(phone)) {
    return "";
  }

  const digits = phone.replace(/\D/g, "");

  if (phone.startsWith("+")) {
    return digits.length >= 8 && digits.length <= 15
      ? `+${digits}`
      : "";
  }

  if (digits.length === 10) {
    return `+1${digits}`;
  }

  if (digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`;
  }

  return "";
}

export async function loadCrmDuplicateReview() {
  const { supabase } = await requireOwnerSession();

  const limit = 10000;
  const batchSize = 500;

  const candidateFilter =
    "email.not.is.null,phone.not.is.null";

  const [totalResult, candidateResult] = await Promise.all([
    supabase
      .from("crm_contacts")
      .select("id", { count: "exact", head: true }),

    supabase
      .from("crm_contacts")
      .select("id", { count: "exact", head: true })
      .or(candidateFilter),
  ]);

  if (
    totalResult.error ||
    candidateResult.error ||
    totalResult.count === null ||
    candidateResult.count === null
  ) {
    throw new Error("Unable to count CRM contacts.");
  }

  const total = totalResult.count;
  const candidateCount = candidateResult.count;

  if (candidateCount > total) {
    throw new Error("Contact records changed during review.");
  }

  if (candidateCount > limit) {
    return {
      limited: true,
      scanned: 0,
      total,
      groups: [] as DuplicateGroup[],
    };
  }

  const contacts = new Map<string, Contact>();

  let cursor: string | null = null;

  while (contacts.size < candidateCount) {
    let query = supabase
      .from("crm_contacts")
      .select("id,first_name,last_name,email,phone,status")
      .or(candidateFilter)
      .order("id", { ascending: true })
      .limit(batchSize);

    if (cursor !== null) {
      query = query.gt("id", cursor);
    }

    const result = await query;

    if (result.error) {
      throw new Error("Unable to review CRM contacts.");
    }

    const rows = result.data ?? [];

    if (rows.length === 0) {
      break;
    }

    for (const contact of rows) {
      if (contacts.has(contact.id)) {
        throw new Error("Duplicate review cursor changed.");
      }

      contacts.set(contact.id, contact);
    }

    if (contacts.size > limit) {
      throw new Error("Duplicate review limit exceeded.");
    }

    const nextCursor = rows[rows.length - 1].id;

    if (nextCursor === cursor) {
      throw new Error("Duplicate review cursor did not advance.");
    }

    cursor = nextCursor;
  }

  if (contacts.size !== candidateCount) {
    throw new Error("Contact records changed during review.");
  }

  const matches = new Map<string, DuplicateGroup>();

  for (const contact of contacts.values()) {
    const values = [
      ["email", normalizeEmail(contact.email)],
      ["phone", normalizePhone(contact.phone)],
    ] as const;

    for (const [kind, value] of values) {
      if (!value) continue;

      const key = `${kind}:${value}`;

      const group: DuplicateGroup = matches.get(key) ?? {
        kind,
        value,
        contacts: [],
      };

      group.contacts.push(contact);
      matches.set(key, group);
    }
  }

  const groups = [...matches.values()]
    .filter(group => group.contacts.length > 1)
    .sort(
      (a, b) =>
        b.contacts.length - a.contacts.length ||
        a.kind.localeCompare(b.kind) ||
        a.value.localeCompare(b.value)
    );

  return {
    limited: false,
    scanned: contacts.size,
    total,
    groups,
  };
}