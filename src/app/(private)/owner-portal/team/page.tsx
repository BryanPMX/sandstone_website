import Link from "next/link";
import { requireOwnerAdmin } from "@/lib/supabase/owner-admin";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getOwnerClients } from "@/lib/supabase/owner-clients";

export const dynamic = "force-dynamic";

export default async function OwnerTeamPage() {
    const { supabase } = await requireOwnerSession();
    const { admin } = await requireOwnerAdmin();

    const [accounts, clients] = await Promise.all([
        admin.from("agent_accounts")
            .select("agent_slug, user_id, active, must_change_password, removed_at, created_at")
            .order("agent_slug"),

        getOwnerClients(),
    ]);

    if (accounts.error) {
        throw new Error(accounts.error.message);
    }

    const agents = await Promise.all(
        (accounts.data ?? []).map(async account => {
            const assigned = clients.filter(
                client => client.assignment?.agent_slug === account.agent_slug
            );

            const [tasks, overdue] = await Promise.all([
                supabase.from("agent_tasks")
                    .select("id", { count: "exact", head: true })
                    .eq("agent_id", account.user_id)
                    .is("completed_at", null),

                supabase.from("agent_tasks")
                    .select("id", { count: "exact", head: true })
                    .eq("agent_id", account.user_id)
                    .is("completed_at", null)
                    .lt("due_at", new Date().toISOString()),
            ]);

            if (tasks.error) throw new Error(tasks.error.message);
            if (overdue.error) throw new Error(overdue.error.message);

            return {
                ...account,
                assigned,
                tasks: tasks.count ?? 0,
                overdue: overdue.count ?? 0,
            };
        })
    );

    const active = agents.filter(
        agent => agent.active && !agent.removed_at
    ).length;

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                        Brokerage management
                    </p>

                    <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
                        Agent oversight
                    </h1>

                    <p className="mt-2 text-sm text-gray-500">
                        Monitor employee availability, workload and productivity.
                    </p>
                </div>

                <Link
                    href="/owner-portal/agents"
                    className="rounded-lg bg-[#253471] px-5 py-3 text-sm text-white"
                >
                    Manage employee accounts
                </Link>
            </header>

            <div className="grid gap-4 sm:grid-cols-3">
                {[
                    ["Provisioned accounts", agents.length],
                    ["Active accounts", active],
                    ["Inactive or removed", agents.length - active],
                ].map(([label, count]) => (
                    <div key={label} className="rounded-xl border bg-white p-5">
                        <p className="text-sm text-gray-500">{label}</p>
                        <p className="mt-2 text-3xl font-semibold text-[#253471]">
                            {count}
                        </p>
                    </div>
                ))}
            </div>

            <div className="grid gap-5 xl:grid-cols-2">
                {agents.map(agent => {
                    const status = agent.removed_at
                        ? "Removed"
                        : !agent.active
                            ? "Suspended"
                            : agent.must_change_password
                                ? "Password setup required"
                                : "Active";

                    return (
                        <section
                            key={agent.agent_slug}
                            className="rounded-xl border bg-white p-6"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2 className="text-lg font-semibold capitalize text-[#253471]">
                                    {agent.agent_slug.replaceAll("-", " ")}
                                </h2>

                                <span className="rounded-full bg-[#f8f6f3] px-3 py-1 text-xs">
                                    {status}
                                </span>
                            </div>

                            <div className="mt-5 grid grid-cols-3 gap-3">
                                {[
                                    ["Clients", agent.assigned.length],
                                    ["Incomplete tasks", agent.tasks],
                                    ["Overdue tasks", agent.overdue],
                                ].map(([label, count]) => (
                                    <div key={label} className="rounded-lg bg-[#f8f6f3] p-3">
                                        <p className="text-xs text-gray-500">{label}</p>
                                        <p className="mt-2 text-xl font-semibold text-[#253471]">
                                            {count}
                                        </p>
                                    </div>
                                ))}
                            </div>

                            <h3 className="mt-5 text-sm font-semibold text-[#253471]">
                                Assigned clients
                            </h3>

                            <div className="mt-2 divide-y">
                                {agent.assigned.map(client => (
                                    <Link
                                        key={client.id}
                                        href={`/owner-portal/clients/${client.id}`}
                                        className="block py-3 text-sm hover:text-[#253471]"
                                    >
                                        {`${client.first_name ?? ""} ${client.last_name ?? ""}`.trim()
                                            || "Unnamed client"}
                                    </Link>
                                ))}

                                {!agent.assigned.length && (
                                    <p className="py-3 text-sm text-gray-500">
                                        No assigned clients.
                                    </p>
                                )}
                            </div>
                        </section>
                    );
                })}
            </div>

            {!agents.length && (
                <p className="rounded-xl border bg-white p-8 text-center text-gray-500">
                    No employee accounts have been provisioned.
                </p>
            )}
        </div>
    );
}