import { ContactAutomationLink } from "@/components/automation/ContactAutomationLink";
import Link from "next/link";
import { ContactCommunicationLinks } from "@/components/communications/ContactCommunicationLinks";
import { notFound } from "next/navigation";
import { requireAgentSession } from "@/lib/supabase/agent-session";

export const dynamic = "force-dynamic";

const UUID =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Lead = {
    id: string;
    title: string;
    status: string;
    priority: string;
    next_follow_up_at: string | null;
};

type Opportunity = {
    id: string;
    title: string;
    status: string;
    estimated_value: number | string | null;
    expected_close_date: string | null;
};

type Activity = {
    id: string;
    activity_type: string;
    title: string;
    description: string | null;
    occurred_at: string;
};

type Tag = {
    id: string;
    name: string;
};

function formatDate(value: string | null) {
    if (!value) return "Not scheduled";

    return new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Denver",
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(value));
}

function money(value: number | string | null) {
    if (value === null) return "Not estimated";

    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
    }).format(Number(value));
}

export default async function AgentContactDetailPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { supabase, user } = await requireAgentSession();
    const { id } = await params;

    if (!UUID.test(id)) notFound();

    const response = await supabase
        .from("crm_contacts")
        .select("*")
        .eq("id", id)
        .eq("assigned_agent_id", user.id)
        .neq("status", "archived")
        .maybeSingle();

    if (response.error) {
        throw new Error("Unable to load contact.");
    }

    if (!response.data) notFound();

    const contact = response.data;

    const [
        leadResponse,
        opportunityResponse,
        activityResponse,
        tagResponse,
    ] = await Promise.all([
        supabase
            .from("crm_leads")
            .select(
                "id, title, status, priority, next_follow_up_at",
                { count: "exact" }
            ).is("deleted_at", null)
            .eq("contact_id", id)
            .order("updated_at", { ascending: false })
            .limit(50),

        supabase
            .from("crm_opportunities")
            .select(
                "id, title, status, estimated_value, expected_close_date",
                { count: "exact" }
            )
            .eq("contact_id", id)
            .order("updated_at", { ascending: false })
            .limit(50),

        supabase
            .from("crm_activities")
            .select(
                "id, activity_type, title, description, occurred_at"
            )
            .eq("contact_id", id)
            .order("occurred_at", { ascending: false })
            .limit(100),

        supabase
            .from("crm_contact_tags")
            .select("tag_id")
            .eq("contact_id", id)
            .limit(1000),
    ]);

    if ([
        leadResponse,
        opportunityResponse,
        activityResponse,
        tagResponse,
    ].some(item => item.error)) {
        throw new Error("Unable to load contact relationships.");
    }

    const leads = (leadResponse.data ?? []) as Lead[];

    const opportunities =
        (opportunityResponse.data ?? []) as Opportunity[];

    const activities =
        (activityResponse.data ?? []) as Activity[];

    const tagIds = (tagResponse.data ?? []).map(
        (item: { tag_id: string }) => item.tag_id
    );

    const tags: Tag[] = [];

    for (let index = 0; index < tagIds.length; index += 100) {
        const result = await supabase
            .from("crm_tags")
            .select("id, name")
            .in("id", tagIds.slice(index, index + 100));

        if (result.error) {
            throw new Error("Unable to load contact tags.");
        }

        tags.push(...((result.data ?? []) as Tag[]));
    }

    const name =
        `${contact.first_name} ${contact.last_name}`.trim()
        || contact.company
        || "Unnamed contact";

    return (
        <div className="space-y-6">
            <header className="rounded-xl bg-[#253471] p-6 text-white">
                <Link
                    href="/agent-portal/crm/contacts"
                    className="text-sm text-[#d0ae8c]"
                >
                    Back to my contacts
                </Link>

                <h1 className="mt-3 text-2xl font-semibold">
                    {name}
                </h1>

                <p className="mt-2 text-sm capitalize text-white/75">
                    {contact.contact_type.replaceAll("_", " ")}
                    {" Â· "}
                    {contact.status}
                </p>

                {contact.client_user_id && (
                    <p className="mt-3 text-sm text-[#d0ae8c]">
                        Registered Client Portal account
                    </p>
                )}
            </header>

            <ContactCommunicationLinks
                role="agent"
                contactId={id}
            />
      <ContactAutomationLink role="agent" />

            <section className="grid gap-4 sm:grid-cols-3">
                {[
                    ["Leads", leadResponse.count ?? 0],
                    ["Opportunities", opportunityResponse.count ?? 0],
                    ["Recent activities", activities.length],
                ].map(([label, value]) => (
                    <article
                        key={String(label)}
                        className="rounded-xl border bg-white p-5"
                    >
                        <p className="text-sm text-gray-500">
                            {label}
                        </p>

                        <p className="mt-2 text-3xl font-semibold text-[#253471]">
                            {value}
                        </p>
                    </article>
                ))}
            </section>

            <div className="grid items-start gap-6 xl:grid-cols-3">
                <div className="space-y-6">
                    <section className="rounded-xl border bg-white p-5">
                        <h2 className="font-semibold text-[#253471]">
                            Contact information
                        </h2>

                        <dl className="mt-5 space-y-4">
                            {[
                                ["Email", contact.email],
                                ["Phone", contact.phone],
                                ["Company", contact.company],
                                ["Source", contact.source],
                            ].map(([label, value]) => (
                                <div key={label}>
                                    <dt className="text-xs text-gray-500">
                                        {label}
                                    </dt>

                                    <dd className="mt-1 break-words text-sm font-medium">
                                        {value || "Not provided"}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </section>

                    <section className="rounded-xl border bg-white p-5">
                        <h2 className="font-semibold text-[#253471]">
                            Contact tags
                        </h2>

                        <div className="mt-4 flex flex-wrap gap-2">
                            {tags.map(tag => (
                                <span
                                    key={tag.id}
                                    className="rounded-full bg-[#f8f6f3] px-3 py-1.5 text-xs font-medium text-[#8b7355]"
                                >
                                    {tag.name}
                                </span>
                            ))}

                            {!tags.length && (
                                <p className="text-sm text-gray-500">
                                    No tags assigned.
                                </p>
                            )}
                        </div>
                    </section>

                    <section className="rounded-xl border bg-white p-5">
                        <h2 className="font-semibold text-[#253471]">
                            CRM notes
                        </h2>

                        <p className="mt-4 whitespace-pre-wrap break-words text-sm text-gray-700">
                            {contact.notes || "No CRM notes recorded."}
                        </p>
                    </section>
                </div>

                <div className="space-y-6 xl:col-span-2">
                    <section className="rounded-xl border bg-white p-5">
                        <h2 className="font-semibold text-[#253471]">
                            Associated leads
                        </h2>

                        {contact.status === "active" && (
                            <Link
                                href={`/agent-portal/crm/leads/new?contact=${id}`}
                                className="mt-3 inline-block rounded-lg bg-[#253471] px-4 py-2 text-sm font-medium text-white"
                            >
                                + Create lead
                            </Link>
                        )}

                        <div className="mt-4 divide-y">
                            {leads.map(lead => (
                                <article key={lead.id} className="py-4">
                                    <Link
                                        href={`/agent-portal/crm/leads/${lead.id}`}
                                        className="font-medium text-[#253471] hover:underline"
                                    >
                                        {lead.title}
                                    </Link>

                                    <p className="mt-1 text-xs capitalize text-gray-500">
                                        {lead.status} Â· {lead.priority} priority
                                    </p>

                                    <p className="mt-2 text-sm text-gray-600">
                                        Follow-up: {formatDate(lead.next_follow_up_at)}
                                    </p>
                                </article>
                            ))}

                            {!leads.length && (
                                <p className="py-5 text-sm text-gray-500">
                                    No associated leads.
                                </p>
                            )}
                        </div>

                        {(leadResponse.count ?? 0) > leads.length && (
                            <p className="mt-3 text-xs text-gray-500">
                                Showing the 50 most recently updated leads.
                            </p>
                        )}
                    </section>

                    <section className="rounded-xl border bg-white p-5">
                        <h2 className="font-semibold text-[#253471]">
                            Associated opportunities
                        </h2>

                        {contact.status === "active" && (
                            <Link
                                href={`/agent-portal/crm/opportunities/new?contact=${id}`}
                                className="mt-3 inline-block rounded-lg bg-[#253471] px-4 py-2 text-sm font-medium text-white"
                            >
                                + Create opportunity
                            </Link>
                        )}

                        <div className="mt-4 divide-y">
                            {opportunities.map(opportunity => (
                                <article
                                    key={opportunity.id}
                                    className="flex flex-wrap items-center justify-between gap-3 py-4"
                                >
                                    <div>
                                        <Link
                                            href={`/agent-portal/crm/opportunities/${opportunity.id}`}
                                            className="font-medium text-[#253471] hover:underline"
                                        >
                                            {opportunity.title}
                                        </Link>

                                        <p className="mt-1 text-xs capitalize text-gray-500">
                                            {opportunity.status}
                                        </p>
                                    </div>

                                    <div>
                                        <p className="font-semibold text-[#253471]">
                                            {money(opportunity.estimated_value)}
                                        </p>

                                        <p className="mt-1 text-xs text-gray-500">
                                            Close: {
                                                opportunity.expected_close_date
                                                ?? "Not scheduled"
                                            }
                                        </p>
                                    </div>
                                </article>
                            ))}

                            {!opportunities.length && (
                                <p className="py-5 text-sm text-gray-500">
                                    No associated opportunities.
                                </p>
                            )}
                        </div>

                        {(opportunityResponse.count ?? 0) > opportunities.length && (
                            <p className="mt-3 text-xs text-gray-500">
                                Showing the 50 most recently updated opportunities.
                            </p>
                        )}
                    </section>

                    <section className="rounded-xl border bg-white p-5">
                        <h2 className="font-semibold text-[#253471]">
                            Activity timeline
                        </h2>

                        <p className="mt-1 text-xs text-gray-500">
                            Latest 100 CRM activities.
                        </p>

                        <div className="mt-5 space-y-5 border-l-2 border-[#b79678]/40 pl-5">
                            {activities.map(activity => (
                                <article key={activity.id}>
                                    <p className="text-xs capitalize text-[#8b7355]">
                                        {activity.activity_type.replaceAll("_", " ")}
                                    </p>

                                    <p className="mt-1 font-medium text-[#253471]">
                                        {activity.title}
                                    </p>

                                    {activity.description && (
                                        <p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-600">
                                            {activity.description}
                                        </p>
                                    )}

                                    <p className="mt-2 text-xs text-gray-500">
                                        {formatDate(activity.occurred_at)}
                                    </p>
                                </article>
                            ))}

                            {!activities.length && (
                                <p className="text-sm text-gray-500">
                                    No CRM activities recorded.
                                </p>
                            )}
                        </div>
                    </section>
                </div>
            </div>

            <p className="text-xs text-gray-500">
                Contact assignment, account linking and archiving
                are managed by the owner.
            </p>
        </div>
    );
}