import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import { manageAgentLead } from "../actions";
import {
    LeadForm,
    OperationFields,
    ResultMessage,
    formatDate,
    fieldClass,
    buttonClass,
    panelClass,
    type Lead,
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

type Activity = {
    id: string;
    title: string;
    description: string | null;
    occurred_at: string;
    activity_type: string;
};

export default async function AgentLeadDetailPage({
    params,
    searchParams,
}: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ result?: string }>;
}) {
    const { supabase } = await requireAgentSession();
    const { id } = await params;
    const { result } = await searchParams;

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        notFound();
    }

    const response = await supabase
        .from("crm_leads")
        .select("*").is("deleted_at", null)
        .eq("id", id)
        .maybeSingle();

    if (response.error) {
        throw new Error("Unable to load lead.");
    }

    if (!response.data) notFound();

    const lead = response.data as Lead;

    const [contact, activities] = await Promise.all([
        supabase
            .from("crm_contacts")
            .select("id, first_name, last_name, company, status")
            .eq("id", lead.contact_id)
            .maybeSingle(),

        supabase
            .from("crm_activities")
            .select("id, title, description, occurred_at, activity_type")
            .eq("lead_id", id)
            .order("occurred_at", { ascending: false })
            .limit(100),
    ]);

    if (contact.error || activities.error) {
        throw new Error("Unable to load lead relationships.");
    }

    if (!contact.data) notFound();

    const name =
        `${contact.data.first_name} ${contact.data.last_name}`.trim()
        || contact.data.company
        || "Unnamed contact";

    const writable = contact.data.status === "active";
    const editable = writable && lead.status !== "converted";

    const active = ["new", "contacted", "qualified"].includes(
        lead.status
    );

    const allowedStatuses = transitions[lead.status] ?? [];

    return (
        <div className="space-y-6">
            <header className="rounded-xl bg-[#253471] p-6 text-white">
                <Link href="/agent-portal/crm/leads" className="text-sm text-[#d0ae8c]">
                    Back to my leads
                </Link>

                <h1 className="mt-3 text-2xl font-semibold">
                    {lead.title}
                </h1>

                <Link
                    href={`/agent-portal/crm/contacts/${lead.contact_id}`}
                    className="mt-2 inline-block text-sm text-[#d0ae8c] hover:underline"
                >
                    {name}
                </Link>

                <p className="mt-3 text-sm capitalize text-white/75">
                    {lead.status} Â· {lead.priority} priority
                </p>
            </header>

            <ResultMessage result={result} />

            {!writable && (
                <p className="rounded-lg border bg-gray-50 p-4 text-sm">
                    This contact is inactive. Lead information is read-only.
                </p>
            )}

            <section className="grid gap-4 sm:grid-cols-3">
                {[
                    ["Status", lead.status],
                    ["Next follow-up", formatDate(lead.next_follow_up_at)],
                    ["Last contacted", formatDate(lead.last_contacted_at)],
                ].map(([label, value]) => (
                    <article key={label} className={panelClass}>
                        <p className="text-xs text-gray-500">{label}</p>
                        <p className="mt-2 font-semibold capitalize text-[#253471]">
                            {value}
                        </p>
                    </article>
                ))}
            </section>

            <div className="grid items-start gap-6 xl:grid-cols-2">
                <div className="space-y-6">
                    <section className={panelClass}>
                        <h2 className="mb-5 font-semibold text-[#253471]">
                            Lead details
                        </h2>

                        {editable ? (
                            <LeadForm lead={lead} />
                        ) : (
                            <dl className="space-y-3 text-sm">
                                <dt className="text-gray-500">Interest</dt>
                                <dd>{lead.interest}</dd>
                                <dt className="text-gray-500">Source</dt>
                                <dd>{lead.source}</dd>
                                <dt className="text-gray-500">Estimated budget</dt>
                                <dd>{lead.estimated_budget ?? "Not estimated"}</dd>
                                <dt className="text-gray-500">Notes</dt>
                                <dd className="whitespace-pre-wrap break-words">
                                    {lead.notes || "No notes"}
                                </dd>
                            </dl>
                        )}
                    </section>

                    {editable && allowedStatuses.length > 0 && (
                        <section className={panelClass}>
                            <h2 className="font-semibold text-[#253471]">
                                Update status
                            </h2>

                            <form action={manageAgentLead} className="mt-4 space-y-3">
                                <OperationFields operation="set_status" lead={lead} />

                                <select name="status" required className={fieldClass}>
                                    <option value="">Select next status</option>
                                    {allowedStatuses.map(status => (
                                        <option key={status} value={status}>
                                            {status}
                                        </option>
                                    ))}
                                </select>

                                <button className={buttonClass} type="submit">
                                    Update status
                                </button>
                            </form>
                        </section>
                    )}

                    {writable && lead.status === "qualified" && (
                        <section className={panelClass}>
                            <h2 className="font-semibold text-[#253471]">
                                Opportunity conversion
                            </h2>
                            <p className="mt-2 text-sm text-gray-500">
                                Convert this qualified lead into an opportunity
                                in your sales pipeline.
                            </p>

                            <Link
                                href={`/agent-portal/crm/opportunities/new?lead=${lead.id}`}
                                className="mt-4 inline-block rounded-lg bg-[#253471] px-4 py-2 text-sm font-medium text-white"
                            >
                                Convert to opportunity
                            </Link>
                        </section>
                    )}
                </div>

                <div className="space-y-6">
                    {editable && active && (
                        <section className={panelClass}>
                            <h2 className="font-semibold text-[#253471]">
                                Schedule follow-up
                            </h2>

                            <form action={manageAgentLead} className="mt-4 space-y-3">
                                <OperationFields
                                    operation="schedule_follow_up"
                                    lead={lead}
                                />

                                <label className="block space-y-1 text-sm">
                                    <span>Mountain Time date and time</span>
                                    <input
                                        name="follow_up_at"
                                        type="datetime-local"
                                        required
                                        className={fieldClass}
                                    />
                                </label>

                                <label className="block space-y-1 text-sm">
                                    <span>Time zone offset</span>
                                    <select name="offset" required className={fieldClass}>
                                        <option value="">Select MST or MDT</option>
                                        <option value="-07:00">MST (UTC-7)</option>
                                        <option value="-06:00">MDT (UTC-6)</option>
                                    </select>
                                </label>

                                <button type="submit" className={buttonClass}>
                                    Schedule follow-up
                                </button>
                            </form>

                            {lead.next_follow_up_at && (
                                <form action={manageAgentLead} className="mt-4">
                                    <OperationFields
                                        operation="clear_follow_up"
                                        lead={lead}
                                    />

                                    <button type="submit" className="text-sm text-red-700">
                                        Clear scheduled follow-up
                                    </button>
                                </form>
                            )}
                        </section>
                    )}

                    {writable && (
                        <section className={panelClass}>
                            <h2 className="font-semibold text-[#253471]">
                                Record interaction
                            </h2>

                            <form action={manageAgentLead} className="mt-4 space-y-3">
                                <OperationFields
                                    operation="record_interaction"
                                    lead={lead}
                                />

                                <select
                                    name="interaction_type"
                                    className={fieldClass}
                                    defaultValue="note"
                                >
                                    <option value="note">Note</option>
                                    <option value="call">Phone call</option>
                                    <option value="email">Email</option>
                                    <option value="sms">Text message</option>
                                    <option value="meeting">Meeting</option>
                                </select>

                                <textarea
                                    name="description"
                                    required
                                    maxLength={10000}
                                    rows={4}
                                    placeholder="Record what happened..."
                                    className={fieldClass}
                                />

                                <button type="submit" className={buttonClass}>
                                    Save interaction
                                </button>
                            </form>

                            <p className="mt-3 text-xs text-gray-500">
                                Recording an email or text does not send a message.
                            </p>
                        </section>
                    )}

                    <section className={panelClass}>
                        <h2 className="font-semibold text-[#253471]">
                            Lead activity history
                        </h2>

                        <div className="mt-4 divide-y">
                            {((activities.data ?? []) as Activity[]).map(item => (
                                <article key={item.id} className="py-4">
                                    <p className="font-medium text-[#253471]">
                                        {item.title}
                                    </p>

                                    {item.description && (
                                        <p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-600">
                                            {item.description}
                                        </p>
                                    )}

                                    <p className="mt-2 text-xs text-gray-500">
                                        {formatDate(item.occurred_at)}
                                    </p>
                                </article>
                            ))}

                            {!activities.data?.length && (
                                <p className="py-5 text-sm text-gray-500">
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