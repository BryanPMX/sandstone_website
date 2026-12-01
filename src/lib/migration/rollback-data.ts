import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

export type MigrationRollbackPreview = {
  batch_id: string;
  revision: number;
  status: string;
  total_changes: number;
  candidate_removals: number;
  protected_changes: number;
  reverted: number;
  preserved: number;
  conflicts: number;
  pending: number;
  rollback_eligible: boolean;
  communication_safety_preserved: boolean;
  destination_revalidation_required: boolean;
};

export type MigrationRollbackResult = MigrationRollbackPreview & {
  processed: number;
  links_revoked: number;
};

function validateInput(batchId: string, revision: number) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      batchId,
    )
  ) {
    throw new Error("Invalid migration batch ID.");
  }

  if (!Number.isSafeInteger(revision) || revision < 1) {
    throw new Error("Invalid migration revision.");
  }
}

export async function getMigrationRollbackPreview(
  batchId: string,
  revision: number,
): Promise<MigrationRollbackPreview> {
  validateInput(batchId, revision);

  const { supabase } = await requireOwnerSession();

  const { data, error } = await supabase.rpc(
    "migration_rollback_preview",
    {
      p_batch_id: batchId,
      p_expected_revision: revision,
    },
  );

  if (error || !data) {
    console.error("Migration rollback preview failed", error?.code);
    throw new Error("Unable to load rollback preview.");
  }

  return data as MigrationRollbackPreview;
}

export async function rollbackMigrationBatch(
  batchId: string,
  revision: number,
  confirmation: string,
): Promise<MigrationRollbackResult> {
  validateInput(batchId, revision);

  if (confirmation !== "ROLLBACK IMPORT") {
    throw new Error("Explicit rollback confirmation is required.");
  }

  const { supabase } = await requireOwnerSession();

  const { data, error } = await supabase.rpc(
    "migration_rollback_batch",
    {
      p_batch_id: batchId,
      p_expected_revision: revision,
      p_confirmation: confirmation,
    },
  );

  if (error || !data) {
    console.error("Migration rollback failed", error?.code);

    if (error?.code === "40001") {
      throw new Error("The batch changed. Refresh before continuing.");
    }

    if (error?.code === "42501") {
      throw new Error("Rollback is disabled or unauthorized.");
    }

    throw new Error("Unable to process rollback.");
  }

  return data as MigrationRollbackResult;
}