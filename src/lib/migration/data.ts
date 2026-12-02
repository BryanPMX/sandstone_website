import "server-only";
import { cache } from "react";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import type {
  MigrationBatch,
  MigrationRow,
  MigrationSettings,
} from "./types";

const batchColumns = [
  "id",
  "source_workspace",
  "entity_type",
  "file_name",
  "file_hash",
  "status",
  "headers",
  "field_mapping",
  "revision",
  "total_rows",
  "created_at",
  "updated_at",
].join(",");

export const getMigrationSettings = cache(async () => {
  const { supabase } = await requireOwnerSession();

  const { data, error } = await supabase
    .from("migration_settings")
    .select(
      "execution_enabled,development_mode,maximum_batch_rows,execution_chunk_size",
    )
    .eq("singleton", true)
    .single();

  if (error || !data) {
    throw new Error("Unable to load migration settings.");
  }

  return data as MigrationSettings;
});

export async function getMigrationBatches(page = 1) {
  const { supabase } = await requireOwnerSession();

  const safePage = Number.isSafeInteger(page)
    ? Math.max(1, Math.min(page, 10000))
    : 1;

  const offset = (safePage - 1) * 25;

  const { data, error, count } = await supabase
    .from("migration_batches")
    .select(batchColumns, { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + 24);

  if (error) {
    throw new Error("Unable to load migration batches.");
  }

  return {
    batches: (data ?? []) as unknown as MigrationBatch[],
    total: count ?? 0,
    page: safePage,
  };
}

export async function getMigrationBatch(id: string) {
  const { supabase } = await requireOwnerSession();

  const { data, error } = await supabase
    .from("migration_batches")
    .select(batchColumns)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new Error("Unable to load migration batch.");
  }

  return data as unknown as MigrationBatch | null;
}

export async function getMigrationRows(
  batchId: string,
  page = 1,
) {
  const { supabase } = await requireOwnerSession();

  const safePage = Number.isSafeInteger(page)
    ? Math.max(1, Math.min(page, 100))
    : 1;

  const offset = (safePage - 1) * 50;

  const { data, error, count } = await supabase
    .from("migration_rows")
    .select(
      "id,row_number,raw_data,normalized_data,status,resolution,validation_errors,validation_warnings,duplicate_candidates,target_id",
      { count: "exact" },
    )
    .eq("batch_id", batchId)
    .order("row_number")
    .range(offset, offset + 49);

  if (error) {
    throw new Error("Unable to load migration rows.");
  }

  return {
    rows: (data ?? []) as MigrationRow[],
    total: count ?? 0,
    page: safePage,
  };
}