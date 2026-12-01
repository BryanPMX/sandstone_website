import Link from "next/link";
import { notFound } from "next/navigation";
import { getOwnerClient } from "@/lib/supabase/owner-clients";
import { fetchVerifiedMapPropertyCards } from "@/services/listings.service";

export const dynamic = "force-dynamic";

export default async function OwnerClientPropertiesPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        notFound();
    }

    const client = await getOwnerClient(id);

    if (!client) notFound();

    const listings = new Map<string, string>();
    let lookupFailed = false;

    if (client.saved.length || client.showings.length) {
        try {
            const verified = await fetchVerifiedMapPropertyCards("active");

            for (const property of verified) {
                if (property.mapAddress) {
                    listings.set(
                        property.routeId,
                        property.mapAddress
                    );
                }
            }
        } catch {
            lookupFailed = true;
        }
    }

    const panel = "rounded-xl border bg-white p-5";

    return (
        <div className="space-y-8">
            <Link
                href={`/owner-portal/clients/${id}`}
                className="text-sm text-[#253471] hover:underline"
            >
                Back to client record
            </Link>

            <header>
                <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                    Property oversight
                </p>

                <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
                    Client property portfolio
                </h1>

                <p className="mt-2 text-sm text-gray-500">
                    {client.profile.first_name} {client.profile.last_name}
                </p>
            </header>

            <div className="grid gap-4 sm:grid-cols-3">
                {[
                    ["Saved listings", client.saved.length],
                    ["Tracked properties", client.properties.length],
                    ["Showing requests", client.showings.length],
                ].map(([label, count]) => (
                    <div key={label} className={panel}>
                        <p className="text-sm text-gray-500">{label}</p>
                        <p className="mt-2 text-3xl font-semibold text-[#253471]">
                            {count}
                        </p>
                    </div>
                ))}
            </div>

            {lookupFailed && (
                <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                    Verified MLS information is temporarily unavailable.
                    Existing client records remain accessible.
                </div>
            )}

            <section className="space-y-3">
                <h2 className="text-xl font-semibold text-[#253471]">
                    Saved MLS listings
                </h2>

                {client.saved.map((row, index) => {
                    const address = listings.get(row.listing_id);

                    return (
                        <article
                            key={`${row.listing_id}-${index}`}
                            className={panel}
                        >
                            <h3 className="font-semibold text-[#253471]">
                                {address ?? "Listing address unavailable"}
                            </h3>

                            <p className="mt-1 text-sm text-gray-500">
                                Listing ID: {row.listing_id}
                            </p>

                            <p className="mt-2 text-xs text-gray-500">
                                {address
                                    ? "Matched to verified active MLS data"
                                    : "Not matched to current active MLS data"}
                            </p>

                            <p className="mt-2 text-xs text-gray-500">
                                Saved {new Date(row.created_at).toLocaleDateString()}
                            </p>
                        </article>
                    );
                })}

                {!client.saved.length && (
                    <p className={panel}>No saved listings.</p>
                )}
            </section>

            <section className="space-y-3">
                <h2 className="text-xl font-semibold text-[#253471]">
                    Tracked client properties
                </h2>

                {client.properties.map(row => (
                    <article key={row.id} className={panel}>
                        <h3 className="font-semibold text-[#253471]">
                            {row.street_address}
                        </h3>

                        <p className="mt-1 text-sm text-gray-500">
                            {row.city}, {row.state} {row.postal_code}
                        </p>

                        <div className="mt-3 flex flex-wrap gap-2 text-xs">
                            {[row.source, row.purpose, row.property_type]
                                .filter(Boolean)
                                .map((value, index) => (
                                    <span
                                        key={index}
                                        className="rounded-full bg-[#f8f6f3] px-3 py-1 capitalize text-[#253471]"
                                    >
                                        {String(value).replaceAll("_", " ")}
                                    </span>
                                ))}
                        </div>

                        {row.estimated_value != null && (
                            <p className="mt-3 font-medium text-[#253471]">
                                Estimated value: {new Intl.NumberFormat("en-US", {
                                    style: "currency",
                                    currency: "USD",
                                    maximumFractionDigits: 0,
                                }).format(Number(row.estimated_value))}
                            </p>
                        )}

                        {row.notes && (
                            <p className="mt-3 whitespace-pre-wrap text-sm text-gray-600">
                                {row.notes}
                            </p>
                        )}
                    </article>
                ))}

                {!client.properties.length && (
                    <p className={panel}>No tracked properties.</p>
                )}
            </section>

            <section className="space-y-3">
                <h2 className="text-xl font-semibold text-[#253471]">
                    Property showing history
                </h2>

                {client.showings.map(row => (
                    <article key={row.id} className={panel}>
                        <h3 className="font-semibold text-[#253471]">
                            {listings.get(row.listing_id)
                                ?? "Listing address unavailable"}
                        </h3>

                        <p className="mt-1 text-sm text-gray-500">
                            Listing ID: {row.listing_id}
                        </p>

                        <p className="mt-2 text-sm capitalize">
                            Status: {row.status}
                        </p>

                        {row.confirmed_at && (
                            <p className="mt-2 text-sm text-gray-500">
                                Appointment: {new Intl.DateTimeFormat("en-US", {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                    timeZone: "America/Denver",
                                }).format(new Date(row.confirmed_at))} MT
                            </p>
                        )}
                    </article>
                ))}

                {!client.showings.length && (
                    <p className={panel}>No showing requests.</p>
                )}

                <Link
                    href="/owner-portal/operations/manage#showings"
                    className="inline-block rounded-lg bg-[#253471] px-4 py-3 text-sm text-white"
                >
                    Manage showing appointments
                </Link>
            </section>

            <p className="text-xs text-gray-500">
                MLS addresses are matched against verified active listings.
                Historical or unavailable listings retain their original identifiers.
                No demonstration listing data is substituted.
            </p>
        </div>
    );
}