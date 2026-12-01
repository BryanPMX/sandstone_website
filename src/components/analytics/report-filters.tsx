import Link from "next/link";

import {
  presetPeriod,
  reportingToday,
} from "@/lib/analytics/period";

import type {
  AnalyticsPeriod,
  AnalyticsScope,
} from "@/lib/analytics/types";

type Agent = {
  user_id: string;
  agent_slug: string;
  active: boolean;
};

type Props = {
  scope: AnalyticsScope;
  period: AnalyticsPeriod;
  agentId?: string | null;
  agents?: Agent[];
};

export function ReportFilters({
  scope,
  period,
  agentId,
  agents = [],
}: Props) {
  const base = `/${scope}-portal/analytics`;

  function queryFor(days: number) {
    const dates = presetPeriod(days);

    const params = new URLSearchParams({
      start: dates.start,
      end: dates.end,
    });

    if (scope === "owner" && agentId) {
      params.set("agent", agentId);
    }

    return params.toString();
  }

  const exportParams = new URLSearchParams({
    start: period.start,
    end: period.end,
  });

  if (scope === "owner" && agentId) {
    exportParams.set("agent", agentId);
  }

  return (
    <section className="rounded-xl border border-[#b79678]/20 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap gap-2">
        {[7, 30, 90, 365].map((days) => {
          const preset = presetPeriod(days);

          const selected =
            preset.start === period.start &&
            preset.end === period.end;

          return (
            <Link
              key={days}
              href={`${base}?${queryFor(days)}`}
              className={`rounded-lg border px-4 py-2 text-sm ${
                selected
                  ? "border-[#253471] bg-[#253471] text-white"
                  : "border-gray-200 text-[#253471] hover:bg-[#f8f6f3]"
              }`}
            >
              {days} days
            </Link>
          );
        })}
      </div>

      <form
        action={base}
        method="get"
        className="mt-5 flex flex-wrap items-end gap-4"
      >
        <label className="flex flex-col gap-2 text-xs font-medium text-gray-600">
          Start date
          <input
            type="date"
            name="start"
            defaultValue={period.start}
            max={reportingToday()}
            required
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
          />
        </label>

        <label className="flex flex-col gap-2 text-xs font-medium text-gray-600">
          End date
          <input
            type="date"
            name="end"
            defaultValue={period.end}
            max={reportingToday()}
            required
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
          />
        </label>

        {scope === "owner" && (
          <label className="flex flex-col gap-2 text-xs font-medium text-gray-600">
            Agent
            <select
              name="agent"
              defaultValue={agentId ?? ""}
              className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
            >
              <option value="">All agents</option>
              {agents.map((agent) => (
                <option
                  key={agent.user_id}
                  value={agent.user_id}
                >
                  {agent.agent_slug.replace(/-/g, " ")}
                  {!agent.active ? " (inactive)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}

        <button
          type="submit"
          className="rounded-lg bg-[#253471] px-5 py-2.5 text-sm font-medium text-white"
        >
          Apply filters
        </button>

        <a
          href={`${base}/export?${exportParams.toString()}`}
          className="rounded-lg border border-[#b79678] px-5 py-2.5 text-sm font-medium text-[#253471]"
        >
          Export CSV
        </a>
      </form>

      <p className="mt-4 text-xs text-gray-500">
        Reporting timezone: Mountain Time. Current totals and
        period-specific activity are labeled separately.
      </p>
    </section>
  );
}