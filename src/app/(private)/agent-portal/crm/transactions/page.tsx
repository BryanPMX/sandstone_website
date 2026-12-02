import Link from "next/link";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import {
    transactionFields,
    TransactionStatus,
    money,
    dateLabel,
    panelClass,
} from "./components";
import type { Transaction } from "./components";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

const STATUSES = [
    "pending",
    "under_contract",
    "closed",
    "cancelled",
];

export default async function AgentTransactionsPage({
    searchParams,
}: {
    searchParams: Promise<{
        status?: string;
        type?: string;
        q?: string;
        page?: string;
    }>;
}) {
    const { supabase } = await requireAgentSession();
    const params = await searchParams;

    const status = STATUSES.includes(params.status ?? "")
        ? params.status!
        : "";

    const type = ["buyer", "seller", "other"].includes(params.type ?? "")
        ? params.type!
        : "";

    const q = (params.q ?? "")
        .trim()
        .slice(0, 100)
        .replace(/[%_*\\]/g, " ");

    const requestedPage = Number(params.page ?? "1");

    const page =
        Number.isSafeInteger(requestedPage) && requestedPage > 0
            ? Math.min(requestedPage, 10000)
            : 1;

    async function countStatus(value: string) {
        const response = await supabase
            .from("crm_transactions")
            .select("id", { count: "exact", head: true })
            .eq("status", value);

        if (response.error) {
            throw new Error("Unable to load transaction totals.");
        }

        return response.count ?? 0;
    }

    let query = supabase
        .from("crm_transactions")
        .select(transactionFields, { count: "exact" });

    if (status) query = query.eq("status", status);
    if (type) query = query.eq("transaction_type", type);

    if (q) {
        query = query.ilike("property_address", `%${q}%`);
    }

    const [response, pending, underContract, closed, cancelled] =
        await Promise.all([
            query
                .order("updated_at", { ascending: false })
                .order("id")
                .range(
                    (page - 1) * PAGE_SIZE,
                    page * PAGE_SIZE - 1
                ),
            countStatus("pending"),
            countStatus("under_contract"),
            countStatus("closed"),
            countStatus("cancelled"),
        ]);

    if (response.error) {
        throw new Error("Unable to load assigned transactions.");
    }

    const rows = (response.data ?? []) as Transaction[];

    const opportunityIds = Array.from(
        new Set(rows.map(item => item.opportunity_id))
    );

    const opportunities = new Map<string, {
        title: string;
        contact_id: string;
    }>();

    if (opportunityIds.length) {
        const result = await supabase
            .from("crm_opportunities")
            .select("id, title, contact_id")
            .in("id", opportunityIds);

        if (result.error) {
            throw new Error("Unable to load transaction opportunities.");
        }

        for (const item of result.data ?? []) {
            opportunities.set(item.id, {
                title: item.title,
                contact_id: item.contact_id,
            });
        }
    }

    const visible = rows.filter(
        item => opportunities.has(item.opportunity_id)
    );

    const pages = Math.max(
        1,
        Math.ceil((response.count ?? 0) / PAGE_SIZE)
    );

    function pageLink(number: number) {
        return `/agent-portal/crm/transactions?${
            new URLSearchParams({
                status,
                type,
                q,
                page: String(number),
            })
        }`;
    }

    return (
        <div className="space-y-6">
            <header className="rounded-xl bg-[#253471] p-6 text-white">
                <Link href="/agent-portal/crm" className="text-sm text-[#d0ae8c]">
                    Back to My CRM
                </Link>

                <h1 className="mt-3 text-2xl font-semibold">
                    My transactions
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    Monitor transactions associated with your assigned contacts.
                </p>

                <Link
                    href="/agent-portal/crm/transactions/deadlines"
                    className="mt-5 inline-block rounded-lg bg-white px-4 py-2 text-sm font-medium text-[#253471]"
                >
                    View transaction deadlines
                </Link>
            </header>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                    ["Pending", pending, "pending"],
                    ["Under contract", underContract, "under_contract"],
                    ["Closed", closed, "closed"],
                    ["Cancelled", cancelled, "cancelled"],
                ].map(([label, value, key]) => (
                    <Link
                        key={key}
                        href={`/agent-portal/crm/transactions?status=${key}`}
                        className={`${panelClass} hover:bg-[#f8f6f3]`}
                    >
                        <p className="text-sm text-gray-500">{label}</p>
                        <p className="mt-2 text-3xl font-semibold text-[#253471]">
                            {value}
                        </p>
                    </Link>
                ))}
            </section>

            <form method="get" className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4">
                <label className="space-y-1 text-sm">
                    <span className="block">Status</span>
                    <select name="status" defaultValue={status} className="rounded-lg border px-3 py-2">
                        <option value="">All statuses</option>
                        {STATUSES.map(item => (
                            <option key={item} value={item}>
                                {item.replaceAll("_", " ")}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="space-y-1 text-sm">
                    <span className="block">Transaction type</span>
                    <select name="type" defaultValue={type} className="rounded-lg border px-3 py-2">
                        <option value="">All types</option>
                        <option value="buyer">Buyer</option>
                        <option value="seller">Seller</option>
                        <option value="other">Other</option>
                    </select>
                </label>

                <input
                    name="q"
                    defaultValue={q}
                    maxLength={100}
                    aria-label="Search property address"
                    placeholder="Search property address"
                    className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm"
                />

                <button className="rounded-lg bg-[#253471] px-4 py-2 text-sm text-white">
                    Apply filters
                </button>

                <Link href="/agent-portal/crm/transactions" className="pb-2 text-sm text-gray-500">
                    Reset
                </Link>
            </form>

            <section className="overflow-hidden rounded-xl border bg-white">
                <header className="border-b p-5">
                    <h2 className="font-semibold text-[#253471]">
                        Assigned transactions
                    </h2>

                    <p className="mt-1 text-sm text-gray-500">
                        {response.count ?? 0} matching transactions
                    </p>
                </header>

                <div className="divide-y">
                    {visible.map(item => (
                        <article key={item.id} className="space-y-4 p-5">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <Link
                                        href={`/agent-portal/crm/transactions/${item.id}`}
                                        className="font-semibold text-[#253471] hover:underline"
                                    >
                                        {item.property_address}
                                    </Link>

                                    <p className="mt-1 text-sm text-gray-500">
                                        {opportunities.get(item.opportunity_id)?.title}
                                    </p>

                                    <p className="mt-1 text-xs capitalize text-gray-500">
                                        {item.transaction_type} transaction
                                    </p>
                                </div>

                                <TransactionStatus status={item.status} />
                            </div>

                            <div className="grid gap-3 text-sm sm:grid-cols-3">
                                <div>
                                    <p className="text-gray-500">Contract price</p>
                                    <p className="font-medium">{money(item.contract_price)}</p>
                                </div>

                                <div>
                                    <p className="text-gray-500">Expected closing</p>
                                    <p className="font-medium">{dateLabel(item.expected_close_date)}</p>
                                </div>

                                <div>
                                    <p className="text-gray-500">Inspection deadline</p>
                                    <p className="font-medium">{dateLabel(item.inspection_deadline)}</p>
                                </div>
                            </div>

                            <Link
                                href={`/agent-portal/crm/transactions/${item.id}`}
                                className="inline-block rounded-lg border px-4 py-2 text-sm font-medium text-[#253471]"
                            >
                                View transaction
                            </Link>
                        </article>
                    ))}

                    {!visible.length && (
                        <p className="p-10 text-center text-sm text-gray-500">
                            No assigned transactions match your filters.
                        </p>
                    )}
                </div>

                <footer className="flex items-center justify-between border-t p-4 text-sm">
                    {page > 1 ? (
                        <Link href={pageLink(page - 1)}>Previous</Link>
                    ) : <span />}

                    <span className="text-gray-500">
                        Page {page} of {pages}
                    </span>

                    {page < pages ? (
                        <Link href={pageLink(page + 1)}>Next</Link>
                    ) : <span />}
                </footer>
            </section>

            <p className="text-xs text-gray-500">
                Transaction changes and closing decisions are managed by the owner.
            </p>
        </div>
    );
}