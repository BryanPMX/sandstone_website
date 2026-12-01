import Link from "next/link";
import NotificationCenter from "./NotificationCenter";

import {
  getClientNotifications,
  getUnreadNotificationCount,
} from "@/lib/supabase/communication";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const result = await Promise.all([
    getClientNotifications(),
    getUnreadNotificationCount(),
  ]).catch(() => null);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#8b7355]">
          Client Portal
        </p>

        <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
          Notifications
        </h1>

        <p className="mt-2 text-sm text-gray-500">
          Stay informed about your real estate journey.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-[#e5dfd7] bg-white p-5 shadow-sm">
          <p className="text-sm text-gray-500">
            Recent notifications
          </p>

          <p className="mt-2 text-3xl font-semibold text-[#253471]">
            {result ? result[0].length : "Unavailable"}
          </p>
        </div>

        <div className="rounded-2xl border border-[#e5dfd7] bg-white p-5 shadow-sm">
          <p className="text-sm text-gray-500">
            Unread notifications
          </p>

          <p className="mt-2 text-3xl font-semibold text-[#253471]">
            {result ? result[1] : "Unavailable"}
          </p>
        </div>
      </div>

      {result ? (
        <NotificationCenter
          notifications={result[0]}
          unreadCount={result[1]}
        />
      ) : (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700"
        >
          Notifications are temporarily unavailable.

          <a
            href="/portal/notifications"
            className="ml-2 font-semibold underline"
          >
            Try again
          </a>
        </div>
      )}

      <Link
        href="/portal"
        className="inline-block text-sm font-medium text-[#253471] hover:underline"
      >
        Back to dashboard
      </Link>
    </div>
  );
}