import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

import { loadCommunicationSettings } from "@/lib/communications/settings-data";

import { CommunicationSafetyControls } from "@/components/communications/CommunicationSafetyControls";

export const dynamic = "force-dynamic";

function Status({
  label,
  enabled,
}: {
  label: string;
  enabled: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b py-3 last:border-b-0">
      <span className="text-sm text-gray-700">{label}</span>

      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
        enabled
          ? "bg-emerald-50 text-emerald-800"
          : "bg-gray-100 text-gray-600"
      }`}>
        {enabled ? "Enabled" : "Disabled"}
      </span>
    </div>
  );
}

export default async function CommunicationSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const data = await loadCommunicationSettings();
  const { settings, channels, environment, audit } = data;
  const { notice } = await searchParams;

  const notices: Record<string, string> = {
    settings_saved: "Delivery rate limit saved.",
    invalid_limit: "Enter a valid limit between 1 and 10,000.",
    settings_rejected: "Settings could not be updated.",
    confirmation_required: "Emergency shutdown requires confirmation.",
    shutdown_rejected: "Shutdown failed. Verify database availability immediately.",
    shutdown_complete: "Database outbound delivery controls are disabled.",
  };

  const message =
    typeof notice === "string" && Object.hasOwn(notices, notice)
      ? notices[notice]
      : "";

  const outboundGateOpen =
    settings.outbound_enabled &&
    !settings.development_mode &&
    environment.outboundEnabled &&
    !environment.developmentMode;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link
        href="/owner-portal/communications"
        className="inline-flex items-center gap-2 text-sm font-medium text-[#253471]"
      >
        <ArrowLeft className="h-4 w-4" />
        Communication Center
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <ShieldCheck className="h-8 w-8 text-[#d0ae8c]" />

        <h1 className="mt-4 text-3xl font-semibold">
          Communication settings
        </h1>

        <p className="mt-2 text-sm text-white/75">
          Administrative delivery controls and safety restrictions.
        </p>
      </header>

      {message && (
        <div
          role="status"
          className="rounded-xl border bg-white p-4 text-sm text-[#253471]"
        >
          {message}
        </div>
      )}

      <section className="rounded-xl border bg-white p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          Global outbound delivery gate
        </p>

        <p className={`mt-2 text-2xl font-semibold ${
          outboundGateOpen ? "text-amber-700" : "text-[#253471]"
        }`}>
          {outboundGateOpen ? "Open" : "Blocked"}
        </p>

        <p className="mt-2 text-sm leading-relaxed text-gray-500">
          Both environment and database controls must permit
          delivery. Individual channel permissions, credentials,
          consent and suppression rules are also enforced.
        </p>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border bg-white p-6">
          <h2 className="mb-3 font-semibold text-[#253471]">
            Database controls
          </h2>

          <Status label="Outbound delivery" enabled={settings.outbound_enabled} />
          <Status label="Email" enabled={settings.email_enabled} />
          <Status label="SMS" enabled={settings.sms_enabled} />
          <Status label="Marketing" enabled={settings.marketing_enabled} />
          <Status label="Development mode" enabled={settings.development_mode} />
        </section>

        <section className="rounded-xl border bg-white p-6">
          <h2 className="mb-3 font-semibold text-[#253471]">
            Environment controls
          </h2>

          <Status label="Outbound delivery" enabled={environment.outboundEnabled} />
          <Status label="Email" enabled={environment.emailEnabled} />
          <Status label="SMS" enabled={environment.smsEnabled} />
          <Status label="Marketing" enabled={environment.marketingEnabled} />
          <Status label="Development mode" enabled={environment.developmentMode} />
        </section>
      </div>

      <section className="rounded-xl border bg-white p-6">
        <h2 className="mb-3 font-semibold text-[#253471]">
          Provider channels
        </h2>

        {channels.map(channel => (
          <Status
            key={channel.channel}
            label={`${channel.display_name} / ${channel.provider}`}
            enabled={channel.enabled}
          />
        ))}
      </section>

      <CommunicationSafetyControls
        hourlyLimit={settings.hourly_limit}
      />

      <section className="rounded-xl border bg-white p-6">
        <h2 className="font-semibold text-[#253471]">
          Recent administrative activity
        </h2>

        {audit.length === 0 ? (
          <p className="mt-4 text-sm text-gray-500">
            No settings changes recorded.
          </p>
        ) : (
          <div className="mt-4 divide-y">
            {audit.map(entry => (
              <div
                key={entry.id}
                className="flex flex-wrap justify-between gap-3 py-3 text-sm"
              >
                <span className="text-gray-700">
                  {entry.action.replaceAll("_", " ")}
                </span>

                <time className="text-xs text-gray-500">
                  {new Date(entry.created_at).toLocaleString("en-US", {
                    timeZone: "America/Denver",
                  })}
                </time>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}