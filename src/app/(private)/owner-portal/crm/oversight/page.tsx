import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getAgentBySlug } from "@/data/agents";

export const dynamic = "force-dynamic";

const panel = "rounded-xl border bg-white p-5";

function money(value: unknown) {
    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
    }).format(Number(value ?? 0));
}

function formatDate(value: string) {
    return new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Denver",
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(value));
}

type AgentAccount = {
    user_id: string;
    agent_slug: string;
    active: boolean;
    must_change_password: boolean;
    removed_at: string | null;
};

type AgentMetrics = {
    id: string;
    name: string;
    contacts: number;
    leads: number;
    opportunities: number;
    overdue: number;
    activities: number;
};

type Activity = {
    id: string;
    contact_id: string;
    title: string;
    activity_type: string;
    occurred_at: string;
};

export default async function OwnerCrmOversightPage() {
    const { supabase } = await requireOwnerSession();

    const now = new Date().toISOString();

    const sevenDaysAgo = new Date(
        Date.now() - 7 * 86400000
    ).toISOString();

    async function countContacts(
        assignedAgent?: string,
        unassigned = false
    ) {
        let query = supabase
            .from("crm_contacts")
            .select("id", { count: "exact", head: true })
            .eq("status", "active");

        if (assignedAgent) {
            query = query.eq("assigned_agent_id", assignedAgent);
        }

        if (unassigned) {
            query = query.is("assigned_agent_id", null);
        }

        const response = await query;

        if (response.error) {
            throw new Error("Unable to count CRM contacts.");
        }

        return response.count ?? 0;
    }

    async function countLeads(
        assignedAgent?: string,
        overdue = false
    ) {
        let query = supabase
            .from("crm_leads")
            .select(
                "id, crm_contacts!inner(id)",
                { count: "exact", head: true }
            ).is("deleted_at", null)
            .in("status", ["new", "contacted", "qualified"])
            .eq("crm_contacts.status", "active");

        if (assignedAgent) {
            query = query.eq(
                "crm_contacts.assigned_agent_id",
                assignedAgent
            );
        }

        if (overdue) {
            query = query.lt("next_follow_up_at", now);
        }

        const response = await query;

        if (response.error) {
            throw new Error("Unable to count CRM leads.");
        }

        return response.count ?? 0;
    }

    async function countOpportunities(assignedAgent?: string) {
        let query = supabase
            .from("crm_opportunities")
            .select(
                "id, crm_contacts!inner(id)",
                { count: "exact", head: true }
            )
            .eq("status", "open");

        if (assignedAgent) {
            query = query.eq(
                "crm_contacts.assigned_agent_id",
                assignedAgent
            );
        }

        const response = await query;

        if (response.error) {
            throw new Error("Unable to count CRM opportunities.");
        }

        return response.count ?? 0;
    }

    async function countActivities(agentId: string) {
        const response = await supabase
            .from("crm_activities")
            .select("id", { count: "exact", head: true })
            .eq("performed_by", agentId)
            .gte("occurred_at", sevenDaysAgo);

        if (response.error) {
            throw new Error("Unable to count agent activities.");
        }

        return response.count ?? 0;
    }

    const [
        contacts,
        unassigned,
        leads,
        overdue,
        opportunities,
        accountsResponse,
        financialResponse,
        activityResponse,
    ] = await Promise.all([
        countContacts(),
        countContacts(undefined, true),
        countLeads(),
        countLeads(undefined, true),
        countOpportunities(),

        supabase
            .from("agent_accounts")
            .select(
                "user_id, agent_slug, active, must_change_password, removed_at"
            )
            .is("removed_at", null)
            .order("agent_slug")
            .limit(500),

        supabase.rpc("crm_financial_summary"),

        supabase
            .from("crm_activities")
            .select(
                "id, contact_id, title, activity_type, occurred_at"
            )
            .order("occurred_at", { ascending: false })
            .order("id")
            .limit(20),
    ]);

    if (
        accountsResponse.error
        || financialResponse.error
        || activityResponse.error
    ) {
        throw new Error("Unable to load CRM oversight.");
    }

    const accounts =
        (accountsResponse.data ?? []) as AgentAccount[];

    const activeAgents = accounts.filter(
        item => item.active
            && !item.must_change_password
            && !item.removed_at
    );

    const agentMetrics: AgentMetrics[] = [];

    for (let offset = 0; offset < activeAgents.length; offset += 5) {
        const batch = activeAgents.slice(offset, offset + 5);

        const metrics = await Promise.all(
            batch.map(async account => {
                const [
                    contacts,
                    leads,
                    opportunities,
                    overdue,
                    activities,
                ] = await Promise.all([
                    countContacts(account.user_id),
                    countLeads(account.user_id),
                    countOpportunities(account.user_id),
                    countLeads(account.user_id, true),
                    countActivities(account.user_id),
                ]);

                return {
                    id: account.user_id,
                    name:
                        getAgentBySlug(account.agent_slug)?.name
                        ?? account.agent_slug,
                    contacts,
                    leads,
                    opportunities,
                    overdue,
                    activities,
                };
            })
        );

        agentMetrics.push(...metrics);
    }

    const financial =
        (financialResponse.data ?? {}) as Record<string, unknown>;

    const activities =
        (activityResponse.data ?? []) as Activity[];

    return (
        <div className="space-y-6">
            <header className="rounded-xl bg-[#253471] p-6 text-white">
                <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
                    Owner administration
                </p>

                <h1 className="mt-3 text-2xl font-semibold">
                    CRM command center
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    Company-wide contacts, leads, transactions and team activity.
                </p>
            </header>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {[
                    ["Active contacts", contacts, "/contacts"],
                    ["Unassigned active contacts", unassigned, "/contacts"],
                    ["Active leads", leads, "/leads"],
                    ["Overdue follow-ups", overdue, "/follow-ups?period=overdue"],
                    ["Open opportunities", opportunities, "/board"],
                    ["Active agent accounts", activeAgents.length, "/oversight"],
                ].map(([label, value, href]) => (
                    <Link
                        key={String(label)}
                        href={`/owner-portal/crm${href}`}
                        className={`${panel} hover:bg-[#f8f6f3]`}
                    >
                        <p className="text-sm text-gray-500">{label}</p>

                        <p className="mt-2 text-3xl font-semibold text-[#253471]">
                            {value}
                        </p>
                    </Link>
                ))}
            </section>

            <section className="space-y-3">
                <h2 className="font-semibold text-[#253471]">
                    Transaction financial overview
                </h2>

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                        ["Active contract value", financial.active_contract_value],
                        ["Estimated commission", financial.estimated_commission],
                        ["Closed sales volume", financial.closed_sales_volume],
                        ["Gross commission on closed sales", financial.realized_commission],
                    ].map(([label, value]) => (
                        <article key={String(label)} className={panel}>
                            <p className="text-sm text-gray-500">
                                {String(label)}
                            </p>

                            <p className="mt-2 text-xl font-semibold text-[#253471]">
                                {money(value)}
                            </p>
                        </article>
                    ))}
                </div>

                <p className="text-xs text-gray-500">
                    Gross commission is not verified cash received or net profit.
                </p>

                <Link
                    href="/owner-portal/crm/transactions"
                    className="text-sm font-medium text-[#253471] hover:underline"
                >
                    Open transaction management
                </Link>
            </section>

            <section className="overflow-hidden rounded-xl border bg-white">
                <header className="border-b p-5">
                    <h2 className="font-semibold text-[#253471]">
                        Agent workload and activity
                    </h2>

                    <p className="mt-1 text-sm text-gray-500">
                        Active agent accounts and current assigned CRM workload.
                    </p>
                </header>

                <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-sm">
                        <thead className="bg-[#f8f6f3] text-gray-600">
                            <tr>
                                {[
                                    "Agent",
                                    "Contacts",
                                    "Active leads",
                                    "Open deals",
                                    "Overdue",
                                    "Activity (7d)",
                                ].map(label => (
                                    <th key={label} className="px-5 py-3 font-medium">
                                        {label}
                                    </th>
                                ))}
                            </tr>
                        </thead>

                        <tbody className="divide-y">
                            {agentMetrics.map(item => (
                                <tr key={item.id}>
                                    <td className="px-5 py-4 font-medium text-[#253471]">
                                        {item.name}
                                    </td>
                                    <td className="px-5 py-4">{item.contacts}</td>
                                    <td className="px-5 py-4">{item.leads}</td>
                                    <td className="px-5 py-4">{item.opportunities}</td>
                                    <td className={`px-5 py-4 ${
                                        item.overdue > 0
                                            ? "font-semibold text-red-700"
                                            : ""
                                    }`}>
                                        {item.overdue}
                                    </td>
                                    <td className="px-5 py-4">{item.activities}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {!agentMetrics.length && (
                    <p className="p-8 text-center text-sm text-gray-500">
                        No active agent accounts are available.
                    </p>
                )}

                <p className="border-t p-4 text-xs text-gray-500">
                    Activity counts include recorded CRM changes and interactions,
                    not verified communication delivery or sales performance.
                    Agent reporting is limited to 500 accounts.
                </p>
            </section>

            <section className="overflow-hidden rounded-xl border bg-white">
                <header className="border-b p-5">
                    <h2 className="font-semibold text-[#253471]">
                        Recent company CRM activity
                    </h2>
                </header>

                <div className="divide-y">
                    {activities.map(item => (
                        <article key={item.id} className="p-5">
                            <div className="flex flex-wrap justify-between gap-2">
                                <p className="font-medium text-[#253471]">
                                    {item.title}
                                </p>

                                <span className="text-xs text-gray-500">
                                    {formatDate(item.occurred_at)}
                                </span>
                            </div>

                            <p className="mt-1 text-xs capitalize text-gray-500">
                                {item.activity_type.replaceAll("_", " ")}
                            </p>

                            <Link
                                href={`/owner-portal/crm/contacts/${item.contact_id}`}
                                className="mt-3 inline-block text-sm font-medium text-[#253471] hover:underline"
                            >
                                View contact
                            </Link>
                        </article>
                    ))}

                    {!activities.length && (
                        <p className="p-8 text-center text-sm text-gray-500">
                            No CRM activity has been recorded.
                        </p>
                    )}
                </div>
            </section>
        </div>
    );
}