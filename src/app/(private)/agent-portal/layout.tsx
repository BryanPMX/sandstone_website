import WorkspaceNavLink from "@/components/portal/WorkspaceNavLink";
import AgentResponsiveSidebar from "@/components/portal/AgentResponsiveSidebar";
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
    <div className="sandstone-workspace agent-workspace min-h-dvh bg-[#f8f6f3] lg:flex">
      <a
        href="#agent-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:p-4"
      >
        Skip to main content
      </a>
      <AgentResponsiveSidebar>
        <div className="hidden border-b border-white/15 pb-5 lg:block">
          <p className="text-xl font-semibold tracking-widest">SANDSTONE</p>
          <p className="mt-1 text-xs tracking-wider text-[#d0ae8c]">
            REAL ESTATE GROUP
          </p>
          <p className="mt-5 text-xs uppercase tracking-widest text-white/60">
            Agent workspace
          </p>
        </div>

        <nav aria-label="Agent workspace navigation" className="mt-3 grid gap-1 min-[400px]:grid-cols-2 lg:mt-5 lg:flex lg:flex-col lg:gap-2">
          {navigation.map(({ label, href, icon: Icon }) => (
            <WorkspaceNavLink
              key={href}
              href={href}
              className="flex min-h-[44px] min-w-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-white/10 lg:px-4 lg:py-3"
            >
              <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-[#d0ae8c]" />
              {label}
            </WorkspaceNavLink>
          ))}
        </nav>

        <form action={agentLogout} className="mt-4 border-t border-white/15 pt-3 lg:mt-8 lg:border-0 lg:pt-0">
          <button className="flex min-h-[44px] min-w-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-white/10 lg:px-4 lg:py-3">
            <LogOut className="h-5 w-5" />
            Sign out
          </button>
        </form>
      </AgentResponsiveSidebar>

      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-white px-3 py-3 sm:px-6 lg:py-5">
          <div>
            <p className="hidden text-xs uppercase tracking-widest text-[#8b7355] sm:block">
              Sandstone workspace
            </p>
            <h1 className="text-base font-semibold text-[#253471] sm:mt-1 sm:text-xl">
              Agent Workspace
            </h1>
          </div>

          <div className="hidden min-w-0 text-right sm:block">
            <p className="text-sm font-semibold text-[#253471]">{agent.name}</p>
            <p className="text-xs text-gray-500">{user.email}</p>
          </div>
        </header>

        <main id="agent-main-content" tabIndex={-1} className="mx-auto min-w-0 max-w-[1600px] p-4 sm:p-6 lg:p-8">
          <div className="mb-3 flex justify-end sm:mb-5"><UnreadCounts /></div>{children}
        </main>

        <footer className="border-t border-gray-200 p-5 text-center text-xs text-gray-500">
          Sandstone Real Estate Group - Luxury. Lifestyle. Legacy.
        </footer>
      </div>
    </div>
  );
}