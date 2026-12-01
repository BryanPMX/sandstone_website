"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { useFormStatus } from "react-dom";
import { logoutAction } from "@/actions/auth";
import {
  LayoutDashboard,
  Heart,
  Search,
  CalendarDays,
  Route,
  UserRound,
  FolderClosed,
  MessageSquare,
  Bell,
  Settings,
  ArrowLeft,
  LogOut,
  Menu,
  X,
  LoaderCircle,
} from "lucide-react";

const groups = [
  {
    label: "Workspace",
    items: [
      { label: "Overview", icon: LayoutDashboard, href: "/portal" },
      { label: "Saved Properties", icon: Heart, href: "/portal/saved-properties" },
      { label: "Find Properties", icon: Search, href: "/listings" },
      { label: "My Showings", icon: CalendarDays, href: "/portal/showings" },
      { label: "My Journey", icon: Route, href: "/portal/journey" },
    ],
  },
  {
    label: "Client Services",
    items: [
      { label: "My Agent", icon: UserRound, href: "/portal/agent" },
      { label: "Documents", icon: FolderClosed, href: "/portal/documents" },
      { label: "Messages", icon: MessageSquare, href: "/portal/messages" },
      { label: "Notifications", icon: Bell, href: "/portal/notifications" },
      { label: "Settings", icon: Settings, href: "/portal/settings" },
    ],
  },
];

function SignOutButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm text-white/70 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
    >
      {pending ? (
        <LoaderCircle className="h-4 w-4 animate-spin" />
      ) : (
        <LogOut className="h-4 w-4" />
      )}
      {pending ? "Signing out..." : "Sign out"}
    </button>
  );
}

export default function PortalSidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setMobileOpen(!mobileOpen)}
        aria-label={mobileOpen ? "Close portal menu" : "Open portal menu"}
        aria-expanded={mobileOpen}
        aria-controls="portal-sidebar"
        className="fixed left-4 top-4 z-[60] flex h-11 w-11 items-center justify-center rounded-xl bg-sandstone-navy text-white shadow-lg lg:hidden"
      >
        {mobileOpen ? <X size={22} /> : <Menu size={22} />}
      </button>

      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      <aside
        id="portal-sidebar"
        className={`fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col overflow-y-auto bg-[#253471] text-white transition-transform duration-300 lg:visible lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0 ${
          mobileOpen ? "visible translate-x-0" : "invisible -translate-x-full"
        }`}
      >
        <div className="border-b border-white/10 px-6 pb-6 pt-16 lg:pt-7">
          <Link
            href="/portal"
            onClick={() => setMobileOpen(false)}
            className="flex justify-center"
          >
            <Image
              src="/desktop-hero-logo.webp"
              alt="Sandstone Real Estate Group"
              width={190}
              height={125}
              className="h-auto w-40 brightness-0 invert"
              priority
            />
          </Link>

          <p className="mt-4 text-center text-[10px] font-semibold uppercase tracking-[0.3em] text-[#d0ae8c]">
            Client Portal
          </p>
        </div>

        <nav
          aria-label="Client portal navigation"
          className="flex-1 space-y-6 px-4 py-6"
        >
          {groups.map((group) => (
            <div key={group.label}>
              <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#d0ae8c]">
                {group.label}
              </p>

              <div className="space-y-1">
                {group.items.map(({ label, icon: Icon, href }) => {
                  const active =
                    pathname === href ||
                    (href !== "/portal" && pathname.startsWith(`${href}/`));

                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={`relative flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition ${
                        active
                          ? "bg-white/15 text-white"
                          : "text-white/70 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      {active && (
                        <span className="absolute bottom-2 left-0 top-2 w-1 rounded-r-full bg-[#d0ae8c]" />
                      )}

                      <Icon
                        className={`h-[18px] w-[18px] shrink-0 ${
                          active ? "text-[#d0ae8c]" : ""
                        }`}
                      />

                      {label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="space-y-1 border-t border-white/10 p-4">
          <Link
            href="/"
            className="flex items-center gap-3 rounded-lg px-4 py-3 text-sm text-white/70 hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to website
          </Link>

          <form action={logoutAction}>
            <SignOutButton />
          </form>

          <p className="px-4 pb-2 pt-3 text-[10px] leading-relaxed text-white/40">
            &copy; {new Date().getFullYear()} Sandstone Real Estate Group
          </p>
        </div>
      </aside>
    </>
  );
}