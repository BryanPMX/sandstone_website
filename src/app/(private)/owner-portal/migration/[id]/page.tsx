import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import {
  ArrowLeft,
  ShieldCheck,
  FileSpreadsheet,
  History,
} from "lucide-react";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import {
  getMigrationBatch,
  getMigrationRows,
  getMigrationSettings,
} from "@/lib/migration/data";
import { mappingFields, suggestMapping } from "@/lib/migration/mapping";
import { getMigrationPreview } from "@/lib/migration/approval-data";
import { getMigrationExecutionProgress } from "@/lib/migration/execution-data";
import { getMigrationRollbackPreview } from "@/lib/migration/rollback-data";
import { getMigrationAuditHistory } from "@/lib/migration/reconciliation-data";
import type { MigrationBatch } from "@/lib/migration/types";
import { manageMigrationBatch } from "../actions";

export const dynamic = "force-dynamic";

const base = "/owner-portal/migration";

const buttonClass =
  "rounded-lg bg-[#253471] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1d2858] disabled:cursor-not-allowed disabled:opacity-40";

const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm";

function label(value: string) {
  return value.replaceAll("_", " ");
}

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-5 lg:p-6">
      <h2 className="text-lg font-semibold text-[#253471]">
        {title}
      </h2>

      {children}
    </section>
  );
}

function HiddenFields({
  batch,
  operation,
}: {
  batch: MigrationBatch;
  operation: string;
}) {
  return (
    <>
      <input type="hidden" name="batchId" value={batch.id} />
      <input type="hidden" name="revision" value={batch.revision} />
      <input type="hidden" name="operation" value={operation} />
    </>
  );
}

function Operation({
  batch,
  operation,
  title,
  confirmation,
  disabled = false,
}: {
  batch: MigrationBatch;
  operation: string;
  title: string;
  confirmation?: string;
  disabled?: boolean;
}) {
  return (
    <form action={manageMigrationBatch} className="space-y-3">
      <HiddenFields batch={batch} operation={operation} />

      {confirmation && (
        <label className="block space-y-2">
          <span className="block text-xs text-gray-600">
            Type {confirmation} to confirm.
          </span>

          <input
            name="confirmation"
            required
            autoComplete="off"
            disabled={disabled}
            className={inputClass}
          />
        </label>
      )}

      <button disabled={disabled} className={buttonClass}>
        {title}
      </button>
    </form>
  );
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
          className="rounded-xl border border-gray-200 bg-[#f8f6f3] p-4"
        >
          <dt className="text-xs text-gray-600">{name}</dt>

          <dd className="mt-2 break-all text-xl font-semibold text-[#253471]">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function candidateId(value: unknown): string | null {
  if (
    typeof value === "object" &&
    value !== null &&
    "target_id" in value &&
    typeof value.target_id === "string"
  ) {
    return value.target_id;
  }

  return null;
}

export default async function MigrationBatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    page?: string;
    audit?: string;
    error?: string;
    success?: string;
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

  const [settings, result, progress, audit] = await Promise.all([
    getMigrationSettings(),
    getMigrationRows(id, Number(query.page ?? 1)),
    getMigrationExecutionProgress(id),
    getMigrationAuditHistory(id, Number(query.audit ?? 1)),
  ]);

  const enabled =
    settings.execution_enabled && !settings.development_mode;

  const editable = ["draft", "mapped", "validated", "ready"].includes(
    batch.status,
  );

  const reviewable = ["validated", "ready"].includes(batch.status);

  const preview = reviewable
    ? await getMigrationPreview(id, batch.revision)
    : null;

  const rollbackPreview = [
    "completed",
    "paused",
    "failed",
    "rolling_back",
    "rollback_conflict",
  ].includes(batch.status)
    ? await getMigrationRollbackPreview(id, batch.revision)
    : null;

  const mapping = Object.keys(batch.field_mapping).length
    ? batch.field_mapping
    : suggestMapping(batch.entity_type, batch.headers);

  const destination = `${base}/${id}`;
  const totalPages = Math.max(1, Math.ceil(result.total / 50));
  const auditPages = Math.max(1, Math.ceil(audit.total / 50));

  return (
    <div className="space-y-7">
      <Link
        href={base}
        className="inline-flex items-center gap-2 text-sm font-semibold text-[#253471]"
      >
        <ArrowLeft className="h-4 w-4" />
        Migration center
      </Link>

      <section className="rounded-2xl bg-[#1d2858] p-6 text-white lg:p-8">
        <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
          Migration batch
        </p>

        <h1 className="mt-3 break-all text-2xl font-semibold lg:text-3xl">
          {batch.file_name}
        </h1>

        <p className="mt-3 break-all text-sm text-white/75">
          {batch.source_workspace} / {label(batch.entity_type)}
        </p>

        <div className="mt-5 flex flex-wrap gap-3 text-xs">
          <span className="rounded-full border border-white/20 px-3 py-2 capitalize">
            {label(batch.status)}
          </span>

          <span className="rounded-full border border-white/20 px-3 py-2">
            Revision {batch.revision}
          </span>

          <span className="rounded-full border border-white/20 px-3 py-2">
            {batch.total_rows} rows
          </span>
        </div>
      </section>

      {query.error === "operation" && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Operation rejected. Review the current batch status,
          revision, validation results and confirmation.
        </p>
      )}

      {query.success === "1" && (
        <p role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          Migration operation completed.
        </p>
      )}

      {!enabled && (
        <div className="flex gap-3 rounded-xl border border-[#d0ae8c] bg-white p-5">
          <ShieldCheck className="h-6 w-6 shrink-0 text-[#8b7355]" />

          <div>
            <p className="font-semibold text-[#253471]">
              Protected development mode
            </p>

            <p className="mt-1 text-sm text-gray-600">
              Staging, mapping and review are available.
              CRM import execution and rollback remain disabled.
            </p>
          </div>
        </div>
      )}

      <Section title="1. Field mapping">
        <p className="text-sm text-gray-600">
          Match each Sandstone field to a CSV column. Suggested
          matches require manual review before saving.
        </p>

        <form action={manageMigrationBatch} className="space-y-5">
          <HiddenFields batch={batch} operation="mapping" />

          <fieldset
            disabled={!editable}
            className="grid gap-4 md:grid-cols-2"
          >
            {mappingFields[batch.entity_type].map((name) => (
              <label key={name} className="space-y-2">
                <span className="block text-sm font-medium capitalize text-[#253471]">
                  {label(name)}
                </span>

                <select
                  name={`mapping:${name}`}
                  defaultValue={mapping[name] ?? ""}
                  className={inputClass}
                >
                  <option value="">Not mapped</option>

                  {batch.headers.map((header) => (
                    <option key={header} value={header}>
                      {header}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>

          {editable && (
            <button className={buttonClass}>Save field mapping</button>
          )}
        </form>

        {["mapped", "validated", "ready"].includes(batch.status) && (
          <Operation
            batch={batch}
            operation="validate"
            title="Validate all rows"
          />
        )}
      </Section>

      <Section title="2. Row review and duplicate resolution">
        <div className="flex items-center gap-2 text-sm text-gray-600">
          <FileSpreadsheet className="h-4 w-4" />
          {result.total} staged rows
        </div>

        {result.rows.map((row) => {
          const candidates = Array.from(
            new Set(
              row.duplicate_candidates
                .map(candidateId)
                .filter((value): value is string => value !== null),
            ),
          );

          const canResolve =
            reviewable &&
            ["valid", "invalid", "duplicate", "skipped"].includes(
              row.status,
            );

          return (
            <article
              key={row.id}
              className="space-y-4 rounded-xl border border-gray-200 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold text-[#253471]">
                  Row {row.row_number}
                </h3>

                <span className="rounded-full bg-[#f8f6f3] px-3 py-1 text-xs capitalize">
                  {label(row.status)} / {label(row.resolution)}
                </span>
              </div>

              <details>
                <summary className="cursor-pointer text-sm font-medium text-[#253471]">
                  Review source and normalized values
                </summary>

                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-gray-50 p-3 text-xs">
                    {JSON.stringify(row.raw_data, null, 2)}
                  </pre>

                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-gray-50 p-3 text-xs">
                    {JSON.stringify(row.normalized_data, null, 2)}
                  </pre>
                </div>
              </details>

              {row.validation_errors.length > 0 && (
                <div className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
                  <p className="font-semibold">Validation errors</p>

                  {row.validation_errors.map((error, index) => (
                    <p key={index} className="mt-1 break-all">
                      {typeof error === "string" ? error : JSON.stringify(error)}
                    </p>
                  ))}
                </div>
              )}

              {row.validation_warnings.length > 0 && (
                <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  <p className="font-semibold">Review warnings</p>

                  {row.validation_warnings.map((warning, index) => (
                    <p key={index} className="mt-1 break-all">
                      {typeof warning === "string" ? warning : JSON.stringify(warning)}
                    </p>
                  ))}
                </div>
              )}

              {candidates.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-[#253471]">
                    {candidates.length} possible existing records
                  </summary>

                  <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-gray-50 p-3 text-xs">
                    {JSON.stringify(row.duplicate_candidates, null, 2)}
                  </pre>
                </details>
              )}

              {canResolve && (
                <form action={manageMigrationBatch} className="grid gap-3 md:grid-cols-2">
                  <HiddenFields batch={batch} operation="resolve" />
                  <input type="hidden" name="rowId" value={row.id} />

                  <label className="space-y-2">
                    <span className="block text-xs font-medium">Resolution</span>

                    <select
                      name="resolution"
                      defaultValue="skip"
                      className={inputClass}
                    >
                      <option value="skip">Skip row</option>

                      {!row.validation_errors.length && !candidates.length && (
                        <option value="create">Create new record</option>
                      )}

                      {!row.validation_errors.length && candidates.length > 0 && (
                        <option value="link_existing">Link existing record</option>
                      )}
                    </select>
                  </label>

                  <label className="space-y-2">
                    <span className="block text-xs font-medium">
                      Existing record for link resolution
                    </span>

                    <select
                      name="targetId"
                      defaultValue={row.target_id ?? ""}
                      className={inputClass}
                    >
                      <option value="">Select existing record</option>

                      {candidates.map((candidate) => (
                        <option key={candidate} value={candidate}>
                          {candidate}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-2 md:col-span-2">
                    <span className="block text-xs font-medium">
                      Resolution reason
                    </span>

                    <input
                      name="reason"
                      required
                      maxLength={500}
                      className={inputClass}
                    />
                  </label>

                  <div className="md:col-span-2">
                    <button className={buttonClass}>
                      Save resolution
                    </button>
                  </div>
                </form>
              )}
            </article>
          );
        })}

        <div className="flex items-center justify-between text-sm">
          <span>Page {result.page} of {totalPages}</span>

          <div className="flex gap-4">
            {result.page > 1 && (
              <Link href={`${destination}?page=${result.page - 1}&audit=${audit.page}`}>
                Previous
              </Link>
            )}

            {result.page < totalPages && (
              <Link href={`${destination}?page=${result.page + 1}&audit=${audit.page}`}>
                Next
              </Link>
            )}
          </div>
        </div>
      </Section>

      <Section title="3. Dry-run preview and approval">
        {preview ? (
          <>
            <Metrics values={[
              ["Create", preview.create],
              ["Link existing", preview.link_existing],
              ["Skip", preview.skip],
              ["Blocked", preview.blocked],
              ["Invalid", preview.invalid],
              ["Duplicates", preview.duplicate],
              ["Warnings", preview.warnings],
              ["Total rows", preview.total],
            ]} />

            <p className="text-sm leading-6 text-gray-600">
              Approval does not execute the import. Destination
              records are revalidated during execution.
              Marketing consent is not granted by migration.
            </p>

            {batch.status === "validated" && (
              <Operation
                batch={batch}
                operation="approve"
                title="Approve import"
                confirmation="APPROVE IMPORT"
                disabled={!preview.approval_eligible}
              />
            )}

            {batch.status === "ready" && (
              <Operation
                batch={batch}
                operation="revoke"
                title="Revoke approval"
              />
            )}
          </>
        ) : (
          <p className="text-sm text-gray-600">
            Dry-run approval is available after validation.
          </p>
        )}
      </Section>

      <Section title="4. Execution and recovery">
        <Metrics values={[
          ["Imported", progress.imported],
          ["Remaining", progress.remaining],
          ["Failed", progress.failed],
          ["Skipped", progress.skipped],
          ["Rolled back", progress.rolled_back],
          ["Rollback conflicts", progress.rollback_conflict],
          ["Progress", `${progress.percent_complete}%`],
          ["Status", label(progress.status)],
        ]} />

        {["ready", "running", "paused"].includes(batch.status) && (
          <Operation
            batch={batch}
            operation="execute"
            title={`Process next ${settings.execution_chunk_size} rows`}
            confirmation="EXECUTE IMPORT"
            disabled={!enabled}
          />
        )}

        {batch.status === "failed" && (
          <Operation
            batch={batch}
            operation="retry"
            title="Authorize failed import retry"
            confirmation="RETRY FAILED IMPORT"
            disabled={!enabled}
          />
        )}

        {editable && (
          <Operation
            batch={batch}
            operation="cancel"
            title="Cancel staged batch"
            confirmation="CANCEL BATCH"
          />
        )}
      </Section>

      <Section title="5. Rollback">
        {rollbackPreview ? (
          <>
            <Metrics values={[
              ["Candidate removals", rollbackPreview.candidate_removals],
              ["Protected changes", rollbackPreview.protected_changes],
              ["Reverted", rollbackPreview.reverted],
              ["Preserved", rollbackPreview.preserved],
              ["Conflicts", rollbackPreview.conflicts],
              ["Pending", rollbackPreview.pending],
            ]} />

            <p className="text-sm text-gray-600">
              Rollback revalidates destination records before removal.
              Protected communication restrictions are retained.
            </p>

            <Operation
              batch={batch}
              operation="rollback"
              title="Process rollback"
              confirmation="ROLLBACK IMPORT"
              disabled={!enabled || !rollbackPreview.rollback_eligible}
            />
          </>
        ) : (
          <p className="text-sm text-gray-600">
            No rollback operation is available for this batch status.
          </p>
        )}
      </Section>

      <Section title="6. Reconciliation and reporting">
        <div className="flex flex-wrap gap-3">
          <Link
            href={`${destination}/recovery`}
            className="rounded-lg border bg-white px-4 py-3 text-sm font-semibold text-[#253471]"
          >
            Failed-row recovery
          </Link>

          <Link
            href={`${destination}/retention`}
            className="rounded-lg border bg-white px-4 py-3 text-sm font-semibold text-[#253471]"
          >
            Staging data retention
          </Link>
        </div>
        <p className="text-sm text-gray-600">
          Review recorded outcomes, external identifiers, change
          history and rollback conflicts.
        </p>

        <Link
          href={`${destination}/reconciliation`}
          className="inline-flex rounded-lg bg-[#253471] px-4 py-3 text-sm font-semibold text-white"
        >
          Open reconciliation report
        </Link>
      </Section>

      <Section title="7. Audit history">
        <div className="flex items-center gap-2 text-sm text-gray-600">
          <History className="h-4 w-4" />
          {audit.total} recorded events
        </div>

        {audit.events.map((event) => (
          <article
            key={event.id}
            className="rounded-lg border border-gray-200 p-4"
          >
            <p className="font-medium capitalize text-[#253471]">
              {label(event.action)}
            </p>

            <p className="mt-1 text-xs text-gray-500">
              {new Date(event.created_at).toLocaleString("en-US", {
                timeZone: "America/Denver",
              })}
            </p>

            <details className="mt-3">
              <summary className="cursor-pointer text-sm">Event details</summary>

              <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-gray-50 p-3 text-xs">
                {JSON.stringify(event.details, null, 2)}
              </pre>
            </details>
          </article>
        ))}

        <div className="flex items-center justify-between text-sm">
          <span>Page {audit.page} of {auditPages}</span>

          <div className="flex gap-4">
            {audit.page > 1 && (
              <Link href={`${destination}?page=${result.page}&audit=${audit.page - 1}`}>
                Previous
              </Link>
            )}

            {audit.page < auditPages && (
              <Link href={`${destination}?page=${result.page}&audit=${audit.page + 1}`}>
                Next
              </Link>
            )}
          </div>
        </div>
      </Section>
    </div>
  );
}