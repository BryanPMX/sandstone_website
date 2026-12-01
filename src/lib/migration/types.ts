export const migrationEntities = [
  "contacts",
  "leads",
  "opportunities",
  "pipelines",
  "tags",
  "custom_fields",
] as const;

export type MigrationEntity =
  (typeof migrationEntities)[number];

export type CsvRow = Record<string, string>;

export interface ParsedCsv {
  headers: string[];
  rows: CsvRow[];
}

export interface MigrationBatch {
  id: string;
  source_workspace: string;
  entity_type: MigrationEntity;
  file_name: string;
  file_hash: string;
  status: string;
  headers: string[];
  field_mapping: Record<string, string>;
  revision: number;
  total_rows: number;
  created_at: string;
  updated_at: string;
}

export interface MigrationRow {
  id: string;
  row_number: number;
  raw_data: CsvRow;
  normalized_data: Record<string, unknown>;
  status: string;
  resolution: string;
  validation_errors: unknown[];
  validation_warnings: unknown[];
  duplicate_candidates: unknown[];
  target_id: string | null;
}

export interface MigrationSettings {
  execution_enabled: boolean;
  development_mode: boolean;
  maximum_batch_rows: number;
  execution_chunk_size: number;
}