import Image from "next/image";
import Link from "next/link";
import { ArrowRight, UserRound } from "lucide-react";
import { getAssignedAgent } from "@/lib/supabase/agent";

export async function AssignedAgentCard() {
  const result = await getAssignedAgent()
    .then((assignment) => ({ assignment, failed: false }))
    .catch(() => ({ assignment: null, failed: true }));

  const agent = result.assignment?.agent;

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6">
      <p className="text-xs font-semibold uppercase tracking-widest text-sandstone-bronze">
        Your team
      </p>

      <h2 className="mt-2 text-xl text-sandstone-navy">
        Your Sandstone Agent
      </h2>

      <div className="my-6 flex items-center gap-4">
        {agent ? (
          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full bg-sandstone-off-white">
            <Image
              src={agent.image}
              alt={agent.name}
              fill
              sizes="64px"
              className="object-cover object-top"
            />
          </div>
        ) : (
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#f3ebe2]">
            <UserRound className="h-7 w-7 text-sandstone-bronze" />
          </div>
        )}

        <div className="min-w-0">
          <p className="font-semibold text-sandstone-navy">
            {agent?.name ?? "Sandstone Real Estate Group"}
          </p>

          <p className="mt-1 text-xs text-gray-500">
            {result.failed
              ? "Agent information temporarily unavailable"
              : agent?.role ?? "Awaiting agent assignment"}
          </p>
        </div>
      </div>

      <Link
        href="/portal/agent"
        className="flex items-center justify-between rounded-xl bg-sandstone-off-white px-4 py-3 text-sm font-semibold text-sandstone-navy hover:underline"
      >
        View My Agent
        <ArrowRight size={16} />
      </Link>

      {agent && (
        <Link
          href="/portal/messages"
          className="mt-3 flex items-center justify-between rounded-xl border border-[#e5dfd7] px-4 py-3 text-sm font-semibold text-sandstone-navy transition hover:bg-sandstone-off-white"
        >
          Message my team
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      )}

      {!agent && !result.failed && (
        <p className="mt-4 text-xs leading-relaxed text-gray-500">
          Your dedicated agent will appear here once
          Sandstone completes your assignment.
        </p>
      )}
    </section>
  );
}