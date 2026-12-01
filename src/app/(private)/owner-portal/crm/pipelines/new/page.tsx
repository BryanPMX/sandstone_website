import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { PipelineForm, ResultMessage, panelClass } from "../components";

export const dynamic = "force-dynamic";

export default async function NewPipelinePage({
    searchParams,
}: {
    searchParams: Promise<{ result?: string }>;
}) {
    await requireOwnerSession();
    const { result } = await searchParams;

    return (
        <div className="mx-auto max-w-4xl space-y-6">
            <Link
                href="/owner-portal/crm/pipelines"
                className="text-sm text-[#253471]"
            >
                Back to pipelines
            </Link>

            <header>
                <h1 className="text-3xl font-semibold text-[#253471]">
                    Create sales pipeline
                </h1>

                <p className="mt-2 text-sm text-gray-500">
                    Define a new sales process for your business.
                </p>
            </header>

            <ResultMessage result={result} />

            <section className={panelClass}>
                <PipelineForm />
            </section>

            <section className={panelClass}>
                <h2 className="font-semibold text-[#253471]">
                    Automatic starter stages
                </h2>

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    {[
                        ["New Lead", "5%"],
                        ["Closed", "100%"],
                        ["Lost", "0%"],
                    ].map(([name, probability]) => (
                        <div key={name} className="rounded-lg border p-4">
                            <p className="font-medium">{name}</p>
                            <p className="mt-2 text-sm text-gray-500">
                                {probability} probability
                            </p>
                        </div>
                    ))}
                </div>

                <p className="mt-4 text-xs text-gray-500">
                    Additional stages can be created after saving.
                    Pipeline identifiers and types remain fixed.
                </p>
            </section>
        </div>
    );
}