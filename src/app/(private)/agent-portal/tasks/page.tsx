import Link from "next/link";
import { ListTodo, Clock, CheckCircle2 } from "lucide-react";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import {
  createTask,
  editTask,
  changeTaskStatus,
} from "../productivity-actions";
import TaskFields from "./TaskFields";

export const dynamic = "force-dynamic";

const formatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Denver",
});

export default async function AgentTasksPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const { supabase, user, agent } =
    await requireAgentSession();

  const params = await searchParams;

  const filters = [
    "all",
    "pending",
    "in_progress",
    "overdue",
    "completed",
    "cancelled",
  ];

  const selected = filters.includes(params.filter ?? "")
    ? params.filter
    : "all";

  const [taskResult, assignmentResult] = await Promise.all([
    supabase
      .from("agent_tasks")
      .select("*")
      .eq("agent_id", user.id)
      .order("due_at", { ascending: true, nullsFirst: false })
      .limit(200),

    supabase
      .from("client_agent_assignments")
      .select("user_id")
      .eq("agent_slug", agent.slug),
  ]);

  if (taskResult.error || assignmentResult.error) {
    throw new Error("Unable to load tasks.");
  }

  const ids = (assignmentResult.data ?? []).map(
    (assignment) => assignment.user_id
  );

  const profiles = ids.length
    ? await supabase
        .from("profiles")
        .select("id, first_name, last_name")
        .in("id", ids)
        .order("first_name")
    : { data: [], error: null };

  if (profiles.error) {
    throw new Error("Unable to load clients.");
  }

  const clients = profiles.data ?? [];
  const tasks = taskResult.data ?? [];
  const now = Date.now();

  const active = tasks.filter(
    (task) =>
      task.status === "pending" ||
      task.status === "in_progress"
  );

  const overdue = active.filter(
    (task) =>
      task.due_at &&
      new Date(task.due_at).getTime() < now
  );

  const visible = tasks.filter((task) => {
    if (selected === "all") return true;

    if (selected === "overdue") {
      return overdue.some((item) => item.id === task.id);
    }

    return task.status === selected;
  });

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-[#253471] p-7 text-white">
        <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
          Sandstone Agent Portal
        </p>
        <h1 className="mt-2 text-3xl font-bold">My Tasks</h1>
        <p className="mt-3 text-sm text-white/80">
          Manage your daily priorities and client follow-ups.
        </p>
      </section>

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Open tasks", value: active.length, icon: ListTodo },
          { label: "Overdue", value: overdue.length, icon: Clock },
          {
            label: "Completed",
            value: tasks.filter((t) => t.status === "completed").length,
            icon: CheckCircle2,
          },
        ].map((metric) => (
          <section key={metric.label} className="rounded-xl border bg-white p-5">
            <metric.icon className="mb-3 h-6 w-6 text-[#b79678]" />
            <p className="text-sm text-gray-500">{metric.label}</p>
            <p className="mt-2 text-3xl font-bold text-[#253471]">
              {metric.value}
            </p>
          </section>
        ))}
      </div>

      <details className="rounded-xl border bg-white p-5">
        <summary className="cursor-pointer font-bold text-[#253471]">
          + Create New Task
        </summary>

        <form action={createTask} className="mt-5 space-y-4">
          <label className="block text-sm font-medium">
            Associated client (optional)
            <select
              name="clientId"
              className="mt-2 w-full rounded-lg border p-3"
            >
              <option value="">Personal work task</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.first_name} {client.last_name}
                </option>
              ))}
            </select>
          </label>

          <TaskFields />

          <button className="rounded-lg bg-[#253471] px-5 py-3 text-sm font-semibold text-white">
            Create Task
          </button>
        </form>
      </details>

      <nav className="flex flex-wrap gap-2">
        {filters.map((filter) => (
          <Link
            key={filter}
            href={`/agent-portal/tasks?filter=${filter}`}
            className={`rounded-lg px-4 py-2 text-sm capitalize ${
              selected === filter
                ? "bg-[#253471] text-white"
                : "border bg-white"
            }`}
          >
            {filter.replaceAll("_", " ")}
          </Link>
        ))}
      </nav>

      {!visible.length && (
        <section className="rounded-xl border bg-white p-10 text-center">
          <ListTodo className="mx-auto mb-4 h-10 w-10 text-gray-400" />
          <p className="font-semibold text-[#253471]">
            No matching tasks
          </p>
        </section>
      )}

      {visible.map((task) => {
        const isActive = ["pending", "in_progress"].includes(task.status);
        const client = clients.find((c) => c.id === task.client_id);
        const isOverdue = overdue.some((t) => t.id === task.id);

        return (
          <section key={task.id} className="space-y-4 rounded-xl border bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-bold text-[#253471]">{task.title}</h2>
              <span className="rounded-full bg-gray-100 px-3 py-2 text-xs capitalize">
                {task.status.replaceAll("_", " ")}
              </span>
            </div>

            <p className="text-sm capitalize text-gray-600">
              Priority: {task.priority}
            </p>

            {client && (
              <Link
                href={`/agent-portal/clients/${client.id}`}
                className="text-sm text-[#253471] underline"
              >
                {client.first_name} {client.last_name}
              </Link>
            )}

            {task.description && (
              <p className="whitespace-pre-wrap text-sm text-gray-600">
                {task.description}
              </p>
            )}

            <p className={`text-sm ${isOverdue ? "font-semibold text-red-700" : "text-gray-500"}`}>
              {task.due_at
                ? `Due: ${formatter.format(new Date(task.due_at))} MT`
                : "No deadline"}
              {isOverdue && " - Overdue"}
            </p>

            {isActive ? (
              <>
                <div className="flex flex-wrap gap-3">
                  <form action={changeTaskStatus.bind(
                    null, task.id, task.status, "completed"
                  )}>
                    <button className="rounded-lg bg-[#253471] px-4 py-2 text-sm text-white">
                      Mark Completed
                    </button>
                  </form>

                  <form action={changeTaskStatus.bind(
                    null,
                    task.id,
                    task.status,
                    task.status === "pending" ? "in_progress" : "pending"
                  )}>
                    <button className="rounded-lg border px-4 py-2 text-sm">
                      {task.status === "pending" ? "Start Task" : "Mark Pending"}
                    </button>
                  </form>
                </div>

                <details className="rounded-lg border p-4">
                  <summary className="cursor-pointer text-sm font-medium">
                    Edit Task
                  </summary>

                  <form
                    action={editTask.bind(null, task.id, task.updated_at)}
                    className="mt-4 space-y-4"
                  >
                    <TaskFields task={task} />
                    <button className="rounded-lg bg-[#253471] px-4 py-2 text-sm text-white">
                      Save Changes
                    </button>
                  </form>
                </details>

                <details className="rounded-lg border p-3">
                  <summary className="cursor-pointer text-sm text-red-700">
                    Cancel Task
                  </summary>

                  <form
                    action={changeTaskStatus.bind(null, task.id, task.status, "cancelled")}
                    className="mt-3 space-y-3"
                  >
                    <label className="flex items-center gap-2 text-xs">
                      <input type="checkbox" name="confirm" required />
                      Confirm task cancellation
                    </label>
                    <button className="text-sm text-red-700">Confirm Cancellation</button>
                  </form>
                </details>
              </>
            ) : (
              <form action={changeTaskStatus.bind(
                null, task.id, task.status, "pending"
              )}>
                <button className="rounded-lg border px-4 py-2 text-sm">
                  Reopen Task
                </button>
              </form>
            )}
          </section>
        );
      })}

      <p className="text-xs text-gray-500">
        Showing up to 200 tasks. Tasks are private to authorized staff.
      </p>
    </div>
  );
}