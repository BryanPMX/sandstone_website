import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getMigrationBatch } from "./data";
import { validateMapping } from "./mapping";

export async function saveMigrationMapping(
  batchId: string,
  revision: number,
  mapping: Record<string, string>,
): Promise<number> {
  const { supabase } = await requireOwnerSession();

  if (!Number.isSafeInteger(revision) || revision < 1) {
    throw new Error("Invalid batch revision.");
  }

  const batch = await getMigrationBatch(batchId);

  if (!batch) {
    throw new Error("Migration batch not found.");
  }

  validateMapping(
    batch.entity_type,
    batch.headers,
    mapping,
  );

  const { data, error } = await supabase.rpc(
    "migration_save_mapping",
    {
      p_batch_id: batchId,
      p_expected_revision: revision,
      p_mapping: mapping,
    },
  );

  if (error || typeof data !== "number") {
    console.error("Migration mapping failed", error?.code);

    throw new Error(
      "Unable to save mapping. Refresh the batch and try again.",
    );
  }

  return data;
}