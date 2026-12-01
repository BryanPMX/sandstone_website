import "server-only";

import { createHash } from "node:crypto";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { MAX_CSV_BYTES, parseCsv } from "./csv";
import { migrationEntities, type MigrationEntity } from "./types";
import { getMigrationSettings } from "./data";

export async function stageMigrationUpload(
  formData: FormData,
): Promise<string> {
  const { supabase } = await requireOwnerSession();

  const workspace = formData.get("workspace");
  const entity = formData.get("entity");
  const file = formData.get("file");

  if (
    typeof workspace !== "string" ||
    !workspace.trim() ||
    workspace.trim().length > 200
  ) {
    throw new Error("Enter a valid source workspace identifier.");
  }

  if (
    typeof entity !== "string" ||
    !migrationEntities.includes(entity as MigrationEntity)
  ) {
    throw new Error("Select a valid migration entity.");
  }

  if (!(file instanceof File)) {
    throw new Error("Select a CSV file.");
  }

  if (
    !file.name.toLowerCase().endsWith(".csv") ||
    file.name.length > 255 ||
    file.size === 0 ||
    file.size > MAX_CSV_BYTES
  ) {
    throw new Error("Select a nonempty CSV file under 5 MB.");
  }

  const settings = await getMigrationSettings();
  const bytes = Buffer.from(await file.arrayBuffer());

  let text: string;

  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("CSV must use UTF-8 encoding.");
  }

  const parsed = parseCsv(text, settings.maximum_batch_rows);
  const hash = createHash("sha256").update(bytes).digest("hex");

  const { data, error } = await supabase.rpc(
    "migration_create_batch",
    {
      p_workspace: workspace.trim(),
      p_entity_type: entity,
      p_file_name: file.name,
      p_file_hash: hash,
      p_headers: parsed.headers,
      p_rows: parsed.rows,
    },
  );

  if (error || typeof data !== "string") {
    console.error("Migration staging failed", error?.code);
    throw new Error("Unable to stage the migration batch.");
  }

  return data;
}