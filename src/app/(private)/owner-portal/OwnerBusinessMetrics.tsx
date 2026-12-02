import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getOwnerClients } from "@/lib/supabase/owner-clients";

export default async function OwnerBusinessMetrics() {
    const { supabase } = await requireOwnerSession();

    const [
        clients,
        showings,
        appointments,
        documents,
        saved,
        tasks,
        overdue,
        audit,
    ] = await Promise.all([
        getOwnerClients(),

        supabase.from("showing_requests")
            .select("id", { count: "exact", head: true })
            .eq("status", "pending"),

        supabase.from("showing_requests")
            .select("id", { count: "exact", head: true })
            .eq("status", "confirmed")
            .gte("confirmed_at", new Date().toISOString()),

        supabase.from("client_documents")
            .select("id", { count: "exact", head: true }),

        supabase.from("saved_properties")
            .select("listing_id", { count: "exact", head: true }),

        supabase.from("agent_tasks")
            .select("id", { count: "exact", head: true })
            .is("completed_at", null),

        supabase.from("agent_tasks")
            .select("id", { count: "exact", head: true })
            .is("completed_at", null)
            .lt("due_at", new Date().toISOString()),

        supabase.from("owner_audit_log")
            .select("id, action, created_at")
            .order("created_at", { ascending: false })
            .limit(8),
    ]);

    for (const result of [
        showings, appointments, documents,
        saved, tasks, overdue, audit,
    ]) {
        if (result.error) {
            throw new Error(result.error.message);
        }
    }

    const assigned = clients.filter(c => c.assignment).length;

    const buyers = clients.filter(c =>
        String(c.interest ?? "").toLowerCase().includes("buy")
    ).length;

    const sellers = clients.filter(c =>
        String(c.interest ?? "").toLowerCase().includes("sell")
    ).length;

    const metrics = [
        { label: "Registered clients", value: clients.length },
        { label: "Assigned clients", value: assigned },
        { label: "Unassigned clients", value: clients.length - assigned },
        { label: "Buyer interest", value: buyers },
        { label: "Seller interest", value: sellers },
        { label: "Pending showings", value: showings.count },
        { label: "Upcoming confirmed showings", value: appointments.count },
        { label: "Client documents", value: documents.count },
        { label: "Saved properties", value: saved.count },
        { label: "Incomplete tasks", value: tasks.count },
        { label: "Overdue incomplete tasks", value: overdue.count },
    ];

    const workload = new Map<string, number>();

    for (const client of clients) {
        const agent = client.assignment?.agent_slug;

        if (agent) {
            workload.set(agent, (workload.get(agent) ?? 0) + 1);
        }
    }

    const agentWorkload = Array.from(workload.entries())
        .sort((a, b) => b[1] - a[1]);

    return (
        <section className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                        Business intelligence
                    </p>
                    <h2 className="mt-2 text-2xl font-semibold text-[#253471]">
                        Business overview
                    </h2>
                </div>

                <Link
                    href="/owner-portal/clients"
                    className="rounded-lg bg-[#253471] px-5 py-3 text-sm text-white"
                >
                    Manage clients
                </Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {metrics.map(metric => (
                    <div
                        key={metric.label}
                        className="rounded-xl border border-gray-200 bg-white p-5"
                    >
                        <p className="text-sm text-gray-500">
                            {metric.label}
                        </p>

                        <p className="mt-3 text-3xl font-semibold text-[#253471]">
                            {typeof metric.value === "number"
                                ? metric.value.toLocaleString("en-US")
                                : "Unavailable"}
                        </p>
                    </div>
                ))}
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
                <section className="rounded-xl border bg-white p-6">
                    <h3 className="font-semibold text-[#253471]">
                        Client assignment workload
                    </h3>

                    <div className="mt-4 space-y-4">
                        {agentWorkload.map(([agent, count]) => (
                            <div key={agent}>
                                <div className="mb-2 flex justify-between text-sm">
                                    <span>{agent}</span>
                                    <span>{count} clients</span>
                                </div>

                                <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                                    <div
                                        className="h-full rounded-full bg-[#b79678]"
                                        style={{
                                            width: `${assigned ? count / assigned * 100 : 0}%`,
                                        }}
                                    />
                                </div>
                            </div>
                        ))}

                        {!agentWorkload.length && (
                            <p className="text-sm text-gray-500">
                                No client assignments yet.
                            </p>
                        )}
                    </div>
                </section>

                <section className="rounded-xl border bg-white p-6">
                    <div className="flex items-center justify-between">
                        <h3 className="font-semibold text-[#253471]">
                            Recent administrative activity
                        </h3>

                        <Link
                            href="/owner-portal/audit"
                            className="text-sm text-[#253471] hover:underline"
                        >
                            View all
                        </Link>
                    </div>

                    <div className="mt-4 divide-y">
                        {(audit.data ?? []).map(event => (
                            <div key={event.id} className="py-3">
                                <p className="text-sm font-medium capitalize">
                                    {event.action.replaceAll("_", " ")}
                                </p>

                                <p className="mt-1 text-xs text-gray-500">
                                    {new Date(event.created_at).toLocaleString(
                                        "en-US",
                                        { timeZone: "America/Denver" }
                                    )}
                                </p>
                            </div>
                        ))}

                        {!audit.data?.length && (
                            <p className="text-sm text-gray-500">
                                No administrative activity yet.
                            </p>
                        )}
                    </div>
                </section>
            </div>
        </section>
    );
}