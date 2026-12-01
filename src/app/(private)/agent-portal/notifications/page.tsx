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

export default async function AgentNotificationsPage() {
  const { supabase, user } = await requireAgentSession();

  const { data, error } = await supabase
    .from("agent_notifications")
    .select("id, title, body, category, destination, read_at, created_at")
    .eq("agent_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    throw new Error("Unable to load notifications.");
  }

  const notifications = data ?? [];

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
          {notifications.filter((n) => !n.read_at).length} unread recent notifications
        </p>

        <form action={markAllNotificationsRead}>
          <button className="rounded-lg border bg-white px-4 py-2 text-sm">
            <CheckCheck className="mr-2 inline h-4 w-4" />
            Mark All as Read
          </button>
        </form>
      </div>

      {!notifications.length && (
        <section className="rounded-xl border bg-white p-10 text-center">
          <Bell className="mx-auto mb-4 h-10 w-10 text-gray-400" />
          <p className="font-semibold text-[#253471]">
            You're all caught up.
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

              <div className="min-w-0 flex-1">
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
    </div>
  );
}