"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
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

  const menuButton = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!mobileOpen) return;

    const media = window.matchMedia("(min-width: 1024px)");

    if (media.matches) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function closeMenu() {
      setMobileOpen(false);
      menuButton.current?.focus();
    }

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu();
        return;
      }

      if (event.key !== "Tab") return;

      const items = [
        menuButton.current,
        ...Array.from(
          sidebarRef.current?.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled])'
          ) ?? []
        ),
      ].filter(
        (item): item is HTMLElement =>
          item !== null && item.getClientRects().length > 0
      );

      const first = items[0];
      const last = items[items.length - 1];

      if (!first || !last) return;

      if (
        event.shiftKey &&
        document.activeElement === first
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        document.activeElement === last
      ) {
        event.preventDefault();
        first.focus();
      }
    }

    function handleResize(event: MediaQueryListEvent) {
      if (event.matches) setMobileOpen(false);
    }

    document.addEventListener("keydown", handleKey);
    media.addEventListener("change", handleResize);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKey);
      media.removeEventListener("change", handleResize);
    };
  }, [mobileOpen]);

  return (
    <>
      <button
        ref={menuButton}
        type="button"
        onClick={() => setMobileOpen((open) => !open)}
        aria-label={mobileOpen ? "Close portal menu" : "Open portal menu"}
        aria-expanded={mobileOpen}
        aria-controls="portal-sidebar"
        className="fixed left-3 top-2.5 z-[60] sm:left-4 sm:top-4 flex h-11 w-11 items-center justify-center rounded-xl bg-sandstone-navy text-white shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b79678] lg:hidden"
      >
        {mobileOpen ? <X size={22} /> : <Menu size={22} />}
      </button>

      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          tabIndex={-1}
          onClick={() => {
            setMobileOpen(false);
            menuButton.current?.focus();
          }}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      <aside
        ref={sidebarRef}
        id="portal-sidebar"
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(280px,85vw)] flex-col overflow-y-auto overscroll-contain bg-[#253471] text-white transition-transform duration-300 motion-reduce:transition-none lg:visible lg:sticky lg:top-0 lg:h-dvh lg:w-[260px] lg:shrink-0 lg:translate-x-0 ${
          mobileOpen ? "visible translate-x-0" : "invisible -translate-x-full"
        }`}
      >
        <div className="border-b border-white/10 px-6 pb-4 pt-16 lg:pb-6 lg:pt-7">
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
          className="flex-1 space-y-4 px-3 py-4 lg:space-y-6 lg:px-4 lg:py-6"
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
                      className={`relative flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d0ae8c] ${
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
            onClick={() => setMobileOpen(false)}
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