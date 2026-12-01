import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import KanbanBoard from "./kanban";
import type {
    BoardPipeline,
    BoardStage,
    BoardOpportunity,
} from "./types";

export const dynamic = "force-dynamic";

type ContactRow = {
    id: string;
    first_name: string;
    last_name: string;
    email: string | null;
    assigned_agent_id: string | null;
};

type ProfileRow = {
    id: string;
    first_name: string | null;
    last_name: string | null;
};

type OpportunityRow = Omit<
    BoardOpportunity,
    "contact_name" | "assigned_agent_id" | "agent_name"
>;

export default async function OpportunityBoardPage({
    searchParams,
}: {
    searchParams: Promise<{ pipeline?: string; result?: string }>;
}) {
    const { pipeline: requestedPipeline, result } = await searchParams;
    const { supabase } = await requireOwnerSession();

    const pipelineResult = await supabase
        .from("crm_pipelines")
        .select("id, name, active")
        .order("sort_order")
        .limit(200);

    if (pipelineResult.error) {
        throw new Error("Unable to load pipelines.");
    }

    const pipelines = (pipelineResult.data ?? []) as BoardPipeline[];

    const selected =
        pipelines.find(p => p.id === requestedPipeline) ??
        pipelines.find(p => p.active) ??
        pipelines[0];

    if (!selected) {
        return (
            <div className="space-y-4">
                <h1 className="text-3xl font-semibold text-[#253471]">
                    Opportunity board
                </h1>

                <p>No sales pipelines configured.</p>

                <Link href="/owner-portal/crm/pipelines">
                    Configure pipelines
                </Link>
            </div>
        );
    }

    const [stageResult, opportunityResult] = await Promise.all([
        supabase.from("crm_pipeline_stages")
            .select("id, name, color, probability, stage_type, active, sort_order")
            .eq("pipeline_id", selected.id)
            .order("sort_order")
            .limit(1000),

        supabase.from("crm_opportunities")
            .select(
                "id, contact_id, stage_id, title, status, estimated_value, expected_close_date, property_address, lost_reason, updated_at",
                { count: "exact" }
            )
            .eq("pipeline_id", selected.id)
            .order("updated_at", { ascending: false })
            .order("id")
            .limit(500),
    ]);

    if (stageResult.error || opportunityResult.error) {
        throw new Error("Unable to load opportunity board.");
    }

    const stages = (stageResult.data ?? []) as BoardStage[];
    const baseRows = opportunityResult.data ?? [];

    const financialResponse = baseRows.length
        ? await supabase.rpc("crm_owner_opportunity_financials", {
            p_ids: baseRows.map(item => item.id),
        })
        : { data: [], error: null };

    if (financialResponse.error) {
        throw new Error("Unable to load opportunity financials.");
    }

    const financialMap = new Map<string, number | string | null>();

    for (const item of financialResponse.data ?? []) {
        financialMap.set(item.id, item.estimated_commission);
    }

    const rows = baseRows.map(item => ({
        ...item,
        estimated_commission: financialMap.get(item.id) ?? null,
    })) as OpportunityRow[];

    const contactIds = Array.from(
        new Set(rows.map(item => item.contact_id))
    );

    const contacts: ContactRow[] = [];

    for (let offset = 0; offset < contactIds.length; offset += 100) {
        const result = await supabase
            .from("crm_contacts")
            .select("id, first_name, last_name, email, assigned_agent_id")
            .in("id", contactIds.slice(offset, offset + 100));

        if (result.error) {
            throw new Error("Unable to load opportunity contacts.");
        }

        contacts.push(...((result.data ?? []) as ContactRow[]));
    }

    const contactMap = new Map(
        contacts.map(contact => [contact.id, contact])
    );

    const agentIds = Array.from(new Set(
        contacts
            .map(contact => contact.assigned_agent_id)
            .filter((id): id is string => Boolean(id))
    ));

    const profiles: ProfileRow[] = [];

    for (let offset = 0; offset < agentIds.length; offset += 100) {
        const result = await supabase
            .from("profiles")
            .select("id, first_name, last_name")
            .in("id", agentIds.slice(offset, offset + 100));

        if (result.error) {
            throw new Error("Unable to load agent profiles.");
        }

        profiles.push(...((result.data ?? []) as ProfileRow[]));
    }

    const agentMap = new Map(
        profiles.map(profile => [
            profile.id,
            [profile.first_name, profile.last_name]
                .filter(Boolean).join(" "),
        ])
    );

    const opportunities: BoardOpportunity[] = rows.map(item => {
        const contact = contactMap.get(item.contact_id);

        const name = contact
            ? [contact.first_name, contact.last_name]
                .filter(Boolean).join(" ")
            : "";

        const agentId = contact?.assigned_agent_id ?? null;

        return {
            ...item,
            contact_name: name || contact?.email || "CRM contact",
            assigned_agent_id: agentId,
            agent_name: agentId
                ? agentMap.get(agentId) || "Assigned agent"
                : "Unassigned",
        };
    });

    const occupiedStages = new Set(
        opportunities.map(item => item.stage_id)
    );

    const visibleStages = stages.filter(
        stage => stage.active || occupiedStages.has(stage.id)
    );

    return (
        <div className="min-w-0 space-y-6">
            <Link
                href="/owner-portal/crm"
                className="text-sm text-[#253471]"
            >
                Back to CRM
            </Link>

            <header className="rounded-2xl bg-[#253471] p-7 text-white">
                <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
                    Sandstone CRM
                </p>

                <h1 className="mt-3 text-3xl font-semibold">
                    Opportunity board
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    Manage sales opportunities across your pipelines.
                </p>
            </header>

            {result === "created" && (
                <div
                    role="status"
                    className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800"
                >
                    Opportunity created successfully.
                </div>
            )}

            {selected.active && (
                <div className="flex justify-end">
                    <Link
                        href={`/owner-portal/crm/opportunities/new?pipeline=${selected.id}`}
                        className="rounded-lg bg-[#253471] px-5 py-3 text-sm font-medium text-white"
                    >
                        + Create opportunity
                    </Link>
                </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
                {pipelines.map(pipeline => (
                    <Link
                        key={pipeline.id}
                        href={`/owner-portal/crm/board?pipeline=${pipeline.id}`}
                        className={`rounded-lg border px-4 py-2.5 text-sm ${
                            pipeline.id === selected.id
                                ? "border-[#253471] bg-[#253471] text-white"
                                : "bg-white text-[#253471]"
                        }`}
                    >
                        {pipeline.name}
                        {!pipeline.active && " (Inactive)"}
                    </Link>
                ))}

                <Link
                    href={`/owner-portal/crm/pipelines/${selected.id}`}
                    className="rounded-lg border bg-white px-4 py-2.5 text-sm"
                >
                    Configure pipeline
                </Link>
            </div>

            {(opportunityResult.count ?? 0) > rows.length && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
                    Showing {rows.length} of {opportunityResult.count} opportunities.
                    Board totals and filters apply only to loaded records.
                </div>
            )}

            <KanbanBoard
                key={selected.id}
                stages={visibleStages}
                opportunities={opportunities}
                pipelineActive={selected.active}
            />
        </div>
    );
}