import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { managePipeline } from "../actions";
import {
    PipelineForm,
    StageForm,
    ActivationForm,
    OperationFields,
    ResultMessage,
    panelClass,
} from "../components";

export const dynamic = "force-dynamic";

export default async function PipelineSettingsPage({
    params,
    searchParams,
}: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ result?: string }>;
}) {
    const { id } = await params;
    const { result } = await searchParams;
    const { supabase } = await requireOwnerSession();

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        notFound();
    }

    const [record, stages, audit, open] = await Promise.all([
        supabase.from("crm_pipelines")
            .select("*")
            .eq("id", id)
            .maybeSingle(),

        supabase.from("crm_pipeline_stages")
            .select("*")
            .eq("pipeline_id", id)
            .order("sort_order")
            .limit(1000),

        supabase.from("crm_pipeline_audit")
            .select("id, action, stage_id, actor_id, previous_data, new_data, created_at")
            .eq("pipeline_id", id)
            .order("created_at", { ascending: false })
            .limit(50),

        supabase.from("crm_opportunities")
            .select("id", { count: "exact", head: true })
            .eq("pipeline_id", id)
            .eq("status", "open"),
    ]);

    if ([record, stages, audit, open].some(item => item.error)) {
        throw new Error("Unable to load pipeline configuration.");
    }

    if (!record.data) notFound();

    const pipeline = record.data;
    const rows = stages.data ?? [];

    const stageCounts = await Promise.all(
        rows.map(async stage => {
            const count = await supabase
                .from("crm_opportunities")
                .select("id", { count: "exact", head: true })
                .eq("pipeline_id", id)
                .eq("stage_id", stage.id)
                .eq("status", "open");

            if (count.error) {
                throw new Error("Unable to load stage opportunity count.");
            }

            return [stage.id, count.count ?? 0] as const;
        })
    );

    const counts = new Map(stageCounts);

    const activeStages = rows.filter(stage => stage.active);

    const labels: Record<string, string> = {
        create_pipeline: "Pipeline created",
        edit_pipeline: "Pipeline details updated",
        set_pipeline_active: "Pipeline availability changed",
        create_stage: "Stage created",
        edit_stage: "Stage details updated",
        set_stage_active: "Stage availability changed",
        move_stage: "Stage reordered",
    };

    return (
        <div className="space-y-7">
            <Link
                href="/owner-portal/crm/pipelines"
                className="text-sm text-[#253471]"
            >
                Back to pipelines
            </Link>

            <header className="rounded-2xl bg-[#253471] p-7 text-white">
                <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
                    Pipeline configuration
                </p>

                <h1 className="mt-3 text-3xl font-semibold">
                    {pipeline.name}
                </h1>

                <p className="mt-2 text-sm capitalize text-white/75">
                    {pipeline.pipeline_type} / {pipeline.active ? "Active" : "Inactive"}
                </p>
            </header>

            <ResultMessage result={result} />

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                    ["Open opportunities", open.count ?? 0],
                    ["Active open stages", activeStages.filter(s => s.stage_type === "open").length],
                    ["Active won stages", activeStages.filter(s => s.stage_type === "won").length],
                    ["Active lost stages", activeStages.filter(s => s.stage_type === "lost").length],
                ].map(([label, value]) => (
                    <div key={label} className={panelClass}>
                        <p className="text-sm text-gray-500">{label}</p>
                        <p className="mt-2 text-2xl font-semibold text-[#253471]">
                            {value}
                        </p>
                    </div>
                ))}
            </div>

            <div className="grid items-start gap-6 xl:grid-cols-3">
                <div className="space-y-6 xl:col-span-2">
                    <section className={panelClass}>
                        <h2 className="text-lg font-semibold text-[#253471]">
                            Pipeline stages
                        </h2>

                        <p className="mt-2 text-sm text-gray-500">
                            Use the arrow controls to reorder stages.
                        </p>

                        <div className="mt-5 space-y-4">
                            {rows.map((stage, index) => (
                                <article
                                    key={stage.id}
                                    className="rounded-xl border p-4"
                                >
                                    <div className="flex flex-wrap items-center gap-3">
                                        <span className="text-sm text-gray-400">
                                            {index + 1}.
                                        </span>

                                        <span
                                            className="h-3 w-3 rounded-full"
                                            style={{ backgroundColor: stage.color }}
                                        />

                                        <div className="min-w-0 flex-1">
                                            <h3 className="font-medium text-[#253471]">
                                                {stage.name}
                                            </h3>

                                            <p className="mt-1 text-xs capitalize text-gray-500">
                                                {stage.stage_type} / {stage.active ? "Active" : "Inactive"}
                                            </p>
                                        </div>

                                        <span className="text-sm font-medium">
                                            {stage.probability}%
                                        </span>

                                        <div className="flex gap-2">
                                            {["up", "down"].map(direction => (
                                                <form action={managePipeline} key={direction}>
                                                    <OperationFields
                                                        operation="move_stage"
                                                        pipeline={pipeline}
                                                        stageId={stage.id}
                                                    />

                                                    <input
                                                        type="hidden"
                                                        name="direction"
                                                        value={direction}
                                                    />

                                                    <button
                                                        disabled={
                                                            direction === "up"
                                                                ? index === 0
                                                                : index === rows.length - 1
                                                        }
                                                        aria-label={`Move ${stage.name} ${direction}`}
                                                        className="rounded-lg border px-3 py-2 text-sm disabled:opacity-30"
                                                    >
                                                        {direction === "up" ? "Up" : "Down"}
                                                    </button>
                                                </form>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="mt-4 h-2 overflow-hidden rounded-full bg-gray-100">
                                        <div
                                            className="h-full rounded-full"
                                            style={{
                                                width: `${stage.probability}%`,
                                                backgroundColor: stage.color,
                                            }}
                                        />
                                    </div>

                                    <p className="mt-3 text-xs text-gray-500">
                                        {counts.get(stage.id) ?? 0} open opportunities
                                    </p>

                                    <details className="mt-4 border-t pt-4">
                                        <summary className="cursor-pointer text-sm font-medium text-[#253471]">
                                            Edit stage configuration
                                        </summary>

                                        <div className="mt-4">
                                            <StageForm
                                                pipeline={pipeline}
                                                stage={stage}
                                            />
                                        </div>

                                        <div className="mt-5 border-t pt-4">
                                            <ActivationForm
                                                pipeline={pipeline}
                                                stage={stage}
                                            />
                                        </div>
                                    </details>
                                </article>
                            ))}
                        </div>
                    </section>

                    <section className={panelClass}>
                        <h2 className="mb-5 text-lg font-semibold text-[#253471]">
                            Add custom stage
                        </h2>

                        <StageForm pipeline={pipeline} />
                    </section>
                </div>

                <aside className="space-y-6">
                    <section className={panelClass}>
                        <h2 className="mb-4 font-semibold text-[#253471]">
                            Pipeline details
                        </h2>

                        <PipelineForm pipeline={pipeline} />

                        <p className="mt-4 text-xs text-gray-500">
                            Identifier: {pipeline.slug}
                        </p>
                    </section>

                    <section className={panelClass}>
                        <h2 className="font-semibold text-[#253471]">
                            Pipeline availability
                        </h2>

                        <p className="mb-4 mt-2 text-sm text-gray-500">
                            Deactivation preserves historical records.
                            Open opportunities must be moved first.
                        </p>

                        <ActivationForm pipeline={pipeline} />
                    </section>

                    <section className={panelClass}>
                        <h2 className="font-semibold text-[#253471]">
                            Configuration safeguards
                        </h2>

                        <ul className="mt-4 space-y-3 text-sm text-gray-600">
                            <li>Active pipelines require open, won and lost stages.</li>
                            <li>Won probability is always 100%.</li>
                            <li>Lost probability is always 0%.</li>
                            <li>Historical stage types are protected.</li>
                            <li>Pipeline changes are recorded in the audit history.</li>
                        </ul>
                    </section>
                </aside>
            </div>

            <section className={panelClass}>
                <h2 className="text-lg font-semibold text-[#253471]">
                    Configuration history
                </h2>

                <div className="mt-4 divide-y">
                    {(audit.data ?? []).map(entry => (
                        <article key={entry.id} className="py-4">
                            <p className="font-medium text-[#253471]">
                                {labels[entry.action] ?? entry.action}
                            </p>

                            <p className="mt-1 text-xs text-gray-500">
                                {new Date(entry.created_at).toLocaleString(
                                    "en-US",
                                    { timeZone: "America/Denver" }
                                )} MT
                            </p>

                            <details className="mt-3">
                                <summary className="cursor-pointer text-xs text-gray-500">
                                    View configuration changes
                                </summary>

                                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                                    <div className="min-w-0">
                                        <p className="mb-2 text-xs font-medium">Before</p>
                                        <pre className="max-h-64 overflow-auto rounded-lg bg-gray-50 p-3 text-xs">
                                            {JSON.stringify(entry.previous_data, null, 2)}
                                        </pre>
                                    </div>

                                    <div className="min-w-0">
                                        <p className="mb-2 text-xs font-medium">After</p>
                                        <pre className="max-h-64 overflow-auto rounded-lg bg-gray-50 p-3 text-xs">
                                            {JSON.stringify(entry.new_data, null, 2)}
                                        </pre>
                                    </div>
                                </div>
                            </details>
                        </article>
                    ))}
                </div>

                {!audit.data?.length && (
                    <p className="mt-4 text-sm text-gray-500">
                        No configuration changes recorded yet.
                    </p>
                )}

                <p className="mt-4 text-xs text-gray-500">
                    Showing up to 50 recent configuration changes.
                </p>
            </section>
        </div>
    );
}