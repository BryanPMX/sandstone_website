import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Download,
  ShieldCheck,
} from "lucide-react";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getMigrationBatch } from "@/lib/migration/data";
import {
  getMigrationReconciliation,
  getMigrationChangeHistory,
  getMigrationExternalLinks,
  getMigrationReviewRows,
} from "@/lib/migration/reconciliation-data";

export const dynamic = "force-dynamic";

function label(value: string) {
  return value.replaceAll("_", " ");
}

function Metrics({
  values,
}: {
  values: [string, string | number][];
}) {
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {values.map(([name, value]) => (
        <div
          key={name}
          className="rounded-xl border bg-white p-4"
        >
          <dt className="text-xs capitalize text-gray-500">
            {label(name)}
          </dt>

          <dd className="mt-2 text-xl font-semibold text-[#253471]">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Pagination({
  destination,
  keyName,
  page,
  total,
  query,
}: {
  destination: string;
  keyName: string;
  page: number;
  total: number;
  query: Record<string, string | undefined>;
}) {
  const pages = Math.max(1, Math.ceil(total / 50));

  function href(next: number) {
    const params = new URLSearchParams();

    for (const [key, value] of Object.entries(query)) {
      if (
        ["review", "changes", "links"].includes(key) &&
        typeof value === "string"
      ) {
        params.set(key, value);
      }
    }

    params.set(keyName, String(next));

    return `${destination}?${params.toString()}`;
  }

  return (
    <div className="flex items-center justify-between border-t pt-4 text-sm">
      <span>Page {page} of {pages}</span>

      <div className="flex gap-4 font-medium text-[#253471]">
        {page > 1 && (
          <Link href={href(page - 1)}>Previous</Link>
        )}

        {page < pages && (
          <Link href={href(page + 1)}>Next</Link>
        )}
      </div>
    </div>
  );
}

export default async function ReconciliationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    review?: string;
    changes?: string;
    links?: string;
  }>;
}) {
  await requireOwnerSession();

  const { id } = await params;
  const query = await searchParams;

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    notFound();
  }

  const batch = await getMigrationBatch(id);

  if (!batch) notFound();

  const [summary, review, history, external] = await Promise.all([
    getMigrationReconciliation(id),
    getMigrationReviewRows(id, Number(query.review ?? 1)),
    getMigrationChangeHistory(id, Number(query.changes ?? 1)),
    getMigrationExternalLinks(id, Number(query.links ?? 1)),
  ]);

  const base = `/owner-portal/migration/${id}`;
  const destination = `${base}/reconciliation`;

  return (
    <div className="space-y-7">
      <Link
        href={base}
        className="inline-flex items-center gap-2 text-sm font-semibold text-[#253471]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to migration batch
      </Link>

      <section className="rounded-2xl bg-[#1d2858] p-7 text-white">
        <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
          Migration administration
        </p>

        <h1 className="mt-3 text-3xl font-semibold">
          Reconciliation report
        </h1>

        <p className="mt-3 break-all text-sm text-white/75">
          {batch.file_name}
        </p>

        <p className="mt-2 text-sm text-white/75">
          Revision {summary.revision} / {label(summary.status)}
        </p>
      </section>

      <section className="flex gap-3 rounded-xl border bg-white p-5">
        <ShieldCheck className="h-6 w-6 shrink-0 text-[#8b7355]" />

        <div>
          <h2 className="font-semibold text-[#253471]">
            {summary.requiresReview
              ? "Review required"
              : "No recorded exceptions detected"}
          </h2>

          <p className="mt-2 text-sm leading-6 text-gray-600">
            This report reconciles recorded migration outcomes.
            It does not independently certify destination record integrity.
          </p>
        </div>
      </section>

      <Metrics values={[
        ["Expected rows", summary.expectedRows],
        ["Actual rows", summary.actualRows],
        ["Row count matches", summary.rowCountMatches ? "Yes" : "No"],
        ["Active external links", summary.activeLinks],
        ["Revoked external links", summary.revokedLinks],
      ]} />

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-[#253471]">
          Row outcomes
        </h2>

        <Metrics values={Object.entries(summary.rowCounts)} />
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-[#253471]">
          Change and rollback outcomes
        </h2>

        <Metrics values={Object.entries(summary.changeCounts)} />
      </section>

      <section className="space-y-4 rounded-2xl border bg-white p-6">
        <h2 className="text-xl font-semibold text-[#253471]">
          Download reports
        </h2>

        <p className="text-sm text-gray-600">
          Reports exclude raw CSV values, contact destinations,
          and before-and-after snapshots. Treat downloaded files
          as confidential business records.
        </p>

        <div className="flex flex-wrap gap-3">
          {[
            ["summary", "Reconciliation summary"],
            ["review", "Rows requiring review"],
            ["changes", "Change history"],
            ["links", "External identifiers"],
          ].map(([type, title]) => (
            <a
              key={type}
              href={`${base}/export?type=${type}`}
              className="inline-flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-semibold text-[#253471]"
            >
              <Download className="h-4 w-4" />
              {title}
            </a>
          ))}
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border bg-white p-6">
        <h2 className="text-xl font-semibold text-[#253471]">
          Rows requiring review
        </h2>

        <p className="text-sm text-gray-500">
          {review.total} recorded exceptions
        </p>

        {review.rows.map((row) => (
          <article key={row.id} className="rounded-lg border p-4">
            <p className="font-medium text-[#253471]">
              Row {row.row_number} / {label(row.status)}
            </p>

            <p className="mt-2 text-xs text-gray-500">
              Resolution: {label(row.resolution)}
            </p>

            <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap break-all text-xs">
              {JSON.stringify(row.validation_errors, null, 2)}
            </pre>
          </article>
        ))}

        <Pagination
          destination={destination}
          keyName="review"
          page={review.page}
          total={review.total}
          query={query}
        />
      </section>

      <section className="space-y-4 rounded-2xl border bg-white p-6">
        <h2 className="text-xl font-semibold text-[#253471]">
          Change history
        </h2>

        <p className="text-sm text-gray-500">
          {history.total} recorded changes
        </p>

        {history.changes.map((change) => (
          <article key={change.id} className="rounded-lg border p-4">
            <p className="font-medium text-[#253471]">
              {label(change.target_table)} / {change.operation}
            </p>

            <p className="mt-2 break-all text-xs text-gray-500">
              Target: {change.target_id}
            </p>

            <p className="mt-2 text-sm">
              Rollback: {label(change.rollback_status)}
            </p>

            {change.rollback_reason && (
              <p className="mt-2 text-sm text-gray-600">
                {change.rollback_reason}
              </p>
            )}
          </article>
        ))}

        <Pagination
          destination={destination}
          keyName="changes"
          page={history.page}
          total={history.total}
          query={query}
        />
      </section>

      <section className="space-y-4 rounded-2xl border bg-white p-6">
        <h2 className="text-xl font-semibold text-[#253471]">
          External identifier history
        </h2>

        <p className="text-sm text-gray-500">
          {external.total} recorded identifiers
        </p>

        {external.links.map((link) => (
          <article key={link.id} className="rounded-lg border p-4">
            <p className="font-medium text-[#253471]">
              {label(link.entity_type)}
            </p>

            <p className="mt-2 break-all text-sm">
              External ID: {link.external_id}
            </p>

            <p className="mt-1 break-all text-xs text-gray-500">
              Destination: {link.target_id}
            </p>

            <p className="mt-2 text-sm">
              {link.revoked_at ? "Revoked" : "Active"}
            </p>
          </article>
        ))}

        <Pagination
          destination={destination}
          keyName="links"
          page={external.page}
          total={external.total}
          query={query}
        />
      </section>
    </div>
  );
}