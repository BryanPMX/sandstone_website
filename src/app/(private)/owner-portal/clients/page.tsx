import Link from "next/link";
import { getOwnerClients } from "@/lib/supabase/owner-clients";

export const dynamic = "force-dynamic";

type Props = {
    searchParams: Promise<{
        q?: string;
        assignment?: string;
    }>;
};

export default async function OwnerClientsPage({
    searchParams,
}: Props) {
    const filters = await searchParams;
    const clients = await getOwnerClients();
    const query = (filters.q ?? "").toLowerCase().trim();

    const assigned = clients.filter(c => c.assignment).length;

    const filtered = clients.filter(client => {
        const name = `${client.first_name ?? ""} ${client.last_name ?? ""}`;
        const searchable = `${name} ${client.interest ?? ""} ${client.assignment?.agent_slug ?? ""}`.toLowerCase();

        return searchable.includes(query)
            && (filters.assignment !== "assigned" || !!client.assignment)
            && (filters.assignment !== "unassigned" || !client.assignment);
    });

    return (
        <div className="space-y-6">
            <header>
                <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                    Owner management
                </p>
                <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
                    Client directory
                </h1>
                <p className="mt-2 text-sm text-gray-500">
                    Manage registered clients and agent assignments.
                </p>
            </header>

            <div className="grid gap-4 sm:grid-cols-3">
                {[
                    ["Total clients", clients.length],
                    ["Assigned", assigned],
                    ["Unassigned", clients.length - assigned],
                ].map(([label, value]) => (
                    <div key={label} className="rounded-xl border bg-white p-5">
                        <p className="text-sm text-gray-500">{label}</p>
                        <p className="mt-2 text-3xl font-semibold text-[#253471]">
                            {value}
                        </p>
                    </div>
                ))}
            </div>

            <form className="flex flex-wrap gap-3 rounded-xl border bg-white p-4">
                <input
                    name="q"
                    defaultValue={filters.q}
                    placeholder="Search clients..."
                    className="min-w-0 flex-1 rounded-lg border px-4 py-3"
                />

                <select
                    name="assignment"
                    defaultValue={filters.assignment ?? ""}
                    className="rounded-lg border px-4 py-3"
                >
                    <option value="">All assignments</option>
                    <option value="assigned">Assigned</option>
                    <option value="unassigned">Unassigned</option>
                </select>

                <button className="rounded-lg bg-[#253471] px-5 py-3 text-white">
                    Search
                </button>

                <Link href="/owner-portal/clients" className="px-3 py-3 text-sm">
                    Clear
                </Link>
            </form>

            <div className="overflow-x-auto rounded-xl border bg-white">
                <table className="w-full text-left text-sm">
                    <thead className="bg-[#f8f6f3] text-[#253471]">
                        <tr>
                            {["Client", "Interest", "Agent", "Joined", ""].map(label => (
                                <th key={label} className="whitespace-nowrap p-4">
                                    {label}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.map(client => (
                            <tr key={client.id} className="border-t">
                                <td className="p-4 font-medium">
                                    {`${client.first_name ?? ""} ${client.last_name ?? ""}`.trim() || "Unnamed client"}
                                </td>
                                <td className="p-4">{client.interest ?? "Not specified"}</td>
                                <td className="p-4">
                                    {client.assignment?.agent_slug ?? "Unassigned"}
                                </td>
                                <td className="whitespace-nowrap p-4">
                                    {new Date(client.created_at).toLocaleDateString()}
                                </td>
                                <td className="p-4">
                                    <Link
                                        href={`/owner-portal/clients/${client.id}`}
                                        className="font-medium text-[#253471] hover:underline"
                                    >
                                        View client
                                    </Link>
                                </td>
                            </tr>
                        ))}

                        {!filtered.length && (
                            <tr>
                                <td colSpan={5} className="p-10 text-center text-gray-500">
                                    No matching clients.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}