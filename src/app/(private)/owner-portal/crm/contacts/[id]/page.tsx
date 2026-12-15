import { DoNotCallWarning } from "@/components/DoNotCallWarning";
import { ContactAutomationLink } from "@/components/automation/ContactAutomationLink";
import Link from "next/link";
import { ContactCommunicationLinks } from "@/components/communications/ContactCommunicationLinks";
import { notFound } from "next/navigation";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { requireOwnerAdmin } from "@/lib/supabase/owner-admin";
import { manageContact } from "../actions";
import {
    ContactForm,
    ContactOperationFields,
    ResultMessage,
    buttonClass,
    fieldClass,
    panelClass,
} from "../components";

export const dynamic = "force-dynamic";

export default async function ContactProfilePage({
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
        .from("crm_contacts")
        .select("*")
        .eq("id", id)
        .maybeSingle();

    if (record.error) {
        throw new Error("Unable to load contact.");
    }

    if (!record.data) notFound();

    const contact = record.data;
    const { admin } = await requireOwnerAdmin();

    const [
        agents,
        agentRoles,
        activities,
        tags,
        assignedTags,
        clientRoles,
        profiles,
        linkedContacts,
        leads,
        opportunities,
    ] = await Promise.all([
        admin.from("agent_accounts")
            .select("user_id, agent_slug")
            .eq("active", true)
            .eq("must_change_password", false)
            .is("removed_at", null),
        supabase.from("user_roles")
            .select("user_id")
            .eq("role", "agent"),
        supabase.from("crm_activities")
            .select("id, activity_type, title, description, occurred_at")
            .eq("contact_id", id)
            .order("occurred_at", { ascending: false })
            .limit(100),
        supabase.from("crm_tags")
            .select("id, name, color")
            .order("name"),
        supabase.from("crm_contact_tags")
            .select("tag_id")
            .eq("contact_id", id),
        supabase.from("user_roles")
            .select("user_id")
            .eq("role", "client"),
        supabase.from("profiles")
            .select("id, first_name, last_name")
            .order("last_name")
            .limit(1000),
        supabase.from("crm_contacts")
            .select("client_user_id")
            .not("client_user_id", "is", null),
        supabase.from("crm_leads")
            .select("id", { count: "exact", head: true }).is("deleted_at", null)
            .eq("contact_id", id),
        supabase.from("crm_opportunities")
            .select("id", { count: "exact", head: true })
            .eq("contact_id", id),
    ]);

    if ([
        agents, agentRoles, activities, tags, assignedTags,
        clientRoles, profiles, linkedContacts, leads, opportunities,
    ].some(item => item.error)) {
        throw new Error("Unable to load contact relationships.");
    }

    const eligibleAgentIds = new Set(
        (agentRoles.data ?? []).map(row => row.user_id)
    );

    const eligibleAgents = (agents.data ?? [])
        .filter(agent => eligibleAgentIds.has(agent.user_id));

    const selectedTags = new Set(
        (assignedTags.data ?? []).map(row => row.tag_id)
    );

    const clientIds = new Set(
        (clientRoles.data ?? []).map(row => row.user_id)
    );

    const linkedIds = new Set(
        (linkedContacts.data ?? []).map(row => row.client_user_id)
    );

    const availableClients = (profiles.data ?? [])
        .filter(row =>
            clientIds.has(row.id) &&
            !linkedIds.has(row.id)
        );

    const archived = contact.status === "archived";

    const fields = {
        id,
        version: contact.updated_at,
    };

    const title =
        `${contact.first_name} ${contact.last_name}`.trim()
        || contact.company
        || contact.email
        || contact.phone
        || "Unnamed contact";

    return (
        <div className="space-y-7">
            <Link
                href="/owner-portal/crm/contacts"
                className="text-sm text-[#253471]"
            >
                Back to contacts
            </Link>

            <header className="rounded-2xl bg-[#253471] p-7 text-white">
                <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
                    CRM contact profile
                </p>

                <h1 className="mt-3 text-3xl font-semibold">{title}</h1>

                <p className="mt-2 text-sm text-white/75">
                    {contact.email ?? "No email recorded"}
                    {" | "}
                    {contact.phone ?? "No phone recorded"}
                </p>

                <div className="mt-4 flex flex-wrap gap-2 text-xs capitalize">
                    {[contact.contact_type, contact.status,
                        contact.client_user_id ? "Registered client" : "CRM only"
                    ].map(label => (
                        <span key={label} className="rounded-full bg-white/15 px-3 py-1">
                            {label.replaceAll("_", " ")}
                        </span>
                    ))}
                </div>
            </header>

            <ContactCommunicationLinks
                role="owner"
                contactId={id}
            />
            <section className="rounded-xl border bg-white p-5">
                <h2 className="font-semibold text-[#253471]">
                    Custom fields
                </h2>

                <p className="mt-2 text-sm text-gray-500">
                    Review additional information for this contact.
                </p>

                <Link
                    href={`/owner-portal/crm/custom-fields?contact=${id}`}
                    className="mt-4 inline-block rounded-lg border px-4 py-3 text-sm text-[#253471]"
                >
                    Manage custom fields
                </Link>
            </section>

      <ContactAutomationLink role="owner" />

            <ResultMessage result={result} />
            <DoNotCallWarning contactId={contact.id} />

            {contact.status === "active" && (
                <div className="flex justify-end">
                    <Link
                        href={`/owner-portal/crm/opportunities/new?contact=${id}`}
                        className={buttonClass}
                    >
                        + Create opportunity for this contact
                    </Link>
                </div>
            )}

            {!archived && (
                <div className="flex justify-end">
                    <Link
                        href={`/owner-portal/crm/leads/new?contact=${id}`}
                        className={buttonClass}
                    >
                        + Create lead for this contact
                    </Link>
                </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
                <div className={panelClass}>
                    <p className="text-sm text-gray-500">Associated leads</p>
                    <p className="mt-2 text-3xl font-semibold text-[#253471]">
                        {leads.count ?? 0}
                    </p>
                </div>

                <div className={panelClass}>
                    <p className="text-sm text-gray-500">Opportunities</p>
                    <p className="mt-2 text-3xl font-semibold text-[#253471]">
                        {opportunities.count ?? 0}
                    </p>
                </div>
            </div>

            {archived && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                    This contact is archived. Restore it before making changes.
                </div>
            )}

            <div className="grid items-start gap-6 xl:grid-cols-3">
                <div className="space-y-6 xl:col-span-2">
                    <section className={panelClass}>
                        <h2 className="mb-5 text-lg font-semibold text-[#253471]">
                            Contact details
                        </h2>

                        {!archived ? (
                            <ContactForm
                                contact={contact}
                                id={id}
                                version={contact.updated_at}
                            />
                        ) : (
                            <div className="space-y-2 text-sm">
                                <p>Name: {title}</p>
                                <p>Company: {contact.company ?? "Not recorded"}</p>
                                <p>Source: {contact.source}</p>
                                <p className="whitespace-pre-wrap">
                                    {contact.notes ?? "No general notes"}
                                </p>
                            </div>
                        )}
                    </section>

                    <section className={panelClass}>
                        <h2 className="text-lg font-semibold text-[#253471]">
                            Activity timeline
                        </h2>

                        {!archived && (
                            <form action={manageContact} className="mt-5 space-y-3">
                                <ContactOperationFields
                                    operation="add_note"
                                    {...fields}
                                />

                                <textarea
                                    name="note"
                                    rows={4}
                                    required
                                    maxLength={10000}
                                    placeholder="Record a contact interaction or note..."
                                    className={fieldClass}
                                />

                                <button className={buttonClass}>Add note</button>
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
                                        {new Date(activity.occurred_at).toLocaleString("en-US", {
                                            timeZone: "America/Denver",
                                        })} MT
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
                            Agent assignment
                        </h2>

                        {!archived ? (
                            <form action={manageContact} className="mt-4 space-y-3">
                                <ContactOperationFields operation="assign" {...fields} />

                                <select
                                    name="agent_id"
                                    defaultValue={contact.assigned_agent_id ?? ""}
                                    className={fieldClass}
                                >
                                    <option value="">Unassigned</option>

                                    {contact.assigned_agent_id &&
                                        !eligibleAgents.some(agent =>
                                            agent.user_id === contact.assigned_agent_id
                                        ) && (
                                            <option
                                                value={contact.assigned_agent_id}
                                                disabled
                                            >
                                                Current agent - unavailable
                                            </option>
                                        )}

                                    {eligibleAgents.map(agent => (
                                        <option key={agent.user_id} value={agent.user_id}>
                                            {agent.agent_slug.replaceAll("-", " ")}
                                        </option>
                                    ))}
                                </select>

                                <button className={buttonClass}>
                                    Update assignment
                                </button>
                            </form>
                        ) : (
                            <p className="mt-3 text-sm text-gray-500">
                                {contact.assigned_agent_id ? "Assigned" : "Unassigned"}
                            </p>
                        )}
                    </section>

                    <section className={panelClass}>
                        <h2 className="font-semibold text-[#253471]">
                            Registered client
                        </h2>

                        {contact.client_user_id ? (
                            <Link
                                href={`/owner-portal/clients/${contact.client_user_id}`}
                                className="mt-4 inline-block text-sm font-medium text-[#253471] hover:underline"
                            >
                                Open linked client portal record
                            </Link>
                        ) : !archived ? (
                            <form action={manageContact} className="mt-4 space-y-3">
                                <ContactOperationFields operation="link_client" {...fields} />

                                <select
                                    name="client_user_id"
                                    required
                                    defaultValue=""
                                    className={fieldClass}
                                >
                                    <option value="">Select registered client</option>

                                    {availableClients.map(client => (
                                        <option key={client.id} value={client.id}>
                                            {`${client.first_name} ${client.last_name}`.trim() || client.id}
                                            {" - "}
                                            {client.id.slice(0, 8)}
                                        </option>
                                    ))}
                                </select>

                                <p className="text-xs text-gray-500">
                                    Linking adopts the existing client portal assignment.
                                </p>

                                <button className={buttonClass}>
                                    Link client
                                </button>
                            </form>
                        ) : (
                            <p className="mt-3 text-sm text-gray-500">
                                No linked client.
                            </p>
                        )}
                    </section>

                    <section className={panelClass}>
                        <h2 className="font-semibold text-[#253471]">
                            Contact tags
                        </h2>

                        <div className="mt-4 flex flex-wrap gap-2">
                            {(tags.data ?? [])
                                .filter(tag => selectedTags.has(tag.id))
                                .map(tag => (
                                    <form key={tag.id} action={manageContact}>
                                        <ContactOperationFields
                                            operation="remove_tag"
                                            {...fields}
                                        />

                                        <input type="hidden" name="tag_id" value={tag.id} />

                                        <button
                                            disabled={archived}
                                            className="rounded-full border bg-[#f8f6f3] px-3 py-1.5 text-xs text-[#253471]"
                                            aria-label={`Remove ${tag.name} tag`}
                                        >
                                            {tag.name}{!archived && " x"}
                                        </button>
                                    </form>
                                ))}
                        </div>

                        {!archived && (
                            <form action={manageContact} className="mt-4 space-y-3">
                                <ContactOperationFields operation="add_tag" {...fields} />

                                <select name="tag_id" required defaultValue="" className={fieldClass}>
                                    <option value="">Select tag</option>

                                    {(tags.data ?? [])
                                        .filter(tag => !selectedTags.has(tag.id))
                                        .map(tag => (
                                            <option key={tag.id} value={tag.id}>
                                                {tag.name}
                                            </option>
                                        ))}
                                </select>

                                <button className={buttonClass}>Add tag</button>
                            </form>
                        )}
                    </section>

                    <section className={panelClass}>
                        <h2 className="font-semibold text-[#253471]">
                            Record status
                        </h2>

                        <p className="mt-2 text-sm text-gray-500">
                            Archiving preserves the contact and its history.
                            It does not disable a linked website account.
                        </p>

                        <form action={manageContact} className="mt-4">
                            <ContactOperationFields
                                operation={archived ? "restore" : "archive"}
                                {...fields}
                            />

                            <button className="rounded-lg border px-4 py-2.5 text-sm font-medium text-[#253471]">
                                {archived ? "Restore contact" : "Archive contact"}
                            </button>
                        </form>
                    </section>
                </aside>
            </div>
        </div>
    );
}