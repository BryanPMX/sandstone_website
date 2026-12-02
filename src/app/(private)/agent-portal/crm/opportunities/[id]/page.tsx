import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import { formatDate, panelClass } from "../../leads/components";

export const dynamic = "force-dynamic";

type History = {
    id: string;
    previous_stage_id: string | null;
    new_stage_id: string;
    previous_status: string | null;
    new_status: string;
    reason: string | null;
    created_at: string;
};

type Activity = {
    id: string;
    title: string;
    description: string | null;
    occurred_at: string;
};

export default async function AgentOpportunityPage({
    params,
    searchParams,
}: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ result?: string }>;
}) {
    const { supabase, user } = await requireAgentSession();
    const { id } = await params;
    const { result } = await searchParams;

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        notFound();
    }

    const response = await supabase
        .from("crm_opportunities")
        .select(
            "id, contact_id, lead_id, pipeline_id, stage_id, title, status, estimated_value, expected_close_date, property_address, notes"
        )
        .eq("id", id)
        .maybeSingle();

    if (response.error) {
        throw new Error("Unable to load opportunity.");
    }

    if (!response.data) notFound();

    const opportunity = response.data;

    const [contact, stages, history, activities] =
        await Promise.all([
            supabase
                .from("crm_contacts")
                .select("id, first_name, last_name, company")
                .eq("id", opportunity.contact_id)
                .eq("assigned_agent_id", user.id)
                .maybeSingle(),

            supabase
                .from("crm_pipeline_stages")
                .select("id, name, probability")
                .eq("pipeline_id", opportunity.pipeline_id),

            supabase
                .from("crm_opportunity_history")
                .select(
                    "id, previous_stage_id, new_stage_id, previous_status, new_status, reason, created_at"
                )
                .eq("opportunity_id", id)
                .order("created_at", { ascending: false })
                .limit(100),

            supabase
                .from("crm_activities")
                .select("id, title, description, occurred_at")
                .eq("opportunity_id", id)
                .order("occurred_at", { ascending: false })
                .limit(100),
        ]);

    if ([contact, stages, history, activities].some(item => item.error)) {
        throw new Error("Unable to load opportunity relationships.");
    }

    if (!contact.data) notFound();

    const transactionResponse = await supabase
        .from("crm_transactions")
        .select("id, status, property_address")
        .eq("opportunity_id", id)
        .maybeSingle();

    if (transactionResponse.error) {
        throw new Error("Unable to load associated transaction.");
    }

    const transaction = transactionResponse.data;

    const stageMap = new Map<string, string>();

    for (const stage of stages.data ?? []) {
        stageMap.set(stage.id, stage.name);
    }

    const name =
        `${contact.data.first_name} ${contact.data.last_name}`.trim()
        || contact.data.company
        || "Unnamed contact";

    const value = opportunity.estimated_value === null
        ? "Not estimated"
        : new Intl.NumberFormat("en-US", {
            style: "currency",
            currency: "USD",
            maximumFractionDigits: 0,
        }).format(Number(opportunity.estimated_value));

    return (
        <div className="space-y-6">
            <header className="rounded-xl bg-[#253471] p-6 text-white">
                <Link
                    href={`/agent-portal/crm/board?pipeline=${opportunity.pipeline_id}`}
                    className="text-sm text-[#d0ae8c]"
                >
                    Back to sales pipeline
                </Link>

                <h1 className="mt-3 text-2xl font-semibold">
                    {opportunity.title}
                </h1>

                <p className="mt-2 capitalize text-white/75">
                    {opportunity.status}
                    {" - "}
                    {stageMap.get(opportunity.stage_id) ?? "Stage unavailable"}
                </p>
            </header>

            {result === "saved" && (
                <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
                    Opportunity saved successfully.
                </p>
            )}

            <section className="grid gap-4 sm:grid-cols-3">
                {[
                    ["Estimated value", value],
                    ["Current stage", stageMap.get(opportunity.stage_id) ?? "Unavailable"],
                    ["Expected close", opportunity.expected_close_date ?? "Not scheduled"],
                ].map(([label, value]) => (
                    <article key={label} className={panelClass}>
                        <p className="text-xs text-gray-500">{label}</p>
                        <p className="mt-2 font-semibold text-[#253471]">
                            {value}
                        </p>
                    </article>
                ))}
            </section>

            <section className={panelClass}>
                <h2 className="font-semibold text-[#253471]">
                    Associated transaction
                </h2>

                {transaction ? (
                    <div className="mt-3 space-y-3">
                        <p className="text-sm">{transaction.property_address}</p>

                        <p className="text-xs capitalize text-gray-500">
                            {transaction.status.replaceAll("_", " ")}
                        </p>

                        <Link
                            href={`/agent-portal/crm/transactions/${transaction.id}`}
                            className="inline-block rounded-lg bg-[#253471] px-4 py-2 text-sm text-white"
                        >
                            View transaction
                        </Link>
                    </div>
                ) : (
                    <p className="mt-3 text-sm text-gray-500">
                        No transaction has been created for this opportunity.
                        Transaction creation is managed by the owner.
                    </p>
                )}
            </section>

            <div className="grid items-start gap-6 xl:grid-cols-2">
                <div className="space-y-6">
                    <section className={panelClass}>
                        <h2 className="font-semibold text-[#253471]">
                            Opportunity details
                        </h2>

                        <div className="mt-4 space-y-4 text-sm">
                            <div>
                                <p className="text-gray-500">Contact</p>

                                <Link
                                    href={`/agent-portal/crm/contacts/${opportunity.contact_id}`}
                                    className="font-medium text-[#253471] hover:underline"
                                >
                                    {name}
                                </Link>
                            </div>

                            {opportunity.lead_id && (
                                <Link
                                    href={`/agent-portal/crm/leads/${opportunity.lead_id}`}
                                    className="block font-medium text-[#253471]"
                                >
                                    View associated lead
                                </Link>
                            )}

                            <div>
                                <p className="text-gray-500">Property</p>
                                <p>{opportunity.property_address || "Not specified"}</p>
                            </div>

                            <div>
                                <p className="text-gray-500">Notes</p>
                                <p className="whitespace-pre-wrap break-words">
                                    {opportunity.notes || "No notes"}
                                </p>
                            </div>
                        </div>
                    </section>

                    <section className={panelClass}>
                        <h2 className="font-semibold text-[#253471]">
                            Stage management
                        </h2>

                        <p className="mt-3 text-sm text-gray-500">
                            Move this opportunity through active open stages
                            from your sales pipeline. Closing and reopening
                            opportunities remain owner-controlled.
                        </p>

                        <Link
                            href={`/agent-portal/crm/board?pipeline=${opportunity.pipeline_id}`}
                            className="mt-4 inline-block rounded-lg bg-[#253471] px-4 py-2 text-sm text-white"
                        >
                            Open pipeline board
                        </Link>

                        <Link
                            href={`/agent-portal/crm/opportunities/new?contact=${opportunity.contact_id}&pipeline=${opportunity.pipeline_id}`}
                            className="ml-2 mt-4 inline-block rounded-lg border px-4 py-2 text-sm text-[#253471]"
                        >
                            Create another opportunity
                        </Link>
                    </section>
                </div>

                <div className="space-y-6">
                    <section className={panelClass}>
                        <h2 className="font-semibold text-[#253471]">
                            Stage history
                        </h2>

                        <div className="mt-4 divide-y">
                            {((history.data ?? []) as History[]).map(item => (
                                <article key={item.id} className="py-4 text-sm">
                                    <p className="font-medium text-[#253471]">
                                        {item.previous_stage_id
                                            ? stageMap.get(item.previous_stage_id) ?? "Previous stage"
                                            : "Created"}
                                        {" -> "}
                                        {stageMap.get(item.new_stage_id) ?? "Stage unavailable"}
                                    </p>

                                    <p className="mt-1 text-gray-500">
                                        {item.reason}
                                    </p>

                                    <p className="mt-2 text-xs text-gray-500">
                                        {formatDate(item.created_at)}
                                    </p>
                                </article>
                            ))}

                            {!history.data?.length && (
                                <p className="text-sm text-gray-500">
                                    No stage history recorded.
                                </p>
                            )}
                        </div>
                    </section>

                    <section className={panelClass}>
                        <h2 className="font-semibold text-[#253471]">
                            Activity history
                        </h2>

                        <div className="mt-4 divide-y">
                            {((activities.data ?? []) as Activity[]).map(item => (
                                <article key={item.id} className="py-4">
                                    <p className="font-medium text-[#253471]">
                                        {item.title}
                                    </p>

                                    <p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-600">
                                        {item.description}
                                    </p>

                                    <p className="mt-2 text-xs text-gray-500">
                                        {formatDate(item.occurred_at)}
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
            </div>
        </div>
    );
}