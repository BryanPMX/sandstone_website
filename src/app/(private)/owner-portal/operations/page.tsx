import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getOwnerClients } from "@/lib/supabase/owner-clients";

export const dynamic = "force-dynamic";

type RecordItem = {
    id: string;
    clientId?: string | null;
    title: string;
    status?: string;
    detail?: string;
    date?: string | null;
};

type Props = {
    searchParams: Promise<{
        view?: string;
        q?: string;
    }>;
};

export default async function OwnerOperationsPage({
    searchParams,
}: Props) {
    const { supabase } = await requireOwnerSession();
    const filters = await searchParams;

    const [
        clients,
        showings,
        tasks,
        journeys,
        documents,
        properties,
    ] = await Promise.all([
        getOwnerClients(),

        supabase.from("showing_requests")
            .select("id, user_id, listing_id, status, requested_at, confirmed_at")
            .order("requested_at", { ascending: false })
            .limit(200),

        supabase.from("agent_tasks")
            .select("id, client_id, title, status, priority, due_at")
            .order("created_at", { ascending: false })
            .limit(200),

        supabase.from("client_journeys")
            .select("user_id, journey_type, completed_milestones, updated_at")
            .order("updated_at", { ascending: false })
            .limit(200),

        supabase.from("client_documents")
            .select("id, user_id, title, category, status, created_at")
            .order("created_at", { ascending: false })
            .limit(200),

        supabase.from("client_properties")
            .select("id, client_id, street_address, city, state, purpose, created_at")
            .order("created_at", { ascending: false })
            .limit(200),
    ]);

    for (const result of [
        showings, tasks, journeys, documents, properties,
    ]) {
        if (result.error) {
            throw new Error(result.error.message);
        }
    }

    const clientMap = new Map(
        clients.map(client => [
            client.id,
            `${client.first_name ?? ""} ${client.last_name ?? ""}`.trim()
                || "Unnamed client",
        ])
    );

    const showingRecords: RecordItem[] =
        (showings.data ?? []).map(row => ({
            id: row.id,
            clientId: row.user_id,
            title: row.listing_id || "Property showing",
            status: row.status,
            detail: "Showing request",
            date: row.confirmed_at ?? row.requested_at,
        }));

    const taskRecords: RecordItem[] =
        (tasks.data ?? []).map(row => ({
            id: row.id,
            clientId: row.client_id,
            title: row.title,
            status: row.status,
            detail: `Priority: ${row.priority}`,
            date: row.due_at,
        }));

    const groups: Record<string, RecordItem[]> = {
        showings: showingRecords,

        appointments: showingRecords.filter(
            row => row.status === "confirmed"
        ),

        tasks: taskRecords,

        journeys: (journeys.data ?? []).map(row => ({
            id: `${row.user_id}-${row.journey_type}`,
            clientId: row.user_id,
            title: `${row.journey_type} journey`,
            status: `${row.completed_milestones}/5`,
            detail: "Completed milestones",
            date: row.updated_at,
        })),

        documents: (documents.data ?? []).map(row => ({
            id: row.id,
            clientId: row.user_id,
            title: row.title,
            status: row.status,
            detail: row.category,
            date: row.created_at,
        })),

        properties: (properties.data ?? []).map(row => ({
            id: row.id,
            clientId: row.client_id,
            title: row.street_address || "Client property",
            status: row.purpose,
            detail: `${row.city ?? ""} ${row.state ?? ""}`.trim(),
            date: row.created_at,
        })),
    };

    const tabs = [
        ["showings", "Showings"],
        ["appointments", "Appointments"],
        ["tasks", "Tasks"],
        ["journeys", "Journeys"],
        ["documents", "Documents"],
        ["properties", "Properties"],
    ];

    const view = tabs.some(([key]) => key === filters.view)
        ? filters.view!
        : "showings";

    const query = (filters.q ?? "").trim().toLowerCase();

    const records = groups[view].filter(row => {
        const name = clientMap.get(row.clientId ?? "") ?? "";

        return `${row.title} ${row.status ?? ""} ${row.detail ?? ""} ${name}`
            .toLowerCase()
            .includes(query);
    });

    return (
        <div className="space-y-6">
            <header>
                <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                    Brokerage management
                </p>

                <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
                    Operations center
                </h1>

                <p className="mt-2 text-sm text-gray-500">
                    Monitor brokerage activity across client and agent accounts.
                </p>
            </header>

            <div className="flex justify-end">
                <Link
                    href="/owner-portal/operations/manage"
                    className="rounded-lg bg-[#253471] px-5 py-3 text-sm text-white"
                >
                    Manage operations
                </Link>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {tabs.map(([key, label]) => (
                    <Link
                        key={key}
                        href={`/owner-portal/operations?view=${key}`}
                        className={`rounded-xl border p-5 ${
                            view === key
                                ? "bg-[#253471] text-white"
                                : "bg-white text-[#253471]"
                        }`}
                    >
                        <p className="text-sm">{label}</p>
                        <p className="mt-2 text-3xl font-semibold">
                            {groups[key].length}
                        </p>
                    </Link>
                ))}
            </div>

            <form className="flex flex-wrap gap-3 rounded-xl border bg-white p-4">
                <input type="hidden" name="view" value={view} />

                <input
                    name="q"
                    defaultValue={filters.q}
                    placeholder="Search current records..."
                    className="min-w-0 flex-1 rounded-lg border px-4 py-3"
                />

                <button className="rounded-lg bg-[#253471] px-5 py-3 text-white">
                    Search
                </button>
            </form>

            <div className="overflow-x-auto rounded-xl border bg-white">
                <table className="w-full text-left text-sm">
                    <thead className="bg-[#f8f6f3] text-[#253471]">
                        <tr>
                            {["Record", "Client", "Status", "Date", ""].map(label => (
                                <th key={label} className="p-4">
                                    {label}
                                </th>
                            ))}
                        </tr>
                    </thead>

                    <tbody>
                        {records.map(row => (
                            <tr key={row.id} className="border-t">
                                <td className="p-4">
                                    <p className="font-medium">{row.title}</p>
                                    <p className="mt-1 text-xs text-gray-500">
                                        {row.detail}
                                    </p>
                                </td>

                                <td className="p-4">
                                    {clientMap.get(row.clientId ?? "")
                                        ?? "Not linked"}
                                </td>

                                <td className="p-4 capitalize">
                                    {row.status?.replaceAll("_", " ") ?? "-"}
                                </td>

                                <td className="whitespace-nowrap p-4">
                                    {row.date
                                        ? new Date(row.date).toLocaleString()
                                        : "-"}
                                </td>

                                <td className="p-4">
                                    {row.clientId && clientMap.has(row.clientId) && (
                                        <Link
                                            href={`/owner-portal/clients/${row.clientId}`}
                                            className="text-[#253471] hover:underline"
                                        >
                                            View client
                                        </Link>
                                    )}
                                </td>
                            </tr>
                        ))}

                        {!records.length && (
                            <tr>
                                <td colSpan={5} className="p-10 text-center text-gray-500">
                                    No matching records.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <p className="text-xs text-gray-500">
                Showing up to 200 recent records per category.
                Counts reflect loaded records, not lifetime totals.
            </p>
        </div>
    );
}