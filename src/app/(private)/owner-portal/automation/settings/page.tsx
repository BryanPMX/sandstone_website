import Link from "next/link";
import { ShieldCheck, Settings } from "lucide-react";
import { loadAutomationSettings } from "@/lib/automation/lifecycle-data";
import {
  updateAutomationSettings,
  emergencyShutdown,
} from "@/lib/automation/lifecycle-actions";
import { LifecycleNotice } from "@/components/automation/LifecycleNotice";

export const dynamic = "force-dynamic";

export default async function AutomationSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const query = await searchParams;
  const settings = await loadAutomationSettings();

  const statuses = [
    ["Workflow execution", settings.execution_enabled],
    ["Marketing execution", settings.marketing_enabled],
    ["Communication release", settings.communication_release_enabled],
    ["Development mode", settings.development_mode],
  ] as const;

  return (
    <main className="space-y-6">
      <Link
        href="/owner-portal/automation"
        className="text-sm font-medium text-[#253471]"
      >
        Back to automation
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <Settings size={30} className="text-[#d0ae8c]" />
        <h1 className="mt-4 text-3xl font-semibold">
          Automation settings
        </h1>
        <p className="mt-2 text-sm text-white/75">
          Manage execution limits and operational safeguards.
        </p>
      </header>

      <LifecycleNotice notice={query.notice} />

      <section className="rounded-xl border bg-white p-5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="text-[#8b7355]" />
          <h2 className="font-semibold text-[#253471]">
            Current safety controls
          </h2>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {statuses.map(([label, enabled]) => (
            <div key={label} className="rounded-lg bg-[#f8f6f3] p-4">
              <p className="text-sm text-slate-600">{label}</p>
              <p className="mt-2 font-semibold text-[#253471]">
                {enabled ? "Enabled" : "Disabled"}
              </p>
            </div>
          ))}
        </div>

        <p className="mt-4 text-sm text-slate-500">
          Global activation is intentionally unavailable from this interface.
        </p>
      </section>

      <form
        action={updateAutomationSettings}
        className="space-y-4 rounded-xl border bg-white p-5"
      >
        <h2 className="font-semibold text-[#253471]">
          Execution limits
        </h2>

        <label className="block space-y-1 text-sm">
          Maximum jobs per worker run
          <input
            type="number"
            name="max_jobs_per_run"
            min={1}
            max={100}
            required
            defaultValue={settings.max_jobs_per_run}
            className="w-full rounded-lg border p-3"
          />
        </label>

        <label className="block space-y-1 text-sm">
          Hourly execution limit
          <input
            type="number"
            name="hourly_execution_limit"
            min={1}
            max={10000}
            required
            defaultValue={settings.hourly_execution_limit}
            className="w-full rounded-lg border p-3"
          />
        </label>

        <button className="rounded-lg bg-[#253471] px-5 py-2.5 text-sm text-white">
          Save limits
        </button>
      </form>

      <form
        action={emergencyShutdown}
        className="space-y-4 rounded-xl border border-red-200 bg-white p-5"
      >
        <h2 className="font-semibold text-red-800">
          Emergency shutdown
        </h2>

        <p className="text-sm text-slate-600">
          Disable automation execution, marketing and automated
          communication release. This cannot recall messages
          already accepted by an external provider.
        </p>

        <input
          name="confirmation"
          required
          pattern="SHUTDOWN"
          placeholder="Type SHUTDOWN"
          className="w-full rounded-lg border p-3 text-sm"
        />

        <button className="rounded-lg bg-red-700 px-5 py-2.5 text-sm text-white">
          Shut down automation
        </button>
      </form>
    </main>
  );
}