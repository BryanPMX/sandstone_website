import Link from "next/link";
import { requireAgentSession } from "@/lib/supabase/agent-session";

export default async function AgentClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { supabase, agent } = await requireAgentSession();
  const { q = "" } = await searchParams;

  const assignments = await supabase
    .from("client_agent_assignments")
    .select("user_id")
    .eq("agent_slug", agent.slug);

  if (assignments.error) {
    throw new Error("Unable to load client assignments.");
  }

  const ids = assignments.data.map((row) => row.user_id);

  const result = ids.length
    ? await supabase
        .from("profiles")
        .select("id, first_name, last_name, interest, created_at")
        .in("id", ids)
        .order("last_name")
    : { data: [], error: null };

  if (result.error) {
    throw new Error("Unable to load clients.");
  }

  const query = q.trim().toLowerCase();

  const clients = (result.data ?? []).filter((client) =>
    `${client.first_name} ${client.last_name} ${client.interest}`
      .toLowerCase()
      .includes(query)
  );

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-3xl font-bold text-[#253471]">My Clients</h2>
        <p className="mt-2 text-sm text-gray-500">
          Manage your assigned Sandstone clients.
        </p>
      </div>

      <form className="flex flex-wrap gap-3">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search clients..."
          className="min-w-0 flex-1 rounded-lg border bg-white px-4 py-3 text-sm"
        />
        <button className="rounded-lg bg-[#253471] px-5 py-3 text-sm font-semibold text-white">
          Search
        </button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-gray-50 text-gray-600">
            <tr>
              <th className="p-4">Client</th>
              <th className="p-4">Interest</th>
              <th className="p-4">Member since</th>
            </tr>
          </thead>
          <tbody>
            {clients.map((client) => (
              <tr key={client.id} className="border-b last:border-0">
                <td className="p-4 font-semibold text-[#253471]">
                  <Link
                    href={`/agent-portal/clients/${client.id}`}
                    className="hover:underline"
                  >
                    {client.first_name} {client.last_name}
                  </Link>
                </td>
                <td className="p-4 capitalize">{client.interest}</td>
                <td className="p-4 text-gray-500">
                  {new Date(client.created_at).toLocaleDateString("en-US")}
                </td>
              </tr>
            ))}
            {!clients.length && (
              <tr>
                <td colSpan={3} className="p-10 text-center text-gray-500">
                  No assigned clients found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}