import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getMigrationBatch } from "@/lib/migration/data";
import { getMigrationReconciliation } from "@/lib/migration/reconciliation-data";
import { buildMigrationCsv } from "@/lib/migration/export";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const maxExportRows = 25000;
const pageSize = 500;

const responseHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { supabase } = await requireOwnerSession();

  const { id } = await context.params;

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return new Response("Not found", {
      status: 404,
      headers: responseHeaders,
    });
  }

  const type = new URL(request.url).searchParams.get("type");

  if (!type || !["summary", "review", "changes", "links"].includes(type)) {
    return new Response("Unsupported report", {
      status: 400,
      headers: responseHeaders,
    });
  }

  const batch = await getMigrationBatch(id);

  if (!batch) {
    return new Response("Not found", {
      status: 404,
      headers: responseHeaders,
    });
  }

  try {
    let headers: string[] = [];
    const rows: unknown[][] = [];

    if (type === "summary") {
      const report = await getMigrationReconciliation(id);

      headers = ["metric", "value"];

      rows.push(
        ["batch_id", id],
        ["revision", report.revision],
        ["status", report.status],
        ["expected_rows", report.expectedRows],
        ["actual_rows", report.actualRows],
        ["row_count_matches", report.rowCountMatches],
        ["active_links", report.activeLinks],
        ["revoked_links", report.revokedLinks],
        ["requires_review", report.requiresReview],
        ...Object.entries(report.rowCounts).map(
          ([key, value]) => [`rows_${key}`, value],
        ),
        ...Object.entries(report.changeCounts).map(
          ([key, value]) => [`changes_${key}`, value],
        ),
      );
    } else {
      for (let offset = 0; offset <= maxExportRows; offset += pageSize) {
        let received = 0;

        if (type === "review") {
          headers = [
            "row_number",
            "status",
            "resolution",
            "target_id",
            "error_count",
            "warning_count",
          ];

          const { data, error } = await supabase
            .from("migration_rows")
            .select(
              "row_number,status,resolution,target_id,validation_errors,validation_warnings",
            )
            .eq("batch_id", id)
            .in("status", [
              "invalid",
              "duplicate",
              "failed",
              "rollback_conflict",
            ])
            .order("row_number", { ascending: true })
            .range(offset, offset + pageSize - 1);

          if (error) throw error;

          received = data.length;

          for (const row of data) {
            rows.push([
              row.row_number,
              row.status,
              row.resolution,
              row.target_id,
              Array.isArray(row.validation_errors)
                ? row.validation_errors.length
                : 0,
              Array.isArray(row.validation_warnings)
                ? row.validation_warnings.length
                : 0,
            ]);
          }
        } else if (type === "changes") {
          headers = [
            "change_id",
            "row_id",
            "target_table",
            "target_id",
            "operation",
            "rollback_status",
            "created_at",
            "rolled_back_at",
          ];

          const { data, error } = await supabase
            .from("migration_changes")
            .select(
              "id,row_id,target_table,target_id,operation,rollback_status,created_at,rolled_back_at",
            )
            .eq("batch_id", id)
            .order("id", { ascending: true })
            .range(offset, offset + pageSize - 1);

          if (error) throw error;

          received = data.length;

          for (const change of data) {
            rows.push([
              change.id,
              change.row_id,
              change.target_table,
              change.target_id,
              change.operation,
              change.rollback_status,
              change.created_at,
              change.rolled_back_at,
            ]);
          }
        } else {
          headers = [
            "entity_type",
            "external_id",
            "target_id",
            "created_at",
            "revoked_at",
          ];

          const { data, error } = await supabase
            .from("migration_entity_links")
            .select(
              "entity_type,external_id,target_id,created_at,revoked_at",
            )
            .eq("batch_id", id)
            .order("id", { ascending: true })
            .range(offset, offset + pageSize - 1);

          if (error) throw error;

          received = data.length;

          for (const link of data) {
            rows.push([
              link.entity_type,
              link.external_id,
              link.target_id,
              link.created_at,
              link.revoked_at,
            ]);
          }
        }

        if (rows.length > maxExportRows) {
          return new Response("Report exceeds export limit", {
            status: 413,
            headers: responseHeaders,
          });
        }

        if (received < pageSize) break;
      }
    }

    const current = await getMigrationBatch(id);

    if (
      !current ||
      current.revision !== batch.revision ||
      current.status !== batch.status
    ) {
      return new Response("Batch changed. Refresh and retry.", {
        status: 409,
        headers: responseHeaders,
      });
    }

    return new Response(buildMigrationCsv(headers, rows), {
      headers: {
        ...responseHeaders,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition":
          `attachment; filename="migration-${id}-${type}.csv"`,
      },
    });
  } catch {
    return new Response("Unable to generate migration report", {
      status: 500,
      headers: responseHeaders,
    });
  }
}