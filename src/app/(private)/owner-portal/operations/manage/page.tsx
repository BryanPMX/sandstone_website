import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getOwnerClients } from "@/lib/supabase/owner-clients";
import { manageOwnerOperation } from "./actions";

export const dynamic = "force-dynamic";

const button =
    "rounded-lg bg-[#253471] px-4 py-2 text-sm text-white";

const input =
    "rounded-lg border bg-white px-3 py-2 text-sm";

const panel =
    "rounded-xl border bg-white p-5";

function OperationFields({
    entity,
    id,
    version,
}: {
    entity: string;
    id: string;
    version?: string | null;
}) {
    return (
        <>
            <input type="hidden" name="entity" value={entity} />
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="version" value={version ?? ""} />
        </>
    );
}

function formatDate(value: string | null) {
    if (!value) return "Not scheduled";

    return new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "America/Denver",
    }).format(new Date(value));
}

export default async function OwnerManageOperationsPage({
    searchParams,
}: {
    searchParams: Promise<{ result?: string }>;
}) {
    const { supabase } = await requireOwnerSession();
    const { result } = await searchParams;

    const [clients, showings, journeys, tasks, documents] =
        await Promise.all([
            getOwnerClients(),

            supabase.from("showing_requests")
                .select("id, user_id, listing_id, status, confirmed_at, updated_at")
                .in("status", ["pending", "confirmed"])
                .order("updated_at", { ascending: false })
                .limit(200),

            supabase.from("client_journeys")
                .select("user_id, journey_type, completed_milestones, updated_at")
                .order("updated_at", { ascending: false })
                .limit(200),

            supabase.from("agent_tasks")
                .select("id, client_id, title, status, priority, updated_at")
                .order("updated_at", { ascending: false })
                .limit(200),

            supabase.from("client_documents")
                .select("id, user_id, title, status, updated_at")
                .order("updated_at", { ascending: false })
                .limit(200),
        ]);

    for (const response of [showings, journeys, tasks, documents]) {
        if (response.error) {
            throw new Error(response.error.message);
        }
    }

    const names = new Map(
        clients.map(client => [
            client.id,
            `${client.first_name ?? ""} ${client.last_name ?? ""}`.trim()
                || "Unnamed client",
        ])
    );

    const journeyClients = new Set(
        (journeys.data ?? []).map(row => row.user_id)
    );

    const availableClients = clients.filter(
        client => !journeyClients.has(client.id)
    );

    const messages: Record<string, string> = {
        saved: "Operation saved successfully.",
        conflict: "This record changed. Review the latest information and retry.",
        invalid: "Invalid operation or appointment information.",
        error: "The operation could not be completed. No successful change was confirmed.",
    };

    return (
        <div className="space-y-8">
            <Link
                href="/owner-portal/operations"
                className="text-sm text-[#253471] hover:underline"
            >
                Back to operations center
            </Link>

            <header>
                <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                    Owner administration
                </p>

                <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
                    Manage operations
                </h1>

                <p className="mt-2 text-sm text-gray-500">
                    Manage brokerage records. Administrative changes are audited.
                </p>
            </header>

            {result && messages[result] && (
                <div
                    role="status"
                    className={`rounded-lg border p-4 text-sm ${
                        result === "saved"
                            ? "border-green-200 bg-green-50 text-green-800"
                            : "border-red-200 bg-red-50 text-red-800"
                    }`}
                >
                    {messages[result]}
                </div>
            )}

            <nav className="flex flex-wrap gap-3">
                {["showings", "journeys", "tasks", "documents"].map(section => (
                    <a
                        key={section}
                        href={`#${section}`}
                        className="rounded-lg border bg-white px-4 py-2 text-sm capitalize text-[#253471]"
                    >
                        {section}
                    </a>
                ))}
            </nav>

            <section id="showings" className="space-y-4">
                <h2 className="text-xl font-semibold text-[#253471]">
                    Showing appointments
                </h2>

                {(showings.data ?? []).map(row => (
                    <article key={row.id} className={panel}>
                        <h3 className="font-semibold text-[#253471]">
                            {row.listing_id}
                        </h3>

                        <p className="mt-1 text-sm text-gray-500">
                            {names.get(row.user_id) ?? "Client"} - {row.status}
                        </p>

                        <p className="mt-1 text-sm text-gray-500">
                            Appointment: {formatDate(row.confirmed_at)} MT
                        </p>

                        <form
                            action={manageOwnerOperation}
                            className="mt-4 flex flex-wrap items-end gap-3"
                        >
                            <OperationFields
                                entity="showing"
                                id={row.id}
                                version={row.updated_at}
                            />

                            <label className="space-y-1 text-sm">
                                <span className="block">Appointment date and time</span>
                                <input
                                    type="datetime-local"
                                    name="appointment"
                                    required
                                    className={input}
                                />
                            </label>

                            <label className="space-y-1 text-sm">
                                <span className="block">Time zone</span>
                                <select name="offset" className={input}>
                                    <option value="-07:00">MST (UTC-7)</option>
                                    <option value="-06:00">MDT (UTC-6)</option>
                                </select>
                            </label>

                            <button
                                name="operation"
                                value={row.status === "pending" ? "confirm" : "reschedule"}
                                className={button}
                            >
                                {row.status === "pending" ? "Confirm" : "Reschedule"}
                            </button>
                        </form>

                        <form
                            action={manageOwnerOperation}
                            className="mt-3 flex flex-wrap gap-2"
                        >
                            <OperationFields
                                entity="showing"
                                id={row.id}
                                version={row.updated_at}
                            />

                            <button
                                name="operation"
                                value={row.status === "pending" ? "decline" : "cancel"}
                                className="rounded-lg border border-red-200 px-4 py-2 text-sm text-red-700"
                            >
                                {row.status === "pending" ? "Decline" : "Cancel"}
                            </button>

                            {row.status === "confirmed" &&
                                row.confirmed_at &&
                                Date.parse(row.confirmed_at) <= Date.now() && (
                                    <button
                                        name="operation"
                                        value="complete"
                                        className={button}
                                    >
                                        Mark completed
                                    </button>
                                )}
                        </form>
                    </article>
                ))}

                {!showings.data?.length && (
                    <p className={panel}>No open showing requests.</p>
                )}
            </section>

            <section id="journeys" className="space-y-4">
                <h2 className="text-xl font-semibold text-[#253471]">
                    Client journeys
                </h2>

                <form
                    action={manageOwnerOperation}
                    className={`${panel} flex flex-wrap items-end gap-3`}
                >
                    <input type="hidden" name="entity" value="journey" />
                    <input type="hidden" name="operation" value="start" />

                    <label className="space-y-1 text-sm">
                        <span className="block">Client</span>

                        <select name="id" required className={input}>
                            <option value="">Select client</option>

                            {availableClients.map(client => (
                                <option key={client.id} value={client.id}>
                                    {names.get(client.id)}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className="space-y-1 text-sm">
                        <span className="block">Journey type</span>

                        <select name="value" className={input}>
                            <option value="buying">Buying</option>
                            <option value="selling">Selling</option>
                        </select>
                    </label>

                    <button className={button}>Start journey</button>
                </form>

                {(journeys.data ?? []).map(row => (
                    <article key={row.user_id} className={panel}>
                        <h3 className="font-semibold text-[#253471]">
                            {names.get(row.user_id) ?? "Client"}
                        </h3>

                        <p className="mt-1 text-sm capitalize text-gray-500">
                            {row.journey_type} journey
                        </p>

                        <p className="mt-2 text-sm">
                            {row.completed_milestones} of 5 milestones completed
                        </p>

                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100">
                            <div
                                className="h-full rounded-full bg-[#b79678]"
                                style={{
                                    width: `${row.completed_milestones / 5 * 100}%`,
                                }}
                            />
                        </div>

                        <form
                            action={manageOwnerOperation}
                            className="mt-4 flex flex-wrap gap-2"
                        >
                            <OperationFields
                                entity="journey"
                                id={row.user_id}
                                version={row.updated_at}
                            />

                            {row.completed_milestones < 5 && (
                                <button
                                    name="operation"
                                    value="advance"
                                    className={button}
                                >
                                    Complete next milestone
                                </button>
                            )}

                            {row.completed_milestones > 0 && (
                                <button
                                    name="operation"
                                    value="reopen"
                                    className="rounded-lg border px-4 py-2 text-sm"
                                >
                                    Reopen last milestone
                                </button>
                            )}
                        </form>
                    </article>
                ))}
            </section>

            <section id="tasks" className="space-y-4">
                <h2 className="text-xl font-semibold text-[#253471]">
                    Agent tasks
                </h2>

                {(tasks.data ?? []).map(row => (
                    <article key={row.id} className={panel}>
                        <h3 className="font-semibold text-[#253471]">
                            {row.title}
                        </h3>

                        <p className="mt-1 text-sm text-gray-500">
                            {names.get(row.client_id ?? "") ?? "Internal task"}
                            {" - "}
                            {row.priority} priority
                        </p>

                        <form
                            action={manageOwnerOperation}
                            className="mt-4 flex flex-wrap gap-3"
                        >
                            <OperationFields
                                entity="task"
                                id={row.id}
                                version={row.updated_at}
                            />

                            <input type="hidden" name="operation" value="set_status" />

                            <select
                                name="value"
                                defaultValue={row.status}
                                className={input}
                                aria-label="Task status"
                            >
                                <option value="pending">Pending</option>
                                <option value="in_progress">In progress</option>
                                <option value="completed">Completed</option>
                                <option value="cancelled">Cancelled</option>
                            </select>

                            <button className={button}>Save status</button>
                        </form>
                    </article>
                ))}

                {!tasks.data?.length && (
                    <p className={panel}>No agent tasks.</p>
                )}
            </section>

            <section id="documents" className="space-y-4">
                <h2 className="text-xl font-semibold text-[#253471]">
                    Document management
                </h2>

                {(documents.data ?? []).map(row => (
                    <article key={row.id} className={panel}>
                        <h3 className="font-semibold text-[#253471]">
                            {row.title}
                        </h3>

                        <p className="mt-1 text-sm text-gray-500">
                            {names.get(row.user_id) ?? "Client"}
                        </p>

                        <form
                            action={manageOwnerOperation}
                            className="mt-4 flex flex-wrap gap-3"
                        >
                            <OperationFields
                                entity="document"
                                id={row.id}
                                version={row.updated_at}
                            />

                            <input type="hidden" name="operation" value="set_status" />

                            <select
                                name="value"
                                defaultValue={row.status}
                                className={input}
                                aria-label="Document status"
                            >
                                <option value="available">Available</option>
                                <option value="needs_review">Needs review</option>
                                <option value="completed">Completed</option>
                            </select>

                            <button className={button}>Save status</button>

                            <a
                                href={`/api/owner-portal/documents/${row.id}`}
                                className="rounded-lg border px-4 py-2 text-sm text-[#253471]"
                            >
                                Download PDF
                            </a>
                        </form>
                    </article>
                ))}

                {!documents.data?.length && (
                    <p className={panel}>No client documents.</p>
                )}
            </section>

            <p className="text-xs text-gray-500">
                Up to 200 recent records are displayed per category.
                All updates require owner authorization.
            </p>
        </div>
    );
}