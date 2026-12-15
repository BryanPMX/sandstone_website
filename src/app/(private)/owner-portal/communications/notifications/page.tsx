import Link from "next/link";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getNotificationDashboard } from "@/lib/communications/notification-dashboard";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const numberFormat = new Intl.NumberFormat("en-US");

const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Denver",
});

function formatDate(value: string | null): string {
  if (!value) return "Not available";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Not available"
    : dateFormat.format(date);
}

function formatNumber(value: number): string {
  return numberFormat.format(value);
}

function Metric({
  label,
  value,
  description,
}: {
  label: string;
  value: number;
  description?: string;
}) {
  return (
    <div className="rounded-xl border border-[#e5dfd7] bg-white p-5">
      <p className="text-sm font-medium text-gray-600">
        {label}
      </p>

      <p className="mt-2 text-3xl font-semibold tabular-nums text-[#253471]">
        {formatNumber(value)}
      </p>

      {description && (
        <p className="mt-2 text-xs leading-relaxed text-gray-500">
          {description}
        </p>
      )}
    </div>
  );
}

function StatusRow({
  label,
  value,
  warning = false,
}: {
  label: string;
  value: string;
  warning?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <dt className="text-sm text-gray-600">
        {label}
      </dt>

      <dd
        className={
          warning
            ? "rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900"
            : "rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700"
        }
      >
        {value}
      </dd>
    </div>
  );
}

function enabledLabel(value: boolean): string {
  return value ? "Enabled" : "Disabled";
}

function configuredLabel(value: boolean): string {
  return value ? "Configured" : "Not configured";
}

function statusLabel(value: string): string {
  return value
    .replaceAll("_", " ")
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

export default async function NotificationDashboardPage() {
  await requireOwnerSession();

  let dashboard: Awaited<
    ReturnType<typeof getNotificationDashboard>
  >;

  try {
    dashboard = await getNotificationDashboard();
  } catch {
    return (
      <div className="space-y-6">
        <Link
          href="/owner-portal/communications"
          className="text-sm text-[#253471] underline"
        >
          Back to communications
        </Link>

        <header className="rounded-2xl bg-[#253471] p-7 text-white">
          <h1 className="text-3xl font-semibold">
            Notification Center
          </h1>
        </header>

        <section
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-5"
        >
          <h2 className="font-semibold text-amber-900">
            Notification statistics are temporarily unavailable
          </h2>

          <p className="mt-2 text-sm text-amber-800">
            The monitoring service could not retrieve its current
            database state. No delivery settings have been changed.
          </p>

          <Link
            href="/owner-portal/communications/notifications"
            className="mt-4 inline-flex rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-medium text-amber-900"
          >
            Try again
          </Link>
        </section>
      </div>
    );
  }

  const {
    controls,
    readiness,
    deliveryCounts,
    reminderCounts,
  } = dashboard;

  const emailAuthorizationReady =
    controls.emailEnabled &&
    !controls.emergencyShutdown &&
    readiness.emailEnvironmentEnabled &&
    readiness.providerConfigured &&
    readiness.workerEnabled;

  const automaticAuthorizationReady =
    emailAuthorizationReady &&
    controls.schedulingEnabled &&
    readiness.cronEnabled &&
    readiness.cronSecretConfigured;

  const hourlyUsagePercent =
    controls.emailHourlyLimit > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              dashboard.emailAttemptsLastHour /
                controls.emailHourlyLimit *
                100
            )
          )
        )
      : 0;

  const reminderTotal = Object.values(
    reminderCounts
  ).reduce((total, count) => total + count, 0);

  const deliveryBreakdown = [
    ["Pending", deliveryCounts.pending],
    ["Processing", deliveryCounts.processing],
    ["Provider accepted", deliveryCounts.accepted],
    ["Sent", deliveryCounts.sent],
    ["Delivered", deliveryCounts.delivered],
    ["Delayed", deliveryCounts.delayed],
    ["Failed", deliveryCounts.failed],
    ["Blocked", deliveryCounts.blocked],
    ["Uncertain", deliveryCounts.uncertain],
    ["Bounced", deliveryCounts.bounced],
    ["Complained", deliveryCounts.complained],
    ["Suppressed", deliveryCounts.suppressed],
    ["Expired", deliveryCounts.expired],
  ] as const;

  return (
    <div className="space-y-6">
      <Link
        href="/owner-portal/communications"
        className="text-sm text-[#253471] underline"
      >
        Back to communications
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#d0ae8c]">
          Sandstone Real Estate Group
        </p>

        <h1 className="mt-3 text-3xl font-semibold">
          Notification Center
        </h1>

        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/80">
          Monitor transactional portal notifications,
          email delivery, reminders and worker activity.
        </p>

        <p className="mt-4 text-xs text-white/70">
          Read-only monitoring. No delivery controls
          can be changed from this page.
        </p>
      </header>

      <section
        className={
          controls.emergencyShutdown
            ? "rounded-xl border border-amber-200 bg-amber-50 p-5"
            : "rounded-xl border border-[#e5dfd7] bg-white p-5"
        }
      >
        <h2 className="font-semibold text-[#253471]">
          {controls.emergencyShutdown
            ? "Emergency shutdown is active"
            : emailAuthorizationReady
              ? "Email authorization conditions are met"
              : "Outbound email is not authorized"}
        </h2>

        <p className="mt-2 text-sm text-gray-700">
          SMS integration is deferred. Provider configuration
          indicators do not confirm successful live delivery.
        </p>

        {controls.smsEnabled && (
          <p className="mt-3 font-semibold text-red-700">
            Warning: the SMS database flag is enabled
            unexpectedly. Review deployment controls.
          </p>
        )}

        {dashboard.pendingSms > 0 && (
          <p className="mt-3 font-semibold text-red-700">
            Warning: {formatNumber(dashboard.pendingSms)}
            {" "}SMS deliveries are pending or processing.
          </p>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-gray-500">
          Snapshot: {formatDate(dashboard.capturedAt)}
          {" "}(Mountain Time)
        </p>

        <a
          href="/owner-portal/communications/notifications"
          className="rounded-lg border bg-white px-4 py-2 text-sm font-semibold text-[#253471]"
        >
          Refresh statistics
        </a>
      </div>

      <section aria-labelledby="email-statistics">
        <h2
          id="email-statistics"
          className="mb-4 text-xl font-semibold text-[#253471]"
        >
          Email delivery overview
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Metric
            label="Pending emails"
            value={deliveryCounts.pending}
            description="Waiting for worker processing."
          />

          <Metric
            label="Delivered emails"
            value={deliveryCounts.delivered}
            description="Current provider-confirmed delivered status."
          />

          <Metric
            label="Failed emails"
            value={deliveryCounts.failed}
          />

          <Metric
            label="Blocked emails"
            value={deliveryCounts.blocked}
          />

          <Metric
            label="Provider accepted"
            value={deliveryCounts.accepted}
            description="Accepted but not confirmed delivered."
          />

          <Metric
            label="Uncertain deliveries"
            value={deliveryCounts.uncertain}
            description="Require review before any retry."
          />

          <Metric
            label="Active email suppressions"
            value={dashboard.activeEmailSuppressions}
            description="Suppression records, not unique recipients."
          />

          <Metric
            label="Total email records"
            value={dashboard.totalEmail}
          />
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="rounded-xl border border-[#e5dfd7] bg-white p-5">
          <h2 className="text-lg font-semibold text-[#253471]">
            Delivery controls
          </h2>

          <dl className="mt-3 divide-y divide-[#e5dfd7]">
            <StatusRow
              label="Database email authorization"
              value={enabledLabel(controls.emailEnabled)}
            />

            <StatusRow
              label="SMS database authorization"
              value={enabledLabel(controls.smsEnabled)}
              warning={controls.smsEnabled}
            />

            <StatusRow
              label="Emergency shutdown"
              value={
                controls.emergencyShutdown
                  ? "Active"
                  : "Inactive"
              }
              warning={controls.emergencyShutdown}
            />

            <StatusRow
              label="Database scheduling"
              value={enabledLabel(
                controls.schedulingEnabled
              )}
            />

            <StatusRow
              label="Worker environment flag"
              value={enabledLabel(readiness.workerEnabled)}
            />

            <StatusRow
              label="Cron environment flag"
              value={enabledLabel(readiness.cronEnabled)}
            />

            <StatusRow
              label="Email environment flag"
              value={enabledLabel(
                readiness.emailEnvironmentEnabled
              )}
            />

            <StatusRow
              label="Automatic authorization conditions"
              value={
                automaticAuthorizationReady
                  ? "Met"
                  : "Not met"
              }
            />
          </dl>
        </section>

        <section className="rounded-xl border border-[#e5dfd7] bg-white p-5">
          <h2 className="text-lg font-semibold text-[#253471]">
            Provider and worker readiness
          </h2>

          <dl className="mt-3 divide-y divide-[#e5dfd7]">
            <StatusRow
              label="Resend configuration"
              value={configuredLabel(
                readiness.providerConfigured
              )}
            />

            <StatusRow
              label="Cron authorization secret"
              value={configuredLabel(
                readiness.cronSecretConfigured
              )}
            />

            <StatusRow
              label="Manual worker authorization secret"
              value={configuredLabel(
                readiness.manualSecretConfigured
              )}
            />

            <StatusRow
              label="Worker lease"
              value={
                dashboard.workerLeaseActive
                  ? "Active"
                  : "Available"
              }
            />

            {dashboard.workerLeaseActive && (
              <StatusRow
                label="Lease expiration"
                value={formatDate(
                  dashboard.workerLeaseExpiresAt
                )}
              />
            )}

            <StatusRow
              label="SMS integration"
              value="Deferred"
            />
          </dl>

          <div className="mt-6 border-t pt-5">
            <h3 className="font-semibold text-[#253471]">
              Hourly email authorization limit
            </h3>

            <p className="mt-2 text-2xl font-semibold tabular-nums text-[#253471]">
              {formatNumber(
                dashboard.emailAttemptsLastHour
              )}
              {" / "}
              {formatNumber(
                controls.emailHourlyLimit
              )}
            </p>

            <div
              role="progressbar"
              aria-label="Hourly email authorization usage"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={hourlyUsagePercent}
              className="mt-3 h-3 overflow-hidden rounded-full bg-gray-100"
            >
              <div
                className="h-full rounded-full bg-[#253471]"
                style={{
                  width: `${hourlyUsagePercent}%`,
                }}
              />
            </div>

            <p className="mt-2 text-xs text-gray-500">
              Authorized attempts during the last 60 minutes.
              This is not the provider account quota.
            </p>
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-[#e5dfd7] bg-white p-5">
        <h2 className="text-lg font-semibold text-[#253471]">
          Automatic reminders
        </h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Metric
            label="Total generated"
            value={reminderTotal}
          />

          <Metric
            label="Generated in last 24 hours"
            value={dashboard.remindersLast24Hours}
          />

          <Metric
            label="Showing reminders"
            value={reminderCounts.showing}
          />

          <Metric
            label="Task and follow-up reminders"
            value={reminderCounts.task}
          />

          <Metric
            label="Inspection reminders"
            value={reminderCounts.inspection}
          />

          <Metric
            label="Financing reminders"
            value={reminderCounts.financing}
          />

          <Metric
            label="Closing reminders"
            value={reminderCounts.closing}
          />
        </div>

        <p className="mt-4 text-xs text-gray-500">
          Counts represent generated reminder records,
          not confirmed email deliveries.
        </p>
      </section>

      <section className="rounded-xl border border-[#e5dfd7] bg-white p-5">
        <h2 className="text-lg font-semibold text-[#253471]">
          Delivery status breakdown
        </h2>

        <dl className="mt-4 grid gap-x-8 sm:grid-cols-2">
          {deliveryBreakdown.map(([label, count]) => (
            <div
              key={label}
              className="flex items-center justify-between border-b border-[#e5dfd7] py-3"
            >
              <dt className="text-sm text-gray-600">
                {label}
              </dt>

              <dd className="font-semibold tabular-nums text-[#253471]">
                {formatNumber(count)}
              </dd>
            </div>
          ))}
        </dl>

        <p className="mt-4 text-xs text-gray-500">
          Counts may briefly differ while the worker
          or provider callbacks update records.
        </p>
      </section>

      <section className="rounded-xl border border-[#e5dfd7] bg-white p-5">
        <h2 className="text-lg font-semibold text-[#253471]">
          Recent worker executions
        </h2>

        <p className="mt-2 text-sm text-gray-500">
          The latest 20 recorded execution attempts.
        </p>

        {dashboard.recentRuns.length === 0 ? (
          <div className="mt-5 rounded-lg border border-dashed p-8 text-center">
            <p className="font-medium text-gray-700">
              No worker executions recorded
            </p>

            <p className="mt-2 text-sm text-gray-500">
              Execution history will appear here when
              the authorized worker runs.
            </p>
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <thead className="border-b bg-gray-50 text-xs text-gray-600">
                <tr>
                  {[
                    "Started",
                    "Finished",
                    "Source",
                    "Status",
                    "Processed",
                    "Accepted",
                    "Blocked",
                    "Failed",
                    "Retried",
                    "Uncertain",
                  ].map((heading) => (
                    <th
                      key={heading}
                      scope="col"
                      className="whitespace-nowrap px-3 py-3 font-semibold"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-[#e5dfd7]">
                {dashboard.recentRuns.map((run, index) => (
                  <tr
                    key={`${run.started_at}-${index}`}
                  >
                    <td className="whitespace-nowrap px-3 py-3">
                      {formatDate(run.started_at)}
                    </td>

                    <td className="whitespace-nowrap px-3 py-3">
                      {formatDate(run.finished_at)}
                    </td>

                    <td className="px-3 py-3">
                      {statusLabel(run.trigger_source)}
                    </td>

                    <td className="px-3 py-3">
                      <span className="rounded-full bg-gray-100 px-2 py-1 text-xs font-semibold">
                        {statusLabel(run.status)}
                      </span>
                    </td>

                    {[
                      run.processed,
                      run.accepted,
                      run.blocked,
                      run.failed,
                      run.retried,
                      run.uncertain,
                    ].map((count, countIndex) => (
                      <td
                        key={countIndex}
                        className="px-3 py-3 tabular-nums"
                      >
                        {formatNumber(count)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <nav
        aria-label="Communication administration"
        className="flex flex-wrap gap-3"
      >
        {[
          [
            "Communication Center",
            "/owner-portal/communications",
          ],
          [
            "Communication readiness",
            "/owner-portal/communications/readiness",
          ],
          [
            "Communication settings",
            "/owner-portal/communications/settings",
          ],
          [
            "Suppression register",
            "/owner-portal/communications/suppressions",
          ],
        ].map(([label, href]) => (
          <Link
            key={href}
            href={href}
            className="rounded-lg border bg-white px-4 py-3 text-sm font-medium text-[#253471]"
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}