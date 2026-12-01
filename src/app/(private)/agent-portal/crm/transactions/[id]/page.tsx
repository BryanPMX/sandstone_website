import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import {
    transactionFields,
    TransactionStatus,
    money,
    dateLabel,
    panelClass,
    todayKey,
} from "../components";
import type { Transaction } from "../components";

export const dynamic = "force-dynamic";

export default async function AgentTransactionDetail({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { supabase, user } = await requireAgentSession();
    const { id } = await params;

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        notFound();
    }

    const response = await supabase
        .from("crm_transactions")
        .select(transactionFields)
        .eq("id", id)
        .maybeSingle();

    if (response.error) {
        throw new Error("Unable to load transaction.");
    }

    if (!response.data) notFound();

    const transaction = response.data as Transaction;

    const opportunity = await supabase
        .from("crm_opportunities")
        .select("id, title, contact_id, status")
        .eq("id", transaction.opportunity_id)
        .maybeSingle();

    if (opportunity.error) {
        throw new Error("Unable to load associated opportunity.");
    }

    if (!opportunity.data) notFound();

    const contact = await supabase
        .from("crm_contacts")
        .select("id, first_name, last_name, company, email, phone")
        .eq("id", opportunity.data.contact_id)
        .eq("assigned_agent_id", user.id)
        .maybeSingle();

    if (contact.error) {
        throw new Error("Unable to load assigned contact.");
    }

    if (!contact.data) notFound();

    const name =
        `${contact.data.first_name} ${contact.data.last_name}`.trim()
        || contact.data.company
        || "Unnamed contact";

    const today = todayKey();

    const active = ["pending", "under_contract"].includes(
        transaction.status
    );

    const deadlines = [
        ["Inspection deadline", transaction.inspection_deadline],
        ["Financing deadline", transaction.financing_deadline],
        ["Expected closing", transaction.expected_close_date],
    ];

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
                    {transaction.property_address}
                </h1>

                <p className="mt-2 capitalize text-white/75">
                    {transaction.transaction_type} transaction
                </p>

                <div className="mt-4">
                    <TransactionStatus status={transaction.status} />
                </div>
            </header>

            <section className="grid gap-4 sm:grid-cols-3">
                {[
                    ["Contract price", money(transaction.contract_price)],
                    ["Final sale price", money(transaction.final_sale_price)],
                    ["Expected closing", dateLabel(transaction.expected_close_date)],
                ].map(([label, value]) => (
                    <article key={label} className={panelClass}>
                        <p className="text-sm text-gray-500">{label}</p>
                        <p className="mt-2 text-xl font-semibold text-[#253471]">
                            {value}
                        </p>
                    </article>
                ))}
            </section>

            <div className="grid items-start gap-6 xl:grid-cols-2">
                <section className={panelClass}>
                    <h2 className="font-semibold text-[#253471]">
                        Transaction information
                    </h2>

                    <div className="mt-4 space-y-4 text-sm">
                        {[
                            ["Property address", transaction.property_address],
                            ["Listing ID", transaction.listing_id || "Not linked"],
                            ["Contract date", dateLabel(transaction.contract_date)],
                            ["Actual closing", dateLabel(transaction.actual_close_date)],
                        ].map(([label, value]) => (
                            <div key={label}>
                                <p className="text-gray-500">{label}</p>
                                <p className="mt-1 font-medium">{value}</p>
                            </div>
                        ))}
                    </div>
                </section>

                <section className={panelClass}>
                    <h2 className="font-semibold text-[#253471]">
                        Assigned contact
                    </h2>

                    <Link
                        href={`/agent-portal/crm/contacts/${contact.data.id}`}
                        className="mt-4 block font-medium text-[#253471] hover:underline"
                    >
                        {name}
                    </Link>

                    <p className="mt-2 break-all text-sm text-gray-500">
                        {contact.data.email || "No email recorded"}
                    </p>

                    <p className="mt-1 text-sm text-gray-500">
                        {contact.data.phone || "No phone recorded"}
                    </p>

                    <div className="mt-5 border-t pt-5">
                        <p className="text-xs text-gray-500">Associated opportunity</p>

                        <Link
                            href={`/agent-portal/crm/opportunities/${opportunity.data.id}`}
                            className="mt-2 block font-medium text-[#253471] hover:underline"
                        >
                            {opportunity.data.title}
                        </Link>
                    </div>
                </section>

                <section className={panelClass}>
                    <h2 className="font-semibold text-[#253471]">
                        Contract deadlines
                    </h2>

                    <div className="mt-4 divide-y">
                        {deadlines.map(([label, date]) => (
                            <div key={label} className="flex items-center justify-between gap-3 py-4 text-sm">
                                <span>{label}</span>

                                <span className={
                                    active && date && date < today
                                        ? "font-medium text-red-700"
                                        : "font-medium text-[#253471]"
                                }>
                                    {dateLabel(date)}
                                </span>
                            </div>
                        ))}
                    </div>

                    <Link
                        href="/agent-portal/crm/transactions/deadlines"
                        className="mt-4 inline-block text-sm font-medium text-[#253471] hover:underline"
                    >
                        View all deadlines
                    </Link>

                    <p className="mt-3 text-xs text-gray-500">
                        Past dates do not establish whether a contractual
                        requirement has been completed.
                    </p>
                </section>

                <section className={panelClass}>
                    <h2 className="font-semibold text-[#253471]">
                        Transaction management
                    </h2>

                    <p className="mt-3 text-sm text-gray-500">
                        This transaction is read-only in the Agent Portal.
                        Contact the owner for contract changes, deadline
                        adjustments, cancellation or closing.
                    </p>
                </section>
            </div>
        </div>
    );
}