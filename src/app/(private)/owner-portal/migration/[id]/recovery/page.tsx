import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export const dynamic = "force-dynamic";

type RecoveryRow = {
  id: string;
  rowNumber: number;
  resolution: string;
  targetId: string | null;
  reason: string;
};

type RecoveryReport = {
  batchId: string;
  batchStatus: string;
  entityType: string;
  revision: string;
  page: number;
  total: number;
  pageSize: number;
  rows: RecoveryRow[];
};

const reasons: Record<string, string> = {
  resolution_required:
    "A valid row resolution is required.",
  existing_destination_changes:
    "Existing destination changes require reconciliation.",
  external_identity_required:
    "A stable external identifier is required.",
  existing_external_link:
    "An active external identifier already exists.",
  unexpected_destination:
    "The create operation already has a destination.",
  missing_linked_destination:
    "The linked destination is missing.",
  linked_entity_review_required:
    "The linked entity requires manual review.",
  linked_contact_unavailable:
    "The linked contact is missing or inactive.",
  linked_contact_reconciliation_required:
    "The existing contact requires independent reconciliation.",
  duplicate_review_required:
    "Potential duplicates require review.",
  revalidation_required:
    "No known recovery conflict; revalidation is required.",
};

export default async function MigrationRecoveryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { supabase } = await requireOwnerSession();
  const { id } = await params;
  const query = await searchParams;

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  ) {
    notFound();
  }

  const requestedPage = Number(query.page ?? 1);

  const page = Number.isSafeInteger(requestedPage)
    ? Math.max(1, Math.min(100, requestedPage))
    : 1;

  const { data, error } = await supabase.rpc(
    "migration_recovery_assessment",
    {
      p_batch_id: id,
      p_page: page,
    },
  );

  if (error || !data) {
    throw new Error("Unable to load migration recovery assessment.");
  }

  const report = data as RecoveryReport;

  const totalPages = Math.max(
    1,
    Math.ceil(report.total / report.pageSize),
  );

  const base = `/owner-portal/migration/${id}`;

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
          Failed-row recovery
        </h1>

        <p className="mt-2 text-sm">
          Review destination conflicts before authorizing a retry.
        </p>
      </header>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
        This assessment is read-only. It does not import records,
        retry failed rows, modify existing contacts or change
        communication restrictions.
      </div>

      <section className="grid gap-4 sm:grid-cols-3">
        {[
          ["Failed rows", report.total.toLocaleString("en-US")],
          ["Batch status", report.batchStatus.replaceAll("_", " ")],
          ["Batch revision", report.revision],
        ].map(([label, value]) => (
          <article
            key={label}
            className="rounded-xl border bg-white p-5"
          >
            <p className="text-sm text-gray-600">{label}</p>
            <p className="mt-2 text-xl font-bold text-[#253471]">
              {value}
            </p>
          </article>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">
          Recovery assessment
        </h2>

        {report.rows.length === 0 && (
          <p className="rounded-xl border bg-white p-5 text-sm">
            No failed rows require assessment.
          </p>
        )}

        {report.rows.map((row) => (
          <article
            key={row.id}
            className="space-y-3 rounded-xl border bg-white p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-[#253471]">
                Row {row.rowNumber}
              </h3>

              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs">
                {row.resolution.replaceAll("_", " ")}
              </span>
            </div>

            <p className="text-sm text-gray-700">
              {reasons[row.reason] ?? "Manual review required."}
            </p>

            {row.targetId && report.entityType === "contacts" && (
              <Link
                href={`/owner-portal/crm/contacts/${row.targetId}`}
                className="text-sm font-semibold text-[#253471]"
              >
                Review destination contact
              </Link>
            )}
          </article>
        ))}
      </section>

      <nav
        aria-label="Recovery assessment pagination"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        {report.page > 1 ? (
          <Link
            href={`${base}/recovery?page=${report.page - 1}`}
            className="rounded-lg border bg-white px-4 py-2 text-sm"
          >
            Previous
          </Link>
        ) : <span />}

        <p className="text-sm text-gray-600">
          Page {report.page} of {totalPages}
        </p>

        {report.page < totalPages ? (
          <Link
            href={`${base}/recovery?page=${report.page + 1}`}
            className="rounded-lg border bg-white px-4 py-2 text-sm"
          >
            Next
          </Link>
        ) : <span />}
      </nav>
    </div>
  );
}