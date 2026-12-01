import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

export type MigrationResolution =
  | "create"
  | "link_existing"
  | "skip";

export interface ResolutionResult {
  row_id: string;
  status: string;
  resolution: MigrationResolution;
  target_id: string | null;
  revision: number;
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function resolveMigrationRow(input: {
  batchId: string;
  rowId: string;
  revision: number;
  resolution: MigrationResolution;
  targetId?: string | null;
  reason: string;
}): Promise<ResolutionResult> {
  const { supabase } = await requireOwnerSession();

  if (
    !uuidPattern.test(input.batchId) ||
    !uuidPattern.test(input.rowId) ||
    !Number.isSafeInteger(input.revision) ||
    input.revision < 1
  ) {
    throw new Error("Invalid migration row.");
  }

  if (
    !["create", "link_existing", "skip"].includes(
      input.resolution,
    )
  ) {
    throw new Error("Invalid resolution.");
  }

  const reason = input.reason.trim();

  if (!reason || reason.length > 500) {
    throw new Error("Enter a resolution reason.");
  }

  if (
    input.resolution === "link_existing" &&
    (!input.targetId || !uuidPattern.test(input.targetId))
  ) {
    throw new Error("Select a valid existing record.");
  }

  if (
    input.resolution !== "link_existing" &&
    input.targetId
  ) {
    throw new Error("Unexpected target record.");
  }

  const { data, error } = await supabase.rpc(
    "migration_resolve_row",
    {
      p_batch_id: input.batchId,
      p_row_id: input.rowId,
      p_expected_revision: input.revision,
      p_resolution: input.resolution,
      p_target_id: input.targetId ?? null,
      p_reason: reason,
    },
  );

  if (error || !data) {
    console.error("Migration resolution failed", error?.code);

    if (error?.code === "40001") {
      throw new Error(
        "The batch changed. Refresh before continuing.",
      );
    }

    throw new Error("Unable to resolve migration row.");
  }

  return data as ResolutionResult;
}