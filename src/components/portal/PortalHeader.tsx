"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";

type PortalHeaderProps = {
  fullName: string;
  email: string;
  initials: string;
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
};

export default function PortalHeader({
  fullName,
  email,
  initials,
}: PortalHeaderProps) {
  const pathname = usePathname();
  const title = pageTitles[pathname] ?? "Client Portal";

  return (
    <header className="sticky top-0 z-30 flex min-h-[76px] items-center justify-between gap-3 border-b border-gray-200 bg-white px-5 pl-20 sm:px-8 sm:pl-20 lg:pl-8">
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-sandstone-bronze">
          Client Portal
        </p>

        <h1 className="mt-1 truncate text-lg font-bold text-sandstone-navy">
          {title}
        </h1>
      </div>

      <div className="flex min-w-0 items-center gap-3 sm:gap-5">
        <Link
          href="/portal/notifications"
          aria-label="Notifications"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gray-200 text-sandstone-navy transition hover:bg-[#f8f6f3]"
        >
          <Bell className="h-5 w-5" />
        </Link>

        <div className="hidden h-9 w-px bg-gray-200 sm:block" />

        <Link
          href="/portal/settings"
          aria-label="Account settings"
          className="flex min-w-0 items-center gap-3"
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