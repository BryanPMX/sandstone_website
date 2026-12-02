import Link from "next/link";
import { loadCrmDuplicateReview } from "@/lib/supabase/crm-duplicate-review";

export const dynamic = "force-dynamic";

const base = "/owner-portal/crm/duplicates";

export default async function DuplicateReviewPage({
  searchParams,
}: {
  searchParams: Promise<{
    kind?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;
  const data = await loadCrmDuplicateReview();

  const kind =
    params.kind === "email" || params.kind === "phone"
      ? params.kind
      : "all";

  const groups = data.groups.filter(
    group => kind === "all" || group.kind === kind
  );

  const pageSize = 20;
  const pages = Math.max(1, Math.ceil(groups.length / pageSize));
  const requested = Number(params.page ?? "1");

  const page =
    Number.isSafeInteger(requested) && requested > 0
      ? Math.min(requested, pages)
      : 1;

  const visible = groups.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  function pageLink(number: number) {
    return `${base}?${new URLSearchParams({
      kind,
      page: String(number),
    })}`;
  }

  return (
    <div className="space-y-6">
      <Link
        href="/owner-portal/crm/contacts"
        className="text-sm text-[#253471] underline"
      >
        Back to contacts
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <h1 className="text-3xl font-semibold">
          Duplicate contact review
        </h1>

        <p className="mt-2 text-sm text-white/80">
          Identify contacts sharing an email address or telephone number.
        </p>
      </header>

      <div className="rounded-xl border bg-amber-50 p-5 text-sm">
        Shared contact information does not establish that two
        records represent the same person. Review each record
        individually. This tool does not merge, delete or modify
        contacts, assignments, consent or communication restrictions.
      </div>

      {data.limited ? (
        <p role="status" className="rounded-xl border bg-white p-5">
          The directory contains {data.total.toLocaleString()} contacts.
          More than 10,000 records contain contact information.
          Database-side duplicate grouping is required for this volume.
          No partial review was performed.
        </p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Total contacts", data.total],
              ["Candidate contacts reviewed", data.scanned],
              ["Potential matching groups", data.groups.length],
              ["Filtered groups", groups.length],
            ].map(([label, value]) => (
              <section
                key={label}
                className="rounded-xl border bg-white p-5"
              >
                <p className="text-sm text-gray-500">{label}</p>

                <p className="mt-2 text-3xl font-semibold text-[#253471]">
                  {value.toLocaleString()}
                </p>
              </section>
            ))}
          </div>

          <nav
            aria-label="Duplicate review filters"
            className="flex flex-wrap gap-3"
          >
            {["all", "email", "phone"].map(item => (
              <Link
                key={item}
                href={`${base}?kind=${item}`}
                aria-current={kind === item ? "page" : undefined}
                className={`rounded-lg border px-4 py-2 text-sm capitalize ${
                  kind === item
                    ? "bg-[#253471] text-white"
                    : "bg-white text-[#253471]"
                }`}
              >
                {item}
              </Link>
            ))}
          </nav>

          {visible.length === 0 && (
            <p className="rounded-xl border bg-white p-6 text-sm">
              No matching groups were identified by these rules.
            </p>
          )}

          {visible.map(group => (
            <section
              key={`${group.kind}:${group.value}`}
              className="rounded-xl border bg-white p-5"
            >
              <p className="text-xs uppercase tracking-wide text-gray-500">
                Shared {group.kind}
              </p>

              <h2 className="mt-2 break-all font-semibold text-[#253471]">
                {group.value}
              </h2>

              <p className="mt-1 text-sm text-gray-500">
                {group.contacts.length} matching records
              </p>

              <div className="mt-4 divide-y">
                {group.contacts.map(contact => (
                  <div
                    key={contact.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="font-medium">
                        {[contact.first_name, contact.last_name]
                          .filter(Boolean)
                          .join(" ") || "Unnamed contact"}
                      </p>

                      <p className="text-xs capitalize text-gray-500">
                        {contact.status}
                      </p>
                    </div>

                    <Link
                      href={`/owner-portal/crm/contacts/${contact.id}`}
                      className="rounded-lg border px-4 py-2 text-sm text-[#253471]"
                    >
                      Review contact
                    </Link>
                  </div>
                ))}
              </div>
            </section>
          ))}

          <nav
            aria-label="Duplicate review pages"
            className="flex items-center justify-between gap-3 rounded-xl border bg-white p-4 text-sm"
          >
            {page > 1 ? (
              <Link href={pageLink(page - 1)}>Previous</Link>
            ) : <span />}

            <span>Page {page} of {pages}</span>

            {page < pages ? (
              <Link href={pageLink(page + 1)}>Next</Link>
            ) : <span />}
          </nav>
        </>
      )}
    </div>
  );
}