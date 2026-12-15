import ClientCallWarning from "@/components/portal/ClientCallWarning";
import { getClientCallStatuses } from "@/lib/supabase/client-call-status";
import Link from "next/link";
import { ArrowRight, Search, Users } from "lucide-react";
import { requireAgentSession } from "@/lib/supabase/agent-session";

const PAGE_SIZE = 20;
const ASSIGNMENT_LIMIT = 10000;

const interests = [
  ["all", "All interests"],
  ["buying", "Buying"],
  ["selling", "Selling"],
  ["both", "Buying and selling"],
  ["browsing", "Browsing"],
  ["unspecified", "Not specified"],
];

const sorts = [
  ["name", "Name A-Z"],
  ["name-desc", "Name Z-A"],
  ["newest", "Newest assignment"],
  ["oldest", "Oldest assignment"],
];

type Client = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  interest: string | null;
  created_at: string;
  assignedAt: string;
};

function scalar(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function clientName(client: Client) {
  return [
    client.first_name,
    client.last_name,
  ].filter(Boolean).join(" ").trim() || "Unnamed client";
}

function interestLabel(value: string | null) {
  return interests.find(([key]) => key === value)?.[1]
    ?? "Not specified";
}

export default async function AgentClientsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    interest?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  const { supabase, agent } = await requireAgentSession();
  const params = await searchParams;

  const q = scalar(params.q).trim().slice(0, 100);
  const query = q.toLowerCase();

  const interest = interests.some(([value]) =>
    value === params.interest
  ) ? scalar(params.interest) : "all";

  const sort = sorts.some(([value]) =>
    value === params.sort
  ) ? scalar(params.sort) : "name";

  const rawPage = Number(scalar(params.page) || "1");

  const requestedPage =
    Number.isSafeInteger(rawPage) && rawPage > 0
      ? rawPage
      : 1;

  const assignmentCount = await supabase
    .from("client_agent_assignments")
    .select("user_id", { count: "exact", head: true })
    .eq("agent_slug", agent.slug);

  if (assignmentCount.error || assignmentCount.count === null) {
    throw new Error("Unable to load client assignments.");
  }

  const totalAssigned = assignmentCount.count;

  const assignments = new Map<string, string>();
  let directoryAvailable = totalAssigned <= ASSIGNMENT_LIMIT;

  if (directoryAvailable) {
    for (let offset = 0; offset < totalAssigned; offset += 200) {
      const result = await supabase
        .from("client_agent_assignments")
        .select("user_id, assigned_at")
        .eq("agent_slug", agent.slug)
        .order("user_id", { ascending: true })
        .range(offset, offset + 199);

      if (result.error) {
        directoryAvailable = false;
        break;
      }

      for (const row of result.data ?? []) {
        assignments.set(row.user_id, row.assigned_at);
      }
    }
  }

  if (assignments.size !== totalAssigned) {
    directoryAvailable = false;
  }

  const clients: Client[] = [];
  const ids = [...assignments.keys()];

  if (directoryAvailable) {
    for (let offset = 0; offset < ids.length; offset += 100) {
      const result = await supabase
        .from("profiles")
        .select("id, first_name, last_name, interest, created_at")
        .in("id", ids.slice(offset, offset + 100));

      if (result.error) {
        directoryAvailable = false;
        break;
      }

      for (const row of result.data ?? []) {
        const assignedAt = assignments.get(row.id);

        if (assignedAt) {
          clients.push({ ...row, assignedAt });
        }
      }
    }
  }

  if (!directoryAvailable) {
    clients.length = 0;
  }

  const filtered = clients.filter((client) => {
    const matchesSearch =
      !query ||
      `${clientName(client)} ${interestLabel(client.interest)}`
        .toLowerCase()
        .includes(query);

    const matchesInterest =
      interest === "all" ||
      (interest === "unspecified"
        ? !client.interest ||
          !interests.some(([value]) => value === client.interest)
        : client.interest === interest);

    return matchesSearch && matchesInterest;
  });

  filtered.sort((a, b) => {
    let result = 0;

    if (sort === "newest" || sort === "oldest") {
      result =
        new Date(a.assignedAt).getTime() -
        new Date(b.assignedAt).getTime();

      if (sort === "newest") result *= -1;
    } else {
      result =
        (a.last_name ?? "").localeCompare(b.last_name ?? "") ||
        (a.first_name ?? "").localeCompare(b.first_name ?? "");

      if (sort === "name-desc") result *= -1;
    }

    return result || a.id.localeCompare(b.id);
  });

  const pageCount = Math.max(
    1,
    Math.ceil(filtered.length / PAGE_SIZE)
  );

  const page = Math.min(requestedPage, pageCount);
  const offset = (page - 1) * PAGE_SIZE;
  const visible = filtered.slice(offset, offset + PAGE_SIZE);

  const callStatuses = await getClientCallStatuses(
    visible.map(client => client.id)
  );

  function pageHref(nextPage: number) {
    const search = new URLSearchParams();

    if (q) search.set("q", q);
    if (interest !== "all") search.set("interest", interest);
    if (sort !== "name") search.set("sort", sort);

    search.set("page", String(nextPage));

    return `/agent-portal/clients?${search.toString()}`;
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#253471] sm:text-3xl">
            My Clients
          </h2>
          <p className="mt-2 text-sm text-gray-500">
            Manage your assigned Sandstone clients.
          </p>
        </div>

        <Link
          href="/agent-portal/crm/contacts"
          className="rounded-lg border bg-white px-4 py-3 text-sm font-semibold text-[#253471]"
        >
          Open CRM contacts
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["Assigned clients", totalAssigned],
          ["Buying interest", clients.filter(
            c => c.interest === "buying" || c.interest === "both"
          ).length],
          ["Selling interest", clients.filter(
            c => c.interest === "selling" || c.interest === "both"
          ).length],
        ].map(([label, value], index) => (
          <article
            key={label}
            className="rounded-xl border bg-white p-5"
          >
            <Users className="h-5 w-5 text-[#8b7355]" aria-hidden="true" />
            <p className="mt-3 text-2xl font-bold text-[#253471]">
              {index > 0 && !directoryAvailable ? "-" : value}
            </p>
            <p className="mt-1 text-sm text-gray-600">{label}</p>
          </article>
        ))}
      </div>

      <form method="get" className="rounded-xl border bg-white p-4">
        <div className="grid gap-4 lg:grid-cols-4">
          <label className="text-sm font-medium text-gray-700 lg:col-span-2">
            Search clients
            <input
              name="q"
              defaultValue={q}
              maxLength={100}
              placeholder="Client name or interest"
              className="mt-2 w-full rounded-lg border px-4 py-3"
            />
          </label>

          <label className="text-sm font-medium text-gray-700">
            Interest
            <select
              name="interest"
              defaultValue={interest}
              className="mt-2 w-full rounded-lg border bg-white px-3 py-3"
            >
              {interests.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium text-gray-700">
            Sort by
            <select
              name="sort"
              defaultValue={sort}
              className="mt-2 w-full rounded-lg border bg-white px-3 py-3"
            >
              {sorts.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <button className="inline-flex items-center gap-2 rounded-lg bg-[#253471] px-5 py-3 text-sm font-semibold text-white">
            <Search className="h-4 w-4" aria-hidden="true" />
            Apply filters
          </button>

          <Link
            href="/agent-portal/clients"
            className="rounded-lg border px-5 py-3 text-sm font-semibold text-[#253471]"
          >
            Clear filters
          </Link>
        </div>
      </form>

      {!directoryAvailable ? (
        <div role="alert" className="rounded-xl border border-amber-200 bg-white p-6">
          <h3 className="font-semibold text-[#253471]">
            Client directory temporarily unavailable
          </h3>
          <p className="mt-2 text-sm text-gray-600">
            The complete directory could not be retrieved.
            Incomplete search results are not displayed.
          </p>
          <Link
            href="/agent-portal/clients"
            className="mt-4 inline-block font-semibold text-[#253471] underline"
          >
            Reload directory
          </Link>
        </div>
      ) : (
        <>
          <p className="text-sm text-gray-500">
            {filtered.length
              ? `Showing ${offset + 1}-${offset + visible.length} of ${filtered.length} matching clients`
              : "No matching clients"}
          </p>

          {clients.length < totalAssigned && (
            <p role="status" className="rounded-lg border bg-white p-3 text-sm text-gray-600">
              Some assigned profiles are unavailable.
              Only accessible client profiles are displayed.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {visible.map(client => (
              <Link
                key={client.id}
                href={`/agent-portal/clients/${client.id}`}
                className="rounded-xl border bg-white p-5 transition hover:border-[#b79678] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#253471]"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#253471] text-sm font-bold text-white">
                    {`${client.first_name?.[0] ?? ""}${client.last_name?.[0] ?? ""}`.toUpperCase() || "SC"}
                  </div>

                  <div className="min-w-0">
                    <h3 className="break-words font-semibold text-[#253471]">
                      {clientName(client)}
                    </h3>
                    <p className="mt-1 text-xs text-gray-500">
                      {interestLabel(client.interest)}
                    </p>
                  </div>
                </div>

                <ClientCallWarning
                  compact
                  status={callStatuses.get(client.id) ?? "unavailable"}
                />

                <div className="mt-4 space-y-1 border-t pt-4 text-xs text-gray-500">
                  <p>Assigned {new Date(client.assignedAt).toLocaleDateString("en-US", {
                    timeZone: "America/Denver",
                  })}</p>

                  <p>Member since {new Date(client.created_at).toLocaleDateString("en-US", {
                    timeZone: "America/Denver",
                  })}</p>
                </div>

                <span className="mt-4 flex items-center gap-2 text-sm font-semibold text-[#253471]">
                  Open client workspace
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>

          {!visible.length && (
            <div className="rounded-xl border bg-white p-8 text-center">
              <Users className="mx-auto h-8 w-8 text-[#8b7355]" aria-hidden="true" />
              <h3 className="mt-4 font-semibold text-[#253471]">
                {totalAssigned ? "No matching clients" : "No assigned clients yet"}
              </h3>
              <p className="mt-2 text-sm text-gray-500">
                {totalAssigned
                  ? "Try changing your search or filters."
                  : "Clients will appear here after an authorized assignment."}
              </p>
            </div>
          )}

          {pageCount > 1 && (
            <nav aria-label="Client directory pages" className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-gray-500">
                Page {page} of {pageCount}
              </span>

              <div className="flex gap-2">
                {page > 1 && (
                  <Link href={pageHref(page - 1)} className="rounded-lg border bg-white px-4 py-2 text-sm font-semibold text-[#253471]">
                    Previous
                  </Link>
                )}

                {page < pageCount && (
                  <Link href={pageHref(page + 1)} className="rounded-lg bg-[#253471] px-4 py-2 text-sm font-semibold text-white">
                    Next
                  </Link>
                )}
              </div>
            </nav>
          )}
        </>
      )}
    </section>
  );
}