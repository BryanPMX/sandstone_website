"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  Check,
  CheckCheck,
  MessageSquare,
  CalendarDays,
  FolderClosed,
  MapPin,
  User,
} from "lucide-react";

import {
  markNotificationReadAction,
  markAllNotificationsReadAction,
} from "../actions";

import type {
  ClientNotification,
} from "@/lib/supabase/communication";

const categoryIcons = {
  message: MessageSquare,
  showing: CalendarDays,
  document: FolderClosed,
  journey: MapPin,
  account: User,
  general: Bell,
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Denver",
  }).format(new Date(value));
}

export default function NotificationCenter({
  notifications,
  unreadCount,
}: {
  notifications: ClientNotification[];
  unreadCount: number;
}) {
  const router = useRouter();

  const [filter, setFilter] =
    useState<"all" | "unread">("all");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const visible = notifications.filter(
    (notification) =>
      filter === "all" || !notification.read_at
  );

  async function markRead(id: string) {
    if (busy) return;

    setBusy(true);
    setError("");

    try {
      const result =
        await markNotificationReadAction(id);

      if (!result.success) {
        setError(result.error);
        return;
      }

      router.refresh();
    } catch {
      setError("Unable to update notification.");
    } finally {
      setBusy(false);
    }
  }

  async function markAll() {
    if (busy) return;

    setBusy(true);
    setError("");

    try {
      const result =
        await markAllNotificationsReadAction();

      if (!result.success) {
        setError(result.error);
        return;
      }

      router.refresh();
    } catch {
      setError("Unable to update notifications.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 rounded-xl border border-[#e5dfd7] bg-white p-1">
          {(["all", "unread"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={`rounded-lg px-4 py-2 text-sm font-medium ${
                filter === value
                  ? "bg-[#253471] text-white"
                  : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              {value === "all"
                ? "All notifications"
                : `Unread (${unreadCount})`}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={busy || unreadCount === 0}
          onClick={() => void markAll()}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#253471] disabled:opacity-40"
        >
          <CheckCheck size={18} />
          Mark all as read
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-[#e5dfd7] bg-white px-6 py-16 text-center shadow-sm">
          <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-[#f8f6f3] text-[#b79678]">
            <Bell size={34} strokeWidth={1.5} />
          </div>

          <h2 className="text-xl font-semibold text-[#253471]">
            {filter === "unread"
              ? "No unread notifications in this view"
              : "No notifications yet"}
          </h2>

          <p className="mx-auto mt-3 max-w-md text-sm text-gray-500">
            {filter === "unread"
              ? "Recent unread notifications will appear here."
              : "Updates about your real estate journey will appear here."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((notification) => {
            const Icon =
              categoryIcons[
                notification.category as keyof typeof categoryIcons
              ] ?? Bell;

            return (
              <article
                key={notification.id}
                className={`rounded-2xl border p-5 shadow-sm ${
                  notification.read_at
                    ? "border-[#e5dfd7] bg-white"
                    : "border-[#d0ae8c] bg-[#f8f6f3]"
                }`}
              >
                <div className="flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#8b7355]">
                    <Icon size={21} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="break-words font-semibold text-[#253471]">
                        {notification.title}
                      </h2>

                      {!notification.read_at && (
                        <span className="rounded-full bg-[#253471] px-2 py-0.5 text-xs text-white">
                          New
                        </span>
                      )}
                    </div>

                    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-600">
                      {notification.body}
                    </p>

                    <p className="mt-3 text-xs text-gray-500">
                      {formatDate(notification.created_at)}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-4">
                      {notification.destination && (
                        <Link
                          href={notification.destination}
                          className="text-sm font-semibold text-[#253471] hover:underline"
                        >
                          View details
                        </Link>
                      )}

                      {!notification.read_at && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void markRead(notification.id)
                          }
                          className="inline-flex items-center gap-1 text-sm font-medium text-[#8b7355] disabled:opacity-50"
                        >
                          <Check size={16} />
                          Mark as read
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {notifications.length >= 100 && (
        <p className="text-center text-xs text-gray-500">
          Showing your 100 most recent notifications.
        </p>
      )}
    </section>
  );
}