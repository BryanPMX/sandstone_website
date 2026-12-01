import Link from "next/link";
import {
  Database,
  FileSpreadsheet,
  ShieldCheck,
  Upload,
  ArrowRight,
} from "lucide-react";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import {
  getMigrationBatches,
  getMigrationSettings,
} from "@/lib/migration/data";
import { migrationEntities } from "@/lib/migration/types";

export const dynamic = "force-dynamic";

const base = "/owner-portal/migration";

const entityLabels = {
  contacts: "Contacts",
  leads: "Leads",
  opportunities: "Opportunities",
  pipelines: "Pipelines and stages",
  tags: "Tags",
  custom_fields: "Custom fields",
};

function formatStatus(status: string) {
  return status.replaceAll("_", " ");
}

export default async function MigrationPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    error?: string;
  }>;
}) {
  await requireOwnerSession();

  const query = await searchParams;

  const [settings, result] = await Promise.all([
    getMigrationSettings(),
    getMigrationBatches(Number(query.page ?? 1)),
  ]);

  const enabled =
    settings.execution_enabled && !settings.development_mode;

  const totalPages = Math.max(1, Math.ceil(result.total / 25));

  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-[#1d2858] p-6 text-white lg:p-9">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#d0ae8c]">
          Data administration
        </p>

        <div className="mt-4 flex items-start gap-4">
          <Database className="h-9 w-9 shrink-0 text-[#d0ae8c]" />

          <div>
            <h1 className="text-3xl font-semibold">
              GoHighLevel Migration
            </h1>

            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/75">
              Stage, map, validate and review legacy CRM data before
              importing it into Sandstone.
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3 text-xs">
          <span className="rounded-full border border-white/20 px-4 py-2">
            Owner access only
          </span>

          <span className="rounded-full border border-white/20 px-4 py-2">
            CSV-based migration
          </span>

          <span className="rounded-full border border-white/20 px-4 py-2">
            Explicit approval required
          </span>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Migration batches", result.total.toLocaleString()],
          ["Execution", enabled ? "Enabled" : "Disabled"],
          ["Development mode", settings.development_mode ? "Active" : "Inactive"],
          ["Maximum rows per batch", settings.maximum_batch_rows.toLocaleString()],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-xl border border-gray-200 bg-white p-5"
          >
            <p className="text-sm text-gray-500">{label}</p>
            <p className="mt-3 text-2xl font-semibold text-[#253471]">
              {value}
            </p>
          </div>
        ))}
      </section>

      <section className="flex items-start gap-3 rounded-xl border border-[#d0ae8c] bg-white p-5">
        <ShieldCheck className="mt-1 h-6 w-6 shrink-0 text-[#8b7355]" />

        <div>
          <h2 className="font-semibold text-[#253471]">
            Migration safeguards
          </h2>

          <p className="mt-2 text-sm leading-6 text-gray-600">
            Uploading a CSV stages data for review. It does not create CRM
            records or authorize marketing communications. Existing records
            are protected from automatic overwrites.
          </p>

          {!enabled && (
            <p className="mt-2 text-sm font-semibold text-[#8b7355]">
              Import execution and rollback are currently disabled.
            </p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-6">
        <div className="flex items-center gap-3">
          <Upload className="h-6 w-6 text-[#253471]" />
          <h2 className="text-xl font-semibold text-[#253471]">
            Stage a CSV export
          </h2>
        </div>

        <p className="mt-2 text-sm text-gray-600">
          Use the same source workspace identifier for related exports.
          Only upload authorized, reviewed CSV files.
        </p>

        {query.error === "upload" && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            Upload rejected. Check the file format, size, headers and row limit.
          </p>
        )}

        <form
          action={`${base}/upload`}
          method="post"
          encType="multipart/form-data"
          className="mt-6 grid gap-5 lg:grid-cols-2"
        >
          <label className="space-y-2">
            <span className="block text-sm font-medium text-[#253471]">
              Source workspace identifier
            </span>

            <input
              name="workspace"
              required
              maxLength={200}
              placeholder="Workspace identifier"
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-sm"
            />
          </label>

          <label className="space-y-2">
            <span className="block text-sm font-medium text-[#253471]">
              Record type
            </span>

            <select
              name="entity"
              required
              className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm"
            >
              {migrationEntities.map((entity) => (
                <option key={entity} value={entity}>
                  {entityLabels[entity]}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2 lg:col-span-2">
            <span className="block text-sm font-medium text-[#253471]">
              CSV file
            </span>

            <input
              type="file"
              name="file"
              accept=".csv,text/csv"
              required
              className="block w-full rounded-lg border border-dashed border-gray-300 p-5 text-sm"
            />

            <span className="block text-xs text-gray-500">
              UTF-8 CSV, up to 5 MB and {settings.maximum_batch_rows} data rows.
            </span>
          </label>

          <div className="lg:col-span-2">
            <button className="rounded-lg bg-[#253471] px-6 py-3 text-sm font-semibold text-white hover:bg-[#1d2858]">
              Stage CSV for review
            </button>
          </div>
        </form>
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className="flex items-center justify-between border-b p-6">
          <div>
            <h2 className="text-xl font-semibold text-[#253471]">
              Migration history
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              {result.total} recorded batches
            </p>
          </div>

          <FileSpreadsheet className="h-6 w-6 text-[#8b7355]" />
        </div>

        {result.batches.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Database className="mx-auto h-10 w-10 text-gray-300" />

            <h3 className="mt-4 font-semibold text-[#253471]">
              No migration batches
            </h3>

            <p className="mt-2 text-sm text-gray-500">
              Staged CSV exports will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#f8f6f3] text-gray-600">
                <tr>
                  {["File", "Record type", "Rows", "Status", "Created", "Review"].map(
                    (label) => (
                      <th key={label} scope="col" className="px-5 py-4 font-medium">
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>

              <tbody className="divide-y">
                {result.batches.map((batch) => (
                  <tr key={batch.id}>
                    <td className="max-w-xs break-all px-5 py-4">
                      <p className="font-medium text-[#253471]">
                        {batch.file_name}
                      </p>

                      <p className="mt-1 text-xs text-gray-500">
                        {batch.source_workspace}
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      {entityLabels[batch.entity_type]}
                    </td>

                    <td className="px-5 py-4">{batch.total_rows}</td>

                    <td className="px-5 py-4">
                      <span className="rounded-full bg-gray-100 px-3 py-1 text-xs capitalize">
                        {formatStatus(batch.status)}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4">
                      {new Date(batch.created_at).toLocaleDateString("en-US", {
                        timeZone: "America/Denver",
                      })}
                    </td>

                    <td className="px-5 py-4">
                      <Link
                        href={`${base}/${batch.id}`}
                        className="inline-flex items-center gap-2 font-semibold text-[#253471]"
                      >
                        Review
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t p-5 text-sm">
          <span className="text-gray-500">
            Page {result.page} of {totalPages}
          </span>

          <div className="flex gap-4">
            {result.page > 1 && (
              <Link href={`${base}?page=${result.page - 1}`}>
                Previous
              </Link>
            )}

            {result.page < totalPages && (
              <Link href={`${base}?page=${result.page + 1}`}>
                Next
              </Link>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}