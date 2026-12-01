"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell, MessageSquare } from "lucide-react";

type Counts = {
  messages: number;
  notifications: number;
};

export default function UnreadCounts() {
  const [counts, setCounts] = useState<Counts | null>(null);

  useEffect(() => {
    let disposed = false;
    let loading = false;

    async function refresh() {
      if (disposed || loading) return;

      loading = true;

      try {
        const response = await fetch(
          "/api/agent-portal/unread-counts",
          { cache: "no-store" }
        );

        if (response.status === 401 || response.status === 403) {
          if (!disposed) setCounts(null);
          return;
        }

        if (!response.ok) return;

        const result: Counts = await response.json();

        if (!disposed) setCounts(result);
      } catch {
        // Retry on the next polling interval.
      } finally {
        loading = false;
      }
    }

    void refresh();

    const timer = window.setInterval(refresh, 15000);

    window.addEventListener("focus", refresh);

    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const items = [
    {
      label: "Messages",
      href: "/agent-portal/messages",
      count: counts?.messages,
      icon: MessageSquare,
    },
    {
      label: "Notifications",
      href: "/agent-portal/notifications",
      count: counts?.notifications,
      icon: Bell,
    },
  ];

  return (
    <div className="flex flex-wrap items-center gap-3">
      {items.map(({ label, href, count, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-label={`${label}: ${count ?? "unknown"} unread`}
          className="relative flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm text-[#253471]"
        >
          <Icon className="h-4 w-4" />

          <span>{label}</span>

          {typeof count === "number" && count > 0 && (
            <span className="rounded-full bg-[#253471] px-2 py-0.5 text-xs text-white">
              {count > 99 ? "99+" : count}
            </span>
          )}
        </Link>
      ))}
    </div>
  );
}