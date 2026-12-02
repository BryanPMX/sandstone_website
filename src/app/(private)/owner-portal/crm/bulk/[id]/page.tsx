import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { cancelBulkRequest } from "../actions";

export const dynamic = "force-dynamic";

type RequestItem = {
  contact_id: string;
  first_name: string | null;
  last_name: string | null;
  contact_status: string | null;
  item_status: string;
  changed: boolean;
};

type BulkRequest = {
  id: string;
  operation: string;
  status: string;
  revision: string;
  reason: string | null;
  created_at: string;
  items: RequestItem[];
};

const notices: Record<string, string> = {
  prepared: "Draft request prepared. No contacts were changed.",
  cancelled: "Request cancelled. No contacts were changed.",
  conflict: "The request changed. Review its current status.",
  error: "Unable to cancel the request.",
};

export default async function BulkRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ result?: string }>;
}) {
  const { supabase } = await requireOwnerSession();
  const { id } = await params;
  const query = await searchParams;

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  ) {
    notFound();
  }

  const { data, error } = await supabase.rpc(
    "crm_get_bulk_request",
    { p_request_id: id }
  );

  if (error) {
    throw new Error("Unable to load bulk request.");
  }

  if (!data) {
    notFound();
  }

  const request = data as BulkRequest;
  const changed = request.items.filter(item => item.changed).length;

  return (
    <div className="space-y-6">
      <Link
        href="/owner-portal/crm/bulk"
        className="text-sm text-[#253471] underline"
      >
        Back to bulk management
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <h1 className="text-3xl font-semibold">
          Bulk request review
        </h1>

        <p className="mt-2 capitalize text-white/80">
          {request.operation.replaceAll("_", " ")} | {request.status}
        </p>
      </header>

      {typeof query.result === "string" &&
        Object.prototype.hasOwnProperty.call(
          notices,
          query.result
        ) && (
          <p role="status" className="rounded-xl border bg-white p-4">
            {notices[query.result]}
          </p>
        )}

      <section className="space-y-3 rounded-xl border bg-white p-5">
        <h2 className="font-semibold text-[#253471]">
          Request summary
        </h2>

        <p className="break-words text-sm">{request.reason}</p>

        <p className="text-sm">
          Selected contacts: {request.items.length}
        </p>

        <p className="text-sm">
          Changed or unavailable contacts: {changed}
        </p>

        <p className="text-sm">
          Revision: {request.revision}
        </p>
      </section>

      <div className="rounded-xl border bg-amber-50 p-5 text-sm">
        Execution is disabled. Contact version information is
        provided for review only and does not establish execution
        eligibility.
      </div>

      <section className="divide-y rounded-xl border bg-white">
        {request.items.map(item => (
          <div
            key={item.contact_id}
            className="flex flex-wrap items-center justify-between gap-3 p-4"
          >
            <div>
              <p className="font-medium">
                {[item.first_name, item.last_name]
                  .filter(Boolean)
                  .join(" ") || "Unavailable or unnamed contact"}
              </p>

              <p className="mt-1 text-xs capitalize text-gray-500">
                {item.contact_status ?? "Unavailable"} |
                {" "}{item.item_status}
              </p>

              {item.changed && (
                <p className="mt-1 text-xs text-amber-800">
                  Contact changed or is unavailable
                </p>
              )}
            </div>

            {item.contact_status && (
              <Link
                href={`/owner-portal/crm/contacts/${item.contact_id}`}
                className="rounded-lg border px-4 py-2 text-sm"
              >
                Review contact
              </Link>
            )}
          </div>
        ))}
      </section>

      {request.status === "draft" && (
        <form
          action={cancelBulkRequest}
          className="space-y-4 rounded-xl border bg-white p-5"
        >
          <input
            type="hidden"
            name="request_id"
            value={request.id}
          />

          <input
            type="hidden"
            name="revision"
            value={request.revision}
          />

          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" required className="mt-1" />

            I confirm that this draft request should be cancelled.
          </label>

          <button className="rounded-lg border border-red-200 px-4 py-3 text-sm font-medium text-red-700">
            Cancel draft request
          </button>
        </form>
      )}
    </div>
  );
}