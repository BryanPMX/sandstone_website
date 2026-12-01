import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { buttonClass, panelClass, ResultMessage } from "./components";

export const dynamic = "force-dynamic";

export default async function PipelinesPage({
    searchParams,
}: {
    searchParams: Promise<{ result?: string }>;
}) {
    const { result } = await searchParams;
    const { supabase } = await requireOwnerSession();

    const records = await supabase
        .from("crm_pipelines")
        .select("*")
        .order("sort_order")
        .order("id")
        .limit(200);

    if (records.error) {
        throw new Error("Unable to load sales pipelines.");
    }

    const pipelines = await Promise.all(
        (records.data ?? []).map(async pipeline => {
            const [stages, opportunities] = await Promise.all([
                supabase.from("crm_pipeline_stages")
                    .select("id, name, color, stage_type, active, probability")
                    .eq("pipeline_id", pipeline.id)
                    .order("sort_order")
                    .limit(1000),

                supabase.from("crm_opportunities")
                    .select("id", { count: "exact", head: true })
                    .eq("pipeline_id", pipeline.id)
                    .eq("status", "open"),
            ]);

            if (stages.error || opportunities.error) {
                throw new Error("Unable to load pipeline metrics.");
            }

            return {
                ...pipeline,
                stages: stages.data ?? [],
                openCount: opportunities.count ?? 0,
            };
        })
    );

    return (
        <div className="space-y-6">
            <Link href="/owner-portal/crm" className="text-sm text-[#253471]">
                Back to CRM
            </Link>

            <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                        Sandstone CRM
                    </p>
                    <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
                        Sales pipelines
                    </h1>
                    <p className="mt-2 text-sm text-gray-500">
                        Configure your real estate sales processes.
                    </p>
                </div>

                <Link
                    href="/owner-portal/crm/pipelines/new"
                    className={buttonClass}
                >
                    + Create pipeline
                </Link>
            </header>

            <ResultMessage result={result} />

            <div className="grid gap-4 sm:grid-cols-3">
                {[
                    ["Pipelines loaded", pipelines.length],
                    ["Active pipelines loaded", pipelines.filter(p => p.active).length],
                    ["Open opportunities", pipelines.reduce((sum, p) => sum + p.openCount, 0)],
                ].map(([label, value]) => (
                    <div key={label} className={panelClass}>
                        <p className="text-sm text-gray-500">{label}</p>
                        <p className="mt-2 text-3xl font-semibold text-[#253471]">
                            {value}
                        </p>
                    </div>
                ))}
            </div>

            <div className="grid gap-6 xl:grid-cols-2">
                {pipelines.map(pipeline => (
                    <article key={pipeline.id} className={panelClass}>
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <h2 className="text-xl font-semibold text-[#253471]">
                                    {pipeline.name}
                                </h2>
                                <p className="mt-1 text-sm capitalize text-gray-500">
                                    {pipeline.pipeline_type} pipeline
                                </p>
                            </div>

                            <span className={`rounded-full px-3 py-1 text-xs ${
                                pipeline.active
                                    ? "bg-green-50 text-green-700"
                                    : "bg-gray-100 text-gray-600"
                            }`}>
                                {pipeline.active ? "Active" : "Inactive"}
                            </span>
                        </div>

                        <p className="mt-4 text-sm text-gray-600">
                            {pipeline.description ?? "No description."}
                        </p>

                        <div className="mt-5 flex gap-6 text-sm">
                            <span>{pipeline.stages.length} stages</span>
                            <span>{pipeline.openCount} open opportunities</span>
                        </div>

                        <div className="mt-5 space-y-3">
                            {pipeline.stages.map((stage: { id: string; name: string; color: string; stage_type: string; active: boolean; probability: number }) => (
                                <div
                                    key={stage.id}
                                    className={`flex items-center gap-3 rounded-lg border p-3 ${
                                        stage.active ? "" : "opacity-50"
                                    }`}
                                >
                                    <span
                                        className="h-3 w-3 shrink-0 rounded-full"
                                        style={{ backgroundColor: stage.color }}
                                    />

                                    <span className="flex-1 text-sm">
                                        {stage.name}
                                    </span>

                                    <span className="text-xs text-gray-500">
                                        {stage.probability}%
                                    </span>
                                </div>
                            ))}
                        </div>

                        <Link
                            href={`/owner-portal/crm/pipelines/${pipeline.id}`}
                            className={`${buttonClass} mt-5 inline-block`}
                        >
                            Configure pipeline
                        </Link>
                    </article>
                ))}
            </div>

            {!pipelines.length && (
                <div className={`${panelClass} py-12 text-center text-sm text-gray-500`}>
                    No pipelines configured.
                </div>
            )}

            <p className="text-xs text-gray-500">
                Showing up to 200 pipelines and 1,000 stages per pipeline.
            </p>
        </div>
    );
}