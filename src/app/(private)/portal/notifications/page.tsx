import Link from "next/link";
import NotificationCenter from "./NotificationCenter";

import {
  getFilteredClientNotifications,
  requireClientCommunicationSession,
  type ClientNotificationFilter,
  getUnreadNotificationCount,
} from "@/lib/supabase/communication";

export const dynamic = "force-dynamic";

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    filter?: string;
    page?: string;
  }>;
}) {
  await requireClientCommunicationSession();

  const params = await searchParams;

  const filter: ClientNotificationFilter =
    params.filter === "unread" ||
    params.filter === "read"
      ? params.filter
      : "all";

  const requestedPage = Number(params.page ?? "1");

  const currentPage = Number.isSafeInteger(requestedPage)
    ? Math.max(1, Math.min(10000, requestedPage))
    : 1;

  const result = await Promise.all([
    getFilteredClientNotifications(filter, currentPage),
    getUnreadNotificationCount(),
  ]).catch(() => null);

  function pageHref(
    nextFilter: ClientNotificationFilter,
    page = 1
  ) {
    const query = new URLSearchParams();

    if (nextFilter !== "all") {
      query.set("filter", nextFilter);
    }

    if (page > 1) {
      query.set("page", String(page));
    }

    const suffix = query.toString();

    return suffix
      ? `/portal/notifications?${suffix}`
      : "/portal/notifications";
  }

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
            Matching notifications
          </p>

          <p className="mt-2 text-3xl font-semibold text-[#253471]">
            {result ? result[0].total : "Unavailable"}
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

      <nav
        aria-label="Notification filters"
        className="flex flex-wrap gap-2 rounded-xl border border-[#e5dfd7] bg-white p-3"
      >
        {([
          { value: "all", label: "All notifications" },
          { value: "unread", label: "Unread" },
          { value: "read", label: "Read" },
        ] as const).map((item) => (
          <Link
            key={item.value}
            href={pageHref(item.value)}
            aria-current={
              filter === item.value ? "page" : undefined
            }
            className={
              filter === item.value
                ? "rounded-lg bg-[#253471] px-4 py-2 text-sm font-semibold text-white"
                : "rounded-lg px-4 py-2 text-sm font-medium text-[#253471] hover:bg-[#f8f6f3]"
            }
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {result ? (
        <>

          <NotificationCenter
            key={`${filter}-${currentPage}`}
            notifications={result[0].notifications}
            unreadCount={result[1]}
          />

          {(result[0].totalPages > 1 || currentPage > 1) && (
            <nav
              aria-label="Notification pagination"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5dfd7] bg-white p-4"
            >
              {currentPage > 1 ? (
                <Link
                  href={pageHref(filter, currentPage - 1)}
                  className="rounded-lg border border-[#e5dfd7] px-4 py-2 text-sm font-semibold text-[#253471]"
                >
                  Previous
                </Link>
              ) : (
                <span className="text-sm text-gray-400">
                  Previous
                </span>
              )}

              <span className="text-sm text-gray-500">
                Page {currentPage} of {result[0].totalPages}
              </span>

              {currentPage < Math.min(result[0].totalPages, 10000) ? (
                <Link
                  href={pageHref(filter, currentPage + 1)}
                  className="rounded-lg border border-[#e5dfd7] px-4 py-2 text-sm font-semibold text-[#253471]"
                >
                  Next
                </Link>
              ) : (
                <span className="text-sm text-gray-400">
                  Next
                </span>
              )}
            </nav>
          )}
        </>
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

      <section className="rounded-xl border border-[#e5dfd7] bg-[#f8f6f3] p-5">
        <h2 className="font-semibold text-[#253471]">
          Manage your notifications
        </h2>

        <p className="mt-2 text-sm text-gray-600">
          Review your showing, document, journey, and
          message notification preferences in account settings.
        </p>

        <p className="mt-2 text-xs text-gray-500">
          Marking notifications as read does not delete them.
          Mark all as read applies to your entire account.
        </p>

        <Link
          href="/portal/settings"
          className="mt-4 inline-flex rounded-lg bg-[#253471] px-4 py-2.5 text-sm font-semibold text-white"
        >
          Notification preferences
        </Link>
      </section>

      <Link
        href="/portal"
        className="inline-block text-sm font-medium text-[#253471] hover:underline"
      >
        Back to dashboard
      </Link>
    </div>
  );
}