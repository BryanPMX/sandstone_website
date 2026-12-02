import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import {
  markNotificationRead,
  markAllNotificationsRead,
} from "../productivity-actions";

export const dynamic = "force-dynamic";

function safeDestination(value: string | null) {
  if (!value) return null;

  if (
    /^\/agent-portal\/messages\?conversation=[0-9a-f-]{36}$/i.test(value) ||
    /^\/agent-portal\/clients\/[0-9a-f-]{36}$/i.test(value) ||
    ["/agent-portal/showings", "/agent-portal/tasks"].includes(value)
  ) {
    return value;
  }

  return null;
}

export default async function AgentNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    filter?: string;
    page?: string;
  }>;
}) {
  const { supabase, user } = await requireAgentSession();

  const params = await searchParams;

  const filter = ["all", "unread", "read"].includes(params.filter ?? "")
    ? params.filter!
    : "all";

  const pageSize = 50;
  const requested = Number(params.page ?? "1");

  const page = Number.isSafeInteger(requested) && requested > 0
    ? Math.min(requested, 10000)
    : 1;

  let query = supabase
    .from("agent_notifications")
    .select(
      "id, title, body, category, destination, read_at, created_at",
      { count: "exact" }
    )
    .eq("agent_id", user.id);

  if (filter === "unread") {
    query = query.is("read_at", null);
  }

  if (filter === "read") {
    query = query.not("read_at", "is", null);
  }

  const [result, unreadResult] = await Promise.all([
    query
      .order("created_at", { ascending: false })
      .order("id")
      .range((page - 1) * pageSize, page * pageSize - 1),

    supabase
      .from("agent_notifications")
      .select("id", { count: "exact", head: true })
      .eq("agent_id", user.id)
      .is("read_at", null),
  ]);

  if (result.error || unreadResult.error) {
    throw new Error("Unable to load notifications.");
  }

  const notifications = result.data ?? [];
  const unread = unreadResult.count ?? 0;
  const total = result.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  function pageLink(number: number) {
    return `/agent-portal/notifications?${
      new URLSearchParams({
        filter,
        page: String(number),
      })
    }`;
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-[#253471] p-7 text-white">
        <h1 className="text-3xl font-bold">Notifications</h1>
        <p className="mt-3 text-sm text-white/80">
          Stay informed about client activity and assignments.
        </p>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-500">
          {unread} unread notifications across your account
        </p>

        <form action={markAllNotificationsRead}>
          <button className="rounded-lg border bg-white px-4 py-2 text-sm">
            <CheckCheck className="mr-2 inline h-4 w-4" />
            Mark All Notifications as Read
          </button>
        </form>
      </div>

      <nav aria-label="Notification filters" className="flex flex-wrap gap-2">
        {["all", "unread", "read"].map((item) => (
          <Link
            key={item}
            href={`/agent-portal/notifications?filter=${item}`}
            aria-current={filter === item ? "page" : undefined}
            className={`rounded-lg border px-4 py-2 text-sm capitalize ${
              filter === item
                ? "bg-[#253471] text-white"
                : "bg-white text-[#253471]"
            }`}
          >
            {item}
          </Link>
        ))}
      </nav>

      <p className="text-sm text-gray-500">
        {total} matching notifications
      </p>

      {!notifications.length && (
        <section className="rounded-xl border bg-white p-10 text-center">
          <Bell className="mx-auto mb-4 h-10 w-10 text-gray-400" />
          <p className="font-semibold text-[#253471]">
            {filter === "unread"
              ? "No unread notifications on this page."
              : "No notifications match this page and filter."}
          </p>
        </section>
      )}

      {notifications.map((notification) => {
        const destination = safeDestination(notification.destination);

        return (
          <section
            key={notification.id}
            className={`rounded-xl border p-5 ${
              notification.read_at ? "bg-white" : "bg-[#f8f6f3]"
            }`}
          >
            <div className="flex items-start gap-4">
              <Bell className="mt-1 h-5 w-5 text-[#b79678]" />

              <div className="min-w-0 flex-1 break-words">
                <h2 className="font-bold text-[#253471]">
                  {notification.title}
                </h2>

                <p className="mt-2 text-sm text-gray-600">
                  {notification.body}
                </p>

                <p className="mt-2 text-xs text-gray-500">
                  {new Date(notification.created_at).toLocaleString("en-US", {
                    timeZone: "America/Denver",
                  })}
                </p>

                <div className="mt-4 flex flex-wrap gap-4">
                  {destination && (
                    <Link
                      href={destination}
                      className="text-sm font-semibold text-[#253471] underline"
                    >
                      View Activity
                    </Link>
                  )}

                  {!notification.read_at && (
                    <form action={markNotificationRead.bind(null, notification.id)}>
                      <button className="text-sm text-gray-600">
                        Mark as Read
                      </button>
                    </form>
                  )}
                </div>
              </div>

              {!notification.read_at && (
                <span className="h-2 w-2 rounded-full bg-[#253471]" />
              )}
            </div>
          </section>
        );
      })}

      <nav
        aria-label="Notification pages"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4 text-sm"
      >
        {page > 1 ? (
          <Link href={pageLink(page - 1)}>Previous</Link>
        ) : <span />}

        <span className="text-gray-500">
          Page {page} of {pages}
        </span>

        {page < pages && page < 10000 ? (
          <Link href={pageLink(page + 1)}>Next</Link>
        ) : <span />}
      </nav>
    </div>
  );
}