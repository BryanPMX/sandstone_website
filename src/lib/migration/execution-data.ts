import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

export type MigrationExecutionProgress = {
  batch_id: string;
  entity_type: string;
  status: string;
  revision: number;
  total: number;
  imported: number;
  remaining: number;
  failed: number;
  skipped: number;
  invalid: number;
  duplicate: number;
  rolled_back: number;
  rollback_conflict: number;
  percent_complete: number;
  started_at: string | null;
  completed_at: string | null;
  approved_at: string | null;
  updated_at: string;
};

function assertRevision(revision: number): void {
  if (!Number.isSafeInteger(revision) || revision < 1) {
    throw new Error("Invalid migration revision.");
  }
}

export async function getMigrationExecutionProgress(
  batchId: string,
): Promise<MigrationExecutionProgress> {
  const { supabase } = await requireOwnerSession();

  const { data, error } = await supabase.rpc(
    "migration_execution_progress",
    { p_batch_id: batchId },
  );

  if (error || !data) {
    console.error("Migration progress rejected", error?.code);
    throw new Error("Unable to retrieve migration progress.");
  }

  return data as MigrationExecutionProgress;
}

export async function executeMigrationChunk(
  batchId: string,
  revision: number,
): Promise<MigrationExecutionProgress> {
  assertRevision(revision);

  const { supabase } = await requireOwnerSession();

  const { data, error } = await supabase.rpc(
    "migration_execute_chunk",
    {
      p_batch_id: batchId,
      p_expected_revision: revision,
    },
  );

  if (error || !data) {
    console.error("Migration execution rejected", error?.code);
    throw new Error("Unable to execute migration chunk.");
  }

  return data as MigrationExecutionProgress;
}

export async function authorizeMigrationRetry(
  batchId: string,
  revision: number,
  confirmation: string,
): Promise<MigrationExecutionProgress> {
  assertRevision(revision);

  if (confirmation !== "RETRY FAILED IMPORT") {
    throw new Error("Explicit retry confirmation required.");
  }

  const { supabase } = await requireOwnerSession();

  const { data, error } = await supabase.rpc(
    "migration_retry_failed",
    {
      p_batch_id: batchId,
      p_expected_revision: revision,
      p_confirmation: confirmation,
    },
  );

  if (error || !data) {
    console.error("Migration retry rejected", error?.code);
    throw new Error("Unable to authorize migration retry.");
  }

  return data as MigrationExecutionProgress;
}