import Link from "next/link";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import { AgentKanban } from "./kanban";
import type { Opportunity, Pipeline, Stage } from "./types";

export const dynamic = "force-dynamic";

const BOARD_LIMIT = 500;

function money(value: number) {
    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
    }).format(value);
}

export default async function AgentBoardPage({
    searchParams,
}: {
    searchParams: Promise<{
        pipeline?: string;
        q?: string;
    }>;
}) {
    const { supabase, user } = await requireAgentSession();
    const params = await searchParams;

    const pipelineResponse = await supabase
        .from("crm_pipelines")
        .select("id, name, pipeline_type")
        .eq("active", true)
        .order("sort_order");

    if (pipelineResponse.error) {
        throw new Error("Unable to load pipelines.");
    }

    const pipelines =
        (pipelineResponse.data ?? []) as Pipeline[];

    const pipeline =
        pipelines.find(item => item.id === params.pipeline)
        ?? pipelines[0];

    if (!pipeline) {
        return (
            <div className="space-y-4">
                <Link href="/agent-portal/crm">Back to My CRM</Link>
                <p>No active pipelines are available.</p>
            </div>
        );
    }

    const q = (params.q ?? "")
        .trim()
        .slice(0, 100)
        .replace(/[%_*\\]/g, " ");

    let opportunityQuery = supabase
        .from("crm_opportunities")
        .select(
            "id, contact_id, stage_id, title, status, estimated_value, expected_close_date, property_address, updated_at",
            { count: "exact" }
        )
        .eq("pipeline_id", pipeline.id);

    if (q) {
        opportunityQuery =
            opportunityQuery.ilike("title", `%${q}%`);
    }

    const [stageResponse, opportunityResponse] =
        await Promise.all([
            supabase
                .from("crm_pipeline_stages")
                .select(
                    "id, name, color, sort_order, probability, stage_type, active"
                )
                .eq("pipeline_id", pipeline.id)
                .order("sort_order"),

            opportunityQuery
                .order("updated_at", { ascending: false })
                .order("id")
                .limit(BOARD_LIMIT),
        ]);

    if (stageResponse.error || opportunityResponse.error) {
        throw new Error("Unable to load pipeline board.");
    }

    const raw = (opportunityResponse.data ?? []) as
        Omit<Opportunity, "contact_name" | "contact_status">[];

    const contactIds = Array.from(
        new Set(raw.map(item => item.contact_id))
    );

    const contacts = new Map<string, {
        name: string;
        status: string;
    }>();

    for (let index = 0; index < contactIds.length; index += 100) {
        const response = await supabase
            .from("crm_contacts")
            .select("id, first_name, last_name, company, status")
            .eq("assigned_agent_id", user.id)
            .in("id", contactIds.slice(index, index + 100));

        if (response.error) {
            throw new Error("Unable to load assigned contacts.");
        }

        for (const contact of response.data ?? []) {
            contacts.set(contact.id, {
                name:
                    `${contact.first_name} ${contact.last_name}`.trim()
                    || contact.company
                    || "Unnamed contact",
                status: contact.status,
            });
        }
    }

    const opportunities: Opportunity[] = raw
        .filter(item => contacts.has(item.contact_id))
        .map(item => ({
            ...item,
            contact_name: contacts.get(item.contact_id)!.name,
            contact_status: contacts.get(item.contact_id)!.status,
        }));

    const stages = (stageResponse.data ?? []) as Stage[];

    const visibleStages = stages.filter(
        stage => stage.active
            || opportunities.some(item => item.stage_id === stage.id)
    );

    const open = opportunities.filter(item => item.status === "open");

    const totalValue = open.reduce(
        (sum, item) => sum + Number(item.estimated_value ?? 0),
        0
    );

    const weighted = open.reduce((sum, item) => {
        const stage = stages.find(
            option => option.id === item.stage_id
        );

        return sum
            + Number(item.estimated_value ?? 0)
            * (stage?.probability ?? 0) / 100;
    }, 0);

    return (
        <div className="min-w-0 space-y-6">
            <header className="rounded-xl bg-[#253471] p-6 text-white">
                <Link href="/agent-portal/crm" className="text-sm text-[#d0ae8c]">
                    Back to My CRM
                </Link>

                <h1 className="mt-3 text-2xl font-semibold">
                    My sales pipeline
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    Manage your assigned opportunities.
                </p>

                <Link
                    href={`/agent-portal/crm/opportunities/new?pipeline=${pipeline.id}`}
                    className="mt-5 inline-block rounded-lg bg-white px-4 py-2 text-sm font-medium text-[#253471]"
                >
                    + Create opportunity
                </Link>
            </header>

            <div className="flex flex-wrap gap-3">
                {pipelines.map(item => (
                    <Link
                        key={item.id}
                        href={`/agent-portal/crm/board?pipeline=${item.id}`}
                        className={`rounded-lg border px-4 py-2.5 text-sm font-medium ${
                            item.id === pipeline.id
                                ? "bg-[#253471] text-white"
                                : "bg-white text-[#253471]"
                        }`}
                    >
                        {item.name}
                    </Link>
                ))}
            </div>

            <form method="get" className="flex flex-wrap gap-3 rounded-xl border bg-white p-4">
                <input
                    type="hidden"
                    name="pipeline"
                    value={pipeline.id}
                />

                <input
                    name="q"
                    defaultValue={q}
                    maxLength={100}
                    aria-label="Search opportunity titles"
                    placeholder="Search opportunity titles"
                    className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm"
                />

                <button className="rounded-lg bg-[#253471] px-4 py-2 text-sm text-white">
                    Search
                </button>

                <Link
                    href={`/agent-portal/crm/board?pipeline=${pipeline.id}`}
                    className="self-center text-sm text-gray-500"
                >
                    Reset
                </Link>
            </form>

            <section className="grid gap-4 sm:grid-cols-3">
                {[
                    ["Visible open opportunities", String(open.length)],
                    ["Visible pipeline value", money(totalValue)],
                    ["Visible weighted value", money(weighted)],
                ].map(([label, value]) => (
                    <article key={label} className="rounded-xl border bg-white p-5">
                        <p className="text-sm text-gray-500">{label}</p>
                        <p className="mt-2 text-2xl font-semibold text-[#253471]">
                            {value}
                        </p>
                    </article>
                ))}
            </section>

            {(opportunityResponse.count ?? 0) > BOARD_LIMIT && (
                <p className="rounded-lg border bg-amber-50 p-4 text-sm">
                    Showing the latest 500 matching opportunities.
                    Refine your search to view additional records.
                    Totals reflect visible cards only.
                </p>
            )}

            <p className="text-sm text-gray-500">
                Showing {opportunities.length} accessible opportunity cards.
                Pipeline totals above reflect visible cards only.
            </p>

            <p className="text-sm text-gray-500">
                Drag cards between open stages or use the stage selector.
                Won and lost stages are managed by the owner.
            </p>

            <AgentKanban
                stages={visibleStages}
                opportunities={opportunities}
            />
        </div>
    );
}