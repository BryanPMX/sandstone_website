import Link from "next/link";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import {
    todayKey,
    addDays,
    dateLabel,
    panelClass,
} from "../components";

export const dynamic = "force-dynamic";

type Deadline = {
    transaction_id: string;
    property_address: string;
    type: string;
    date: string;
};

const LIMIT = 10000;
const BATCH = 500;
const PAGE_SIZE = 100;

export default async function AgentDeadlinesPage({
    searchParams,
}: {
    searchParams: Promise<{
        period?: string;
        type?: string;
        page?: string;
    }>;
}) {
    const { supabase } = await requireAgentSession();
    const params = await searchParams;

    const today = todayKey();
    const nextSeven = addDays(today, 7);

    const period = ["past", "today", "upcoming", "later"].includes(
        params.period ?? ""
    ) ? params.period! : "";

    const type = ["inspection", "financing", "closing"].includes(
        params.type ?? ""
    ) ? params.type! : "";

    const deadlines: Deadline[] = [];
    let loaded = 0;

    for (let offset = 0; offset < LIMIT; offset += BATCH) {
        const response = await supabase
            .from("crm_transactions")
            .select(
                "id, property_address, inspection_deadline, financing_deadline, expected_close_date"
            )
            .in("status", ["pending", "under_contract"])
            .order("id")
            .range(offset, offset + BATCH - 1);

        if (response.error) {
            throw new Error("Unable to load transaction deadlines.");
        }

        const rows = response.data ?? [];
        loaded += rows.length;

        for (const item of rows) {
            const dates = [
                ["inspection", item.inspection_deadline],
                ["financing", item.financing_deadline],
                ["closing", item.expected_close_date],
            ];

            for (const [kind, date] of dates) {
                if (date) {
                    deadlines.push({
                        transaction_id: item.id,
                        property_address: item.property_address,
                        type: kind,
                        date,
                    });
                }
            }
        }

        if (rows.length < BATCH) break;
    }

    function classify(date: string) {
        if (date < today) return "past";
        if (date === today) return "today";
        if (date <= nextSeven) return "upcoming";
        return "later";
    }

    const counts = {
        past: deadlines.filter(item => classify(item.date) === "past").length,
        today: deadlines.filter(item => classify(item.date) === "today").length,
        upcoming: deadlines.filter(item => classify(item.date) === "upcoming").length,
        later: deadlines.filter(item => classify(item.date) === "later").length,
    };

    const filtered = deadlines
        .filter(item =>
            (!period || classify(item.date) === period)
            && (!type || item.type === type)
        )
        .sort((a, b) =>
            a.date.localeCompare(b.date)
            || a.transaction_id.localeCompare(b.transaction_id)
            || a.type.localeCompare(b.type)
        );

    const pages = Math.max(
        1,
        Math.ceil(filtered.length / PAGE_SIZE)
    );

    const requestedPage = Number(params.page ?? "1");

    const page =
        Number.isSafeInteger(requestedPage) && requestedPage > 0
            ? Math.min(requestedPage, pages)
            : 1;

    const visible = filtered.slice(
        (page - 1) * PAGE_SIZE,
        page * PAGE_SIZE
    );

    function pageLink(number: number) {
        return `/agent-portal/crm/transactions/deadlines?${
            new URLSearchParams({
                period,
                type,
                page: String(number),
            })
        }`;
    }

    return (
        <div className="space-y-6">
            <header className="rounded-xl bg-[#253471] p-6 text-white">
                <Link
                    href="/agent-portal/crm/transactions"
                    className="text-sm text-[#d0ae8c]"
                >
                    Back to My Transactions
                </Link>

                <h1 className="mt-3 text-2xl font-semibold">
                    Transaction deadlines
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    Inspection, financing and closing dates for active assigned transactions.
                </p>

                <p className="mt-3 text-xs text-white/60">
                    Mountain Time
                </p>
            </header>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                    ["Past dates", counts.past, "past"],
                    ["Today", counts.today, "today"],
                    ["Next 7 days", counts.upcoming, "upcoming"],
                    ["Later", counts.later, "later"],
                ].map(([label, value, key]) => (
                    <Link
                        key={key}
                        href={`/agent-portal/crm/transactions/deadlines?period=${key}`}
                        className={`${panelClass} hover:bg-[#f8f6f3]`}
                    >
                        <p className="text-sm text-gray-500">{label}</p>

                        <p className={`mt-2 text-3xl font-semibold ${
                            key === "past" ? "text-red-700" : "text-[#253471]"
                        }`}>
                            {value}
                        </p>
                    </Link>
                ))}
            </section>

            {loaded >= LIMIT && (
                <p className="rounded-lg border bg-amber-50 p-4 text-sm">
                    Results are limited to 10,000 active transactions.
                    Counts reflect loaded records.
                </p>
            )}

            <form method="get" className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4">
                <label className="space-y-1 text-sm">
                    <span className="block">Period</span>
                    <select name="period" defaultValue={period} className="rounded-lg border px-3 py-2">
                        <option value="">All dates</option>
                        <option value="past">Past dates</option>
                        <option value="today">Today</option>
                        <option value="upcoming">Next 7 days</option>
                        <option value="later">Later</option>
                    </select>
                </label>

                <label className="space-y-1 text-sm">
                    <span className="block">Deadline type</span>
                    <select name="type" defaultValue={type} className="rounded-lg border px-3 py-2">
                        <option value="">All types</option>
                        <option value="inspection">Inspection</option>
                        <option value="financing">Financing</option>
                        <option value="closing">Closing</option>
                    </select>
                </label>

                <button className="rounded-lg bg-[#253471] px-4 py-2 text-sm text-white">
                    Apply filters
                </button>
            </form>

            <section className="overflow-hidden rounded-xl border bg-white">
                <header className="border-b p-5">
                    <h2 className="font-semibold text-[#253471]">
                        Scheduled deadlines
                    </h2>

                    <p className="mt-1 text-sm text-gray-500">
                        {filtered.length} matching dates
                    </p>
                </header>

                <div className="divide-y">
                    {visible.map(item => (
                        <article
                            key={`${item.transaction_id}-${item.type}`}
                            className="flex flex-wrap items-center justify-between gap-4 p-5"
                        >
                            <div>
                                <Link
                                    href={`/agent-portal/crm/transactions/${item.transaction_id}`}
                                    className="font-semibold text-[#253471] hover:underline"
                                >
                                    {item.property_address}
                                </Link>

                                <p className="mt-1 text-sm capitalize text-gray-500">
                                    {item.type} deadline
                                </p>
                            </div>

                            <p className={
                                item.date < today
                                    ? "font-semibold text-red-700"
                                    : "font-medium text-[#253471]"
                            }>
                                {dateLabel(item.date)}
                            </p>
                        </article>
                    ))}

                    {!visible.length && (
                        <p className="p-10 text-center text-sm text-gray-500">
                            No deadlines match your filters.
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
                Past dates require review. Completion tracking and automated
                reminders are not enabled in this workspace.
            </p>
        </div>
    );
}