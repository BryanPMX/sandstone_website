import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { prepareSchedule, cancelSchedule } from "./actions";

export const dynamic = "force-dynamic";

type Schedule = {
  id: string;
  workflow_id: string;
  version_id: string;
  version_number: number;
  schedule_type: string;
  starts_at: string;
  next_run_at: string;
  interval_minutes: number | null;
  enabled: boolean;
  revision: number;
  cancelled_at: string | null;
};

const base = "/owner-portal/automation/schedules";

function displayDate(value: string) {
  return new Date(value).toLocaleString("en-US", {
    timeZone: "America/Denver",
    timeZoneName: "short",
  });
}

export default async function SchedulesPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    notice?: string;
  }>;
}) {
  const { supabase } = await requireOwnerSession();
  const params = await searchParams;
  const rawPage = Number(params.page ?? 1);

  const page = Number.isSafeInteger(rawPage)
    ? Math.min(10000, Math.max(1, rawPage))
    : 1;

  const [scheduleResult, versionResult] = await Promise.all([
    supabase.rpc("automation_list_schedules", {
      p_page: page,
    }),
    supabase
      .from("automation_workflow_versions")
      .select("id, workflow_id, version_number")
      .eq("status", "published")
      .order("workflow_id")
      .order("version_number")
      .limit(500),
  ]);

  if (scheduleResult.error || versionResult.error) {
    throw new Error("Unable to load schedule management.");
  }

  const result = scheduleResult.data as {
    total: number;
    items: Schedule[];
  };

  const versions = versionResult.data ?? [];
  const pages = Math.max(
    1,
    Math.min(10000, Math.ceil(result.total / 50))
  );

  const notices: Record<string, string> = {
    saved: "Schedule prepared. Execution remains disabled.",
    cancelled: "Schedule cancelled.",
    invalid: "Review the submitted schedule information.",
    rejected: "Request rejected or schedule changed.",
  };

  const inputClass = "w-full rounded-lg border p-3";

  return (
    <div className="space-y-6">
      <Link
        href="/owner-portal/automation"
        className="text-sm font-semibold text-[#253471]"
      >
        Back to automation
      </Link>

      <header className="rounded-2xl bg-[#253471] p-6 text-white">
        <h1 className="text-2xl font-bold">Workflow schedules</h1>
        <p className="mt-2 text-sm">
          Prepare future schedules without executing workflows.
        </p>
      </header>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
        Scheduling is preparation-only. No workflow enrollment,
        campaign delivery or automatic execution is enabled.
      </div>

      {params.notice && notices[params.notice] && (
        <p role="status" className="rounded-xl border bg-white p-4">
          {notices[params.notice]}
        </p>
      )}

      <section className="rounded-xl border bg-white p-5">
        <h2 className="text-lg font-semibold text-[#253471]">
          Prepare schedule
        </h2>

        {versions.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">
            A published workflow version is required.
          </p>
        ) : (
          <form action={prepareSchedule} className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="space-y-2 md:col-span-2">
              <span className="text-sm font-medium">
                Published workflow version
              </span>
              <select name="version_id" required className={inputClass}>
                <option value="">Select version</option>
                {versions.map((version) => (
                  <option key={version.id} value={version.id}>
                    {version.workflow_id} - version {version.version_number}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-2">
              <span className="text-sm font-medium">Schedule type</span>
              <select name="schedule_type" className={inputClass}>
                <option value="once">One time</option>
                <option value="interval">Fixed interval</option>
              </select>
            </label>

            <label className="space-y-2">
              <span className="text-sm font-medium">
                Start date and time (UTC)
              </span>
              <input
                type="datetime-local"
                name="starts_at"
                required
                className={inputClass}
              />
            </label>

            <label className="space-y-2">
              <span className="text-sm font-medium">
                Interval in minutes (recurring only)
              </span>
              <input
                type="number"
                name="interval_minutes"
                min={15}
                max={525600}
                className={inputClass}
              />
            </label>

            <div className="flex items-end">
              <button className="rounded-lg bg-[#253471] px-5 py-3 font-semibold text-white">
                Prepare disabled schedule
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[#253471]">
          Prepared schedules ({result.total})
        </h2>

        {result.items.length === 0 && (
          <p className="rounded-xl border bg-white p-5 text-sm">
            No schedules on this page.
          </p>
        )}

        {result.items.map((schedule) => (
          <article key={schedule.id} className="rounded-xl border bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-[#253471]">
                  {schedule.schedule_type === "once"
                    ? "One-time schedule"
                    : `Every ${schedule.interval_minutes} minutes`}
                </h3>
                <p className="mt-1 break-all text-xs text-gray-500">
                  Workflow {schedule.workflow_id}
                </p>
                <p className="text-sm">
                  Version {schedule.version_number}
                </p>
              </div>
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium">
                {schedule.cancelled_at
                  ? "Cancelled"
                  : schedule.enabled
                    ? "Enabled"
                    : "Disabled"}
              </span>
            </div>

            <p className="mt-3 text-sm">
              Start: {displayDate(schedule.starts_at)}
            </p>

            {!schedule.cancelled_at && (
              <form action={cancelSchedule} className="mt-4 flex flex-wrap items-end gap-3 border-t pt-4">
                <input type="hidden" name="id" value={schedule.id} />
                <input type="hidden" name="revision" value={schedule.revision} />

                <label className="space-y-1">
                  <span className="block text-xs">Type CANCEL to confirm</span>
                  <input
                    name="confirmation"
                    required
                    pattern="CANCEL"
                    className="rounded-lg border p-2"
                  />
                </label>

                <button className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700">
                  Cancel schedule
                </button>
              </form>
            )}
          </article>
        ))}

        <nav aria-label="Schedule pages" className="flex items-center justify-between">
          {page > 1 ? (
            <Link href={`${base}?page=${page - 1}`}>Previous</Link>
          ) : <span />}

          <span className="text-sm">Page {page} of {pages}</span>

          {page < pages ? (
            <Link href={`${base}?page=${page + 1}`}>Next</Link>
          ) : <span />}
        </nav>
      </section>
    </div>
  );
}