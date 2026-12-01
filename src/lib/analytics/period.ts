import type { AnalyticsPeriod } from "./types";

const DAY = 86_400_000;

function validDate(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

export function reportingToday(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Denver",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value;

  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function presetPeriod(
  days: number = 30
): AnalyticsPeriod {
  const end = reportingToday();

  const start = new Date(
    Date.parse(`${end}T00:00:00Z`) - (days - 1) * DAY
  ).toISOString().slice(0, 10);

  return { start, end };
}

export function parsePeriod(
  start: unknown,
  end: unknown
): AnalyticsPeriod {
  if (!validDate(start) || !validDate(end)) {
    return presetPeriod();
  }

  const duration =
    (Date.parse(end) - Date.parse(start)) / DAY;

  if (duration < 0 || duration > 366 || end > reportingToday()) {
    return presetPeriod();
  }

  return { start, end };
}

export function parseAgentId(
  value: unknown
): string | null {
  if (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  ) {
    return value;
  }

  return null;
}