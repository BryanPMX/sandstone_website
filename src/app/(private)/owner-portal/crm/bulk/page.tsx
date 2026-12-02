import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { prepareBulkArchive } from "./actions";

export const dynamic = "force-dynamic";

const base = "/owner-portal/crm/bulk";

type BulkRequest = {
  id: string;
  operation: string;
  status: string;
  revision: string;
  reason: string | null;
  created_at: string;
  contact_count: number;
};

type History = {
  page: number;
  total: number;
  records: BulkRequest[];
};

const notices: Record<string, string> = {
  invalid: "Select valid contacts and provide a reason.",
  conflict: "Selected contacts changed. Refresh and review them.",
  error: "Unable to prepare the request. Review the selection and draft limits.",
};

export default async function BulkCrmPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    page?: string;
    result?: string;
  }>;
}) {
  const { supabase } = await requireOwnerSession();
  const params = await searchParams;

  const q = typeof params.q === "string"
    ? params.q.trim().slice(0, 100)
    : "";

  const safeQuery = q.replace(/[^a-zA-Z0-9 @.+-]/g, "");

  const requested = Number(params.page ?? "1");

  const page =
    Number.isSafeInteger(requested) && requested > 0
      ? Math.min(requested, 10000)
      : 1;

  let contactsQuery = supabase
    .from("crm_contacts")
    .select("id,first_name,last_name,email,status")
    .in("status", ["active", "inactive"])
    .order("last_name")
    .order("first_name")
    .order("id")
    .limit(100);

  if (safeQuery) {
    contactsQuery = contactsQuery.or(
      `first_name.ilike.%${safeQuery}%,last_name.ilike.%${safeQuery}%,email.ilike.%${safeQuery}%`
    );
  }

  const [contacts, historyResult] = await Promise.all([
    contactsQuery,
    supabase.rpc("crm_list_bulk_requests", {
      p_page: page,
    }),
  ]);

  if (contacts.error || historyResult.error) {
    throw new Error("Unable to load bulk CRM management.");
  }

  const history = historyResult.data as History;

  const pages = Math.max(
    1,
    Math.min(10000, Math.ceil(history.total / 25))
  );

  function pageLink(number: number) {
    return `${base}?${new URLSearchParams({
      q,
      page: String(number),
    })}`;
  }

  return (
    <div className="space-y-6">
      <Link
        href="/owner-portal/crm/workspace"
        className="text-sm text-[#253471] underline"
      >
        Back to CRM operations
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <h1 className="text-3xl font-semibold">
          Bulk CRM management
        </h1>

        <p className="mt-2 text-sm text-white/80">
          Prepare and review administrative requests.
        </p>
      </header>

      <div className="rounded-xl border bg-amber-50 p-5 text-sm">
        Bulk execution is disabled. Preparing a request does
        not archive contacts, remove assignments or change
        communication permissions.
      </div>

      {typeof params.result === "string" &&
        Object.prototype.hasOwnProperty.call(
          notices,
          params.result
        ) && (
          <p role="status" className="rounded-xl border bg-white p-4">
            {notices[params.result]}
          </p>
        )}

      <section className="space-y-4 rounded-xl border bg-white p-5">
        <h2 className="text-lg font-semibold text-[#253471]">
          Prepare archive request
        </h2>

        <form method="get" action={base} className="flex flex-wrap gap-3">
          <input
            name="q"
            aria-label="Search contacts"
            placeholder="Search name or email"
            defaultValue={q}
            maxLength={100}
            className="min-w-0 flex-1 rounded-lg border px-3 py-3 text-sm"
          />

          <button className="rounded-lg border px-4 py-3 text-sm">
            Search
          </button>

          <Link href={base} className="px-3 py-3 text-sm">
            Clear
          </Link>
        </form>

        <p className="text-sm text-gray-500">
          Showing up to 100 matching contacts.
          Refine your search to locate additional records.
          Changing the search clears the current selection.
        </p>

        <form action={prepareBulkArchive} className="space-y-4">
          <div className="max-h-[450px] overflow-y-auto rounded-lg border">
            {(contacts.data ?? []).map(contact => (
              <label
                key={contact.id}
                className="flex items-start gap-3 border-b p-4 last:border-b-0"
              >
                <input
                  type="checkbox"
                  name="contact_id"
                  value={contact.id}
                  className="mt-1 h-4 w-4"
                />

                <span className="min-w-0">
                  <span className="block font-medium">
                    {[contact.first_name, contact.last_name]
                      .filter(Boolean)
                      .join(" ") || "Unnamed contact"}
                  </span>

                  <span className="block break-all text-sm text-gray-500">
                    {contact.email || "No email"}
                  </span>

                  <span className="block text-xs capitalize text-gray-500">
                    {contact.status}
                  </span>
                </span>
              </label>
            ))}

            {!contacts.data?.length && (
              <p className="p-4 text-sm text-gray-500">
                No eligible contacts found.
              </p>
            )}
          </div>

          <label className="block text-sm font-medium">
            Reason for archive request

            <textarea
              name="reason"
              required
              minLength={5}
              maxLength={500}
              rows={3}
              className="mt-2 w-full rounded-lg border p-3"
            />
          </label>

          <button className="rounded-lg bg-[#253471] px-5 py-3 text-sm font-medium text-white">
            Prepare draft request
          </button>
        </form>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#253471]">
          Request history
        </h2>

        <p className="text-sm text-gray-500">
          {history.total} requests
        </p>

        {history.records.map(request => (
          <Link
            key={request.id}
            href={`${base}/${request.id}`}
            className="block rounded-xl border bg-white p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold capitalize text-[#253471]">
                {request.operation.replaceAll("_", " ")}
              </h3>

              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs capitalize">
                {request.status}
              </span>
            </div>

            <p className="mt-2 text-sm">
              {request.contact_count} contacts
            </p>

            <p className="mt-2 break-words text-sm text-gray-600">
              {request.reason}
            </p>

            <p className="mt-3 text-xs text-gray-500">
              {new Date(request.created_at).toLocaleString("en-US", {
                timeZone: "America/Denver",
              })}
            </p>
          </Link>
        ))}

        {history.records.length === 0 && (
          <p className="rounded-xl border bg-white p-5 text-sm">
            No requests on this page.
          </p>
        )}

        <nav
          aria-label="Bulk request history pages"
          className="flex items-center justify-between rounded-xl border bg-white p-4 text-sm"
        >
          {page > 1 ? (
            <Link href={pageLink(page - 1)}>Previous</Link>
          ) : <span />}

          <span>Page {page} of {pages}</span>

          {page < pages ? (
            <Link href={pageLink(page + 1)}>Next</Link>
          ) : <span />}
        </nav>
      </section>
    </div>
  );
}