import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getAgentBySlug } from "@/data/agents";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

type FollowUp = {
    id: string;
    title: string;
    status: string;
    priority: string;
    contact_id: string;
    next_follow_up_at: string;
};

type Contact = {
    id: string;
    first_name: string;
    last_name: string;
    company: string | null;
    assigned_agent_id: string | null;
};

function formatDate(value: string) {
    return new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Denver",
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(value));
}

export default async function OwnerFollowUpsPage({
    searchParams,
}: {
    searchParams: Promise<{
        period?: string;
        agent?: string;
        priority?: string;
        page?: string;
    }>;
}) {
    const { supabase } = await requireOwnerSession();
    const params = await searchParams;

    const period = ["overdue", "upcoming", "later"].includes(
        params.period ?? ""
    ) ? params.period! : "";

    const priority = ["low", "normal", "high", "urgent"].includes(
        params.priority ?? ""
    ) ? params.priority! : "";

    const agent = params.agent === "unassigned"
        || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.agent ?? "")
            ? params.agent!
            : "";

    const requestedPage = Number(params.page ?? "1");

    const page =
        Number.isSafeInteger(requestedPage) && requestedPage > 0
            ? Math.min(requestedPage, 10000)
            : 1;

    const now = new Date().toISOString();

    const nextSeven = new Date(
        Date.now() + 7 * 86400000
    ).toISOString();

    let query = supabase
        .from("crm_leads")
        .select(
            "id, title, status, priority, contact_id, next_follow_up_at, crm_contacts!inner(id)",
            { count: "exact" }
        ).is("deleted_at", null)
        .in("status", ["new", "contacted", "qualified"])
        .not("next_follow_up_at", "is", null)
        .eq("crm_contacts.status", "active");

    if (period === "overdue") {
        query = query.lt("next_follow_up_at", now);
    }

    if (period === "upcoming") {
        query = query
            .gte("next_follow_up_at", now)
            .lte("next_follow_up_at", nextSeven);
    }

    if (period === "later") {
        query = query.gt("next_follow_up_at", nextSeven);
    }

    if (priority) query = query.eq("priority", priority);

    if (agent === "unassigned") {
        query = query.is("crm_contacts.assigned_agent_id", null);
    } else if (agent) {
        query = query.eq("crm_contacts.assigned_agent_id", agent);
    }

    const [response, accountResponse] = await Promise.all([
        query
            .order("next_follow_up_at")
            .order("id")
            .range(
                (page - 1) * PAGE_SIZE,
                page * PAGE_SIZE - 1
            ),

        supabase
            .from("agent_accounts")
            .select("user_id, agent_slug, active")
            .is("removed_at", null)
            .order("agent_slug")
            .limit(500),
    ]);

    if (response.error || accountResponse.error) {
        throw new Error("Unable to load company follow-ups.");
    }

    const rows = (response.data ?? []) as FollowUp[];

    const accounts = (accountResponse.data ?? []) as {
        user_id: string;
        agent_slug: string;
        active: boolean;
    }[];

    const agents = new Map<string, string>();

    for (const account of accounts) {
        const name =
            getAgentBySlug(account.agent_slug)?.name
            ?? account.agent_slug;

        agents.set(
            account.user_id,
            account.active ? name : `${name} (inactive)`
        );
    }

    const contactIds = Array.from(
        new Set(rows.map(item => item.contact_id))
    );

    const contacts = new Map<string, Contact>();

    if (contactIds.length) {
        const result = await supabase
            .from("crm_contacts")
            .select(
                "id, first_name, last_name, company, assigned_agent_id"
            )
            .in("id", contactIds);

        if (result.error) {
            throw new Error("Unable to load follow-up contacts.");
        }

        for (const contact of (result.data ?? []) as Contact[]) {
            contacts.set(contact.id, contact);
        }
    }

    const pages = Math.max(
        1,
        Math.ceil((response.count ?? 0) / PAGE_SIZE)
    );

    function pageLink(number: number) {
        return `/owner-portal/crm/follow-ups?${
            new URLSearchParams({
                period,
                priority,
                agent,
                page: String(number),
            })
        }`;
    }

    return (
        <div className="space-y-6">
            <header className="rounded-xl bg-[#253471] p-6 text-white">
                <h1 className="text-2xl font-semibold">
                    Company follow-up oversight
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    Monitor scheduled outreach, overdue leads and agent assignments.
                </p>
            </header>

            <form method="get" className="flex flex-wrap items-end gap-4 rounded-xl border bg-white p-4">
                <label className="space-y-1 text-sm">
                    <span className="block">Schedule</span>

                    <select name="period" defaultValue={period} className="rounded-lg border px-3 py-2">
                        <option value="">All scheduled follow-ups</option>
                        <option value="overdue">Overdue</option>
                        <option value="upcoming">Next 7 days</option>
                        <option value="later">Later</option>
                    </select>
                </label>

                <label className="space-y-1 text-sm">
                    <span className="block">Assigned agent</span>

                    <select name="agent" defaultValue={agent} className="rounded-lg border px-3 py-2">
                        <option value="">All agents</option>
                        <option value="unassigned">Unassigned</option>

                        {accounts.map(item => (
                            <option key={item.user_id} value={item.user_id}>
                                {agents.get(item.user_id)}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="space-y-1 text-sm">
                    <span className="block">Priority</span>

                    <select name="priority" defaultValue={priority} className="rounded-lg border px-3 py-2">
                        <option value="">All priorities</option>
                        <option value="urgent">Urgent</option>
                        <option value="high">High</option>
                        <option value="normal">Normal</option>
                        <option value="low">Low</option>
                    </select>
                </label>

                <button className="rounded-lg bg-[#253471] px-4 py-2 text-sm text-white">
                    Apply filters
                </button>

                <Link href="/owner-portal/crm/follow-ups" className="pb-2 text-sm text-gray-500">
                    Reset
                </Link>
            </form>

            <section className="overflow-hidden rounded-xl border bg-white">
                <header className="border-b p-5">
                    <h2 className="font-semibold text-[#253471]">
                        Scheduled follow-ups
                    </h2>

                    <p className="mt-1 text-sm text-gray-500">
                        {response.count ?? 0} matching records
                    </p>
                </header>

                <div className="divide-y">
                    {rows.map(item => {
                        const contact = contacts.get(item.contact_id);

                        const name = contact
                            ? `${contact.first_name} ${contact.last_name}`.trim()
                                || contact.company
                                || "Unnamed contact"
                            : "Contact unavailable";

                        const assigned = contact?.assigned_agent_id
                            ? agents.get(contact.assigned_agent_id)
                                ?? "Assigned account unavailable"
                            : "Unassigned";

                        const overdue =
                            new Date(item.next_follow_up_at).getTime()
                            < Date.parse(now);

                        return (
                            <article
                                key={item.id}
                                className="flex flex-wrap items-center justify-between gap-4 p-5"
                            >
                                <div className="min-w-0 flex-1">
                                    <Link
                                        href={`/owner-portal/crm/leads/${item.id}`}
                                        className="font-semibold text-[#253471] hover:underline"
                                    >
                                        {item.title}
                                    </Link>

                                    <Link
                                        href={`/owner-portal/crm/contacts/${item.contact_id}`}
                                        className="mt-1 block text-sm text-gray-500 hover:underline"
                                    >
                                        {name}
                                    </Link>

                                    <p className="mt-2 text-xs capitalize text-gray-500">
                                        {item.priority} priority - {item.status}
                                    </p>
                                </div>

                                <div className="text-sm">
                                    <p className="font-medium">{assigned}</p>

                                    <p className={`mt-1 ${
                                        overdue ? "text-red-700" : "text-gray-500"
                                    }`}>
                                        {formatDate(item.next_follow_up_at)}
                                    </p>
                                </div>

                                <Link
                                    href={`/owner-portal/crm/leads/${item.id}`}
                                    className="rounded-lg border px-4 py-2 text-sm font-medium text-[#253471]"
                                >
                                    Manage lead
                                </Link>
                            </article>
                        );
                    })}

                    {!rows.length && (
                        <p className="p-10 text-center text-sm text-gray-500">
                            No follow-ups match your filters.
                        </p>
                    )}
                </div>

                <footer className="flex items-center justify-between border-t p-4 text-sm">
                    {page > 1 ? (
                        <Link href={pageLink(page - 1)}>Previous</Link>
                    ) : <span />}

                    <span className="text-gray-500">
                        Page {page} of {pages}
                    </span>

                    {page < pages ? (
                        <Link href={pageLink(page + 1)}>Next</Link>
                    ) : <span />}
                </footer>
            </section>

            <p className="text-xs text-gray-500">
                Dates are displayed in Mountain Time.
                The upcoming filter covers the next 168 hours.
            </p>
        </div>
    );
}