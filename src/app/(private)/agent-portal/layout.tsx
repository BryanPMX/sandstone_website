import WorkspaceNavLink from "@/components/portal/WorkspaceNavLink";
import "@/components/portal/portal-workspace.css";
import { BarChart3 as AnalyticsNavIcon } from "lucide-react";
import { Workflow as AutomationNavIcon } from "lucide-react";
import { MessagesSquare as CommunicationNavIcon, PhoneOff } from "lucide-react";
import UnreadCounts from "./UnreadCounts";
import { Bell as AgentBell, ListTodo as AgentTasksIcon, CalendarDays as AgentCalendarIcon, Settings as AgentSettingsIcon } from "lucide-react";
import { MessageSquare as AgentMessageIcon } from "lucide-react";
import { FolderOpen } from "lucide-react";
import type { ReactNode } from "react";
import type { Metadata } from "next";

import { LayoutDashboard, Users, LogOut, CalendarDays, Route } from "lucide-react";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import { agentLogout } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Agent Workspace | Sandstone Real Estate Group",
  robots: { index: false, follow: false },
};

const navigation = [
  {
    label: "Business Portal",
    href: "/owner-portal",
    icon: LayoutDashboard,
  },
  {
    label: "My Workspace",
    href: "/agent-portal/workspace",
    icon: LayoutDashboard,
  },
  {
    label: "My Analytics",
    href: "/agent-portal/analytics",
    icon: AnalyticsNavIcon,
  },
  {
    label: "Automation",
    href: "/agent-portal/automation",
    icon: AutomationNavIcon,
  },
  {
    label: "Communications",
    href: "/agent-portal/communications",
    icon: CommunicationNavIcon,
  },
  { label: "Do Not Call List", href: "/owner-portal/do-not-call", icon: PhoneOff },
  { label: "CRM", href: "/agent-portal/crm", icon: Users },
  { label: "Dashboard", href: "/agent-portal", icon: LayoutDashboard },
  { label: "Clients", href: "/agent-portal/clients", icon: Users },
  { label: "Journeys", href: "/agent-portal/journeys", icon: Route },
  { label: "Documents", href: "/agent-portal/documents", icon: FolderOpen },
  { label: "Messages", href: "/agent-portal/messages", icon: AgentMessageIcon },

  { label: "Notifications", href: "/agent-portal/notifications", icon: AgentBell },
  { label: "Tasks", href: "/agent-portal/tasks", icon: AgentTasksIcon },
  { label: "Calendar", href: "/agent-portal/calendar", icon: AgentCalendarIcon },
  { label: "Settings", href: "/agent-portal/settings", icon: AgentSettingsIcon },
  { label: "Showings", href: "/agent-portal/showings", icon: CalendarDays },
];

export default async function AgentPortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { agent, user } = await requireAgentSession();

  return (
    <div className="sandstone-workspace min-h-screen bg-[#f8f6f3] lg:flex">
      <a
        href="#agent-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:p-4"
      >
        Skip to main content
      </a>
      <aside className="bg-[#1d2858] p-5 text-white lg:min-h-screen lg:w-64 lg:shrink-0">
        <div className="border-b border-white/15 pb-5">
          <p className="text-xl font-semibold tracking-widest">SANDSTONE</p>
          <p className="mt-1 text-xs tracking-wider text-[#d0ae8c]">
            REAL ESTATE GROUP
          </p>
          <p className="mt-5 text-xs uppercase tracking-widest text-white/60">
            Agent workspace
          </p>
        </div>

        <nav aria-label="Agent workspace navigation" className="mt-5 flex flex-wrap gap-2 lg:flex-col">
          {navigation.map(({ label, href, icon: Icon }) => (
            <WorkspaceNavLink
              key={href}
              href={href}
              className="flex items-center gap-3 rounded-lg px-4 py-3 text-sm hover:bg-white/10"
            >
              <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-[#d0ae8c]" />
              {label}
            </WorkspaceNavLink>
          ))}
        </nav>

        <form action={agentLogout} className="mt-8">
          <button className="flex items-center gap-3 rounded-lg px-4 py-3 text-sm hover:bg-white/10">
            <LogOut className="h-5 w-5" />
            Sign out
          </button>
        </form>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 bg-white px-6 py-5">
          <div>
            <p className="text-xs uppercase tracking-widest text-[#8b7355]">
              Sandstone workspace
            </p>
            <h1 className="mt-1 text-xl font-semibold text-[#253471]">
              Personal Agent Workspace
            </h1>
          </div>

          <div className="min-w-0 break-all text-right">
            <p className="text-sm font-semibold text-[#253471]">{agent.name}</p>
            <p className="text-xs text-gray-500">{user.email}</p>
          </div>
        </header>

        <main id="agent-main-content" tabIndex={-1} className="mx-auto min-w-0 max-w-[1600px] p-4 sm:p-6 lg:p-8">
          <div className="mb-5 flex justify-end"><UnreadCounts /></div>{children}
        </main>

        <footer className="border-t border-gray-200 p-5 text-center text-xs text-gray-500">
          Sandstone Real Estate Group - Luxury. Lifestyle. Legacy.
        </footer>
      </div>
    </div>
  );
}