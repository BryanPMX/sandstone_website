import type { ReactNode } from "react";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import { AgentCrmNavigation } from "./navigation";

export const dynamic = "force-dynamic";

export default async function AgentCrmLayout({
    children,
}: {
    children: ReactNode;
}) {
    const { agent } = await requireAgentSession();

    return (
        <div className="min-w-0 space-y-5">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#8b7355]">
                        Sandstone Real Estate Group
                    </p>

                    <p className="mt-1 text-lg font-semibold text-[#253471]">
                        Agent CRM
                    </p>
                </div>

                <div className="rounded-lg border bg-[#f8f6f3] px-4 py-2">
                    <p className="text-xs text-gray-500">
                        Assigned workspace
                    </p>

                    <p className="text-sm font-medium text-[#253471]">
                        {agent.name}
                    </p>
                </div>
            </header>

            <AgentCrmNavigation />

            <div className="min-w-0">
                {children}
            </div>
        </div>
    );
}