import Link from "next/link";
import { MessageSquare, LockKeyhole } from "lucide-react";

import {
  getAgentInbox,
  getAgentMessageThread,
} from "@/lib/supabase/agent-messaging";

import AgentMessageCenter from "./AgentMessageCenter";

export const dynamic = "force-dynamic";

export default async function AgentMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ conversation?: string }>;
}) {
  const params = await searchParams;
  const inbox = await getAgentInbox();

  const selected =
    inbox.find(
      (item) => item.id === params.conversation
    ) ?? inbox[0];

  const thread = selected
    ? await getAgentMessageThread(selected.id)
    : null;

  const unread = inbox.reduce(
    (total, item) => total + item.unread,
    0
  );

  return (
    <div className="space-y-4 sm:space-y-6">
      <section className="rounded-2xl bg-[#253471] p-4 text-white sm:p-7">
        <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
          Sandstone Agent Portal
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          Messages
        </h1>

        <p className="mt-3 text-sm text-white/80">
          Communicate directly with your assigned clients.
        </p>
      </section>

      <div className="grid grid-cols-2 gap-2 sm:gap-4">
        <section className="min-w-0 rounded-xl border bg-white p-3 sm:p-5">
          <p className="text-sm text-gray-500">
            Active conversations
          </p>
          <p className="mt-2 text-3xl font-bold text-[#253471]">
            {inbox.length}
          </p>
        </section>

        <section className="min-w-0 rounded-xl border bg-white p-3 sm:p-5">
          <p className="text-sm text-gray-500">
            Recent unread messages
          </p>
          <p className="mt-2 text-3xl font-bold text-[#253471]">
            {unread}
          </p>
        </section>
      </div>

      <section className="grid min-w-0 overflow-hidden rounded-2xl border bg-white xl:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="min-w-0 border-b xl:border-b-0 xl:border-r">
          <div className="border-b p-4">
            <h2 className="font-bold text-[#253471]">
              Client Inbox
            </h2>
          </div>

          <div className="flex gap-2 overflow-x-auto p-2 xl:block xl:max-h-[650px] xl:overflow-y-auto xl:p-0">
            {inbox.map((item) => (
              <Link
                key={item.id}
                href={`/agent-portal/messages?conversation=${item.id}`}
                className={`block w-[200px] shrink-0 rounded-lg border p-3 xl:w-full xl:rounded-none xl:border-x-0 xl:border-t-0 xl:p-4 ${
                  selected?.id === item.id
                    ? "bg-[#f8f6f3]"
                    : "hover:bg-gray-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#253471]">
                    {item.name}
                  </span>

                  {item.unread > 0 && (
                    <span className="rounded-full bg-[#253471] px-2 py-1 text-xs text-white">
                      {item.unread}
                    </span>
                  )}
                </div>

                <p className="mt-2 truncate text-xs text-gray-500">
                  {item.preview}
                </p>
              </Link>
            ))}
          </div>
        </aside>

        <div className="min-w-0">
          {selected && thread ? (
            <>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b p-3 sm:p-4">
                <div>
                  <h2 className="font-bold text-[#253471]">
                    {selected.name}
                  </h2>

                  <p className="mt-1 flex items-center gap-1 text-xs text-gray-500">
                    <LockKeyhole className="h-3 w-3" />
                    Private client conversation
                  </p>
                </div>

                <Link
                  href={`/agent-portal/clients/${selected.clientId}`}
                  className="rounded-lg border px-3 py-2 text-xs font-medium"
                >
                  View Client
                </Link>
              </header>

              <AgentMessageCenter
                key={selected.id}
                conversationId={selected.id}
                initial={thread}
              />
            </>
          ) : (
            <div className="flex min-h-[400px] flex-col items-center justify-center p-8 text-center">
              <MessageSquare className="mb-4 h-12 w-12 text-gray-400" />

              <h2 className="font-bold text-[#253471]">
                No conversations yet
              </h2>

              <p className="mt-2 max-w-sm text-sm text-gray-500">
                Conversations become available when the owner
                assigns clients to your active agent account.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}