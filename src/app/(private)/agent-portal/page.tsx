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

  type CountResult = {
    count: number | null;
    error: unknown;
  };

  type Appointment = {
    id: string;
    listing_id: string;
    confirmed_at: string | null;
  };

  type AssignmentSummary = {
    assignedClients: number;
    buyers: number;
    sellers: number;
    pendingShowings: number;
    upcomingShowings: number;
    activeJourneys: number;
    documents: number;
    appointments: Appointment[];
  };

  const [
    assignmentSummary,
    openTasks,
    overdueTasks,
    upcomingTasks,
    notifications,
    unread,
  ] = await Promise.all([
    supabase.rpc("agent_dashboard_assignment_summary"),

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
      .order("id", { ascending: true })
      .limit(5),

    supabase.from("agent_notifications")
      .select("id, title, body, created_at")
      .eq("agent_id", user.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(5),

    supabase.rpc("agent_unread_counts"),
  ]);

  const summary = assignmentSummary.error
    ? null
    : assignmentSummary.data as AssignmentSummary | null;

  function validCount(value: unknown): value is number {
    return (
      typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= 0
    );
  }

  const assignmentsAvailable = Boolean(
    summary &&
    validCount(summary.assignedClients) &&
    validCount(summary.buyers) &&
    validCount(summary.sellers) &&
    validCount(summary.pendingShowings) &&
    validCount(summary.upcomingShowings) &&
    validCount(summary.activeJourneys) &&
    validCount(summary.documents) &&
    Array.isArray(summary.appointments) &&
    summary.appointments.length <= 5 &&
    summary.appointments.every(
      row =>
        row &&
        typeof row.id === "string" &&
        typeof row.listing_id === "string" &&
        typeof row.confirmed_at === "string" &&
        Number.isFinite(Date.parse(row.confirmed_at))
    )
  );

  const assignmentsComplete = assignmentsAvailable;

  function summaryCount(
    key: Exclude<keyof AssignmentSummary, "appointments">
  ): CountResult {
    return assignmentsAvailable && summary
      ? { count: summary[key], error: null }
      : { count: null, error: "Assignment summary unavailable" };
  }

  const assignmentCount = summaryCount("assignedClients");
  const buyers = summaryCount("buyers");
  const sellers = summaryCount("sellers");
  const pendingShowings = summaryCount("pendingShowings");
  const upcomingShowings = summaryCount("upcomingShowings");
  const activeJourneys = summaryCount("activeJourneys");
  const documents = summaryCount("documents");

  const appointments = assignmentsAvailable && summary
    ? { data: summary.appointments, error: null }
    : { data: null, error: "Appointments unavailable" };

  const count = (result: CountResult) =>
    result.error || result.count === null
      ? "-"
      : result.count;

  const inbox = unread.error ? null : unread.data?.[0];

  const metrics = [
    { label: "Assigned clients", value: count(assignmentCount), icon: Users, href: "clients" },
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
    <div className="space-y-4 sm:space-y-6">
      <section className="rounded-2xl bg-[#253471] p-4 text-white sm:p-8">
        <p className="text-sm font-medium text-[#d0ae8c]">
          SANDSTONE REAL ESTATE GROUP
        </p>

        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">
          Welcome, {agent.name.split(" ")[0]}
        </h1>

        <p className="mt-2 text-sm text-white/80">
          Your clients, appointments and business activity in one place.
        </p>
      </section>

      {(!assignmentsAvailable || !assignmentsComplete) && (
        <section
          role="status"
          className="rounded-xl border border-amber-200 bg-white p-4"
        >
          <h2 className="font-semibold text-[#253471]">
            Some client metrics are unavailable
          </h2>
          <p className="mt-2 text-sm text-gray-600">
            The assignment summary could not be retrieved.
            Incomplete totals are not displayed.
            Your other workspace tools remain available.
          </p>
        </section>
      )}

      <section className="min-w-0 rounded-xl border bg-white p-4 sm:p-6">
        <h2 className="text-lg font-bold text-[#253471]">
          Needs Your Attention
        </h2>

        <p className="mt-1 text-sm text-gray-500">
          Review outstanding work and recent client activity.
        </p>

        <div className="mt-4 grid gap-2 min-[360px]:grid-cols-2 sm:gap-3 xl:grid-cols-4">
          {[
            {
              label: "Overdue tasks",
              value: count(overdueTasks),
              href: "/agent-portal/tasks",
            },
            {
              label: "Pending showing requests",
              value: count(pendingShowings),
              href: "/agent-portal/showings",
            },
            {
              label: "Unread messages",
              value: inbox?.unread_messages ?? "-",
              href: "/agent-portal/messages",
            },
            {
              label: "Unread notifications",
              value: inbox?.unread_notifications ?? "-",
              href: "/agent-portal/notifications",
            },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-xl border bg-[#f8f6f3] p-4 hover:border-[#b79678] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#253471]"
            >
              <p className="text-sm font-medium text-gray-600">
                {item.label}
              </p>
              <p className="mt-2 text-2xl font-bold text-[#253471]">
                {item.value}
              </p>
              <p className="mt-2 flex items-center gap-2 text-xs font-semibold text-[#253471]">
                Review <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </p>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-2 min-[360px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {metrics.map(({ label, value, icon: Icon, href }) => (
          <Link
            key={label}
            href={`/agent-portal/${href}`}
            className="min-w-0 rounded-xl border bg-white p-3 hover:border-[#b79678] sm:p-5"
          >
            <Icon className="mb-4 h-5 w-5 text-[#b79678]" />
            <p className="text-sm text-gray-500">{label}</p>
            <p className="mt-2 text-3xl font-bold text-[#253471]">
              {value}
            </p>
          </Link>
        ))}
      </div>

      <section className="min-w-0 rounded-xl border bg-white p-4 sm:p-6">
        <h2 className="mb-4 text-lg font-bold text-[#253471]">
          Quick Actions
        </h2>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["View clients", "clients"],
            ["Open CRM", "crm"],
            ["Manage contacts", "crm/contacts"],
            ["Create lead", "crm/leads/new"],
            ["Create opportunity", "crm/opportunities/new"],
            ["Pipeline board", "crm/board"],
            ["Transactions", "crm/transactions"],
            ["Follow-ups", "crm/follow-ups"],
            ["My analytics", "analytics"],
            ["Manage showings", "showings"],
            ["Manage tasks", "tasks"],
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
        <section className="min-w-0 rounded-xl border bg-white p-4 sm:p-6">
          <h2 className="mb-4 text-lg font-bold text-[#253471]">
            Upcoming and Overdue Tasks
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
                <span className="capitalize">{task.priority} priority</span>
                {task.due_at && task.due_at < now && (
                  <span className="ml-2 font-semibold text-red-700">
                    Overdue
                  </span>
                )}
                {task.due_at
                  ? ` - ${dateFormatter.format(new Date(task.due_at))}`
                  : " - No deadline"}
              </p>
            </Link>
          ))}
        </section>

        <section className="min-w-0 rounded-xl border bg-white p-4 sm:p-6">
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
                {item.confirmed_at ? dateFormatter.format(new Date(item.confirmed_at)) : "Appointment time unavailable"}
              </p>
            </Link>
          ))}
        </section>
      </div>

      <section className="min-w-0 rounded-xl border bg-white p-4 sm:p-6">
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