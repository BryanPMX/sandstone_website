import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Heart,
  Search,
  AlertCircle,
} from "lucide-react";

import { ListingCard } from "@/components/properties/ListingCard";
import { RemoveSavedPropertyButton } from "@/components/portal/RemoveSavedPropertyButton";
import { getSavedPropertyPage } from "@/lib/supabase/saved-properties";
import { getPortalProfile } from "@/lib/supabase/profile";
import { fetchPropertyCardById } from "@/services/listings.service";

export const dynamic = "force-dynamic";

type SearchParameters = {
  q?: string;
  sort?: string;
  page?: string;
};

export default async function SavedPropertiesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParameters>;
}) {
  await getPortalProfile();

  const params = await searchParams;

  const query =
    typeof params.q === "string"
      ? params.q.trim().slice(0, 100)
      : "";

  const sort =
    params.sort === "oldest" ? "oldest" : "newest";

  const requestedPage = Number(params.page ?? "1");

  const result = await getSavedPropertyPage({
    page: requestedPage,
    query,
    sort,
  }).catch(() => null);

  const saved = result?.items ?? null;

  function pageHref(page: number) {
    const next = new URLSearchParams();

    if (query) next.set("q", query);
    if (sort !== "newest") next.set("sort", sort);

    next.set("page", String(page));

    return `/portal/saved-properties?${next.toString()}`;
  }

  async function loadProperty(
    item: NonNullable<typeof saved>[number]
  ) {
    const source =
      item.listing_source === "active" ||
      item.listing_source === "my"
        ? item.listing_source
        : undefined;

    const property = await fetchPropertyCardById(
      item.listing_id,
      item.spark_id ?? undefined,
      source
    ).catch(() => null);

    const verified =
      property &&
      property.routeId === item.listing_id &&
      !/^demo-/i.test(property.routeId) &&
      (!item.spark_id || property.sparkId === item.spark_id);

    return {
      item,
      property: verified ? property : null,
    };
  }

  const properties: Awaited<
    ReturnType<typeof loadProperty>
  >[] = [];

  const items = saved ?? [];
  const concurrency = 4;

  for (
    let offset = 0;
    offset < items.length;
    offset += concurrency
  ) {
    const batch = await Promise.all(
      items
        .slice(offset, offset + concurrency)
        .map(loadProperty)
    );

    properties.push(...batch);
  }

  return (
    <div className="space-y-6">
      <Link
        href="/portal"
        className="inline-flex items-center gap-2 text-sm font-medium text-sandstone-navy hover:underline"
      >
        <ArrowLeft size={16} />
        Back to overview
      </Link>

      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sandstone-bronze">
            Your collection
          </p>

          <h1 className="mt-2 font-heading text-3xl font-bold text-sandstone-navy">
            Saved Properties
          </h1>

          <p className="mt-2 text-sm text-gray-600">
            Keep all the properties you love in one place.
          </p>
        </div>

        <Link
          href="/listings"
          className="inline-flex items-center gap-2 rounded-xl bg-sandstone-navy px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
        >
          <Search size={17} />
          Browse Properties
        </Link>
      </section>

      <section className="rounded-2xl border border-[#e5dfd7] bg-white p-5">
        <form
          method="get"
          action="/portal/saved-properties"
          className="grid gap-4 sm:grid-cols-[1fr_180px_auto]"
        >
          <label className="block">
            <span className="text-sm font-semibold text-sandstone-navy">
              Find a saved listing
            </span>

            <input
              type="search"
              name="q"
              defaultValue={query}
              maxLength={100}
              placeholder="Enter exact listing ID"
              className="mt-2 w-full rounded-xl border border-gray-200 px-4 py-3 text-sm focus:border-[#253471] focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-sandstone-navy">
              Sort by
            </span>

            <select
              name="sort"
              defaultValue={sort}
              className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm"
            >
              <option value="newest">Recently saved</option>
              <option value="oldest">Oldest saved</option>
            </select>
          </label>

          <button
            type="submit"
            className="self-end rounded-xl bg-sandstone-navy px-5 py-3 text-sm font-semibold text-white hover:opacity-90"
          >
            Apply
          </button>
        </form>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-gray-500">
            Search your collection using an exact listing ID.
          </p>

          {(query || sort !== "newest") && (
            <Link
              href="/portal/saved-properties"
              className="text-sm font-semibold text-sandstone-navy hover:underline"
            >
              Clear filters
            </Link>
          )}
        </div>
      </section>

      {saved === null ? (
        <section
          role="alert"
          className="rounded-2xl border border-gray-200 bg-white p-8 text-center"
        >
          <AlertCircle className="mx-auto text-sandstone-bronze" size={30} />
          <h2 className="mt-4 font-heading text-xl font-bold text-sandstone-navy">
            Unable to load saved properties
          </h2>
          <p className="mt-2 text-sm text-gray-600">
            Please refresh the page and try again.
          </p>
        </section>
      ) : saved.length === 0 && query ? (
        <section className="rounded-2xl border border-gray-200 bg-white p-10 text-center">
          <Search
            size={30}
            className="mx-auto text-sandstone-bronze"
            aria-hidden="true"
          />

          <h2 className="mt-4 text-xl font-semibold text-sandstone-navy">
            No matching saved properties
          </h2>

          <p className="mt-3 text-sm text-gray-500">
            No saved listing matches the ID you entered.
          </p>

          <Link
            href="/portal/saved-properties"
            className="mt-5 inline-flex rounded-xl bg-sandstone-navy px-5 py-3 text-sm font-semibold text-white"
          >
            View all saved properties
          </Link>
        </section>
      ) : saved.length === 0 ? (
        <section className="rounded-2xl border border-gray-200 bg-white px-6 py-16 text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-sandstone-off-white">
            <Heart size={34} className="text-sandstone-navy" />
          </div>

          <h2 className="mt-6 font-heading text-2xl font-bold text-sandstone-navy">
            No saved properties yet
          </h2>

          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-gray-600">
            Explore our available listings and tap the heart on any
            property you love. Your favorites will appear here.
          </p>

          <Link
            href="/listings"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-sandstone-navy px-6 py-3 text-sm font-semibold text-white hover:opacity-90"
          >
            Explore Properties
            <ArrowRight size={17} />
          </Link>
        </section>
      ) : (
        <section className="space-y-4">
          <p className="text-sm font-medium text-gray-600">
            {result?.total ?? saved.length} saved{" "}
            {(result?.total ?? saved.length) === 1
              ? "property"
              : "properties"}
          </p>

          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {properties.map(({ item, property }) => (
              <article
                key={item.listing_id}
                className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm"
              >
                {property ? (
                  <ListingCard property={property} />
                ) : (
                  <div className="flex min-h-56 flex-col items-center justify-center bg-sandstone-off-white p-6 text-center">
                    <AlertCircle
                      size={28}
                      className="text-sandstone-bronze"
                    />
                    <h3 className="mt-3 font-semibold text-sandstone-navy">
                      Listing currently unavailable
                    </h3>
                    <p className="mt-2 text-xs text-gray-600">
                      This listing may be off the market or temporarily unavailable.
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 p-3">
                  <span className="text-xs text-gray-500">
                    Saved {new Date(item.created_at).toLocaleDateString("en-US")}
                  </span>

                  <RemoveSavedPropertyButton
                    listingId={item.listing_id}
                  />
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {result && result.pageCount > 1 && (
        <nav
          aria-label="Saved property pages"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4"
        >
          {result.page > 1 ? (
            <Link
              href={pageHref(result.page - 1)}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-sandstone-navy"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Previous
            </Link>
          ) : (
            <span className="px-4 py-2 text-sm text-gray-400">
              Previous
            </span>
          )}

          <p className="text-sm text-gray-600">
            Page {result.page} of {result.pageCount}
          </p>

          {result.page < result.pageCount ? (
            <Link
              href={pageHref(result.page + 1)}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-sandstone-navy"
            >
              Next
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          ) : (
            <span className="px-4 py-2 text-sm text-gray-400">
              Next
            </span>
          )}
        </nav>
      )}

      <section className="rounded-2xl border border-[#e5dfd7] bg-[#f8f6f3] p-6">
        <h2 className="text-lg font-semibold text-sandstone-navy">
          Ready for your next move?
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-gray-600">
          Explore more properties, manage your showing requests,
          or discuss your favorites with your Sandstone team.
        </p>

        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/listings"
            className="rounded-xl bg-sandstone-navy px-4 py-3 text-sm font-semibold text-white"
          >
            Browse listings
          </Link>

          <Link
            href="/portal/showings"
            className="rounded-xl border border-[#d0ae8c] bg-white px-4 py-3 text-sm font-semibold text-sandstone-navy"
          >
            My showings
          </Link>

          <Link
            href="/portal/messages"
            className="rounded-xl border border-[#d0ae8c] bg-white px-4 py-3 text-sm font-semibold text-sandstone-navy"
          >
            Message my team
          </Link>
        </div>
      </section>
    </div>
  );
}