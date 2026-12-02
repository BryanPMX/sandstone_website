import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export const dynamic = "force-dynamic";

export default async function OwnerAuditPage({
  searchParams,
}: {
  searchParams: Promise<{
    action?: string;
    page?: string;
    order?: string;
  }>;
}) {
  const { supabase } = await requireOwnerSession();
  const params = await searchParams;

  const action =
    typeof params.action === "string"
      ? params.action.trim().slice(0, 100)
      : "";

  const oldest = params.order === "oldest";
  const requested = Number(params.page ?? "1");
  const pageSize = 50;

  const page =
    Number.isSafeInteger(requested) && requested > 0
      ? Math.min(requested, 10000)
      : 1;

  let query = supabase
    .from("owner_audit_log")
    .select("id, action, target_user_id, created_at", {
      count: "exact",
    });

  if (action) {
    query = query.eq("action", action);
  }

  const { data, count, error } = await query
    .order("created_at", { ascending: oldest })
    .order("id", { ascending: oldest })
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (error) {
    throw new Error("Unable to load administrative audit history.");
  }

  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  function pageLink(number: number) {
    return `/owner-portal/audit?${
      new URLSearchParams({
        action,
        order: oldest ? "oldest" : "newest",
        page: String(number),
      })
    }`;
  }

  return (
    <div className="space-y-5">
      <header className="rounded-2xl bg-[#253471] p-6 text-white">
        <h1 className="text-3xl font-semibold">
          Administrative Audit History
        </h1>

        <p className="mt-2 text-sm text-white/80">
          Review recorded administrative actions.
          Historical audit records are read-only.
        </p>
      </header>

      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4"
      >
        <label className="min-w-0 flex-1 text-sm font-medium">
          Exact action name
          <input
            name="action"
            defaultValue={action}
            maxLength={100}
            placeholder="agent_suspended"
            className="mt-2 w-full rounded-lg border px-3 py-3"
          />
        </label>

        <label className="text-sm font-medium">
          Sort order
          <select
            name="order"
            defaultValue={oldest ? "oldest" : "newest"}
            className="mt-2 block rounded-lg border px-3 py-3"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>

        <button className="rounded-lg bg-[#253471] px-5 py-3 text-sm text-white">
          Apply filters
        </button>

        <Link
          href="/owner-portal/audit"
          className="px-3 py-3 text-sm text-[#253471]"
        >
          Clear
        </Link>
      </form>

      <p className="text-sm text-gray-500">
        {total} matching administrative events.
        All times are Mountain Time.
      </p>

      <section className="rounded-xl border bg-white p-5">
        {!data?.length ? (
          <p className="py-8 text-center text-sm text-gray-500">
            No administrative events match this page and filter.
          </p>
        ) : (
          data.map((event) => (
            <article
              key={event.id}
              className="border-b py-4 last:border-b-0"
            >
              <p className="break-words font-semibold capitalize text-[#253471]">
                {event.action.replaceAll("_", " ")}
              </p>

              <p className="mt-1 break-all text-xs text-gray-500">
                {event.action}
              </p>

              <time
                dateTime={event.created_at}
                className="mt-2 block text-xs text-gray-500"
              >
                {new Date(event.created_at).toLocaleString("en-US", {
                  timeZone: "America/Denver",
                })}
              </time>
            </article>
          ))
        )}
      </section>

      <nav
        aria-label="Audit history pages"
        className="flex items-center justify-between gap-3 rounded-xl border bg-white p-4 text-sm"
      >
        {page > 1 ? (
          <Link href={pageLink(page - 1)}>Previous</Link>
        ) : <span />}

        <span>Page {page} of {pages}</span>

        {page < pages && page < 10000 ? (
          <Link href={pageLink(page + 1)}>Next</Link>
        ) : <span />}
      </nav>
    </div>
  );
}