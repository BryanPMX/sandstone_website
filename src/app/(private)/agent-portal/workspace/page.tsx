import Link from "next/link";
import { requireAgentSession } from "@/lib/supabase/agent-session";

export const dynamic = "force-dynamic";

const groups = [
  {
    title: "Clients and relationships",
    links: [
      ["Assigned clients", "/agent-portal/clients"],
      ["CRM contacts", "/agent-portal/crm/contacts"],
      ["Leads", "/agent-portal/crm/leads"],
      ["Client journeys", "/agent-portal/journeys"],
    ],
  },
  {
    title: "Sales and transactions",
    links: [
      ["Sales pipeline", "/agent-portal/crm/board"],
      ["Create opportunity", "/agent-portal/crm/opportunities/new"],
      ["Transactions", "/agent-portal/crm/transactions"],
      ["Deadlines", "/agent-portal/crm/transactions/deadlines"],
    ],
  },
  {
    title: "Daily productivity",
    links: [
      ["Tasks", "/agent-portal/tasks"],
      ["Follow-ups", "/agent-portal/crm/follow-ups"],
      ["Calendar", "/agent-portal/calendar"],
      ["Showings", "/agent-portal/showings"],
      ["CRM activity", "/agent-portal/crm/activity"],
    ],
  },
  {
    title: "Communication and resources",
    links: [
      ["Messages", "/agent-portal/messages"],
      ["Notifications", "/agent-portal/notifications"],
      ["Documents", "/agent-portal/documents"],
      ["Communications", "/agent-portal/communications"],
    ],
  },
  {
    title: "Performance and account",
    links: [
      ["My analytics", "/agent-portal/analytics"],
      ["Automation", "/agent-portal/automation"],
      ["Account settings", "/agent-portal/settings"],
    ],
  },
];

export default async function AgentWorkspacePage() {
  await requireAgentSession();

  return (
    <div className="space-y-6">
      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <h1 className="text-3xl font-bold">My workspace</h1>
        <p className="mt-2 text-sm text-white/80">
          Access your client, sales and productivity tools.
        </p>
      </header>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {groups.map((group) => (
          <section
            key={group.title}
            className="rounded-xl border bg-white p-5"
          >
            <h2 className="font-semibold text-[#253471]">
              {group.title}
            </h2>

            <div className="mt-4 grid gap-2">
              {group.links.map(([label, href]) => (
                <Link
                  key={href}
                  href={href}
                  className="rounded-lg border px-4 py-3 text-sm font-medium text-[#253471] hover:bg-[#f8f6f3] focus-visible:outline focus-visible:outline-2"
                >
                  {label}
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}