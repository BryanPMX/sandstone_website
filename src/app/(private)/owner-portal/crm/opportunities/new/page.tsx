import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import OpportunityForm from "./form";

export const dynamic = "force-dynamic";

type Contact = {
    id: string;
    first_name: string;
    last_name: string;
    email: string | null;
    company: string | null;
};

type Pipeline = {
    id: string;
    name: string;
};

type Stage = {
    id: string;
    pipeline_id: string;
    name: string;
    probability: number;
};

const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NewOpportunityPage({
    searchParams,
}: {
    searchParams: Promise<{
        contact?: string;
        pipeline?: string;
        result?: string;
    }>;
}) {
    const params = await searchParams;
    const { supabase } = await requireOwnerSession();

    const [contactResult, pipelineResult, stageResult] =
        await Promise.all([
            supabase.from("crm_contacts")
                .select("id, first_name, last_name, email, company")
                .eq("status", "active")
                .order("last_name")
                .order("first_name")
                .order("id")
                .limit(1000),

            supabase.from("crm_pipelines")
                .select("id, name")
                .eq("active", true)
                .order("sort_order")
                .limit(200),

            supabase.from("crm_pipeline_stages")
                .select("id, pipeline_id, name, probability")
                .eq("active", true)
                .eq("stage_type", "open")
                .order("sort_order")
                .limit(1000),
        ]);

    if (
        contactResult.error ||
        pipelineResult.error ||
        stageResult.error
    ) {
        throw new Error("Unable to load opportunity creation options.");
    }

    const contacts = (contactResult.data ?? []) as Contact[];
    const pipelines = (pipelineResult.data ?? []) as Pipeline[];
    const stages = (stageResult.data ?? []) as Stage[];

    if (
        params.contact &&
        uuid.test(params.contact) &&
        !contacts.some(item => item.id === params.contact)
    ) {
        const selectedContact = await supabase
            .from("crm_contacts")
            .select("id, first_name, last_name, email, company")
            .eq("id", params.contact)
            .eq("status", "active")
            .maybeSingle();

        if (selectedContact.error) {
            throw new Error("Unable to load selected contact.");
        }

        if (selectedContact.data) {
            contacts.unshift(selectedContact.data as Contact);
        }
    }

    const initialContact =
        contacts.find(item => item.id === params.contact)?.id ?? "";

    const initialPipeline =
        pipelines.find(item => item.id === params.pipeline)?.id ??
        pipelines[0]?.id ??
        "";

    const messages: Record<string, string> = {
        invalid: "Review the opportunity details and try again.",
        duplicate: "An associated opportunity already exists.",
        protected: "The selected contact, pipeline or stage is unavailable.",
        error: "Unable to create the opportunity.",
    };

    return (
        <div className="mx-auto max-w-5xl space-y-6">
            <Link
                href={`/owner-portal/crm/board${
                    initialPipeline ? `?pipeline=${initialPipeline}` : ""
                }`}
                className="text-sm text-[#253471]"
            >
                Back to opportunity board
            </Link>

            <header className="rounded-2xl bg-[#253471] p-7 text-white">
                <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
                    Sandstone CRM
                </p>

                <h1 className="mt-3 text-3xl font-semibold">
                    Create opportunity
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    Add a new sales opportunity to your pipeline.
                </p>
            </header>

            {params.result && messages[params.result] && (
                <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
                    {messages[params.result]}
                </div>
            )}

            {!contacts.length ? (
                <section className="rounded-xl border bg-white p-6">
                    <h2 className="font-semibold text-[#253471]">
                        Create a CRM contact first
                    </h2>

                    <p className="mt-2 text-sm text-gray-500">
                        Every opportunity must belong to an active contact.
                    </p>

                    <Link
                        href="/owner-portal/crm/contacts/new"
                        className="mt-4 inline-block rounded-lg bg-[#253471] px-4 py-3 text-sm text-white"
                    >
                        Create contact
                    </Link>
                </section>
            ) : !pipelines.length || !stages.length ? (
                <section className="rounded-xl border bg-white p-6">
                    <p className="text-sm">
                        An active pipeline with an open stage is required.
                    </p>

                    <Link
                        href="/owner-portal/crm/pipelines"
                        className="mt-4 inline-block text-sm text-[#253471]"
                    >
                        Configure pipelines
                    </Link>
                </section>
            ) : (
                <OpportunityForm
                    contacts={contacts}
                    pipelines={pipelines}
                    stages={stages}
                    initialContact={initialContact}
                    initialPipeline={initialPipeline}
                />
            )}

            <p className="text-xs text-gray-500">
                Contact selection loads up to 1,000 active contacts.
                Opportunities can also be started from a contact profile.
            </p>
        </div>
    );
}