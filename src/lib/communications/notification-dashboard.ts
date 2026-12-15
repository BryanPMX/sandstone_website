import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { createCommunicationDatabase } from "@/lib/communications/database";
import { getNotificationConfig } from "@/lib/communications/notification-config";

const deliveryStatuses = [
  "pending",
  "processing",
  "accepted",
  "sent",
  "delivered",
  "delayed",
  "failed",
  "blocked",
  "uncertain",
  "bounced",
  "complained",
  "suppressed",
  "expired",
] as const;

const reminderTypes = [
  "showing",
  "task",
  "inspection",
  "financing",
  "closing",
] as const;

type DeliveryStatus = (typeof deliveryStatuses)[number];
type ReminderType = (typeof reminderTypes)[number];

export type WorkerRun = {
  trigger_source: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  processed: number;
  accepted: number;
  blocked: number;
  failed: number;
  retried: number;
  uncertain: number;
};

function checkedCount(result: {
  count: number | null;
  error: unknown;
}): number {
  if (
    result.error ||
    typeof result.count !== "number" ||
    !Number.isSafeInteger(result.count) ||
    result.count < 0
  ) {
    throw new Error("Notification dashboard count unavailable");
  }

  return result.count;
}

export async function getNotificationDashboard() {
  await requireOwnerSession();

  const db = createCommunicationDatabase();
  const config = getNotificationConfig();

  const now = new Date();

  const oneHourAgo = new Date(
    now.getTime() - 60 * 60 * 1000
  ).toISOString();

  const oneDayAgo = new Date(
    now.getTime() - 24 * 60 * 60 * 1000
  ).toISOString();

  const [
    controls,
    scheduler,
    lease,
    runs,
    suppressions,
    attempts,
    remindersToday,
    pendingSms,
    totalEmail,
  ] = await Promise.all([
    db
      .from("portal_notification_controls")
      .select(
        "email_enabled,sms_enabled,emergency_shutdown,email_hourly_limit,sms_hourly_limit,updated_at"
      )
      .eq("id", 1)
      .single(),

    db
      .from("portal_notification_scheduler_controls")
      .select("scheduling_enabled,updated_at")
      .eq("id", 1)
      .single(),

    db
      .from("portal_notification_worker_lease")
      .select("acquired_at,expires_at")
      .eq("id", 1)
      .single(),

    db
      .from("portal_notification_worker_runs")
      .select(
        "trigger_source,status,started_at,finished_at,processed,accepted,blocked,failed,retried,uncertain"
      )
      .order("started_at", { ascending: false })
      .limit(20),

    db
      .from("portal_notification_suppressions")
      .select("id", { count: "exact", head: true })
      .eq("channel", "email")
      .eq("active", true),

    db
      .from("portal_notification_attempts")
      .select("id", { count: "exact", head: true })
      .eq("channel", "email")
      .gte("authorized_at", oneHourAgo),

    db
      .from("portal_notification_reminders")
      .select("id", { count: "exact", head: true })
      .gte("created_at", oneDayAgo),

    db
      .from("portal_notification_deliveries")
      .select("id", { count: "exact", head: true })
      .eq("channel", "sms")
      .in("status", ["pending", "processing"]),

    db
      .from("portal_notification_deliveries")
      .select("id", { count: "exact", head: true })
      .eq("channel", "email"),
  ]);

  if (
    controls.error ||
    !controls.data ||
    scheduler.error ||
    !scheduler.data ||
    lease.error ||
    !lease.data ||
    runs.error ||
    !runs.data
  ) {
    throw new Error("Notification dashboard unavailable");
  }

  const deliveryEntries = await Promise.all(
    deliveryStatuses.map(async (status) => {
      const result = await db
        .from("portal_notification_deliveries")
        .select("id", { count: "exact", head: true })
        .eq("channel", "email")
        .eq("status", status);

      return [status, checkedCount(result)] as const;
    })
  );

  const reminderEntries = await Promise.all(
    reminderTypes.map(async (sourceType) => {
      const result = await db
        .from("portal_notification_reminders")
        .select("id", { count: "exact", head: true })
        .eq("source_type", sourceType);

      return [sourceType, checkedCount(result)] as const;
    })
  );

  const deliveryCounts = Object.fromEntries(
    deliveryEntries
  ) as Record<DeliveryStatus, number>;

  const reminderCounts = Object.fromEntries(
    reminderEntries
  ) as Record<ReminderType, number>;

  const workerEnabled =
    process.env.SANDSTONE_NOTIFICATION_WORKER_ENABLED === "true";

  const cronEnabled =
    process.env.SANDSTONE_NOTIFICATION_CRON_ENABLED === "true";

  const cronSecretConfigured = Boolean(
    process.env.CRON_SECRET?.trim() &&
    process.env.CRON_SECRET.trim().length >= 32
  );

  const manualSecretConfigured = Boolean(
    process.env.SANDSTONE_NOTIFICATION_WORKER_SECRET?.trim() &&
    process.env.SANDSTONE_NOTIFICATION_WORKER_SECRET.trim().length >= 32
  );

  const providerConfigured = Boolean(
    config.resend.apiKey &&
    config.resend.from &&
    config.resend.webhookSecret
  );

  const leaseExpiresAt = lease.data.expires_at;

  const workerLeaseActive = Boolean(
    leaseExpiresAt &&
    new Date(leaseExpiresAt).getTime() > now.getTime()
  );

  return {
    capturedAt: now.toISOString(),

    controls: {
      emailEnabled: controls.data.email_enabled === true,
      smsEnabled: controls.data.sms_enabled === true,
      emergencyShutdown:
        controls.data.emergency_shutdown === true,
      emailHourlyLimit: Number(
        controls.data.email_hourly_limit
      ),
      schedulingEnabled:
        scheduler.data.scheduling_enabled === true,
    },

    readiness: {
      providerConfigured,
      emailEnvironmentEnabled: config.emailEnabled,
      workerEnabled,
      cronEnabled,
      cronSecretConfigured,
      manualSecretConfigured,
    },

    workerLeaseActive,

    workerLeaseExpiresAt:
      workerLeaseActive ? leaseExpiresAt : null,

    deliveryCounts,
    reminderCounts,

    totalEmail: checkedCount(totalEmail),

    remindersLast24Hours:
      checkedCount(remindersToday),

    activeEmailSuppressions:
      checkedCount(suppressions),

    emailAttemptsLastHour:
      checkedCount(attempts),

    pendingSms:
      checkedCount(pendingSms),

    recentRuns: runs.data as WorkerRun[],
  };
}