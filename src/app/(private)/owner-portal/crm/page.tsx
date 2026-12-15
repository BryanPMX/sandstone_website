import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export const dynamic = "force-dynamic";

export default async function OwnerCrmPage() {
    const { supabase } = await requireOwnerSession();

    const tables = [
        ["Contacts", "crm_contacts"],
        ["Leads", "crm_leads"],
        ["Opportunities", "crm_opportunities"],
        ["Transactions", "crm_transactions"],
    ] as const;

    const counts = await Promise.all(
        tables.map(([, table]) => {
            const query = supabase.from(table).select("id", {
                count: "exact",
                head: true,
            });

            return table === "crm_leads"
                ? query.is("deleted_at", null)
                : query;
        })
    );

    if (counts.some(result => result.error)) {
        throw new Error("Unable to load CRM metrics.");
    }

    return (
        <div className="space-y-8">
            <header className="rounded-2xl bg-[#253471] p-8 text-white">
                <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
                    Sandstone Real Estate Group
                </p>

                <h1 className="mt-3 text-3xl font-semibold">
                    Customer Relationship Management
                </h1>

                <p className="mt-3 text-sm text-white/75">
                    Manage brokerage relationships and sales activity
                    from one centralized workspace.
                </p>
            </header>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {tables.map(([label], index) => (
                    <div key={label} className="rounded-xl border bg-white p-5">
                        <p className="text-sm text-gray-500">{label}</p>
                        <p className="mt-2 text-3xl font-semibold text-[#253471]">
                            {counts[index].count ?? 0}
                        </p>
                    </div>
                ))}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
                <article className="rounded-xl border bg-white p-6">
                    <h2 className="text-lg font-semibold text-[#253471]">
                        Contact management
                    </h2>

                    <p className="mt-2 text-sm text-gray-500">
                        Create contacts, link registered clients,
                        assign agents and manage relationships.
                    </p>

                    <Link
                        href="/owner-portal/crm/contacts"
                        className="mt-5 inline-block rounded-lg bg-[#253471] px-4 py-3 text-sm text-white"
                    >
                        Open contact directory
                    </Link>
                </article>

                <article className="rounded-xl border bg-white p-6">
                    <h2 className="text-lg font-semibold text-[#253471]">
                        Lead management
                    </h2>

                    <p className="mt-2 text-sm text-gray-500">
                        Qualify leads, schedule follow-ups and convert
                        prospects into sales opportunities.
                    </p>

                    <Link
                        href="/owner-portal/crm/leads"
                        className="mt-5 inline-block rounded-lg bg-[#253471] px-4 py-3 text-sm text-white"
                    >
                        Open lead directory
                    </Link>
                </article>

                <article className="rounded-xl border bg-white p-6">
                    <h2 className="text-lg font-semibold text-[#253471]">
                        Sales pipelines
                    </h2>

                    <p className="mt-2 text-sm text-gray-500">
                        Configure buyer, seller and custom sales pipelines,
                        stage ordering and conversion probabilities.
                    </p>

                    <Link
                        href="/owner-portal/crm/pipelines"
                        className="mt-5 inline-block rounded-lg bg-[#253471] px-4 py-3 text-sm text-white"
                    >
                        Configure sales pipelines
                    </Link>
                </article>

                <article className="rounded-xl border bg-white p-6">
                    <h2 className="text-lg font-semibold text-[#253471]">
                        Opportunity board
                    </h2>

                    <p className="mt-2 text-sm text-gray-500">
                        Track sales opportunities, move deals between stages
                        and monitor weighted pipeline forecasts.
                    </p>

                    <Link
                        href="/owner-portal/crm/board"
                        className="mt-5 inline-block rounded-lg bg-[#253471] px-4 py-3 text-sm text-white"
                    >
                        Open opportunity board
                    </Link>
                </article>

                <article className="rounded-xl border bg-white p-6">
                    <h2 className="font-semibold text-[#253471]">
                        Transactions
                    </h2>

                    <p className="mt-2 text-sm text-gray-500">
                        Manage contracts, closing progress,
                        transaction values and gross commissions.
                    </p>

                    <Link
                        href="/owner-portal/crm/transactions"
                        className="mt-4 inline-block rounded-lg bg-[#253471] px-4 py-2 text-sm font-medium text-white"
                    >
                        Open transactions
                    </Link>
                </article>
            </div>
        </div>
    );
}