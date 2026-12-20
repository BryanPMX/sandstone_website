"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";

type PortalHeaderProps = {
  fullName: string;
  email: string;
  initials: string;
  unreadNotifications: number | null;
};

const pageTitles: Record<string, string> = {
  "/portal": "Overview",
  "/portal/saved-properties": "Saved Properties",
  "/portal/showings": "My Showings",
  "/portal/journey": "My Journey",
  "/portal/agent": "My Agent",
  "/portal/documents": "Documents",
  "/portal/messages": "Messages",
  "/portal/notifications": "Notifications",
  "/portal/settings": "Settings",
  "/portal/settings/password": "Change Password",
};

export default function PortalHeader({
  fullName,
  email,
  initials,
  unreadNotifications,
}: PortalHeaderProps) {
  const pathname = usePathname();
  const title =
    pageTitles[pathname] ??
    Object.entries(pageTitles)
      .filter(([path]) => path !== "/portal")
      .sort(([a], [b]) => b.length - a.length)
      .find(([path]) => pathname.startsWith(`${path}/`))?.[1] ??
    "Client Portal";

  const hasUnread =
    unreadNotifications !== null && unreadNotifications > 0;

  return (
    <header className="sticky top-0 z-30 flex min-h-[64px] items-center justify-between gap-2 sm:min-h-[76px] sm:gap-3 border-b border-gray-200 bg-white px-3 pl-16 sm:px-8 sm:pl-20 lg:pl-8">
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-sandstone-bronze">
          Client Portal
        </p>

        <h1 className="mt-1 truncate text-base font-bold sm:text-lg text-sandstone-navy">
          {title}
        </h1>
      </div>

      <div className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-5">
        <Link
          href="/portal/notifications"
          aria-label={
            unreadNotifications === null
              ? "Notifications"
              : `Notifications, ${unreadNotifications} unread`
          }
          className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gray-200 text-sandstone-navy transition hover:bg-[#f8f6f3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#253471]"
        >
          <Bell className="h-5 w-5" aria-hidden="true" />

          {hasUnread && (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#253471] px-1 text-[10px] font-bold text-white ring-2 ring-white"
            >
              {unreadNotifications! > 99
                ? "99+"
                : unreadNotifications}
            </span>
          )}
        </Link>

        <div className="hidden h-9 w-px bg-gray-200 sm:block" />

        <Link
          href="/portal/settings"
          aria-label="Account settings"
          className="flex min-w-0 items-center gap-3 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#253471]"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#eee4d9] text-sm font-bold text-sandstone-navy">
            {initials}
          </div>

          <div className="hidden min-w-0 max-w-[240px] sm:block">
            <p
              title={fullName}
              className="truncate text-sm font-semibold text-sandstone-navy"
            >
              {fullName}
            </p>

            <p
              title={email}
              className="mt-0.5 truncate text-xs text-gray-500"
            >
              {email || "Client account"}
            </p>
          </div>
        </Link>
      </div>
    </header>
  );
}