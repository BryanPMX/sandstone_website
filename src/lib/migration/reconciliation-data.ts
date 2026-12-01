import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

const rowStatuses = [
  "pending",
  "valid",
  "invalid",
  "duplicate",
  "skipped",
  "imported",
  "failed",
  "rolled_back",
  "rollback_conflict",
] as const;

const changeStatuses = [
  "pending",
  "reverted",
  "preserved",
  "conflict",
  "not_applicable",
] as const;

export type MigrationRowStatus = (typeof rowStatuses)[number];

export type MigrationReconciliation = {
  batchId: string;
  revision: number;
  status: string;
  expectedRows: number;
  actualRows: number;
  rowCounts: Record<MigrationRowStatus, number>;
  changeCounts: Record<(typeof changeStatuses)[number], number>;
  activeLinks: number;
  revokedLinks: number;
  rowCountMatches: boolean;
  requiresReview: boolean;
};

function validateBatchId(batchId: string) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      batchId,
    )
  ) {
    throw new Error("Invalid migration batch ID.");
  }
}

function pageRange(page: number) {
  const safePage = Number.isSafeInteger(page)
    ? Math.min(10000, Math.max(1, page))
    : 1;

  return {
    page: safePage,
    from: (safePage - 1) * 50,
    to: safePage * 50 - 1,
  };
}

export async function getMigrationReconciliation(
  batchId: string,
): Promise<MigrationReconciliation> {
  validateBatchId(batchId);

  const { supabase } = await requireOwnerSession();

  const { data: batch, error: batchError } = await supabase
    .from("migration_batches")
    .select("id, revision, status, total_rows")
    .eq("id", batchId)
    .single();

  if (batchError || !batch) {
    throw new Error("Migration batch unavailable.");
  }

  const rowCounts = Object.fromEntries(
    await Promise.all(
      rowStatuses.map(async (status) => {
        const { count, error } = await supabase
          .from("migration_rows")
          .select("id", { count: "exact", head: true })
          .eq("batch_id", batchId)
          .eq("status", status);

        if (error || count === null) {
          throw new Error("Unable to reconcile migration rows.");
        }

        return [status, count] as const;
      }),
    ),
  ) as Record<MigrationRowStatus, number>;

  const changeCounts = Object.fromEntries(
    await Promise.all(
      changeStatuses.map(async (status) => {
        const { count, error } = await supabase
          .from("migration_changes")
          .select("id", { count: "exact", head: true })
          .eq("batch_id", batchId)
          .eq("rollback_status", status);

        if (error || count === null) {
          throw new Error("Unable to reconcile migration changes.");
        }

        return [status, count] as const;
      }),
    ),
  ) as MigrationReconciliation["changeCounts"];

  const [active, revoked] = await Promise.all([
    supabase
      .from("migration_entity_links")
      .select("id", { count: "exact", head: true })
      .eq("batch_id", batchId)
      .is("revoked_at", null),

    supabase
      .from("migration_entity_links")
      .select("id", { count: "exact", head: true })
      .eq("batch_id", batchId)
      .not("revoked_at", "is", null),
  ]);

  if (
    active.error ||
    revoked.error ||
    active.count === null ||
    revoked.count === null
  ) {
    throw new Error("Unable to reconcile external identifiers.");
  }

  const { data: current, error: currentError } = await supabase
    .from("migration_batches")
    .select("revision, status")
    .eq("id", batchId)
    .single();

  if (
    currentError ||
    !current ||
    current.revision !== batch.revision ||
    current.status !== batch.status
  ) {
    throw new Error("Batch changed during reconciliation. Refresh.");
  }

  const actualRows = Object.values(rowCounts).reduce(
    (total, count) => total + count,
    0,
  );

  const rowCountMatches = actualRows === batch.total_rows;

  return {
    batchId,
    revision: batch.revision,
    status: batch.status,
    expectedRows: batch.total_rows,
    actualRows,
    rowCounts,
    changeCounts,
    activeLinks: active.count,
    revokedLinks: revoked.count,
    rowCountMatches,
    requiresReview:
      !rowCountMatches ||
      rowCounts.invalid > 0 ||
      rowCounts.duplicate > 0 ||
      rowCounts.failed > 0 ||
      rowCounts.rollback_conflict > 0 ||
      changeCounts.conflict > 0,
  };
}

export async function getMigrationAuditHistory(
  batchId: string,
  page = 1,
) {
  validateBatchId(batchId);

  const { supabase } = await requireOwnerSession();
  const range = pageRange(page);

  const { data, error, count } = await supabase
    .from("migration_audit_events")
    .select(
      "id, row_id, actor_id, action, details, created_at",
      { count: "exact" },
    )
    .eq("batch_id", batchId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(range.from, range.to);

  if (error) {
    throw new Error("Unable to load migration audit history.");
  }

  return {
    events: data ?? [],
    total: count ?? 0,
    page: range.page,
    pageSize: 50,
  };
}

export async function getMigrationChangeHistory(
  batchId: string,
  page = 1,
) {
  validateBatchId(batchId);

  const { supabase } = await requireOwnerSession();
  const range = pageRange(page);

  const { data, error, count } = await supabase
    .from("migration_changes")
    .select(
      "id, row_id, target_table, target_id, operation, rollback_status, rollback_reason, created_at, rolled_back_at",
      { count: "exact" },
    )
    .eq("batch_id", batchId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(range.from, range.to);

  if (error) {
    throw new Error("Unable to load migration change history.");
  }

  return {
    changes: data ?? [],
    total: count ?? 0,
    page: range.page,
    pageSize: 50,
  };
}

export async function getMigrationExternalLinks(
  batchId: string,
  page = 1,
) {
  validateBatchId(batchId);

  const { supabase } = await requireOwnerSession();
  const range = pageRange(page);

  const { data, error, count } = await supabase
    .from("migration_entity_links")
    .select(
      "id, entity_type, external_id, target_id, created_at, revoked_at",
      { count: "exact" },
    )
    .eq("batch_id", batchId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(range.from, range.to);

  if (error) {
    throw new Error("Unable to load external identifiers.");
  }

  return {
    links: data ?? [],
    total: count ?? 0,
    page: range.page,
    pageSize: 50,
  };
}

export async function getMigrationReviewRows(
  batchId: string,
  page = 1,
) {
  validateBatchId(batchId);

  const { supabase } = await requireOwnerSession();
  const range = pageRange(page);

  const { data, error, count } = await supabase
    .from("migration_rows")
    .select(
      "id, row_number, external_id, status, resolution, validation_errors, validation_warnings, target_id, processed_at",
      { count: "exact" },
    )
    .eq("batch_id", batchId)
    .in("status", [
      "invalid",
      "duplicate",
      "failed",
      "rollback_conflict",
    ])
    .order("row_number", { ascending: true })
    .range(range.from, range.to);

  if (error) {
    throw new Error("Unable to load migration review rows.");
  }

  return {
    rows: data ?? [],
    total: count ?? 0,
    page: range.page,
    pageSize: 50,
  };
}