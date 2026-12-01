import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

export interface ValidationSummary {
  total: number;
  valid: number;
  invalid: number;
  duplicate: number;
}

export async function validateMigrationBatch(
  batchId: string,
  revision: number,
): Promise<ValidationSummary> {
  const { supabase } = await requireOwnerSession();

  if (!Number.isSafeInteger(revision) || revision < 1) {
    throw new Error("Invalid batch revision.");
  }

  const { data, error } = await supabase.rpc(
    "migration_validate_batch",
    {
      p_batch_id: batchId,
      p_expected_revision: revision,
    },
  );

  if (error || !data) {
    console.error("Migration validation failed", error?.code);
    throw new Error("Unable to validate migration batch.");
  }

  return data as ValidationSummary;
}