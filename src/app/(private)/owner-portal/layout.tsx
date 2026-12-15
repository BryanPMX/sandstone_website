import { PhoneOff } from "lucide-react";
import WorkspaceNavLink from "@/components/portal/WorkspaceNavLink";
import "@/components/portal/portal-workspace.css";
import { Database as MigrationNavIcon } from "lucide-react";
import { BarChart3 as AnalyticsNavIcon } from "lucide-react";
import { Workflow as AutomationNavIcon } from "lucide-react";
import { MessagesSquare as CommunicationNavIcon } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import {
  LayoutDashboard,
  UsersRound,
  ShieldCheck,
  ClipboardList,
} from "lucide-react";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { logoutAction } from "@/actions/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Business Portal | Sandstone",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const navigation = [
  {
    label: "Do Not Call List",
    href: "/owner-portal/do-not-call",
    icon: PhoneOff,
  },
  {
    label: "Data Migration",
    href: "/owner-portal/migration",
    icon: MigrationNavIcon,
  },
  {
    label: "Analytics",
    href: "/owner-portal/analytics",
    icon: AnalyticsNavIcon,
  },
  {
    label: "Automation",
    href: "/owner-portal/automation",
    icon: AutomationNavIcon,
  },
  {
    label: "Communications",
    href: "/owner-portal/communications",
    icon: CommunicationNavIcon,
  },
  {
    label: "CRM",
    href: "/owner-portal/crm",
    icon: UsersRound,
  },
  {
    label: "Settings",
    href: "/owner-portal/settings",
    icon: ShieldCheck,
  },
  {
    label: "Overview",
    href: "/owner-portal",
    icon: LayoutDashboard,
  },
  {
    label: "Operations",
    href: "/owner-portal/operations",
    icon: UsersRound,
  },
    {
    label: "Agent Oversight",
    href: "/owner-portal/team",
    icon: UsersRound,
  },
    {
    label: "Clients",
    href: "/owner-portal/clients",
    icon: UsersRound,
  },
    {
    label: "Agent Accounts",
    href: "/owner-portal/agents",
    icon: UsersRound,
  },
  {
    label: "Audit History",
    href: "/owner-portal/audit",
    icon: ClipboardList,
  },
];

export default async function OwnerLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { user, supabase } = await requireOwnerSession();

  const { data: role, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (roleError || !role) {
    throw new Error("Unable to verify staff identity.");
  }

  const isAgent = role.role === "agent";

  return (
    <div className="sandstone-workspace min-h-screen bg-[#f8f6f3] lg:flex">
      <a
        href="#owner-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:p-4"
      >
        Skip to main content
      </a>
      <aside className="bg-[#1d2858] p-6 text-white lg:min-h-screen lg:w-72 lg:shrink-0">
        <p className="text-xs uppercase tracking-[0.25em] text-[#d0ae8c]">
          Sandstone
        </p>

        <h1 className="mt-2 text-xl font-bold">
          Business Portal
        </h1>

        <div className="mt-5 flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 p-3 text-xs">
          <ShieldCheck className="h-5 w-5 text-[#d0ae8c]" />
          Authorized Staff Access
        </div>

        <nav
          aria-label="Business administration"
          className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1"
        >
          {navigation.map(({ label, href, icon: Icon }) => (
            <WorkspaceNavLink
              key={href}
              href={href}
              className="flex min-w-0 items-center gap-2 rounded-lg px-3 py-3 text-sm transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            >
              <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
              {label}
            </WorkspaceNavLink>
          ))}
        </nav>

        {isAgent && (
          <div className="mt-6 border-t border-white/15 pt-4">
            <WorkspaceNavLink
              href="/agent-portal/workspace"
              className="flex items-center gap-2 rounded-lg px-3 py-3 text-sm transition hover:bg-white/10"
            >
              <LayoutDashboard className="h-5 w-5 shrink-0" />
              My Agent Workspace
            </WorkspaceNavLink>
          </div>
        )}

        <form action={logoutAction} className="mt-8">
          <button className="w-full rounded-lg border border-white/20 px-4 py-3 text-sm">
            Sign out
          </button>
        </form>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-white px-6 py-5">
          <div>
            <p className="text-xs text-gray-500">
              Sandstone Real Estate Group
            </p>
            <p className="font-semibold text-[#253471]">
              Business Administration
            </p>
          </div>

          <div className="min-w-0 break-all text-right">
            <p className="text-xs font-semibold text-[#8b7355]">
              BUSINESS ADMINISTRATOR
            </p>
            <p className="text-sm text-gray-600">
              {user.email}
            </p>
          </div>
        </header>

        <main
          id="owner-main-content"
          tabIndex={-1}
          className="mx-auto min-w-0 max-w-[1600px] p-4 sm:p-6 lg:p-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}