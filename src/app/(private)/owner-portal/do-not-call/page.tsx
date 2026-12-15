import Link from "next/link";
import { PhoneOff, ShieldCheck } from "lucide-react";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { normalizePhoneNumber } from "@/lib/communications/phone";
import {
  addRestriction,
  releaseRestriction,
  checkPhone,
} from "./actions";

export const dynamic = "force-dynamic";

const base = "/owner-portal/do-not-call";

const panel = "rounded-2xl border border-[#e5dfd7] bg-white p-6";
const input = "w-full rounded-xl border border-gray-300 px-4 py-3 text-sm";
const button = "rounded-xl bg-[#253471] px-5 py-3 text-sm font-semibold text-white";

const sources: Record<string, string> = {
  client_preference: "Client opt-out",
  staff_manual: "Staff entry",
  website_submission: "Website submission",
  compliance: "Compliance",
};

const notices: Record<string, string> = {
  added: "Restriction successfully added.",
  released: "Manual restriction released. Other restrictions may remain.",
  invalid: "Please check all required fields.",
  failed: "Unable to complete the request.",
  blocked: "DO NOT CALL. This number has an active restriction.",
  not_listed: "No active number restriction found. This does not establish consent.",
  check_failed: "Unable to verify this number. Do not call until verified.",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Denver",
  }).format(new Date(value));
}

export default async function DoNotCallPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase } = await requireOwnerSession();
  const params = await searchParams;

  const q = typeof params.q === "string"
    ? params.q.trim().slice(0, 200)
    : "";

  const status = params.status === "all"
    ? "all"
    : params.status === "released"
      ? "released"
      : "active";

  const source = typeof params.source === "string" &&
    Object.hasOwn(sources, params.source)
      ? params.source
      : "";

  const rawPage = Number(params.page ?? 1);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0
    ? Math.min(rawPage, 100000)
    : 1;

  let query = supabase
    .from("do_not_call_entries")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

  if (status === "active") {
    query = query.is("released_at", null);
  } else if (status === "released") {
    query = query.not("released_at", "is", null);
  }

  if (source) query = query.eq("source", source);

  if (q) {
    const normalized = normalizePhoneNumber(q);
    const digits = q.replace(/\D/g, "");

    if (normalized) {
      query = query.eq("phone_normalized", normalized);
    } else if (/^[+\d\s().-]+$/.test(q) && digits) {
      query = query.ilike("phone_normalized", `%${digits}%`);
    } else {
      query = query.ilike(
        "contact_name",
        `%${q.replace(/[%_\\]/g, "\\$&")}%`
      );
    }
  }

  const [records, active, client, manual, audit] =
    await Promise.all([
      query.range((page - 1) * 50, page * 50 - 1),

      supabase.from("do_not_call_entries")
        .select("id", { count: "exact", head: true })
        .is("released_at", null),

      supabase.from("do_not_call_entries")
        .select("id", { count: "exact", head: true })
        .is("released_at", null)
        .eq("source", "client_preference"),

      supabase.from("do_not_call_entries")
        .select("id", { count: "exact", head: true })
        .is("released_at", null)
        .eq("source", "staff_manual"),

      supabase.from("phone_call_audit_logs")
        .select("id,action,actor_user_id,entry_id,created_at")
        .order("created_at", { ascending: false })
        .limit(25),
    ]);

  if ([records, active, client, manual, audit].some(r => r.error)) {
    throw new Error("Unable to load calling restrictions.");
  }

  const entries = records.data ?? [];
  const total = records.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / 50));

  const notice = typeof params.notice === "string"
    ? notices[params.notice]
    : undefined;

  function pageLink(next: number) {
    return `${base}?${new URLSearchParams({
      q, status, source, page: String(next),
    })}`;
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#8b7355]">
          Business Portal
        </p>

        <h1 className="mt-2 flex items-center gap-3 text-3xl font-semibold text-[#253471]">
          <PhoneOff />
          Do Not Call List
        </h1>

        <p className="mt-2 text-sm text-gray-600">
          Company-wide calling restrictions for Sandstone staff.
        </p>
      </header>

      <div className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <ShieldCheck className="h-5 w-5 shrink-0" />
        Do not call restricted numbers. Always check applicable
        consent and compliance requirements before calling.
      </div>

      {notice && (
        <div role="status" className={panel}>
          {notice}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["Active restrictions", active.count ?? 0],
          ["Client opt-outs", client.count ?? 0],
          ["Manual restrictions", manual.count ?? 0],
        ].map(([label, count]) => (
          <div key={label} className={panel}>
            <p className="text-sm text-gray-600">{label}</p>
            <p className="mt-2 text-3xl font-semibold text-[#253471]">
              {count}
            </p>
          </div>
        ))}
      </div>

      <section className={panel}>
        <h2 className="font-semibold text-[#253471]">
          Check before calling
        </h2>

        <form action={checkPhone} className="mt-4 flex flex-wrap gap-3">
          <input
            name="phone"
            type="tel"
            required
            maxLength={40}
            aria-label="Phone number to check"
            placeholder="Enter phone number"
            className={`${input} flex-1`}
          />

          <button className={button}>Check number</button>
        </form>
      </section>

      <section className={panel}>
        <h2 className="font-semibold text-[#253471]">
          Add a restriction
        </h2>

        <form action={addRestriction} className="mt-4 space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block space-y-2 text-sm">
              <span>Contact name (optional)</span>
              <input name="name" maxLength={200} className={input} />
            </label>

            <label className="block space-y-2 text-sm">
              <span>Phone number</span>
              <input
                name="phone"
                type="tel"
                required
                maxLength={40}
                className={input}
              />
            </label>
          </div>

          <label className="block space-y-2 text-sm">
            <span>Reason</span>
            <textarea
              name="reason"
              required
              minLength={3}
              maxLength={1000}
              className={input}
            />
          </label>

          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="confirm" value="yes" required />
            I confirm this number should not receive phone calls.
          </label>

          <button className={button}>Add to Do Not Call List</button>
        </form>
      </section>

      <section className={panel}>
        <h2 className="font-semibold text-[#253471]">
          Restriction register
        </h2>

        <form method="get" className="mt-4 grid gap-3 md:grid-cols-4">
          <input
            name="q"
            defaultValue={q}
            placeholder="Search name or phone"
            aria-label="Search restrictions"
            className={input}
          />

          <select name="status" defaultValue={status} className={input}
            aria-label="Restriction status">
            <option value="active">Active</option>
            <option value="released">Released</option>
            <option value="all">All records</option>
          </select>

          <select name="source" defaultValue={source} className={input}
            aria-label="Restriction source">
            <option value="">All sources</option>
            {Object.entries(sources).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>

          <button className={button}>Search</button>
        </form>

        <p className="mt-4 text-sm text-gray-500">
          {total} matching records
        </p>

        {entries.length === 0 && (
          <p className="mt-4 rounded-xl bg-gray-50 p-5 text-sm">
            No matching restrictions.
          </p>
        )}

        <div className="mt-4 space-y-4">
          {entries.map(entry => (
            <article key={entry.id} className="rounded-xl border p-4">
              <div className="flex flex-wrap justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-[#253471]">
                    {entry.contact_name || "Unnamed contact"}
                  </h3>
                  <p>{entry.phone_normalized}</p>
                </div>

                <span className={
                  entry.released_at
                    ? "text-sm text-gray-500"
                    : "text-sm font-bold text-red-700"
                }>
                  {entry.released_at ? "Released entry" : "DO NOT CALL"}
                </span>
              </div>

              <p className="mt-3 text-sm">
                {sources[entry.source] ?? entry.source}
              </p>

              <p className="text-sm text-gray-500">
                {formatDate(entry.created_at)}
              </p>

              <p className="mt-2 break-words text-sm">{entry.reason}</p>

              {entry.released_at && (
                <div className="mt-3 rounded-lg bg-gray-50 p-3 text-sm">
                  <p>Released: {formatDate(entry.released_at)}</p>
                  <p>{entry.release_reason}</p>
                  <p>Other restrictions may remain active.</p>
                </div>
              )}

              {!entry.released_at && entry.source === "staff_manual" && (
                <details className="mt-4 border-t pt-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    Release manual restriction
                  </summary>

                  <form action={releaseRestriction} className="mt-3 space-y-3">
                    <input type="hidden" name="id" value={entry.id} />

                    <textarea
                      name="reason"
                      aria-label="Release reason"
                      placeholder="Document the release reason"
                      required
                      minLength={10}
                      maxLength={1000}
                      className={input}
                    />

                    <label className="flex items-start gap-2 text-sm">
                      <input type="checkbox" name="confirm" value="yes" required />
                      I confirm this manual restriction may be released.
                    </label>

                    <button className="rounded-lg border px-4 py-2 text-sm">
                      Release restriction
                    </button>
                  </form>
                </details>
              )}
            </article>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-4 text-sm">
          {page > 1 && <Link href={pageLink(page - 1)}>Previous</Link>}
          <span>Page {page} of {pages}</span>
          {page < pages && <Link href={pageLink(page + 1)}>Next</Link>}
        </div>
      </section>

      <section className={panel}>
        <h2 className="font-semibold text-[#253471]">
          Recent audit activity
        </h2>

        {(audit.data ?? []).length === 0 && (
          <p className="mt-3 text-sm text-gray-500">
            No audit activity yet.
          </p>
        )}

        <div className="mt-4 divide-y">
          {(audit.data ?? []).map(event => (
            <div key={event.id} className="py-3 text-sm">
              <p className="font-medium">
                {event.action.replace(/_/g, " ")}
              </p>
              <p className="text-gray-500">{formatDate(event.created_at)}</p>
              <p className="break-all text-xs text-gray-500">
                Actor: {event.actor_user_id ?? "System"}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}