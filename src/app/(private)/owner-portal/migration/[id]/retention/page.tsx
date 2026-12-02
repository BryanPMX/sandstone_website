import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export const dynamic = "force-dynamic";

type RetentionReport = {
  batchId: string;
  status: string;
  revision: string;
  rowCount: number;
  rawBytes: number;
  normalizedBytes: number;
  unresolvedRows: number;
  changeRecords: number;
  activeExternalLinks: number;
  reviewAfter: string;
  reviewDue: boolean;
  purgeEnabled: false;
  requiresReconciliation: boolean;
  automaticDeletion: false;
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default async function MigrationRetentionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { supabase } = await requireOwnerSession();
  const { id } = await params;

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  ) {
    notFound();
  }

  const { data, error } = await supabase.rpc(
    "migration_retention_assessment",
    { p_batch_id: id },
  );

  if (error || !data) {
    throw new Error("Unable to load retention assessment.");
  }

  const report = data as RetentionReport;

  const base = `/owner-portal/migration/${id}`;

  const metrics = [
    ["Staged rows", report.rowCount.toLocaleString("en-US")],
    ["Raw payload size", formatBytes(report.rawBytes)],
    ["Normalized payload size", formatBytes(report.normalizedBytes)],
    ["Unresolved rows", report.unresolvedRows.toLocaleString("en-US")],
    ["Change records", report.changeRecords.toLocaleString("en-US")],
    ["Active external links", report.activeExternalLinks.toLocaleString("en-US")],
  ];

  return (
    <div className="space-y-6">
      <Link
        href={base}
        className="text-sm font-semibold text-[#253471]"
      >
        Back to migration batch
      </Link>

      <header className="rounded-2xl bg-[#253471] p-6 text-white">
        <h1 className="text-2xl font-bold">
          Staging data retention
        </h1>

        <p className="mt-2 text-sm">
          Review retained migration payloads and dependencies.
        </p>
      </header>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
        Automatic deletion is disabled. A retention review
        does not authorize deletion or establish that
        rollback evidence can safely be removed.
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map(([label, value]) => (
          <article
            key={label}
            className="rounded-xl border bg-white p-5"
          >
            <p className="text-sm text-gray-600">{label}</p>

            <p className="mt-2 text-2xl font-bold text-[#253471]">
              {value}
            </p>
          </article>
        ))}
      </section>

      <section className="space-y-4 rounded-xl border bg-white p-5">
        <h2 className="text-lg font-semibold">
          Retention review
        </h2>

        <p className="text-sm">
          Suggested review date:{" "}
          {new Date(report.reviewAfter).toLocaleDateString("en-US", {
            timeZone: "America/Denver",
          })}
        </p>

        <p className="text-sm">
          {report.reviewDue
            ? "The suggested review date has passed."
            : "The suggested review date has not passed."}
        </p>

        <p className="text-sm">
          {report.requiresReconciliation
            ? "Recorded dependencies require reconciliation before retention decisions."
            : "No tracked dependencies were identified by this assessment. Independent review is still required."}
        </p>

        <p className="text-xs text-gray-500">
          Payload sizes represent serialized JSON data,
          not physical database storage or backup sizes.
        </p>

        <div className="flex flex-wrap gap-3">
          <Link
            href={`${base}/reconciliation`}
            className="rounded-lg border px-4 py-2 text-sm font-semibold text-[#253471]"
          >
            Reconciliation report
          </Link>

          <Link
            href={`${base}/recovery`}
            className="rounded-lg border px-4 py-2 text-sm font-semibold text-[#253471]"
          >
            Failed-row recovery
          </Link>
        </div>
      </section>
    </div>
  );
}