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
import { getSavedProperties } from "@/lib/supabase/saved-properties";
import { getPortalProfile } from "@/lib/supabase/profile";
import { fetchPropertyCardById } from "@/services/listings.service";

export const dynamic = "force-dynamic";

export default async function SavedPropertiesPage() {
  await getPortalProfile();

  const saved = await getSavedProperties().catch(() => null);

  const properties = [];

  for (const item of saved ?? []) {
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

    properties.push({
      item,
      property: verified ? property : null,
    });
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
            {saved.length} saved {saved.length === 1 ? "property" : "properties"}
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
    </div>
  );
}