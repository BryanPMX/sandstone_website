import Link from "next/link";
import { ArrowLeft, ShieldAlert, LockKeyhole } from "lucide-react";

import { loadSuppressions } from "@/lib/communications/suppression-data";
import {
  AddSuppressionForm,
  LiftSuppressionForm,
} from "@/components/communications/SuppressionForms";

export const dynamic = "force-dynamic";

const base = "/owner-portal/communications/suppressions";

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-US", {
    timeZone: "America/Denver",
  });
}

export default async function SuppressionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    channel?: string;
    status?: string;
    q?: string;
    page?: string;
    notice?: string;
  }>;
}) {
  const params = await searchParams;
  const data = await loadSuppressions(params);

  function pageLink(page: number) {
    const query = new URLSearchParams();

    for (const key of ["channel", "status", "q"] as const) {
      const value = params[key];

      if (typeof value === "string" && value) {
        query.set(key, value);
      }
    }

    query.set("page", String(page));

    return `${base}?${query}`;
  }

  const notices: Record<string, string> = {
    suppression_added: "Manual suppression recorded.",
    suppression_lifted: "Manual restriction lifted. Other restrictions remain in effect.",
    invalid_request: "Complete all required information.",
    request_rejected: "The suppression request could not be completed.",
  };

  const notice =
    typeof params.notice === "string" &&
    Object.hasOwn(notices, params.notice)
      ? notices[params.notice]
      : "";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Link
        href="/owner-portal/communications"
        className="inline-flex items-center gap-2 text-sm font-medium text-[#253471]"
      >
        <ArrowLeft className="h-4 w-4" />
        Communication Center
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <ShieldAlert className="h-8 w-8 text-[#d0ae8c]" />

        <h1 className="mt-4 text-3xl font-semibold">
          Suppression register
        </h1>

        <p className="mt-2 text-sm text-white/75">
          Review destination-wide restrictions and protect
          recipients from unwanted communications.
        </p>
      </header>

      {notice && (
        <div role="status" className="rounded-xl border bg-white p-4 text-sm">
          {notice}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Active restrictions", value: data.counts.active },
          { label: "Email restrictions", value: data.counts.email },
          { label: "SMS restrictions", value: data.counts.sms },
        ].map(item => (
          <div key={item.label} className="rounded-xl border bg-white p-5">
            <p className="text-sm text-gray-500">{item.label}</p>
            <p className="mt-2 text-3xl font-semibold text-[#253471]">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
        <div className="flex items-start gap-3">
          <LockKeyhole className="mt-1 h-5 w-5 shrink-0 text-amber-800" />

          <div>
            <h2 className="font-semibold text-amber-900">
              Protected recipient restrictions
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-amber-900">
              Recipient opt-outs, complaints, hard bounces and
              provider restrictions cannot be removed through
              this interface. Only owner-created manual
              restrictions can be reviewed and lifted.
            </p>
          </div>
        </div>
      </div>

      <AddSuppressionForm />

      <section className="space-y-5 rounded-xl border bg-white p-6">
        <h2 className="text-lg font-semibold text-[#253471]">
          Restriction history
        </h2>

        <form
          action={base}
          method="get"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <input
            name="q"
            defaultValue={typeof params.q === "string" ? params.q : ""}
            maxLength={254}
            placeholder="Search destination"
            aria-label="Search destination"
            className="rounded-lg border px-3 py-3 text-sm"
          />

          <select
            name="channel"
            aria-label="Channel"
            defaultValue={params.channel ?? "all"}
            className="rounded-lg border px-3 py-3 text-sm"
          >
            <option value="all">All channels</option>
            <option value="email">Email</option>
            <option value="sms">SMS</option>
          </select>

          <select
            name="status"
            aria-label="Restriction status"
            defaultValue={params.status ?? "active"}
            className="rounded-lg border px-3 py-3 text-sm"
          >
            <option value="active">Active</option>
            <option value="inactive">Lifted</option>
            <option value="all">All statuses</option>
          </select>

          <button className="rounded-lg bg-[#253471] px-4 py-3 text-sm font-medium text-white">
            Apply filters
          </button>
        </form>

        {data.records.length === 0 ? (
          <div className="rounded-lg bg-[#f8f6f3] p-8 text-center text-sm text-gray-500">
            No matching suppression records.
          </div>
        ) : (
          <div className="space-y-3">
            {data.records.map(record => {
              const canLift =
                record.active &&
                record.reason === "manual" &&
                record.source === "owner_manual";

              return (
                <article key={record.id} className="rounded-xl border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="break-all font-semibold text-[#253471]">
                      {record.destination}
                    </h3>

                    <span className={`rounded-full px-3 py-1 text-xs font-medium ${
                      record.active
                        ? "bg-red-50 text-red-800"
                        : "bg-gray-100 text-gray-600"
                    }`}>
                      {record.active ? "Restricted" : "Lifted"}
                    </span>
                  </div>

                  <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <p className="text-xs text-gray-500">Channel</p>
                      <p className="mt-1 uppercase">{record.channel}</p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-500">Scope</p>
                      <p className="mt-1 capitalize">{record.scope}</p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-500">Reason</p>
                      <p className="mt-1 capitalize">
                        {record.reason.replaceAll("_", " ")}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-500">Source</p>
                      <p className="mt-1">
                        {record.source.replaceAll("_", " ")}
                      </p>
                    </div>
                  </div>

                  <p className="mt-4 text-xs text-gray-500">
                    Created {formatDate(record.created_at)}
                  </p>

                  {record.lifted_at && (
                    <p className="mt-1 text-xs text-gray-500">
                      Lifted {formatDate(record.lifted_at)}
                    </p>
                  )}

                  {canLift ? (
                    <LiftSuppressionForm suppressionId={record.id} />
                  ) : record.active ? (
                    <p className="mt-3 flex items-center gap-2 text-xs font-medium text-gray-500">
                      <LockKeyhole className="h-3 w-3" />
                      Protected restriction
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}

        <p className="text-xs text-gray-500">
          Showing up to 200 matching restriction records.
          Counts represent restrictions, not unique recipients.
        </p>
      </section>

      <nav
        aria-label="Suppression register pages"
        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-white p-4 text-sm"
      >
        <div>
          <p className="font-medium">
            {data.pagination.total} matching restrictions
          </p>

          <p className="mt-1 text-gray-500">
            Page {data.pagination.page} of {data.pagination.pages}
          </p>
        </div>

        <div className="flex gap-4 text-[#253471]">
          {data.pagination.page > 1 && (
            <Link href={pageLink(data.pagination.page - 1)}>
              Previous
            </Link>
          )}

          {data.pagination.page < data.pagination.pages && (
            <Link href={pageLink(data.pagination.page + 1)}>
              Next
            </Link>
          )}
        </div>
      </nav>
    </div>
  );
}