import "server-only";

import { createCommunicationDatabase } from "./database";
import { runNotificationEmailWorker } from "./notification-worker";

type TriggerSource = "cron" | "manual";

type WorkerSummary = Awaited<
  ReturnType<typeof runNotificationEmailWorker>
>;

type RunResult =
  | {
      status: "skipped";
      reason: "scheduler_disabled_or_worker_busy";
    }
  | {
      status: "disabled";
      recovered: number;
      reconciled: number;
    }
  | {
      status: "completed";
      recovered: number;
      reconciled: number;
      summary: WorkerSummary;
    };

function safeCount(value: unknown): number {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 1000
    ? value
    : 0;
}

export async function runScheduledNotifications(
  source: TriggerSource
): Promise<RunResult> {
  const db = createCommunicationDatabase();

  const acquisition = await db.rpc(
    "portal_notification_acquire_worker",
    { p_trigger_source: source }
  );

  if (acquisition.error) {
    throw new Error("Notification lease acquisition failed");
  }

  if (!acquisition.data) {
    return {
      status: "skipped",
      reason: "scheduler_disabled_or_worker_busy",
    };
  }

  const token = acquisition.data;

  if (
    typeof token !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      token
    )
  ) {
    throw new Error("Invalid notification lease");
  }

  let runStatus: "completed" | "disabled" | "failed" =
    "failed";

  let errorCode: string | null = "worker_execution_failed";

  let summary: WorkerSummary | undefined;

  try {
    // Recovery and reconciliation are safe even when
    // outbound delivery is disabled.

    const recovery = await db.rpc(
      "portal_notification_recover_deliveries"
    );

    if (recovery.error) {
      throw new Error("Notification recovery failed");
    }

    const reconciliation = await db.rpc(
      "portal_notification_reconcile_pending_email",
      { p_limit: 100 }
    );

    if (reconciliation.error) {
      throw new Error("Notification reconciliation failed");
    }

    const readiness = await db.rpc(
      "portal_notification_email_ready"
    );

    if (readiness.error) {
      throw new Error("Notification readiness check failed");
    }

    const recovered = safeCount(recovery.data);
    const reconciled = safeCount(reconciliation.data);

    if (readiness.data !== true) {
      runStatus = "disabled";
      errorCode = null;

      return {
        status: "disabled",
        recovered,
        reconciled,
      };
    }

    // Existing worker retains all recipient authorization,
    // rate limits, suppression and provider safety checks.

    // Remove reminders whose source is no longer valid.
    const staleReminders = await db.rpc(
      "portal_notification_cancel_stale_reminders"
    );

    if (staleReminders.error) {
      throw new Error("Notification reminder cleanup failed");
    }

    // Generate reminders inside the existing worker lease.
    const reminders = await db.rpc(
      "portal_notification_generate_reminders",
      { p_limit: 50 }
    );

    if (reminders.error) {
      throw new Error("Notification reminder generation failed");
    }

    summary = await runNotificationEmailWorker(2);

    if (summary.disabled) {
      runStatus = "disabled";
      errorCode = null;

      return {
        status: "disabled",
        recovered,
        reconciled,
      };
    }

    runStatus = "completed";
    errorCode = null;

    return {
      status: "completed",
      recovered,
      reconciled,
      summary,
    };
  } finally {
    const completion = await db.rpc(
      "portal_notification_finish_worker",
      {
        p_token: token,
        p_status: runStatus,
        p_processed: safeCount(summary?.processed),
        p_accepted: safeCount(summary?.accepted),
        p_blocked: safeCount(summary?.blocked),
        p_failed: safeCount(summary?.failed),
        p_retried: safeCount(summary?.retry),
        p_uncertain: safeCount(summary?.uncertain),
        p_error_code: errorCode,
      }
    );

    if (completion.error || completion.data !== true) {
      throw new Error("Notification run completion failed");
    }
  }
}