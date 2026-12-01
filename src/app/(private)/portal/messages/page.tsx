import Link from "next/link";
import MessageCenter from "./MessageCenter";

import {
  getConversations,
  requireCommunicationSession,
} from "@/lib/supabase/communication";

export const dynamic = "force-dynamic";

export default async function MessagesPage() {
  const { user } = await requireCommunicationSession();

  const conversations = await getConversations()
    .catch(() => null);

  return (
    <div className="space-y-6">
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

      <Link
        href="/portal"
        className="inline-block text-sm font-medium text-[#253471] hover:underline"
      >
        Back to dashboard
      </Link>
    </div>
  );
}