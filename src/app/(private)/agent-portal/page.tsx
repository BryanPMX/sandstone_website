import Link from "next/link";
import {
  Users,
  House,
  CalendarDays,
  MessageSquare,
  Bell,
  ListChecks,
  FolderOpen,
  Route,
  ArrowRight,
} from "lucide-react";
import { requireAgentSession } from "@/lib/supabase/agent-session";

export const dynamic = "force-dynamic";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export default async function AgentDashboard() {
  const { supabase, user, agent } = await requireAgentSession();

  const now = new Date().toISOString();

  const assignments = await supabase
    .from("client_agent_assignments")
    .select("user_id")
    .eq("agent_slug", agent.slug);

  if (assignments.error) {
    throw new Error("Unable to load assigned clients.");
  }

  const ids = (assignments.data ?? []).map((a) => a.user_id);

  const empty = Promise.resolve({
    data: [] as never[],
    error: null,
    count: 0,
  });

  const [
    buyers,
    sellers,
    pendingShowings,
    upcomingShowings,
    activeJourneys,
    documents,
    openTasks,
    overdueTasks,
    upcomingTasks,
    appointments,
    notifications,
    unread,
  ] = await Promise.all([
    ids.length
      ? supabase.from("profiles")
          .select("id", { count: "exact", head: true })
          .in("id", ids)
          .in("interest", ["buying", "both"])
      : empty,

    ids.length
      ? supabase.from("profiles")
          .select("id", { count: "exact", head: true })
          .in("id", ids)
          .in("interest", ["selling", "both"])
      : empty,

    ids.length
      ? supabase.from("showing_requests")
          .select("id", { count: "exact", head: true })
          .in("user_id", ids)
          .eq("status", "pending")
      : empty,

    ids.length
      ? supabase.from("showing_requests")
          .select("id", { count: "exact", head: true })
          .in("user_id", ids)
          .eq("status", "confirmed")
          .gte("confirmed_at", now)
      : empty,

    ids.length
      ? supabase.from("client_journeys")
          .select("user_id", { count: "exact", head: true })
          .in("user_id", ids)
          .lt("completed_milestones", 5)
      : empty,

    ids.length
      ? supabase.from("client_documents")
          .select("id", { count: "exact", head: true })
          .in("user_id", ids)
      : empty,

    supabase.from("agent_tasks")
      .select("id", { count: "exact", head: true })
      .eq("agent_id", user.id)
      .in("status", ["pending", "in_progress"]),

    supabase.from("agent_tasks")
      .select("id", { count: "exact", head: true })
      .eq("agent_id", user.id)
      .in("status", ["pending", "in_progress"])
      .lt("due_at", now),

    supabase.from("agent_tasks")
      .select("id, title, priority, due_at")
      .eq("agent_id", user.id)
      .in("status", ["pending", "in_progress"])
      .order("due_at", { ascending: true, nullsFirst: false })
      .limit(5),

    ids.length
      ? supabase.from("showing_requests")
          .select("id, listing_id, confirmed_at")
          .in("user_id", ids)
          .eq("status", "confirmed")
          .gte("confirmed_at", now)
          .order("confirmed_at")
          .limit(5)
      : empty,

    supabase.from("agent_notifications")
      .select("id, title, body, created_at")
      .eq("agent_id", user.id)
      .order("created_at", { ascending: false })
      .limit(5),

    supabase.rpc("agent_unread_counts"),
  ]);

  const count = (result: {
    count: number | null;
    error: unknown;
  }) => result.error ? "-" : result.count ?? 0;

  const inbox = unread.data?.[0];

  const metrics = [
    { label: "Assigned clients", value: ids.length, icon: Users, href: "clients" },
    { label: "Buyer interests", value: count(buyers), icon: House, href: "clients" },
    { label: "Seller interests", value: count(sellers), icon: House, href: "clients" },
    { label: "Pending showings", value: count(pendingShowings), icon: CalendarDays, href: "showings" },
    { label: "Upcoming showings", value: count(upcomingShowings), icon: CalendarDays, href: "calendar" },
    { label: "Active journeys", value: count(activeJourneys), icon: Route, href: "journeys" },
    { label: "Unread messages", value: inbox?.unread_messages ?? "-", icon: MessageSquare, href: "messages" },
    { label: "Unread notifications", value: inbox?.unread_notifications ?? "-", icon: Bell, href: "notifications" },
    { label: "Open tasks", value: count(openTasks), icon: ListChecks, href: "tasks" },
    { label: "Overdue tasks", value: count(overdueTasks), icon: ListChecks, href: "tasks" },
    { label: "Client documents", value: count(documents), icon: FolderOpen, href: "documents" },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-[#253471] p-8 text-white">
        <p className="text-sm font-medium text-[#d0ae8c]">
          SANDSTONE REAL ESTATE GROUP
        </p>

        <h1 className="mt-3 text-3xl font-bold">
          Welcome, {agent.name.split(" ")[0]}
        </h1>

        <p className="mt-2 text-sm text-white/80">
          Your clients, appointments and business activity in one place.
        </p>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(({ label, value, icon: Icon, href }) => (
          <Link
            key={label}
            href={`/agent-portal/${href}`}
            className="rounded-xl border bg-white p-5 hover:border-[#b79678]"
          >
            <Icon className="mb-4 h-5 w-5 text-[#b79678]" />
            <p className="text-sm text-gray-500">{label}</p>
            <p className="mt-2 text-3xl font-bold text-[#253471]">
              {value}
            </p>
          </Link>
        ))}
      </div>

      <section className="rounded-xl border bg-white p-6">
        <h2 className="mb-4 text-lg font-bold text-[#253471]">
          Quick Actions
        </h2>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["View clients", "clients"],
            ["Manage showings", "showings"],
            ["Create task", "tasks"],
            ["Open messages", "messages"],
            ["Manage documents", "documents"],
            ["Update journeys", "journeys"],
            ["Open calendar", "calendar"],
            ["Account settings", "settings"],
          ].map(([label, href]) => (
            <Link
              key={href}
              href={`/agent-portal/${href}`}
              className="flex items-center justify-between rounded-lg bg-[#f8f6f3] p-4 text-sm font-medium text-[#253471]"
            >
              {label}
              <ArrowRight className="h-4 w-4" />
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="rounded-xl border bg-white p-6">
          <h2 className="mb-4 text-lg font-bold text-[#253471]">
            Priority Tasks
          </h2>

          {upcomingTasks.error ? (
            <p>Tasks temporarily unavailable.</p>
          ) : !upcomingTasks.data?.length ? (
            <p className="text-sm text-gray-500">No open tasks.</p>
          ) : upcomingTasks.data.map((task) => (
            <Link
              key={task.id}
              href="/agent-portal/tasks"
              className="block border-b py-4 last:border-0"
            >
              <p className="font-medium">{task.title}</p>
              <p className="mt-1 text-xs text-gray-500">
                {task.priority} priority
                {task.due_at
                  ? ` - ${dateFormatter.format(new Date(task.due_at))}`
                  : " - No deadline"}
              </p>
            </Link>
          ))}
        </section>

        <section className="rounded-xl border bg-white p-6">
          <h2 className="mb-4 text-lg font-bold text-[#253471]">
            Upcoming Appointments
          </h2>

          {appointments.error ? (
            <p>Appointments temporarily unavailable.</p>
          ) : !appointments.data?.length ? (
            <p className="text-sm text-gray-500">
              No upcoming confirmed showings.
            </p>
          ) : appointments.data.map((item) => (
            <Link
              key={item.id}
              href="/agent-portal/showings"
              className="block border-b py-4 last:border-0"
            >
              <p className="font-medium">
                Property showing - {item.listing_id}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                {dateFormatter.format(new Date(item.confirmed_at))}
              </p>
            </Link>
          ))}
        </section>
      </div>

      <section className="rounded-xl border bg-white p-6">
        <h2 className="mb-4 text-lg font-bold text-[#253471]">
          Recent Activity
        </h2>

        {notifications.error ? (
          <p>Activity temporarily unavailable.</p>
        ) : !notifications.data?.length ? (
          <p className="text-sm text-gray-500">
            No recent activity.
          </p>
        ) : notifications.data.map((item) => (
          <Link
            key={item.id}
            href="/agent-portal/notifications"
            className="block border-b py-4 last:border-0"
          >
            <p className="font-medium">{item.title}</p>
            <p className="mt-1 text-sm text-gray-600">{item.body}</p>
            <p className="mt-2 text-xs text-gray-400">
              {dateFormatter.format(new Date(item.created_at))}
            </p>
          </Link>
        ))}
      </section>
    </div>
  );
}