import "server-only";

import { cache } from "react";
import { hasAccountAccess } from "@/lib/supabase/account-access";
import { createClient } from "@/lib/supabase/server";

export type SavedProperty = {
  listing_id: string;
  spark_id: string | null;
  listing_source: "active" | "my" | "rental" | null;
  created_at: string;
};

export const getSavedPropertiesContext = cache(async () => {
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

  return { supabase, user };
});

export const getSavedProperties = cache(
  async (): Promise<SavedProperty[]> => {
    const context = await getSavedPropertiesContext();

    if (!context) {
      return [];
    }

    const { data, error } = await context.supabase
      .from("saved_properties")
      .select("listing_id, spark_id, listing_source, created_at")
      .eq("user_id", context.user.id)
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error("Unable to load saved properties.");
    }

    return (data ?? []) as SavedProperty[];
  }
);

export const getSavedPropertyCount = cache(
  async (): Promise<number> => {
    const context = await getSavedPropertiesContext();

    if (!context) {
      return 0;
    }

    const { count, error } = await context.supabase
      .from("saved_properties")
      .select("listing_id", {
        count: "exact",
        head: true,
      })
      .eq("user_id", context.user.id);

    if (error) {
      throw new Error("Unable to count saved properties.");
    }

    return count ?? 0;
  }
);

export const SAVED_PROPERTIES_PAGE_SIZE = 12;

export type SavedPropertyPage = {
  items: SavedProperty[];
  total: number;
  page: number;
  pageCount: number;
};

export async function getSavedPropertyPage({
  page = 1,
  query = "",
  sort = "newest",
}: {
  page?: number;
  query?: string;
  sort?: "newest" | "oldest";
} = {}): Promise<SavedPropertyPage> {
  const context = await getSavedPropertiesContext();

  if (!context) {
    throw new Error("Authentication required.");
  }

  const search = query.trim().slice(0, 100);
  const requestedPage =
    Number.isSafeInteger(page) && page > 0 ? page : 1;

  function filteredQuery() {
    let request = context!.supabase
      .from("saved_properties")
      .select(
        "listing_id, spark_id, listing_source, created_at",
        { count: "exact" }
      )
      .eq("user_id", context!.user.id);

    if (search) {
      request = request.eq("listing_id", search);
    }

    return request;
  }

  const countResult = await filteredQuery().range(0, 0);

  if (countResult.error) {
    throw new Error("Unable to count saved properties.");
  }

  const total = countResult.count ?? 0;

  const pageCount = Math.max(
    1,
    Math.ceil(total / SAVED_PROPERTIES_PAGE_SIZE)
  );

  const currentPage = Math.min(requestedPage, pageCount);

  const offset =
    (currentPage - 1) * SAVED_PROPERTIES_PAGE_SIZE;

  if (total === 0) {
    return {
      items: [],
      total,
      page: 1,
      pageCount: 1,
    };
  }

  const { data, error } = await filteredQuery()
    .order("created_at", {
      ascending: sort === "oldest",
    })
    .order("listing_id", {
      ascending: true,
    })
    .range(
      offset,
      offset + SAVED_PROPERTIES_PAGE_SIZE - 1
    );

  if (error) {
    throw new Error("Unable to load saved properties.");
  }

  return {
    items: (data ?? []) as SavedProperty[],
    total,
    page: currentPage,
    pageCount,
  };
}