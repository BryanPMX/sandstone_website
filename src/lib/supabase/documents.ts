import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { hasAccountAccess } from "@/lib/supabase/account-access";

export type DocumentCategory =
  | "purchase_agreement"
  | "listing_agreement"
  | "disclosure"
  | "inspection"
  | "financing"
  | "closing"
  | "other";

export type DocumentStatus =
  | "available"
  | "needs_review"
  | "completed";

export type ClientDocument = {
  id: string;
  title: string;
  description: string | null;
  category: DocumentCategory;
  file_name: string;
  file_size: number;
  mime_type: string;
  status: DocumentStatus;
  created_at: string;
  updated_at: string;
};

const documentFields =
  "id, title, description, category, file_name, file_size, mime_type, status, created_at, updated_at";

export const DOCUMENT_BUCKET = "client-documents";

export const MAX_DOCUMENT_SIZE = 26214400;

export function isDocumentId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export async function getDocumentSession() {
  const supabase = await createClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (
    error ||
    !user ||
    user.is_anonymous ||
    !user.email_confirmed_at
  ) {
    return null;
  }

  if (!(await hasAccountAccess(supabase))) {
    return null;
  }

  const { data: role, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (roleError || role?.role !== "client") {
    return null;
  }

  return { supabase, user };
}

async function requireDocumentSession() {
  const session = await getDocumentSession();

  if (!session) {
    throw new Error("Authentication required.");
  }

  return session;
}

export const getClientDocuments = cache(async () => {
  const { supabase, user } = await requireDocumentSession();

  const { data, error } = await supabase
    .from("client_documents")
    .select(documentFields)
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(0, 99);

  if (error) {
    throw new Error("Unable to load documents.");
  }

  return (data ?? []) as ClientDocument[];
});

export const getClientDocument = cache(async (id: string) => {
  if (!isDocumentId(id)) {
    return null;
  }

  const { supabase, user } = await requireDocumentSession();

  const { data, error } = await supabase
    .from("client_documents")
    .select(documentFields)
    .eq("user_id", user.id)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new Error("Unable to load document.");
  }

  return data as ClientDocument | null;
});

async function countDocuments(status?: DocumentStatus) {
  const { supabase, user } = await requireDocumentSession();

  let query = supabase
    .from("client_documents")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);

  if (status) {
    query = query.eq("status", status);
  }

  const { count, error } = await query;

  if (error || count === null) {
    throw new Error("Unable to load document count.");
  }

  return count;
}

export const getDocumentCount = cache(async () => {
  return countDocuments();
});

export const getNeedsReviewDocumentCount = cache(async () => {
  return countDocuments("needs_review");
});

export const getCompletedDocumentCount = cache(async () => {
  return countDocuments("completed");
});

export const getDocumentSummary = cache(async () => {
  const [total, needsReview, completed] = await Promise.all([
    getDocumentCount(),
    getNeedsReviewDocumentCount(),
    getCompletedDocumentCount(),
  ]);

  return { total, needsReview, completed };
});

export type ClientDocumentFilters = {
  search?: string;
  category?: DocumentCategory;
  status?: DocumentStatus;
  page?: number;
};

export const CLIENT_DOCUMENT_PAGE_SIZE = 25;

export const getFilteredClientDocuments = cache(
  async (
    search: string,
    category: DocumentCategory | undefined,
    status: DocumentStatus | undefined,
    page: number
  ) => {
    const { supabase, user } = await requireDocumentSession();

    const safePage = Number.isSafeInteger(page)
      ? Math.max(1, Math.min(10000, page))
      : 1;

    const normalizedSearch = search.trim().slice(0, 100);

    let query = supabase
      .from("client_documents")
      .select(documentFields, { count: "exact" })
      .eq("user_id", user.id);

    if (category) {
      query = query.eq("category", category);
    }

    if (status) {
      query = query.eq("status", status);
    }

    if (normalizedSearch) {
      const literalSearch = normalizedSearch.replace(
        /[\\%_]/g,
        (character) => `\\${character}`
      );

      query = query.ilike("title", `%${literalSearch}%`);
    }

    const start = (safePage - 1) * CLIENT_DOCUMENT_PAGE_SIZE;

    const { data, count, error } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + CLIENT_DOCUMENT_PAGE_SIZE - 1);

    if (error || count === null) {
      throw new Error("Unable to load filtered documents.");
    }

    return {
      documents: (data ?? []) as ClientDocument[],
      total: count,
      page: safePage,
      pageSize: CLIENT_DOCUMENT_PAGE_SIZE,
      totalPages: Math.max(
        1,
        Math.ceil(count / CLIENT_DOCUMENT_PAGE_SIZE)
      ),
    };
  }
);