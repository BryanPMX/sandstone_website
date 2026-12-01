import Link from "next/link";
import { Bell, ArrowRight } from "lucide-react";

import {
  getClientNotifications,
  getUnreadNotificationCount,
} from "@/lib/supabase/communication";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Denver",
  }).format(new Date(value));
}

export default async function RecentActivity() {
  const result = await Promise.all([
    getClientNotifications(),
    getUnreadNotificationCount(),
  ]).catch(() => null);

  const notifications = result?.[0].slice(0, 5) ?? [];
  const unreadCount = result?.[1] ?? null;

  return (
    <section className="rounded-2xl border border-[#e5dfd7] bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Bell
            size={22}
            className="text-[#8b7355]"
          />

          <h2 className="text-lg font-semibold text-[#253471]">
            Recent Activity
          </h2>

          {unreadCount !== null && unreadCount > 0 && (
            <span className="rounded-full bg-[#253471] px-2.5 py-1 text-xs font-medium text-white">
              {unreadCount} unread
            </span>
          )}
        </div>

        <Link
          href="/portal/notifications"
          className="inline-flex items-center gap-2 text-sm font-medium text-[#253471] hover:underline"
        >
          View all
          <ArrowRight size={16} />
        </Link>
      </div>

      {!result ? (
        <div className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">
          Recent activity is temporarily unavailable.
        </div>
      ) : notifications.length === 0 ? (
        <div className="py-10 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#f8f6f3] text-[#b79678]">
            <Bell size={25} strokeWidth={1.5} />
          </div>

          <p className="font-medium text-[#253471]">
            No recent activity
          </p>

          <p className="mt-2 text-sm text-gray-500">
            Updates about your real estate journey will
            appear here.
          </p>
        </div>
      ) : (
        <div className="mt-4 divide-y divide-[#e5dfd7]">
          {notifications.map((notification) => (
            <Link
              key={notification.id}
              href="/portal/notifications"
              className="flex items-start gap-3 py-4 hover:bg-[#f8f6f3]"
            >
              <span
                className={`mt-2 h-2 w-2 shrink-0 rounded-full ${
                  notification.read_at
                    ? "bg-gray-300"
                    : "bg-[#253471]"
                }`}
              />

              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-semibold text-[#253471]">
                  {notification.title}
                </p>

                <p className="mt-1 line-clamp-2 break-words text-sm text-gray-500">
                  {notification.body}
                </p>

                <p className="mt-2 text-xs text-gray-400">
                  {formatDate(notification.created_at)}
                </p>
              </div>

              <ArrowRight
                size={16}
                className="mt-1 shrink-0 text-[#8b7355]"
              />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}