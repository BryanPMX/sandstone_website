import { DoNotCallWarning } from "@/components/DoNotCallWarning";
import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import {
    buttonClass,
    fieldClass,
    panelClass,
    contactTypes,
    ResultMessage,
} from "./components";

export const dynamic = "force-dynamic";

const base = "/owner-portal/crm/contacts";
const pageSize = 50;

export default async function ContactsPage({
    searchParams,
}: {
    searchParams: Promise<{
        q?: string;
        type?: string;
        status?: string;
        assignment?: string;
        sort?: string;
        agent?: string;
        page?: string;
        result?: string;
    }>;
}) {
    const filters = await searchParams;
    const { supabase } = await requireOwnerSession();

    const q = (typeof filters.q === "string" ? filters.q : "")
        .slice(0, 100)
        .replace(/[,%_*()"\\]/g, " ")
        .trim();

    const type = contactTypes.includes(filters.type ?? "")
        ? filters.type!
        : "";

    const status = ["active", "inactive", "archived", "all"]
        .includes(filters.status ?? "")
        ? filters.status!
        : "active";

    const assignment = ["assigned", "unassigned"]
        .includes(filters.assignment ?? "")
        ? filters.assignment!
        : "";

    const page = Math.min(
        100000,
        Math.max(1, Math.floor(Number(filters.page) || 1))
    );

    const sort = ["newest", "oldest", "name", "name-desc"]
        .includes(filters.sort ?? "")
        ? filters.sort!
        : "newest";

    const agent =
        typeof filters.agent === "string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(filters.agent)
            ? filters.agent
            : "";

    let query = supabase
        .from("crm_contacts")
        .select(
            "id, first_name, last_name, email, phone, company, contact_type, status, assigned_agent_id, client_user_id, created_at",
            { count: "exact" }
        );

    if (status !== "all") {
        query = query.eq("status", status);
    }

    if (type) {
        query = query.eq("contact_type", type);
    }

    if (assignment === "assigned") {
        query = query.not("assigned_agent_id", "is", null);
    }

    if (assignment === "unassigned") {
        query = query.is("assigned_agent_id", null);
    }

    if (agent) {
        query = query.eq("assigned_agent_id", agent);
    }

    if (sort === "name" || sort === "name-desc") {
        const ascending = sort === "name";

        query = query
            .order("last_name", { ascending })
            .order("first_name", { ascending })
            .order("id");
    } else {
        query = query
            .order("created_at", { ascending: sort === "oldest" })
            .order("id", { ascending: sort === "oldest" });
    }

    if (q) {
        const pattern = `%${q}%`;

        query = query.or(
            [
                `first_name.ilike.${pattern}`,
                `last_name.ilike.${pattern}`,
                `email.ilike.${pattern}`,
                `phone.ilike.${pattern}`,
                `company.ilike.${pattern}`,
            ].join(",")
        );
    }

    const [contacts, total, active, unassigned, agents] =
        await Promise.all([
            query
                .range(
                    (page - 1) * pageSize,
                    page * pageSize - 1
                ),
            supabase.from("crm_contacts")
                .select("id", { count: "exact", head: true }),
            supabase.from("crm_contacts")
                .select("id", { count: "exact", head: true })
                .eq("status", "active"),
            supabase.from("crm_contacts")
                .select("id", { count: "exact", head: true })
                .eq("status", "active")
                .is("assigned_agent_id", null),
            supabase.from("agent_accounts")
                .select("user_id, agent_slug"),
        ]);

    if ([contacts, total, active, unassigned, agents]
        .some(result => result.error)) {
        throw new Error("Unable to load CRM contacts.");
    }

    const agentNames = new Map(
        (agents.data ?? []).map(agent => [
            agent.user_id,
            agent.agent_slug.replaceAll("-", " "),
        ])
    );

    const totalPages = Math.max(
        1,
        Math.ceil((contacts.count ?? 0) / pageSize)
    );

    function pageUrl(next: number) {
        const params = new URLSearchParams({
            q,
            type,
            status,
            assignment,
            sort,
            agent,
            page: String(next),
        });

        return `${base}?${params.toString()}`;
    }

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
                        Contacts
                    </h1>
                </div>

                <Link href={`${base}/new`} className={buttonClass}>
                    + Add contact
                </Link>
            </header>

            <ResultMessage result={filters.result} />

            <div className="grid gap-4 sm:grid-cols-3">
                {[
                    ["Total contacts", total.count],
                    ["Active contacts", active.count],
                    ["Active unassigned", unassigned.count],
                ].map(([label, count]) => (
                    <div key={label} className={panelClass}>
                        <p className="text-sm text-gray-500">{label}</p>
                        <p className="mt-2 text-3xl font-semibold text-[#253471]">
                            {count ?? 0}
                        </p>
                    </div>
                ))}
            </div>

            <form method="get" className={`${panelClass} space-y-4`}>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                    <input
                        name="q"
                        defaultValue={q}
                        placeholder="Search contacts..."
                        aria-label="Search contacts"
                        className={fieldClass}
                    />

                    <select name="type" defaultValue={type} aria-label="Contact type" className={fieldClass}>
                        <option value="">All contact types</option>
                        {contactTypes.map(item => (
                            <option key={item} value={item}>
                                {item.replaceAll("_", " ")}
                            </option>
                        ))}
                    </select>

                    <select name="status" defaultValue={status} aria-label="Contact status" className={fieldClass}>
                        {["active", "inactive", "archived", "all"].map(item => (
                            <option key={item} value={item}>{item}</option>
                        ))}
                    </select>

                    <select name="assignment" defaultValue={assignment} aria-label="Agent assignment" className={fieldClass}>
                        <option value="">All assignments</option>
                        <option value="assigned">Assigned</option>
                        <option value="unassigned">Unassigned</option>
                    </select>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                    <select
                        name="sort"
                        defaultValue={sort}
                        aria-label="Sort contacts"
                        className={fieldClass}
                    >
                        <option value="newest">Newest first</option>
                        <option value="oldest">Oldest first</option>
                        <option value="name">Name A-Z</option>
                        <option value="name-desc">Name Z-A</option>
                    </select>

                    <select
                        name="agent"
                        defaultValue={agent}
                        aria-label="Assigned employee"
                        className={fieldClass}
                    >
                        <option value="">All employees</option>

                        {Array.from(agentNames.entries())
                            .sort((a, b) => a[1].localeCompare(b[1]))
                            .map(([id, name]) => (
                                <option key={id} value={id}>
                                    {name}
                                </option>
                            ))}
                    </select>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                    <button className={buttonClass}>Apply filters</button>
                    <Link href={base} className="text-sm text-gray-500">
                        Clear filters
                    </Link>
                </div>
            </form>

            <div className="overflow-x-auto rounded-xl border bg-white">
                <table className="w-full text-left text-sm">
                    <thead className="border-b bg-[#f8f6f3] text-[#253471]">
                        <tr>
                            {["Contact", "Type", "Agent", "Status", "Account", ""].map((label, index) => (
                                <th key={index} className="whitespace-nowrap p-4 font-medium">
                                    {label}
                                </th>
                            ))}
                        </tr>
                    </thead>

                    <tbody className="divide-y">
                        {(contacts.data ?? []).map(contact => (
                            <tr key={contact.id}>
                                <td className="p-4">
                                    <p className="font-medium text-[#253471]">
                                        {`${contact.first_name} ${contact.last_name}`.trim()
                                            || contact.company
                                            || contact.email
                                            || contact.phone
                                            || "Unnamed contact"}
                                    </p>

                                    <p className="mt-1 text-xs text-gray-500">
                                        {contact.email ?? contact.phone ?? "No contact details"}
                                    </p>
                                </td>

                                <td className="p-4 capitalize">
                                    {contact.contact_type.replaceAll("_", " ")}
                                </td>

                                <td className="p-4 capitalize">
                                    {contact.assigned_agent_id
                                        ? agentNames.get(contact.assigned_agent_id) ?? "Assigned employee"
                                        : "Unassigned"}
                                </td>

                                <td className="p-4 capitalize">{contact.status}</td>

                                <td className="p-4">
                                    {contact.client_user_id ? "Registered" : "CRM only"}
                                </td>

                                <td className="p-4">
                                    <Link
                                        href={`${base}/${contact.id}`}
                                        className="font-medium text-[#253471] hover:underline"
                                    >
                                        View
                                    </Link>
                                <DoNotCallWarning contactId={contact.id} compact />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>

                {!contacts.data?.length && (
                    <div className="p-12 text-center">
                        <h2 className="font-semibold text-[#253471]">
                            No matching contacts
                        </h2>

                        <p className="mt-2 text-sm text-gray-500">
                            Create a contact or adjust your filters.
                        </p>
                    </div>
                )}
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-4 text-sm">
                <p className="text-gray-500">
                    {contacts.count ?? 0} matching contacts.
                    Page {page} of {totalPages}.
                </p>

                <div className="flex gap-3">
                    {page > 1 && (
                        <Link href={pageUrl(page - 1)} className="rounded-lg border px-4 py-2">
                            Previous
                        </Link>
                    )}

                    {page < totalPages && page < 100000 && (
                        <Link href={pageUrl(page + 1)} className="rounded-lg border px-4 py-2">
                            Next
                        </Link>
                    )}
                </div>
            </footer>
        </div>
    );
}