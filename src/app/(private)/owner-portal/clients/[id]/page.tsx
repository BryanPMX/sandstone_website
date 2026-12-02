import Link from "next/link";
import { notFound } from "next/navigation";
import { getOwnerClient } from "@/lib/supabase/owner-clients";
import { updateClientAssignment } from "../actions";
import { ClientAccountAccess } from "@/components/auth/ClientAccountAccess";

export const dynamic = "force-dynamic";

type Props = {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ result?: string }>;
};

function Section({
    title,
    items,
}: {
    title: string;
    items: { title: string; detail?: string }[];
}) {
    return (
        <section className="rounded-xl border bg-white p-5">
            <h2 className="font-semibold text-[#253471]">
                {title} ({items.length})
            </h2>

            <div className="mt-4 divide-y">
                {items.map((item, index) => (
                    <div key={index} className="py-3">
                        <p className="text-sm font-medium whitespace-pre-wrap">
                            {item.title}
                        </p>
                        {item.detail && (
                            <p className="mt-1 text-xs text-gray-500 whitespace-pre-wrap">
                                {item.detail}
                            </p>
                        )}
                    </div>
                ))}

                {!items.length && (
                    <p className="py-3 text-sm text-gray-500">
                        No records yet.
                    </p>
                )}
            </div>
        </section>
    );
}

export default async function OwnerClientPage({
    params,
    searchParams,
}: Props) {
    const { id } = await params;
    const { result } = await searchParams;

    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

    const client = await getOwnerClient(id);
    if (!client) notFound();

    const current = client.assignment?.agent_slug ?? "";

    const suspended = Boolean(
        client.account.bannedUntil &&
        new Date(client.account.bannedUntil).getTime() > Date.now()
    );

    const accountStatus = suspended
        ? "Suspended"
        : client.account.emailConfirmed
            ? "Email verified"
            : "Email verification pending";

    function formatAccountDate(value: string | null) {
        if (!value) return "Not recorded";

        const date = new Date(value);

        return Number.isNaN(date.getTime())
            ? "Unavailable"
            : date.toLocaleString();
    }

    return (
        <div className="space-y-6">
            <Link href="/owner-portal/clients" className="text-sm text-[#253471]">
                Back to client directory
            </Link>

            <header className="rounded-xl border bg-white p-6">
                <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                    Client record
                </p>

                <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
                    {`${client.profile.first_name ?? ""} ${client.profile.last_name ?? ""}`.trim() || "Unnamed client"}
                </h1>

                <p className="mt-2 text-sm">{client.email ?? "Email unavailable"}</p>
                <p className="mt-1 text-sm text-gray-500">
                    Interest: {client.profile.interest ?? "Not specified"}
                </p>
            </header>

            <section className="rounded-xl border bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="font-semibold text-[#253471]">
                            Client account
                        </h2>

                        <p className="mt-2 text-sm text-gray-500">
                            Authentication status and account history.
                        </p>
                    </div>

                    <span
                        className={`rounded-full px-3 py-2 text-xs font-semibold ${
                            suspended
                                ? "bg-red-50 text-red-700"
                                : client.account.emailConfirmed
                                    ? "bg-green-50 text-green-700"
                                    : "bg-amber-50 text-amber-800"
                        }`}
                    >
                        {accountStatus}
                    </span>
                </div>

                <dl className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                        {
                            label: "Email verification",
                            value: client.account.emailConfirmed
                                ? "Verified"
                                : "Pending",
                        },
                        {
                            label: "Account created",
                            value: formatAccountDate(
                                client.account.createdAt
                            ),
                        },
                        {
                            label: "Last sign-in",
                            value: formatAccountDate(
                                client.account.lastSignInAt
                            ),
                        },
                        {
                            label: "Authentication suspension",
                            value: suspended
                                ? "Suspended"
                                : "Not suspended",
                        },
                    ].map((item) => (
                        <div
                            key={item.label}
                            className="rounded-lg bg-[#f8f6f3] p-4"
                        >
                            <dt className="text-xs text-gray-500">
                                {item.label}
                            </dt>

                            <dd className="mt-2 break-words text-sm font-semibold text-[#253471]">
                                {item.value}
                            </dd>
                        </div>
                    ))}
                </dl>

                <div className="mt-5 rounded-lg border border-[#e5dfd7] p-4">
                    <h3 className="text-sm font-semibold text-[#253471]">
                        Account access and business records
                    </h3>

                    <p className="mt-2 text-sm leading-relaxed text-gray-600">
                        Authentication access is managed separately from
                        the client&apos;s business records. Agent assignments,
                        documents, property history, and CRM information
                        must be retained when account access is suspended.
                    </p>
                </div>
            </section>

            <ClientAccountAccess clientId={id} />

            <nav className="flex flex-wrap gap-3">
                <Link
                    href={`/owner-portal/clients/${id}/properties`}
                    className="rounded-lg border bg-white px-4 py-3 text-sm text-[#253471]"
                >
                    Property portfolio
                </Link>
                <Link
                    href={`/owner-portal/clients/${id}/communications`}
                    className="rounded-lg bg-[#253471] px-4 py-3 text-sm text-white"
                >
                    Communications
                </Link>

                <Link
                    href={`/owner-portal/clients/${id}/documents`}
                    className="rounded-lg border bg-white px-4 py-3 text-sm text-[#253471]"
                >
                    Documents
                </Link>

                <Link
                    href={`/owner-portal/clients/${id}/activity`}
                    className="rounded-lg border bg-white px-4 py-3 text-sm text-[#253471]"
                >
                    Activity timeline
                </Link>
            </nav>

            {result === "saved" && (
                <p role="status" className="rounded-lg bg-green-50 p-4 text-green-800">
                    Assignment saved successfully.
                </p>
            )}

            {result === "conflict" && (
                <p role="alert" className="rounded-lg bg-amber-50 p-4 text-amber-800">
                    The assignment changed. Review the current assignment before trying again.
                </p>
            )}

            {result === "error" && (
                <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800">
                    Unable to update the assignment.
                </p>
            )}

            <section className="rounded-xl border bg-white p-6">
                <h2 className="font-semibold text-[#253471]">Agent assignment</h2>

                <p className="mt-2 text-sm text-gray-500">
                    Current agent: {current || "Unassigned"}
                </p>

                <form action={updateClientAssignment} className="mt-4 flex flex-wrap gap-3">
                    <input type="hidden" name="client_id" value={id} />
                    <input type="hidden" name="expected_agent" value={current} />

                    <select
                        name="agent_slug"
                        defaultValue={current}
                        className="rounded-lg border px-4 py-3"
                    >
                        <option value="">Unassigned</option>

                        {current && !client.agents.some(a => a.agent_slug === current) && (
                            <option value={current}>
                                {current} (currently ineligible)
                            </option>
                        )}

                        {client.agents.map(agent => (
                            <option key={agent.agent_slug} value={agent.agent_slug}>
                                {agent.agent_slug}
                            </option>
                        ))}
                    </select>

                    <button className="rounded-lg bg-[#253471] px-5 py-3 text-white">
                        Save assignment
                    </button>
                </form>
            </section>

            <div className="grid gap-5 lg:grid-cols-2">
                <Section title="Saved properties" items={
                    client.saved.map(row => ({
                        title: row.listing_id,
                        detail: row.listing_source,
                    }))
                } />

                <Section title="Client properties" items={
                    client.properties.map(row => ({
                        title: row.street_address,
                        detail: `${row.city ?? ""} ${row.state ?? ""} - ${row.purpose ?? ""}`,
                    }))
                } />

                <Section title="Showing requests" items={
                    client.showings.map(row => ({
                        title: row.listing_id,
                        detail: `${row.status} - ${new Date(row.requested_at).toLocaleString()}`,
                    }))
                } />

                <Section title="Client journeys" items={
                    client.journeys.map(row => ({
                        title: row.journey_type,
                        detail: `${row.completed_milestones} of 5 milestones`,
                    }))
                } />

                <Section title="Documents" items={
                    client.documents.map(row => ({
                        title: row.title,
                        detail: `${row.category} - ${row.status}`,
                    }))
                } />

                <Section title="Private notes" items={
                    client.notes.map(row => ({
                        title: row.title || "Private note",
                        detail: row.body,
                    }))
                } />

                <Section title="Agent tasks" items={
                    client.tasks.map(row => ({
                        title: row.title,
                        detail: `${row.status} - ${row.priority}`,
                    }))
                } />

                <Section title="Conversations" items={
                    client.conversations.map(row => ({
                        title: row.agent_slug,
                        detail: row.status,
                    }))
                } />

                <Section title="Assignment history" items={
                    client.history.map(row => ({
                        title: row.action.replaceAll("_", " "),
                        detail: `${new Date(row.created_at).toLocaleString()} - ${row.details?.previous_agent_slug ?? "Unassigned"} to ${row.details?.new_agent_slug ?? "Unassigned"}`,
                    }))
                } />
            </div>
        </div>
    );
}