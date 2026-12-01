import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

const statuses = [
    "pending",
    "under_contract",
    "closed",
    "cancelled",
] as const;

const types = ["buyer", "seller", "other"];

const statusLabels: Record<string, string> = {
    pending: "Pending",
    under_contract: "Under contract",
    closed: "Closed",
    cancelled: "Cancelled",
};

const statusColors: Record<string, string> = {
    pending: "bg-gray-100 text-gray-700",
    under_contract: "bg-blue-50 text-blue-800",
    closed: "bg-green-50 text-green-800",
    cancelled: "bg-red-50 text-red-800",
};

type Transaction = {
    id: string;
    opportunity_id: string;
    transaction_type: string;
    property_address: string;
    status: string;
    contract_price: number | string | null;
    final_sale_price: number | string | null;
    commission_rate: number | string | null;
    gross_commission: number | string | null;
    contract_date: string | null;
    expected_close_date: string | null;
    actual_close_date: string | null;
    updated_at: string;
};

type Opportunity = {
    id: string;
    title: string;
    contact_id: string;
    status: string;
};

type Contact = {
    id: string;
    first_name: string;
    last_name: string;
    company: string | null;
};

function money(value: number | string | null) {
    if (value === null) return "Ã¢â‚¬â€";

    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
    }).format(Number(value));
}

function date(value: string | null) {
    if (!value) return "Ã¢â‚¬â€";

    return new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium",
        timeZone: "UTC",
    }).format(new Date(`${value}T00:00:00Z`));
}

export default async function TransactionsPage({
    searchParams,
}: {
    searchParams: Promise<{
        q?: string;
        status?: string;
        type?: string;
        page?: string;
    }>;
}) {
    const { supabase } = await requireOwnerSession();
    const params = await searchParams;

    const q = (params.q ?? "")
        .trim()
        .slice(0, 100)
        .replace(/[%_*\\]/g, " ");

    const status = statuses.find(
        item => item === params.status
    ) ?? "";

    const type = types.includes(params.type ?? "")
        ? params.type!
        : "";

    const requestedPage = Number(params.page ?? "1");

    const page = Number.isSafeInteger(requestedPage)
        ? Math.min(10000, Math.max(1, requestedPage))
        : 1;

    const offset = (page - 1) * PAGE_SIZE;

    let query = supabase
        .from("crm_transactions")
        .select(
            "id, opportunity_id, transaction_type, property_address, status, contract_price, final_sale_price, contract_date, expected_close_date, actual_close_date, updated_at",
            { count: "exact" }
        );

    if (q) {
        query = query.ilike("property_address", `%${q}%`);
    }

    if (status) {
        query = query.eq("status", status);
    }

    if (type) {
        query = query.eq("transaction_type", type);
    }

    const [response, ...counts] = await Promise.all([
        query
            .order("updated_at", { ascending: false })
            .order("id", { ascending: true })
            .range(offset, offset + PAGE_SIZE - 1),

        ...statuses.map(item =>
            supabase
                .from("crm_transactions")
                .select("id", {
                    count: "exact",
                    head: true,
                })
                .eq("status", item)
        ),
    ]);

    if (
        response.error ||
        counts.some(item => item.error)
    ) {
        throw new Error("Unable to load transactions.");
    }

    const baseTransactions = response.data ?? [];

    const transactionFinancialResponse = baseTransactions.length
        ? await supabase.rpc("crm_owner_transaction_financials", {
            p_ids: baseTransactions.map(item => item.id),
        })
        : { data: [], error: null };

    if (transactionFinancialResponse.error) {
        throw new Error("Unable to load transaction financials.");
    }

    const financialMap = new Map<string, {
        commission_rate: number | string | null;
        gross_commission: number | string | null;
    }>();

    for (const item of transactionFinancialResponse.data ?? []) {
        financialMap.set(item.id, {
            commission_rate: item.commission_rate,
            gross_commission: item.gross_commission,
        });
    }

    const transactions = baseTransactions.map(item => ({
        ...item,
        commission_rate:
            financialMap.get(item.id)?.commission_rate ?? null,
        gross_commission:
            financialMap.get(item.id)?.gross_commission ?? null,
    })) as Transaction[];

    const total = response.count ?? 0;
    const totalPages = Math.max(
        1,
        Math.ceil(total / PAGE_SIZE)
    );

    const opportunityIds = [
        ...new Set(
            transactions.map(item => item.opportunity_id)
        ),
    ];

    let opportunities: Opportunity[] = [];

    if (opportunityIds.length) {
        const result = await supabase
            .from("crm_opportunities")
            .select("id, title, contact_id, status")
            .in("id", opportunityIds);

        if (result.error) {
            throw new Error("Unable to load transaction opportunities.");
        }

        opportunities =
            (result.data ?? []) as Opportunity[];
    }

    const contactIds = [
        ...new Set(
            opportunities.map(item => item.contact_id)
        ),
    ];

    let contacts: Contact[] = [];

    if (contactIds.length) {
        const result = await supabase
            .from("crm_contacts")
            .select("id, first_name, last_name, company")
            .in("id", contactIds);

        if (result.error) {
            throw new Error("Unable to load transaction contacts.");
        }

        contacts = (result.data ?? []) as Contact[];
    }

    const opportunityMap = new Map(
        opportunities.map(item => [item.id, item])
    );

    const contactMap = new Map(
        contacts.map(item => [item.id, item])
    );

    function pageLink(nextPage: number) {
        const search = new URLSearchParams();

        if (q) search.set("q", q);
        if (status) search.set("status", status);
        if (type) search.set("type", type);

        search.set("page", String(nextPage));

        return `/owner-portal/crm/transactions?${search}`;
    }

    const financialResponse = await supabase.rpc(
        "crm_financial_summary"
    );

    if (financialResponse.error || !financialResponse.data) {
        throw new Error(
            "Unable to load company-wide financial reporting."
        );
    }

    const financial = financialResponse.data as {
        active_contract_value: string;
        estimated_commission: string;
        closed_sales_volume: string;
        realized_commission: string;
        active_transactions: number;
        closed_transactions: number;
        missing_commission_rate: number;
        missing_active_contract_price: number;
        missing_closed_commission: number;
        buyer_closed_volume: string;
        seller_closed_volume: string;
        other_closed_volume: string;
        buyer_realized_commission: string;
        seller_realized_commission: string;
        other_realized_commission: string;
    };

    const activeContractValue =
        financial.active_contract_value;

    const estimatedCommission =
        financial.estimated_commission;

    const closedSales =
        financial.closed_sales_volume;

    const realizedCommission =
        financial.realized_commission;

    return (
        <main className="space-y-6">
            <header className="rounded-xl bg-[#253471] p-6 text-white">
                <Link
                    href="/owner-portal/crm"
                    className="text-sm text-[#d0ae8c]"
                >
                    Back to CRM
                </Link>

                <h1 className="mt-3 text-2xl font-semibold">
                    Transactions
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    Manage brokerage transactions, contract
                    information and closing progress.
                </p>

                <Link
                    href="/owner-portal/crm/transactions/deadlines"
                    className="mt-5 mr-3 inline-block rounded-lg border border-white/40 px-4 py-2 text-sm font-medium text-white"
                >
                    Contract deadlines
                </Link>

                <Link
                    href="/owner-portal/crm/board"
                    className="mt-5 inline-block rounded-lg bg-white px-4 py-2 text-sm font-medium text-[#253471]"
                >
                    Open sales pipeline
                </Link>
            </header>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {statuses.map((item, index) => (
                    <Link
                        key={item}
                        href={`/owner-portal/crm/transactions?status=${item}`}
                        className="rounded-xl border bg-white p-5 transition hover:border-[#b79678]"
                    >
                        <p className="text-sm text-gray-500">
                            {statusLabels[item]}
                        </p>

                        <p className="mt-2 text-3xl font-semibold text-[#253471]">
                            {counts[index].count ?? 0}
                        </p>

                        <p className="mt-2 text-xs text-gray-400">
                            Company-wide transactions
                        </p>
                    </Link>
                ))}
            </section>

            <section className="rounded-xl border bg-white p-5">
                <h2 className="font-semibold text-[#253471]">
                    Financial summary
                </h2>

                <p className="mt-1 text-xs text-gray-500">
                    Company-wide totals across all transaction records.
                    Cancelled transactions are excluded.
                </p>

                <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                        ["Active contract value", activeContractValue],
                        ["Estimated gross commission", estimatedCommission],
                        ["Closed sales volume", closedSales],
                        ["Closed gross commission", realizedCommission],
                    ].map(([label, value]) => (
                        <div
                            key={String(label)}
                            className="rounded-lg bg-[#f8f6f3] p-4"
                        >
                            <p className="text-xs text-gray-500">
                                {label}
                            </p>

                            <p className="mt-2 text-xl font-semibold text-[#253471]">
                                {money(Number(value))}
                            </p>
                        </div>
                    ))}
                </div>

                <p className="mt-4 text-xs text-gray-500">
                    Gross commissions are before brokerage
                    splits, fees and expenses. Missing financial
                    values are excluded from totals.
                </p>
            </section>

            <section className="rounded-xl border bg-white p-5">
                <h2 className="font-semibold text-[#253471]">
                    Commission breakdown
                </h2>

                <p className="mt-1 text-xs text-gray-500">
                    Company-wide closed transactions by transaction type.
                </p>

                <div className="mt-5 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="border-b text-xs text-gray-500">
                            <tr>
                                <th className="py-3 pr-4">
                                    Transaction type
                                </th>

                                <th className="py-3 pr-4">
                                    Closed sales volume
                                </th>

                                <th className="py-3">
                                    Gross commission
                                </th>
                            </tr>
                        </thead>

                        <tbody className="divide-y">
                            {[
                                [
                                    "Buyer",
                                    financial.buyer_closed_volume,
                                    financial.buyer_realized_commission,
                                ],
                                [
                                    "Seller",
                                    financial.seller_closed_volume,
                                    financial.seller_realized_commission,
                                ],
                                [
                                    "Other",
                                    financial.other_closed_volume,
                                    financial.other_realized_commission,
                                ],
                            ].map(([label, volume, commission]) => (
                                <tr key={label}>
                                    <td className="py-4 pr-4 font-medium">
                                        {label}
                                    </td>

                                    <td className="py-4 pr-4">
                                        {money(volume)}
                                    </td>

                                    <td className="py-4 font-medium text-[#253471]">
                                        {money(commission)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <p className="mt-4 text-xs text-gray-500">
                    Gross commission represents recorded deal commission,
                    not confirmed cash receipts or net brokerage income.
                    Sales volume represents transaction sides and may count
                    the same property more than once.
                </p>
            </section>

            <section className="rounded-xl border bg-white p-5">
                <h2 className="font-semibold text-[#253471]">
                    Financial data completeness
                </h2>

                <p className="mt-1 text-xs text-gray-500">
                    Review missing financial information before
                    relying on commission reports.
                </p>

                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                    {[
                        [
                            "Missing commission rate",
                            financial.missing_commission_rate,
                        ],
                        [
                            "Missing active contract price",
                            financial.missing_active_contract_price,
                        ],
                        [
                            "Missing closed commission",
                            financial.missing_closed_commission,
                        ],
                    ].map(([label, count]) => (
                        <div
                            key={String(label)}
                            className="rounded-lg border p-4"
                        >
                            <p className="text-xs text-gray-500">
                                {label}
                            </p>

                            <p className={`mt-2 text-2xl font-semibold ${
                                Number(count) > 0
                                    ? "text-amber-700"
                                    : "text-[#253471]"
                            }`}>
                                {count}
                            </p>
                        </div>
                    ))}
                </div>

                <p className="mt-4 text-xs text-gray-500">
                    These categories can overlap.
                    Missing values are not assumed to be zero
                    commissions on individual transactions.
                </p>
            </section>
            <section className="rounded-xl border bg-white p-5">
                <form
                    method="get"
                    className="grid items-end gap-4 md:grid-cols-4"
                >
                    <label className="text-sm font-medium">
                        Search property

                        <input
                            name="q"
                            defaultValue={q}
                            placeholder="Property address"
                            maxLength={100}
                            className="mt-1 w-full rounded-lg border px-3 py-2.5"
                        />
                    </label>

                    <label className="text-sm font-medium">
                        Status

                        <select
                            name="status"
                            defaultValue={status}
                            className="mt-1 w-full rounded-lg border bg-white px-3 py-2.5"
                        >
                            <option value="">All statuses</option>

                            {statuses.map(item => (
                                <option key={item} value={item}>
                                    {statusLabels[item]}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className="text-sm font-medium">
                        Transaction type

                        <select
                            name="type"
                            defaultValue={type}
                            className="mt-1 w-full rounded-lg border bg-white px-3 py-2.5"
                        >
                            <option value="">All types</option>
                            <option value="buyer">Buyer</option>
                            <option value="seller">Seller</option>
                            <option value="other">Other</option>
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
                            href="/owner-portal/crm/transactions"
                            className="text-sm text-gray-500"
                        >
                            Reset
                        </Link>
                    </div>
                </form>
            </section>

            <section className="overflow-hidden rounded-xl border bg-white">
                <div className="flex items-center justify-between border-b p-5">
                    <h2 className="font-semibold text-[#253471]">
                        Transaction records
                    </h2>

                    <span className="text-sm text-gray-500">
                        {total} results
                    </span>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full whitespace-nowrap text-left text-sm">
                        <thead className="bg-[#f8f6f3] text-xs text-gray-600">
                            <tr>
                                {[
                                    "Property / Client",
                                    "Status",
                                    "Type",
                                    "Contract price",
                                    "Final sale price",
                                    "Gross commission",
                                    "Closing date",
                                    "Manage",
                                ].map(label => (
                                    <th
                                        key={label}
                                        className="px-5 py-4 font-medium"
                                    >
                                        {label}
                                    </th>
                                ))}
                            </tr>
                        </thead>

                        <tbody className="divide-y">
                            {transactions.map(item => {
                                const opportunity =
                                    opportunityMap.get(
                                        item.opportunity_id
                                    );

                                const contact = opportunity
                                    ? contactMap.get(
                                        opportunity.contact_id
                                    )
                                    : undefined;

                                const contactName = contact
                                    ? `${contact.first_name} ${contact.last_name}`.trim()
                                        || contact.company
                                        || "Unnamed contact"
                                    : "Contact unavailable";

                                return (
                                    <tr
                                        key={item.id}
                                        className="hover:bg-gray-50"
                                    >
                                        <td className="px-5 py-4">
                                            <p className="max-w-xs truncate font-medium text-[#253471]">
                                                {item.property_address}
                                            </p>

                                            <p className="mt-1 text-xs text-gray-500">
                                                {contactName}
                                            </p>
                                        </td>

                                        <td className="px-5 py-4">
                                            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusColors[item.status] ?? ""}`}>
                                                {statusLabels[item.status]}
                                            </span>
                                        </td>

                                        <td className="px-5 py-4 capitalize">
                                            {item.transaction_type}
                                        </td>

                                        <td className="px-5 py-4">
                                            {money(item.contract_price)}
                                        </td>

                                        <td className="px-5 py-4">
                                            {money(item.final_sale_price)}
                                        </td>

                                        <td className="px-5 py-4">
                                            {money(item.gross_commission)}

                                            {item.status === "cancelled" && (
                                                <p className="text-xs text-gray-400">
                                                    Historical estimate
                                                </p>
                                            )}
                                        </td>

                                        <td className="px-5 py-4">
                                            {date(
                                                item.actual_close_date ??
                                                item.expected_close_date
                                            )}
                                        </td>

                                        <td className="px-5 py-4">
                                            <Link
                                                href={`/owner-portal/crm/opportunities/${item.opportunity_id}#transaction`}
                                                className="font-medium text-[#253471] hover:underline"
                                            >
                                                View transaction
                                            </Link>
                                        </td>
                                    </tr>
                                );
                            })}

                            {!transactions.length && (
                                <tr>
                                    <td
                                        colSpan={8}
                                        className="px-6 py-12 text-center text-gray-500"
                                    >
                                        No transactions found.
                                        Create a transaction from an
                                        open sales opportunity.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                <footer className="flex flex-wrap items-center justify-between gap-4 border-t p-5">
                    <p className="text-sm text-gray-500">
                        Page {page} of {totalPages}
                    </p>

                    <div className="flex gap-3">
                        {page > 1 && (
                            <Link
                                href={pageLink(page - 1)}
                                className="rounded-lg border px-4 py-2 text-sm"
                            >
                                Previous
                            </Link>
                        )}

                        {page < totalPages && (
                            <Link
                                href={pageLink(page + 1)}
                                className="rounded-lg border px-4 py-2 text-sm"
                            >
                                Next
                            </Link>
                        )}
                    </div>
                </footer>
            </section>
        </main>
    );
}