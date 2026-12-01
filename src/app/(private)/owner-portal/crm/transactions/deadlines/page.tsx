import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;

const deadlineFields = [
    ["inspection_deadline", "Inspection"],
    ["financing_deadline", "Financing"],
    ["expected_close_date", "Expected closing"],
] as const;

type Transaction = {
    id: string;
    opportunity_id: string;
    property_address: string;
    status: string;
    inspection_deadline: string | null;
    financing_deadline: string | null;
    expected_close_date: string | null;
};

type Deadline = {
    id: string;
    opportunityId: string;
    address: string;
    type: string;
    date: string;
    days: number;
    transactionStatus: string;
};

function todayInMountainTime() {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Denver",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(new Date());

    const part = (type: string) =>
        parts.find(item => item.type === type)?.value;

    return `${part("year")}-${part("month")}-${part("day")}`;
}

function dayNumber(value: string) {
    return Date.parse(`${value}T00:00:00Z`) / 86400000;
}

function formatDate(value: string) {
    return new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium",
        timeZone: "UTC",
    }).format(new Date(`${value}T00:00:00Z`));
}

function deadlineStatus(days: number) {
    if (days < 0) {
        return {
            label: `${Math.abs(days)} day(s) past due`,
            color: "bg-red-50 text-red-800",
        };
    }

    if (days === 0) {
        return {
            label: "Due today",
            color: "bg-amber-50 text-amber-800",
        };
    }

    if (days <= 7) {
        return {
            label: `Due in ${days} day(s)`,
            color: "bg-blue-50 text-blue-800",
        };
    }

    return {
        label: `Due in ${days} days`,
        color: "bg-gray-100 text-gray-700",
    };
}

export default async function DeadlinesPage({
    searchParams,
}: {
    searchParams: Promise<{
        period?: string;
        type?: string;
        page?: string;
    }>;
}) {
    const { supabase } = await requireOwnerSession();
    const params = await searchParams;

    const today = todayInMountainTime();

    const period = [
        "all",
        "overdue",
        "today",
        "week",
        "later",
    ].includes(params.period ?? "")
        ? params.period!
        : "all";

    const type = deadlineFields.some(
        ([key]) => key === params.type
    ) ? params.type! : "";

    const requestedPage = Number(params.page ?? "1");

    const page = Number.isSafeInteger(requestedPage)
        ? Math.max(1, requestedPage)
        : 1;

    const transactions: Transaction[] = [];

    // Retrieve active transactions in bounded batches.
    // Never silently truncate the deadline workspace.

    const batchSize = 500;

    for (let offset = 0; ; offset += batchSize) {
        const response = await supabase
            .from("crm_transactions")
            .select(
                "id, opportunity_id, property_address, status, inspection_deadline, financing_deadline, expected_close_date"
            )
            .in("status", ["pending", "under_contract"])
            .order("id", { ascending: true })
            .range(offset, offset + batchSize - 1);

        if (response.error) {
            throw new Error("Unable to load contract deadlines.");
        }

        const batch =
            (response.data ?? []) as Transaction[];

        transactions.push(...batch);

        if (batch.length < batchSize) break;

        if (transactions.length >= 10000) {
            throw new Error(
                "Deadline workspace capacity exceeded."
            );
        }
    }

    const deadlines: Deadline[] = [];

    for (const transaction of transactions) {
        for (const [field, label] of deadlineFields) {
            const date = transaction[field];

            if (!date) continue;

            deadlines.push({
                id: `${transaction.id}-${field}`,
                opportunityId: transaction.opportunity_id,
                address: transaction.property_address,
                type: label,
                date,
                days: dayNumber(date) - dayNumber(today),
                transactionStatus: transaction.status,
            });
        }
    }

    deadlines.sort(
        (a, b) =>
            a.days - b.days ||
            a.id.localeCompare(b.id)
    );

    const counts = {
        overdue: deadlines.filter(
            item => item.days < 0
        ).length,

        today: deadlines.filter(
            item => item.days === 0
        ).length,

        week: deadlines.filter(
            item => item.days > 0 && item.days <= 7
        ).length,

        later: deadlines.filter(
            item => item.days > 7
        ).length,
    };

    const selectedType = deadlineFields.find(
        ([key]) => key === type
    )?.[1];

    const filtered = deadlines.filter(item => {
        if (selectedType && item.type !== selectedType) {
            return false;
        }

        if (period === "overdue") return item.days < 0;
        if (period === "today") return item.days === 0;

        if (period === "week") {
            return item.days > 0 && item.days <= 7;
        }

        if (period === "later") return item.days > 7;

        return true;
    });

    const totalPages = Math.max(
        1,
        Math.ceil(filtered.length / PAGE_SIZE)
    );

    const currentPage = Math.min(page, totalPages);

    const visible = filtered.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE
    );

    function href(nextPeriod: string, nextPage = 1) {
        const search = new URLSearchParams();

        search.set("period", nextPeriod);
        search.set("page", String(nextPage));

        if (type) search.set("type", type);

        return `/owner-portal/crm/transactions/deadlines?${search}`;
    }

    const summary = [
        {
            key: "overdue",
            label: "Past due",
            count: counts.overdue,
            color: "text-red-700",
        },
        {
            key: "today",
            label: "Due today",
            count: counts.today,
            color: "text-amber-700",
        },
        {
            key: "week",
            label: "Next 7 days",
            count: counts.week,
            color: "text-[#253471]",
        },
        {
            key: "later",
            label: "Later",
            count: counts.later,
            color: "text-[#253471]",
        },
    ];

    return (
        <main className="space-y-6">
            <header className="rounded-xl bg-[#253471] p-6 text-white">
                <Link
                    href="/owner-portal/crm/transactions"
                    className="text-sm text-[#d0ae8c]"
                >
                    Back to transactions
                </Link>

                <h1 className="mt-3 text-2xl font-semibold">
                    Contract deadlines
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    Monitor inspection, financing and closing dates
                    across active transactions.
                </p>

                <p className="mt-4 text-xs text-[#d0ae8c]">
                    {formatDate(today)} · Mountain Time
                </p>
            </header>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {summary.map(item => (
                    <Link
                        key={item.key}
                        href={href(item.key)}
                        className="rounded-xl border bg-white p-5 hover:border-[#b79678]"
                    >
                        <p className="text-sm text-gray-500">
                            {item.label}
                        </p>

                        <p className={`mt-2 text-3xl font-semibold ${item.color}`}>
                            {item.count}
                        </p>

                        <p className="mt-2 text-xs text-gray-400">
                            Scheduled deadlines
                        </p>
                    </Link>
                ))}
            </section>

            <section className="rounded-xl border bg-white p-5">
                <form
                    method="get"
                    className="grid items-end gap-4 sm:grid-cols-3"
                >
                    <label className="text-sm font-medium">
                        Deadline period

                        <select
                            name="period"
                            defaultValue={period}
                            className="mt-1 w-full rounded-lg border bg-white px-3 py-2.5"
                        >
                            <option value="all">All deadlines</option>
                            <option value="overdue">Past due</option>
                            <option value="today">Due today</option>
                            <option value="week">Next 7 days</option>
                            <option value="later">Later</option>
                        </select>
                    </label>

                    <label className="text-sm font-medium">
                        Deadline type

                        <select
                            name="type"
                            defaultValue={type}
                            className="mt-1 w-full rounded-lg border bg-white px-3 py-2.5"
                        >
                            <option value="">All types</option>

                            {deadlineFields.map(([key, label]) => (
                                <option key={key} value={key}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </label>

                    <div className="flex items-center gap-3">
                        <button
                            type="submit"
                            className="rounded-lg bg-[#253471] px-4 py-2.5 text-sm text-white"
                        >
                            Apply filters
                        </button>

                        <Link
                            href="/owner-portal/crm/transactions/deadlines"
                            className="text-sm text-gray-500"
                        >
                            Reset
                        </Link>
                    </div>
                </form>
            </section>

            <section className="rounded-xl border bg-white p-5">
                <h2 className="font-semibold text-[#253471]">
                    Upcoming milestones
                </h2>

                <p className="mt-1 text-sm text-gray-500">
                    {filtered.length} scheduled deadlines
                    across matching records.
                </p>

                <div className="mt-5 divide-y">
                    {visible.map(item => {
                        const state = deadlineStatus(item.days);

                        return (
                            <article
                                key={item.id}
                                className="flex flex-wrap items-center justify-between gap-4 py-5"
                            >
                                <div>
                                    <p className="font-medium text-[#253471]">
                                        {item.type}
                                    </p>

                                    <p className="mt-1 text-sm">
                                        {item.address}
                                    </p>

                                    <p className="mt-1 text-xs capitalize text-gray-500">
                                        {item.transactionStatus.replaceAll("_", " ")}
                                    </p>
                                </div>

                                <div>
                                    <p className="text-sm font-medium">
                                        {formatDate(item.date)}
                                    </p>

                                    <span className={`mt-2 inline-block rounded-full px-3 py-1 text-xs ${state.color}`}>
                                        {state.label}
                                    </span>
                                </div>

                                <Link
                                    href={`/owner-portal/crm/opportunities/${item.opportunityId}#transaction`}
                                    className="rounded-lg border px-4 py-2 text-sm font-medium text-[#253471]"
                                >
                                    View transaction
                                </Link>
                            </article>
                        );
                    })}

                    {!visible.length && (
                        <p className="py-12 text-center text-sm text-gray-500">
                            No matching deadlines.
                        </p>
                    )}
                </div>

                <div className="mt-5 flex items-center justify-between border-t pt-4">
                    <p className="text-sm text-gray-500">
                        Page {currentPage} of {totalPages}
                    </p>

                    <div className="flex gap-3">
                        {currentPage > 1 && (
                            <Link
                                href={href(period, currentPage - 1)}
                                className="rounded-lg border px-4 py-2 text-sm"
                            >
                                Previous
                            </Link>
                        )}

                        {currentPage < totalPages && (
                            <Link
                                href={href(period, currentPage + 1)}
                                className="rounded-lg border px-4 py-2 text-sm"
                            >
                                Next
                            </Link>
                        )}
                    </div>
                </div>
            </section>

            <p className="text-xs text-gray-500">
                Deadline indicators reflect scheduled dates,
                not verified milestone completion.
                Closed and cancelled transactions are excluded.
                Dates can be updated from the transaction record.
            </p>
        </main>
    );
}