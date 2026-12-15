import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import { createAgentOpportunity } from "../actions";
import {
    ResultMessage,
    fieldClass,
    buttonClass,
    panelClass,
} from "../../leads/components";

export const dynamic = "force-dynamic";

const UUID =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NewAgentOpportunityPage({
    searchParams,
}: {
    searchParams: Promise<{
        contact?: string;
        pipeline?: string;
        lead?: string;
        result?: string;
    }>;
}) {
    const { supabase, user } = await requireAgentSession();
    const params = await searchParams;

    let lead: {
        id: string;
        contact_id: string;
        title: string;
        estimated_budget: number | string | null;
        updated_at: string;
        status: string;
    } | null = null;

    if (params.lead) {
        if (!UUID.test(params.lead)) notFound();

        const response = await supabase
            .from("crm_leads")
            .select(
                "id, contact_id, title, estimated_budget, updated_at, status"
            ).is("deleted_at", null)
            .eq("id", params.lead)
            .maybeSingle();

        if (response.error) {
            throw new Error("Unable to load qualified lead.");
        }

        if (!response.data || response.data.status !== "qualified") {
            notFound();
        }

        lead = response.data;
    }

    const selectedContact = lead?.contact_id ?? params.contact;

    const [contactResponse, pipelineResponse] =
        await Promise.all([
            supabase
                .from("crm_contacts")
                .select("id, first_name, last_name, company")
                .eq("assigned_agent_id", user.id)
                .eq("status", "active")
                .order("last_name")
                .limit(1000),

            supabase
                .from("crm_pipelines")
                .select("id, name")
                .eq("active", true)
                .order("sort_order"),
        ]);

    if (contactResponse.error || pipelineResponse.error) {
        throw new Error("Unable to load opportunity options.");
    }

    const contacts = (contactResponse.data ?? []).map(
        (item: {
            id: string;
            first_name: string;
            last_name: string;
            company: string | null;
        }) => ({
            id: item.id,
            name:
                `${item.first_name} ${item.last_name}`.trim()
                || item.company
                || "Unnamed contact",
        })
    );

    if (
        selectedContact
        && UUID.test(selectedContact)
        && !contacts.some(item => item.id === selectedContact)
    ) {
        const extra = await supabase
            .from("crm_contacts")
            .select("id, first_name, last_name, company")
            .eq("id", selectedContact)
            .eq("assigned_agent_id", user.id)
            .eq("status", "active")
            .maybeSingle();

        if (extra.error) {
            throw new Error("Unable to load selected contact.");
        }

        if (extra.data) {
            contacts.unshift({
                id: extra.data.id,
                name:
                    `${extra.data.first_name} ${extra.data.last_name}`.trim()
                    || extra.data.company
                    || "Unnamed contact",
            });
        }
    }

    if (
        lead
        && !contacts.some(item => item.id === lead!.contact_id)
    ) notFound();

    const pipelines = (pipelineResponse.data ?? []) as {
        id: string;
        name: string;
    }[];

    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <Link href="/agent-portal/crm/board" className="text-sm text-[#253471]">
                Back to sales pipeline
            </Link>

            <h1 className="text-2xl font-semibold text-[#253471]">
                {lead ? "Convert qualified lead" : "Create opportunity"}
            </h1>

            <ResultMessage result={params.result} />

            <section className={panelClass}>
                {!contacts.length || !pipelines.length ? (
                    <p className="text-sm text-gray-500">
                        An active assigned contact and active pipeline are required.
                    </p>
                ) : (
                    <form action={createAgentOpportunity} className="space-y-4">
                        {lead ? (
                            <>
                                <input type="hidden" name="lead_id" value={lead.id} />
                                <input type="hidden" name="version" value={lead.updated_at} />
                                <input type="hidden" name="contact_id" value={lead.contact_id} />

                                <p className="rounded-lg bg-[#f8f6f3] p-4 text-sm">
                                    Converting: {lead.title}
                                </p>
                            </>
                        ) : (
                            <label className="block space-y-1 text-sm">
                                <span>Assigned contact</span>

                                <select
                                    name="contact_id"
                                    required
                                    defaultValue={selectedContact ?? ""}
                                    className={fieldClass}
                                >
                                    <option value="">Select contact</option>

                                    {contacts.map(item => (
                                        <option key={item.id} value={item.id}>
                                            {item.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        )}

                        <label className="block space-y-1 text-sm">
                            <span>Pipeline</span>

                            <select
                                name="pipeline_id"
                                required
                                defaultValue={params.pipeline ?? ""}
                                className={fieldClass}
                            >
                                <option value="">Select pipeline</option>

                                {pipelines.map(item => (
                                    <option key={item.id} value={item.id}>
                                        {item.name}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="block space-y-1 text-sm">
                            <span>Opportunity title</span>
                            <input
                                name="title"
                                required
                                maxLength={200}
                                defaultValue={lead?.title ?? ""}
                                className={fieldClass}
                            />
                        </label>

                        <label className="block space-y-1 text-sm">
                            <span>Estimated value ($)</span>
                            <input
                                name="estimated_value"
                                type="number"
                                min="0"
                                max="999999999999.99"
                                step="0.01"
                                defaultValue={lead?.estimated_budget ?? ""}
                                className={fieldClass}
                            />
                        </label>

                        <label className="block space-y-1 text-sm">
                            <span>Property address</span>
                            <input
                                name="property_address"
                                maxLength={500}
                                className={fieldClass}
                            />
                        </label>

                        <label className="block space-y-1 text-sm">
                            <span>Expected close date</span>
                            <input
                                name="expected_close_date"
                                type="date"
                                className={fieldClass}
                            />
                        </label>

                        <label className="block space-y-1 text-sm">
                            <span>Notes</span>
                            <textarea
                                name="notes"
                                rows={5}
                                maxLength={20000}
                                className={fieldClass}
                            />
                        </label>

                        <p className="text-xs text-gray-500">
                            The opportunity will enter the first active open stage.
                            {lead && " Converting also clears the lead follow-up."}
                        </p>

                        <button type="submit" className={buttonClass}>
                            {lead ? "Convert lead" : "Create opportunity"}
                        </button>
                    </form>
                )}
            </section>
        </div>
    );
}