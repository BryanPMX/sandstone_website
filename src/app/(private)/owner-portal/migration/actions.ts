"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getMigrationBatch, getMigrationSettings } from "@/lib/migration/data";
import { mappingFields } from "@/lib/migration/mapping";
import { saveMigrationMapping } from "@/lib/migration/mapping-data";
import { validateMigrationBatch } from "@/lib/migration/validation-data";
import {
  resolveMigrationRow,
  type MigrationResolution,
} from "@/lib/migration/resolution-data";
import {
  approveMigrationBatch,
  revokeMigrationApproval,
} from "@/lib/migration/approval-data";
import {
  executeMigrationChunk,
  authorizeMigrationRetry,
} from "@/lib/migration/execution-data";
import { rollbackMigrationBatch } from "@/lib/migration/rollback-data";

const base = "/owner-portal/migration";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export async function manageMigrationBatch(form: FormData) {
  const { supabase } = await requireOwnerSession();

  const id = field(form, "batchId");
  const revision = Number(field(form, "revision"));
  const operation = field(form, "operation");

  if (!uuidPattern.test(id)) {
    redirect(base);
  }

  const destination = `${base}/${id}`;

  if (!Number.isSafeInteger(revision) || revision < 1) {
    redirect(`${destination}?error=operation`);
  }

  let failed = false;

  try {
    const batch = await getMigrationBatch(id);

    if (!batch || batch.revision !== revision) {
      throw new Error("Stale migration batch.");
    }

    switch (operation) {
      case "mapping": {
        const mapping: Record<string, string> = {};

        for (const key of mappingFields[batch.entity_type]) {
          const header = field(form, `mapping:${key}`);

          if (header) {
            mapping[key] = header;
          }
        }

        await saveMigrationMapping(id, revision, mapping);
        break;
      }

      case "validate":
        await validateMigrationBatch(id, revision);
        break;

      case "resolve": {
        const resolution = field(form, "resolution");

        if (!["create", "link_existing", "skip"].includes(resolution)) {
          throw new Error("Invalid resolution.");
        }

        await resolveMigrationRow({
          batchId: id,
          rowId: field(form, "rowId"),
          revision,
          resolution: resolution as MigrationResolution,
          targetId:
            resolution === "link_existing"
              ? field(form, "targetId")
              : null,
          reason: field(form, "reason"),
        });

        break;
      }

      case "approve":
        await approveMigrationBatch(
          id,
          revision,
          field(form, "confirmation"),
        );
        break;

      case "revoke":
        await revokeMigrationApproval(id, revision);
        break;

      case "cancel": {
        if (field(form, "confirmation") !== "CANCEL BATCH") {
          throw new Error("Confirmation required.");
        }

        const { error } = await supabase.rpc(
          "migration_cancel_batch",
          {
            p_batch_id: id,
            p_expected_revision: revision,
          },
        );

        if (error) {
          throw new Error("Cancellation rejected.");
        }

        break;
      }

      case "execute":
      case "retry":
      case "rollback": {
        const settings = await getMigrationSettings();

        if (!settings.execution_enabled || settings.development_mode) {
          throw new Error("Migration execution disabled.");
        }

        const confirmation = field(form, "confirmation");

        if (operation === "execute") {
          if (confirmation !== "EXECUTE IMPORT") {
            throw new Error("Confirmation required.");
          }

          await executeMigrationChunk(id, revision);
        } else if (operation === "retry") {
          await authorizeMigrationRetry(id, revision, confirmation);
        } else {
          await rollbackMigrationBatch(id, revision, confirmation);
        }

        break;
      }

      default:
        throw new Error("Unsupported operation.");
    }
  } catch {
    failed = true;
  }

  revalidatePath(base);
  revalidatePath(destination);

  redirect(
    `${destination}?${failed ? "error=operation" : "success=1"}`,
  );
}