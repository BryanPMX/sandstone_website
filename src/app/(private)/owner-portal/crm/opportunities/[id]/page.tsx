import { TransactionPanel } from "./transaction-panel";
import { OpportunityEditForm } from "./edit-form";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export const dynamic = "force-dynamic";

const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const panel =
    "rounded-xl border border-gray-200 bg-white p-6";

function money(value: number | string | null) {
    if (value === null) return "Not specified";

    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
    }).format(Number(value));
}

function date(value: string | null) {
    if (!value) return "Not specified";

    return new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium",
        timeZone: "UTC",
    }).format(new Date(value));
}

export default async function OpportunityDetailPage({
    params,
    searchParams,
}: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ result?: string; transactionResult?: string }>;
}) {
    const { id } = await params;
    const { result, transactionResult } = await searchParams;
    const { supabase } = await requireOwnerSession();

    if (!uuid.test(id)) notFound();

    const record = await supabase
        .from("crm_opportunities")
        .select("id, contact_id, lead_id, pipeline_id, stage_id, title, estimated_value, expected_close_date, property_address, listing_id, status, lost_reason, notes, closed_at, created_by, created_at, updated_at")
        .eq("id", id)
        .maybeSingle();

    if (record.error) {
        throw new Error("Unable to load opportunity.");
    }

    if (!record.data) notFound();

    const financialResponse = await supabase.rpc(
        "crm_owner_opportunity_financials",
        { p_ids: [record.data.id] }
    );

    if (financialResponse.error) {
        throw new Error("Unable to load opportunity financials.");
    }

    const opportunity = {
        ...record.data,
        estimated_commission:
            financialResponse.data?.[0]?.estimated_commission ?? null,
    };

    const [contact, pipeline, stage, history, activities] =
        await Promise.all([
            supabase.from("crm_contacts")
                .select("id, first_name, last_name, email, company")
                .eq("id", opportunity.contact_id)
                .single(),

            supabase.from("crm_pipelines")
                .select("id, name, active")
                .eq("id", opportunity.pipeline_id)
                .single(),

            supabase.from("crm_pipeline_stages")
                .select("id, name, probability, color")
                .eq("id", opportunity.stage_id)
                .single(),

            supabase.from("crm_opportunity_history")
                .select("*")
                .eq("opportunity_id", id)
                .order("created_at", { ascending: false })
                .limit(100),

            supabase.from("crm_activities")
                .select("*")
                .eq("opportunity_id", id)
                .order("occurred_at", { ascending: false })
                .limit(100),
        ]);

    if (
        [contact, pipeline, stage, history, activities]
            .some(item => item.error)
    ) {
        throw new Error("Unable to load opportunity relationships.");
    }

    if (!contact.data || !pipeline.data || !stage.data) {
        notFound();
    }

    const customer = contact.data;

    const customerName =
        [customer.first_name, customer.last_name]
            .filter(Boolean).join(" ") ||
        customer.company ||
        customer.email ||
        "Unnamed contact";

    const weightedValue =
        Number(opportunity.estimated_value ?? 0) *
        stage.data.probability / 100;

    return (
        <div className="space-y-6">
            <Link
                href={`/owner-portal/crm/board?pipeline=${pipeline.data.id}`}
                className="text-sm text-[#253471] hover:underline"
            >
                Back to opportunity board
            </Link>

            <header className="rounded-2xl bg-[#253471] p-7 text-white">
                <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
                    Sandstone CRM
                </p>

                <h1 className="mt-3 text-3xl font-semibold">
                    {opportunity.title}
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    {pipeline.data.name} / {stage.data.name}
                </p>

                <p className="mt-4 text-sm capitalize">
                    Status: {opportunity.status}
                </p>
            </header>

            <div className="grid gap-4 sm:grid-cols-3">
                {[
                    ["Estimated value", money(opportunity.estimated_value)],
                    ["Weighted value", money(weightedValue)],
                    ["Estimated commission", money(opportunity.estimated_commission)],
                ].map(([label, value]) => (
                    <section key={label} className={panel}>
                        <p className="text-sm text-gray-500">{label}</p>

                        <p className="mt-2 text-2xl font-semibold text-[#253471]">
                            {value}
                        </p>
                    </section>
                ))}
            </div>

            <OpportunityEditForm
                opportunity={opportunity}
                result={result}
            />

            <nav
                aria-label="Opportunity workspace"
                className="flex flex-wrap gap-3 rounded-xl border bg-white p-4"
            >
                <Link
                    href={`/owner-portal/crm/board?pipeline=${opportunity.pipeline_id}`}
                    className="rounded-lg border px-4 py-2 text-sm font-medium text-[#253471]"
                >
                    Sales pipeline
                </Link>

                <a
                    href="#transaction"
                    className="rounded-lg border px-4 py-2 text-sm font-medium text-[#253471]"
                >
                    Transaction details
                </a>

                <Link
                    href="/owner-portal/crm/transactions"
                    className="rounded-lg border px-4 py-2 text-sm font-medium text-[#253471]"
                >
                    All transactions
                </Link>

                <Link
                    href="/owner-portal/crm/transactions/deadlines"
                    className="rounded-lg border px-4 py-2 text-sm font-medium text-[#253471]"
                >
                    Contract deadlines
                </Link>
            </nav>

            <TransactionPanel
                opportunity={opportunity}
                result={transactionResult}
            />

            <div className="grid items-start gap-6 xl:grid-cols-3">
                <div className="space-y-6 xl:col-span-2">
                    <section className={panel}>
                        <h2 className="text-lg font-semibold text-[#253471]">
                            Opportunity details
                        </h2>

                        <dl className="mt-5 grid gap-5 text-sm sm:grid-cols-2">
                            {[
                                ["Pipeline", pipeline.data.name],
                                ["Current stage", stage.data.name],
                                ["Probability", `${stage.data.probability}%`],
                                ["Expected closing", date(opportunity.expected_close_date)],
                                ["Property address", opportunity.property_address || "Not specified"],
                                ["Closed date", date(opportunity.closed_at)],
                                ["Lost reason", opportunity.lost_reason || "Not applicable"],
                            ].map(([label, value]) => (
                                <div key={label}>
                                    <dt className="text-gray-500">{label}</dt>
                                    <dd className="mt-1 font-medium">{value}</dd>
                                </div>
                            ))}
                        </dl>

                        <div className="mt-6 border-t pt-5">
                            <h3 className="text-sm font-medium">Internal notes</h3>

                            <p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-600">
                                {opportunity.notes || "No notes recorded."}
                            </p>
                        </div>
                    </section>

                    <section className={panel}>
                        <h2 className="text-lg font-semibold text-[#253471]">
                            Activity timeline
                        </h2>

                        <div className="mt-4 divide-y">
                            {(activities.data ?? []).map(item => (
                                <article key={item.id} className="py-4 text-sm">
                                    <p className="font-medium">{item.title}</p>

                                    <p className="mt-1 whitespace-pre-wrap break-words text-gray-600">
                                        {item.description}
                                    </p>

                                    <p className="mt-2 text-xs text-gray-500">
                                        {date(item.occurred_at)}
                                    </p>
                                </article>
                            ))}

                            {!activities.data?.length && (
                                <p className="text-sm text-gray-500">
                                    No activity recorded.
                                </p>
                            )}
                        </div>
                    </section>
                </div>

                <aside className="space-y-6">
                    <section className={panel}>
                        <h2 className="font-semibold text-[#253471]">
                            Associated contact
                        </h2>

                        <p className="mt-4 font-medium">{customerName}</p>

                        <p className="mt-1 break-all text-sm text-gray-500">
                            {customer.email}
                        </p>

                        <Link
                            href={`/owner-portal/crm/contacts/${customer.id}`}
                            className="mt-4 inline-block text-sm font-medium text-[#253471] hover:underline"
                        >
                            Open contact profile
                        </Link>

                        {opportunity.lead_id && (
                            <Link
                                href={`/owner-portal/crm/leads/${opportunity.lead_id}`}
                                className="mt-3 block text-sm font-medium text-[#253471] hover:underline"
                            >
                                Open originating lead
                            </Link>
                        )}
                    </section>

                    <section className={panel}>
                        <h2 className="font-semibold text-[#253471]">
                            Stage history
                        </h2>

                        <div className="mt-4 divide-y">
                            {(history.data ?? []).map(item => (
                                <article key={item.id} className="py-3 text-sm">
                                    <p className="font-medium capitalize">
                                        {item.previous_status || "Created"}
                                        {" to "}
                                        {item.new_status}
                                    </p>

                                    <p className="mt-1 break-words text-gray-600">
                                        {item.reason}
                                    </p>

                                    <p className="mt-2 text-xs text-gray-500">
                                        {date(item.created_at)}
                                    </p>
                                </article>
                            ))}
                        </div>
                    </section>
                </aside>
            </div>
        </div>
    );
}