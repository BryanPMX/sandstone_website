import Link from "next/link";
import GoogleCalendarConnection from "./GoogleCalendarConnection";
import { getMyImportedGoogleEvents } from "@/lib/google-calendar/connection";
import { getShowingReferenceTime } from "@/lib/supabase/showings";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireAgentSession } from "@/lib/supabase/agent-session";

export const dynamic = "force-dynamic";

const zone = "America/Denver";

const dayKey = new Intl.DateTimeFormat("en-CA", {
  timeZone: zone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const timeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: zone,
  hour: "numeric",
  minute: "2-digit",
});

type Event = {
  id: string;
  title: string;
  date: string;
  kind: "Task" | "Showing" | "Google";
  href: string;
};

function monthKey(date: Date) {
  return date.toISOString().slice(0, 7);
}

export default async function AgentCalendar({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; google?: string }>;
}) {
  const { supabase, user, agent } = await requireAgentSession();
  const params = await searchParams;

  const today = dayKey.format(new Date(await getShowingReferenceTime()));

  const requested =
    typeof params.month === "string" &&
    /^(20[0-9]{2})-(0[1-9]|1[0-2])$/.test(params.month)
      ? params.month
      : today.slice(0, 7);

  const [year, month] = requested.split("-").map(Number);

  const first = new Date(Date.UTC(year, month - 1, 1));
  const next = new Date(Date.UTC(year, month, 1));
  const previous = new Date(Date.UTC(year, month - 2, 1));

  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();

  // Include timezone boundary dates, then filter by Mountain Time.
  const start = new Date(first.getTime() - 86400000).toISOString();
  const end = new Date(next.getTime() + 86400000).toISOString();

  const [tasks, assignments] = await Promise.all([
    supabase.from("agent_tasks")
      .select("id, title, due_at")
      .eq("agent_id", user.id)
      .in("status", ["pending", "in_progress"])
      .gte("due_at", start)
      .lt("due_at", end)
      .order("due_at"),

    supabase.from("client_agent_assignments")
      .select("user_id")
      .eq("agent_slug", agent.slug),
  ]);

  if (tasks.error || assignments.error) {
    throw new Error("Unable to load calendar.");
  }

  const ids = (assignments.data ?? []).map((a) => a.user_id);

  const showings = ids.length
    ? await supabase.from("showing_requests")
        .select("id, listing_id, confirmed_at")
        .in("user_id", ids)
        .eq("status", "confirmed")
        .gte("confirmed_at", start)
        .lt("confirmed_at", end)
        .order("confirmed_at")
    : { data: [], error: null };

  if (showings.error) {
    throw new Error("Unable to load appointments.");
  }

  const importedEvents = await getMyImportedGoogleEvents();

  const events: Event[] = [
    ...importedEvents.map((event) => ({
      id: `google-${event.id}`,
      title: event.title,
      date: event.start,
      kind: "Google" as const,
      href: "https://calendar.google.com/",
    })),
    ...(tasks.data ?? []).map((t) => ({
      id: `task-${t.id}`,
      title: t.title,
      date: t.due_at,
      kind: "Task" as const,
      href: "/agent-portal/tasks",
    })),
    ...(showings.data ?? []).map((s) => ({
      id: `showing-${s.id}`,
      title: `Showing - ${s.listing_id}`,
      date: s.confirmed_at,
      kind: "Showing" as const,
      href: "/agent-portal/showings",
    })),
  ];

  const visible = events
    .filter((event) => dayKey.format(new Date(event.date)).startsWith(requested))
    .sort((a, b) => a.date.localeCompare(b.date));

  const cells = Array.from(
    { length: Math.ceil((first.getUTCDay() + days) / 7) * 7 },
    (_, i) => i - first.getUTCDay() + 1
  );

  const title = first.toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-[#253471] p-7 text-white">
        <h1 className="text-3xl font-bold">My Calendar</h1>
        <p className="mt-2 text-sm text-white/80">
          Appointments and task deadlines - Mountain Time
        </p>
      </section>

      <GoogleCalendarConnection result={params.google} />

      <section className="rounded-xl border bg-white p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-[#253471]">
            {title}
          </h2>

          <div className="flex items-center gap-2">
            <Link
              aria-label="Previous month"
              href={`?month=${monthKey(previous)}`}
              className="rounded-lg border p-2"
            >
              <ChevronLeft className="h-5 w-5" />
            </Link>

            <Link href="/agent-portal/calendar" className="rounded-lg border px-3 py-2 text-sm">
              Today
            </Link>

            <Link
              aria-label="Next month"
              href={`?month=${monthKey(next)}`}
              className="rounded-lg border p-2"
            >
              <ChevronRight className="h-5 w-5" />
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="grid min-w-[630px] grid-cols-7 overflow-hidden rounded-lg border">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
              <div key={day} className="border-b bg-[#f8f6f3] p-3 text-center text-xs font-semibold">
                {day}
              </div>
            ))}

            {cells.map((day, i) => {
              const valid = day > 0 && day <= days;
              const key = `${requested}-${String(day).padStart(2, "0")}`;

              const items = valid
                ? visible.filter((e) => dayKey.format(new Date(e.date)) === key)
                : [];

              return (
                <div
                  key={i}
                  className={`min-h-28 border-b border-r p-2 ${
                    valid ? "bg-white" : "bg-gray-50"
                  }`}
                >
                  {valid && (
                    <>
                      <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs ${
                        key === today ? "bg-[#253471] text-white" : ""
                      }`}>
                        {day}
                      </span>

                      {items.slice(0, 3).map((event) => (
                        <Link
                          key={event.id}
                          href={event.href}
                          title={event.title}
                          className={`mt-1 block truncate rounded px-2 py-1 text-xs ${
                            event.kind === "Task"
                              ? "bg-blue-50 text-[#253471]"
                              : "bg-[#f8f6f3] text-[#8b7355]"
                          }`}
                        >
                          {timeFormat.format(new Date(event.date))} {event.title}
                        </Link>
                      ))}

                      {items.length > 3 && (
                        <a href="#agenda" className="mt-1 block text-xs text-gray-500">
                          +{items.length - 3} more
                        </a>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex gap-5 text-xs text-gray-600">
          <span>Blue - Tasks</span>
          <span>Beige - Showings</span>
<span>Google - Calendar appointments</span>
        </div>
      </section>

      <section id="agenda" className="rounded-xl border bg-white p-6">
        <h2 className="mb-4 text-xl font-bold text-[#253471]">
          Monthly Agenda
        </h2>

        {!visible.length && (
          <p className="text-sm text-gray-500">
            No appointments or deadlines this month.
          </p>
        )}

        {visible.map((event) => (
          <Link
            key={event.id}
            href={event.href}
            className="flex flex-wrap items-center justify-between gap-3 border-b py-4 last:border-0"
          >
            <div>
              <p className="font-medium">{event.title}</p>
              <p className="mt-1 text-xs text-gray-500">
                {dayKey.format(new Date(event.date))} - {timeFormat.format(new Date(event.date))}
              </p>
            </div>

            <span className="rounded-full bg-[#f8f6f3] px-3 py-1 text-xs">
              {event.kind}
            </span>
          </Link>
        ))}
      </section>
    </div>
  );
}
