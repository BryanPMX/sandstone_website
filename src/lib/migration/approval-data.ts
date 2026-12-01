import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

export interface MigrationPreview {
  batch_id: string;
  entity_type: string;
  revision: number;
  status: string;
  total: number;
  create: number;
  link_existing: number;
  skip: number;
  invalid: number;
  duplicate: number;
  blocked: number;
  warnings: number;
  approval_eligible: boolean;
  execution_enabled: boolean;
  development_mode: boolean;
  marketing_consent_granted: false;
  existing_records_overwritten: false;
  execution_revalidation_required: true;
}

export interface MigrationApproval {
  batch_id: string;
  status: "ready";
  revision: number;
  execution_started: false;
}

function validateRevision(revision: number): void {
  if (!Number.isSafeInteger(revision) || revision < 1) {
    throw new Error("Invalid batch revision.");
  }
}

export async function getMigrationPreview(
  batchId: string,
  revision: number,
): Promise<MigrationPreview> {
  const { supabase } = await requireOwnerSession();

  validateRevision(revision);

  const { data, error } = await supabase.rpc(
    "migration_preview",
    {
      p_batch_id: batchId,
      p_expected_revision: revision,
    },
  );

  if (error || !data) {
    console.error("Migration preview failed", error?.code);
    throw new Error("Unable to preview migration batch.");
  }

  return data as MigrationPreview;
}

export async function approveMigrationBatch(
  batchId: string,
  revision: number,
  confirmation: string,
): Promise<MigrationApproval> {
  const { supabase } = await requireOwnerSession();

  validateRevision(revision);

  if (confirmation !== "APPROVE IMPORT") {
    throw new Error("Explicit import approval is required.");
  }

  const { data, error } = await supabase.rpc(
    "migration_approve_batch",
    {
      p_batch_id: batchId,
      p_expected_revision: revision,
      p_confirmation: confirmation,
    },
  );

  if (error || !data) {
    console.error("Migration approval failed", error?.code);
    throw new Error(
      "Unable to approve migration batch. Refresh and review all rows.",
    );
  }

  return data as MigrationApproval;
}

export async function revokeMigrationApproval(
  batchId: string,
  revision: number,
): Promise<number> {
  const { supabase } = await requireOwnerSession();

  validateRevision(revision);

  const { data, error } = await supabase.rpc(
    "migration_revoke_approval",
    {
      p_batch_id: batchId,
      p_expected_revision: revision,
    },
  );

  if (error || typeof data !== "number") {
    console.error("Migration approval revocation failed", error?.code);
    throw new Error("Unable to revoke migration approval.");
  }

  return data;
}