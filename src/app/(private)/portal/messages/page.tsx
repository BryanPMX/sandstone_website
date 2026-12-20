import Link from "next/link";
import MessageCenter from "./MessageCenter";

import {
  getConversations,
  requireClientCommunicationSession,
} from "@/lib/supabase/communication";

export const dynamic = "force-dynamic";

export default async function MessagesPage() {
  const { user } = await requireClientCommunicationSession();

  const conversations = await getConversations()
    .catch(() => null);

  return (
    <div className="space-y-4 sm:space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#8b7355]">
          Client Portal
        </p>

        <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
          Messages
        </h1>

        <p className="mt-2 text-sm text-gray-500">
          Stay connected with your Sandstone real estate team.
        </p>
      </header>

      <div className="rounded-xl border border-[#e5dfd7] bg-[#f8f6f3] p-4">
        <p className="text-sm font-semibold text-[#253471]">
          Private communication
        </p>

        <p className="mt-1 text-sm text-[#8b7355]">
          Your conversations are restricted to authorized
          participants.
        </p>
      </div>

      {conversations !== null && (
        <section className="grid grid-cols-2 gap-2 sm:gap-3">
          <div className="min-w-0 rounded-xl border border-[#e5dfd7] bg-white p-3 sm:p-5">
            <p className="text-sm text-gray-500">
              Active conversations
            </p>

            <p className="mt-2 text-3xl font-semibold text-[#253471]">
              {conversations.filter(
                (conversation) =>
                  conversation.status === "active"
              ).length}
            </p>
          </div>

          <div className="min-w-0 rounded-xl border border-[#e5dfd7] bg-white p-3 sm:p-5">
            <p className="text-sm text-gray-500">
              Recent closed conversations
            </p>

            <p className="mt-2 text-3xl font-semibold text-[#253471]">
              {conversations.filter(
                (conversation) =>
                  conversation.status === "closed"
              ).length}
            </p>
          </div>
        </section>
      )}

      {conversations?.length === 0 && (
        <section className="rounded-xl border border-[#e5dfd7] bg-white p-6">
          <h2 className="font-semibold text-[#253471]">
            Getting connected
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-gray-600">
            Your conversation will become available when
            Sandstone establishes your communication access.
            Visit your assigned agent page for more information.
          </p>

          <Link
            href="/portal/agent"
            className="mt-4 inline-flex rounded-lg bg-[#253471] px-4 py-2.5 text-sm font-semibold text-white"
          >
            My assigned agent
          </Link>
        </section>
      )}

      {conversations === null ? (
        <section className="rounded-2xl border border-red-200 bg-red-50 p-6">
          <h2 className="font-semibold text-red-800">
            Messages are temporarily unavailable
          </h2>

          <p className="mt-2 text-sm text-red-700">
            Please try again shortly.
          </p>

          <a
            href="/portal/messages"
            className="mt-4 inline-block text-sm font-semibold text-red-800 underline"
          >
            Try again
          </a>
        </section>
      ) : (
        <MessageCenter
          conversations={conversations}
          currentUserId={user.id}
        />
      )}

      <section className="rounded-xl border border-[#e5dfd7] bg-[#f8f6f3] p-5">
        <h2 className="font-semibold text-[#253471]">
          Communication preferences
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-gray-600">
          Use portal messages to communicate with your team.
          For urgent or time-sensitive matters, contact your
          assigned agent directly.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/portal/agent"
            className="rounded-lg border border-[#e5dfd7] bg-white px-4 py-2 text-sm font-semibold text-[#253471]"
          >
            Agent information
          </Link>

          <Link
            href="/portal/notifications"
            className="rounded-lg border border-[#e5dfd7] bg-white px-4 py-2 text-sm font-semibold text-[#253471]"
          >
            Notifications
          </Link>

          <Link
            href="/portal/settings"
            className="rounded-lg border border-[#e5dfd7] bg-white px-4 py-2 text-sm font-semibold text-[#253471]"
          >
            Account preferences
          </Link>
        </div>
      </section>

      <Link
        href="/portal"
        className="inline-block text-sm font-medium text-[#253471] hover:underline"
      >
        Back to dashboard
      </Link>
    </div>
  );
}