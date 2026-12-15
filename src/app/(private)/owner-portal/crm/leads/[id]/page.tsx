import { DoNotCallWarning } from "@/components/DoNotCallWarning";
import DeleteLeadButton from "../delete-lead-button";
import Link from "next/link";
import {
    getWebsiteLeadSources,
    getWebsiteFormLabel,
    getWebsitePageLabel,
    getOriginatingAgent,
} from "@/lib/supabase/crm-lead-sources";
import { notFound } from "next/navigation";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { manageLead } from "../actions";
import {
    LeadForm,
    LeadOperationFields,
    ResultMessage,
    formatDate,
    formatMoney,
    fieldClass,
    buttonClass,
    panelClass,
} from "../components";

export const dynamic = "force-dynamic";

const transitions: Record<string, string[]> = {
    new: ["contacted", "qualified", "unqualified", "lost"],
    contacted: ["qualified", "unqualified", "lost"],
    qualified: ["contacted", "unqualified", "lost"],
    unqualified: ["new"],
    lost: ["new"],
    converted: [],
};

export default async function LeadProfilePage({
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

    const record = await supabase
        .from("crm_leads")
        .select("*").is("deleted_at", null)
        .eq("id", id)
        .maybeSingle();

    if (record.error) {
        throw new Error("Unable to load lead.");
    }

    if (!record.data) notFound();

    const lead = record.data;

    const websiteSources = await getWebsiteLeadSources([id]);
    const websiteSource = websiteSources.get(id);

    const [contact, activities, pipelines, opportunity] =
        await Promise.all([
            supabase.from("crm_contacts")
                .select("*")
                .eq("id", lead.contact_id)
                .single(),
            supabase.from("crm_activities")
                .select("id, activity_type, title, description, occurred_at")
                .eq("lead_id", id)
                .order("occurred_at", { ascending: false })
                .limit(100),
            supabase.from("crm_pipelines")
                .select("id, name, pipeline_type")
                .eq("active", true)
                .order("sort_order"),
            supabase.from("crm_opportunities")
                .select("id, title, status, estimated_value")
                .eq("lead_id", id)
                .maybeSingle(),
        ]);

    if ([contact, activities, pipelines, opportunity]
        .some(item => item.error)) {
        throw new Error("Unable to load lead relationships.");
    }

    if (!contact.data) notFound();

    const customer = contact.data;

    const name =
        `${customer.first_name} ${customer.last_name}`.trim()
        || customer.company
        || customer.email
        || "Unnamed contact";

    const archived = customer.status === "archived";
    const converted = lead.status === "converted";

    const editable = !archived && !converted;

    const active = ["new", "contacted", "qualified"]
        .includes(lead.status);

    const overdue =
        active &&
        lead.next_follow_up_at &&
        Date.parse(lead.next_follow_up_at) < Date.now();

    const fields = {
        id,
        version: lead.updated_at,
    };

    const availableStatuses = transitions[lead.status] ?? [];

    const assignedAgent = customer.assigned_agent_id
        ? await supabase.from("agent_accounts")
            .select("agent_slug")
            .eq("user_id", customer.assigned_agent_id)
            .maybeSingle()
        : { data: null, error: null };

    if (assignedAgent.error) {
        throw new Error("Unable to load lead assignment.");
    }

    return (
        <div className="space-y-7">
            <Link
                href="/owner-portal/crm/leads"
                className="text-sm text-[#253471]"
            >
                Back to leads
            </Link>

            <header className="rounded-2xl bg-[#253471] p-7 text-white">
                <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
                    CRM lead profile
                </p>

                <h1 className="mt-3 text-3xl font-semibold">
                    {lead.title}
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    {name} / {lead.source}
                </p>

                <div className="mt-4 flex flex-wrap gap-2 text-xs capitalize">
                    {[lead.status, lead.priority, lead.interest].map((item, index) => (
                        <span key={index} className="rounded-full bg-white/15 px-3 py-1">
                            {item}
                        </span>
                    ))}
                </div>
            </header>

            <ResultMessage result={result} />
            <DoNotCallWarning contactId={lead.contact_id} />

            <div className="flex justify-end">
                <DeleteLeadButton
                    id={lead.id}
                    version={lead.updated_at}
                    title={lead.title}
                />
            </div>

            {archived && (
                <div className="rounded-lg border bg-amber-50 p-4 text-sm text-amber-800">
                    The associated contact is archived.
                    Restore it before managing this lead.
                </div>
            )}

            <div className="grid gap-4 md:grid-cols-3">
                <div className={panelClass}>
                    <p className="text-sm text-gray-500">Estimated budget</p>

                    <p className="mt-2 text-xl font-semibold text-[#253471]">
                        {formatMoney(lead.estimated_budget)}
                    </p>
                </div>

                <div className={panelClass}>
                    <p className="text-sm text-gray-500">Next follow-up</p>

                    <p className="mt-2 font-semibold text-[#253471]">
                        {formatDate(lead.next_follow_up_at)}
                    </p>

                    {overdue && (
                        <p className="mt-1 text-xs font-medium text-red-700">
                            Follow-up overdue
                        </p>
                    )}
                </div>

                <div className={panelClass}>
                    <p className="text-sm text-gray-500">Last contacted</p>

                    <p className="mt-2 font-semibold text-[#253471]">
                        {lead.last_contacted_at
                            ? formatDate(lead.last_contacted_at)
                            : "No interaction recorded"}
                    </p>
                </div>
            </div>

            <div className="grid items-start gap-6 xl:grid-cols-3">
                <div className="space-y-6 xl:col-span-2">
                    <section className={panelClass}>
                        <h2 className="mb-5 text-lg font-semibold text-[#253471]">
                            Lead details
                        </h2>

                        {editable ? (
                            <LeadForm
                                lead={lead}
                                id={id}
                                version={lead.updated_at}
                            />
                        ) : (
                            <div className="space-y-3 text-sm">
                                <p>Source: {lead.source}</p>
                                <p>Interest: {lead.interest}</p>
                                <p>Priority: {lead.priority}</p>
                                <p className="whitespace-pre-wrap">
                                    {lead.notes ?? "No notes recorded."}
                                </p>
                            </div>
                        )}
                    </section>

                    <section className={panelClass}>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <h2 className="text-lg font-semibold text-[#253471]">
                                Original website submission
                            </h2>

                            <span className="rounded-full bg-[#f8f6f3] px-3 py-1 text-xs font-medium text-[#253471]">
                                Read-only
                            </span>
                        </div>

                        {websiteSource ? (
                            <>
                                <dl className="mt-5 grid gap-5 sm:grid-cols-2">
                                    {[
                                        ["Submission source", "Sandstone Website"],
                                        ["Form submitted", getWebsiteFormLabel(websiteSource)],
                                        ["Originating page", getWebsitePageLabel(websiteSource)],
                                        ["Page path", websiteSource.page_path],
                                        ["Page title", websiteSource.page_title],
                                        ["Submitted on", formatDate(websiteSource.submitted_at)],
                                        ["Reported agent reference", getOriginatingAgent(websiteSource)],
                                        ["Form reference", websiteSource.mapping_reference],
                                        ["Property listing", websiteSource.listing_title],
                                        ["Referral domain", websiteSource.referrer_domain],
                                        ["Campaign source", websiteSource.utm_source],
                                        ["Campaign medium", websiteSource.utm_medium],
                                        ["Campaign name", websiteSource.utm_campaign],
                                        ["Campaign content", websiteSource.utm_content],
                                        ["Campaign term", websiteSource.utm_term],
                                    ].map(([label, value]) => (
                                        <div key={label} className="min-w-0">
                                            <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">
                                                {label}
                                            </dt>

                                            <dd className="mt-1 break-words text-sm font-medium text-[#253471]">
                                                {value || "Not recorded"}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>

                                <div className="mt-6 rounded-lg bg-[#f8f6f3] p-4 text-xs leading-relaxed text-gray-600">
                                    Original submission information is preserved
                                    separately from editable CRM lead details.
                                    Browser-reported attribution does not determine
                                    agent assignment.
                                </div>
                            </>
                        ) : (
                            <p className="mt-4 text-sm text-gray-500">
                                No native website submission is associated with
                                this lead.
                            </p>
                        )}
                    </section>

                    <section className={panelClass}>
                        <h2 className="text-lg font-semibold text-[#253471]">
                            Interaction history
                        </h2>

                        {!archived && (
                            <form action={manageLead} className="mt-5 space-y-3">
                                <LeadOperationFields
                                    operation="record_interaction"
                                    {...fields}
                                />

                                <select
                                    name="interaction_type"
                                    className={fieldClass}
                                >
                                    {["note", "call", "email", "sms", "meeting"]
                                        .map(item => (
                                            <option key={item} value={item}>
                                                {item}
                                            </option>
                                        ))}
                                </select>

                                <textarea
                                    name="description"
                                    rows={4}
                                    required
                                    maxLength={10000}
                                    placeholder="Record the customer interaction..."
                                    className={fieldClass}
                                />

                                <p className="text-xs text-gray-500">
                                    Recording an email or SMS does not send a message.
                                </p>

                                <button className={buttonClass}>
                                    Record interaction
                                </button>
                            </form>
                        )}

                        <div className="mt-6 divide-y">
                            {(activities.data ?? []).map(activity => (
                                <article key={activity.id} className="py-4">
                                    <p className="font-medium text-[#253471]">
                                        {activity.title}
                                    </p>

                                    {activity.description && (
                                        <p className="mt-2 whitespace-pre-wrap text-sm text-gray-600">
                                            {activity.description}
                                        </p>
                                    )}

                                    <p className="mt-2 text-xs text-gray-500">
                                        {formatDate(activity.occurred_at)}
                                    </p>
                                </article>
                            ))}
                        </div>

                        {!activities.data?.length && (
                            <p className="mt-4 text-sm text-gray-500">
                                No activity recorded.
                            </p>
                        )}

                        <p className="mt-4 text-xs text-gray-500">
                            Showing up to 100 recent activities.
                        </p>
                    </section>
                </div>

                <aside className="space-y-6">
                    <section className={panelClass}>
                        <h2 className="font-semibold text-[#253471]">
                            Associated contact
                        </h2>

                        <Link
                            href={`/owner-portal/crm/contacts/${customer.id}`}
                            className="mt-3 block font-medium text-[#253471] hover:underline"
                        >
                            {name}
                        </Link>

                        <p className="mt-2 text-sm text-gray-500">
                            {customer.email ?? "No email recorded"}
                        </p>

                        <p className="mt-1 text-sm text-gray-500">
                            {customer.phone ?? "No phone recorded"}
                        </p>

                        <p className="mt-4 text-xs uppercase text-gray-500">
                            Assigned agent
                        </p>

                        <p className="mt-1 text-sm capitalize">
                            {assignedAgent.data?.agent_slug.replaceAll("-", " ")
                                ?? (customer.assigned_agent_id
                                    ? "Assigned employee"
                                    : "Unassigned")}
                        </p>

                        <p className="mt-3 text-xs text-gray-500">
                            Lead assignments follow the CRM contact.
                        </p>
                    </section>

                    {editable && availableStatuses.length > 0 && (
                        <section className={panelClass}>
                            <h2 className="font-semibold text-[#253471]">
                                Lead qualification
                            </h2>

                            <form action={manageLead} className="mt-4 space-y-3">
                                <LeadOperationFields
                                    operation="set_status"
                                    {...fields}
                                />

                                <select
                                    name="status"
                                    required
                                    defaultValue=""
                                    className={fieldClass}
                                >
                                    <option value="">Select new status</option>

                                    {availableStatuses.map(item => (
                                        <option key={item} value={item}>
                                            {item}
                                        </option>
                                    ))}
                                </select>

                                <button className={buttonClass}>
                                    Update status
                                </button>
                            </form>
                        </section>
                    )}

                    {editable && active && (
                        <section className={panelClass}>
                            <h2 className="font-semibold text-[#253471]">
                                Follow-up scheduling
                            </h2>

                            <form action={manageLead} className="mt-4 space-y-3">
                                <LeadOperationFields
                                    operation="schedule_follow_up"
                                    {...fields}
                                />

                                <label className="block space-y-2 text-sm">
                                    <span>Follow-up date and time</span>

                                    <input
                                        type="datetime-local"
                                        name="follow_up_at"
                                        required
                                        className={fieldClass}
                                    />
                                </label>

                                <select
                                    name="offset"
                                    required
                                    defaultValue=""
                                    aria-label="Mountain timezone offset"
                                    className={fieldClass}
                                >
                                    <option value="">Select timezone</option>
                                    <option value="-07:00">MST (UTC-7)</option>
                                    <option value="-06:00">MDT (UTC-6)</option>
                                </select>

                                <button className={buttonClass}>
                                    Schedule follow-up
                                </button>
                            </form>

                            {lead.next_follow_up_at && (
                                <form action={manageLead} className="mt-3">
                                    <LeadOperationFields
                                        operation="clear_follow_up"
                                        {...fields}
                                    />

                                    <button className="rounded-lg border px-4 py-2 text-sm">
                                        Clear follow-up
                                    </button>
                                </form>
                            )}
                        </section>
                    )}

                    <section className={panelClass}>
                        <h2 className="font-semibold text-[#253471]">
                            Sales opportunity
                        </h2>

                        {opportunity.data ? (
                            <div className="mt-4 space-y-2 text-sm">
                                <p className="font-medium text-green-700">
                                    Lead converted
                                </p>

                                <p>{opportunity.data.title}</p>

                                    <Link
                                        href={`/owner-portal/crm/opportunities/${opportunity.data.id}`}
                                        className="inline-block font-medium text-[#253471] hover:underline"
                                    >
                                        Open opportunity
                                    </Link>
                                <p>Status: {opportunity.data.status}</p>

                                <p>
                                    {formatMoney(opportunity.data.estimated_value)}
                                </p>


                            </div>
                        ) : editable && lead.status === "qualified" ? (
                            <form action={manageLead} className="mt-4 space-y-3">
                                <LeadOperationFields
                                    operation="convert"
                                    {...fields}
                                />

                                <input
                                    name="opportunity_title"
                                    defaultValue={lead.title}
                                    required
                                    maxLength={200}
                                    className={fieldClass}
                                />

                                <select
                                    name="pipeline_id"
                                    required
                                    defaultValue=""
                                    className={fieldClass}
                                >
                                    <option value="">Select sales pipeline</option>

                                    {(pipelines.data ?? []).map(pipeline => (
                                        <option key={pipeline.id} value={pipeline.id}>
                                            {pipeline.name}
                                        </option>
                                    ))}
                                </select>

                                <label className="flex items-start gap-2 text-xs text-gray-600">
                                    <input
                                        type="checkbox"
                                        name="confirm_conversion"
                                        value="yes"
                                        required
                                    />

                                    I confirm this lead is ready to become
                                    a sales opportunity.
                                </label>

                                <button className={buttonClass}>
                                    Convert to opportunity
                                </button>
                            </form>
                        ) : (
                            <p className="mt-3 text-sm text-gray-500">
                                Qualify this lead before converting it
                                into an opportunity.
                            </p>
                        )}
                    </section>
                </aside>
            </div>
        </div>
    );
}