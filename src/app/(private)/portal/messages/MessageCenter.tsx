"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  loadMessagesAction,
  sendMessageAction,
  markMessagesReadAction,
} from "../actions";

import type {
  Conversation,
  PortalMessage,
  MessageReceipt,
} from "@/lib/supabase/communication";

type Props = {
  conversations: Conversation[];
  currentUserId: string;
};

type PendingMessage = {
  requestId: string;
  conversationId: string;
  body: string;
};

function agentName(slug: string) {
  return slug
    .split("-")
    .map((part) =>
      part.charAt(0).toUpperCase() + part.slice(1)
    )
    .join(" ");
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Denver",
  }).format(new Date(value));
}

function mergeMessages(
  existing: PortalMessage[],
  incoming: PortalMessage[]
) {
  const unique = new Map<string, PortalMessage>();

  for (const message of [...existing, ...incoming]) {
    unique.set(message.id, message);
  }

  return [...unique.values()].sort(
    (a, b) =>
      a.created_at.localeCompare(b.created_at) ||
      a.id.localeCompare(b.id)
  );
}

function ConversationPanel({
  conversation,
  currentUserId,
}: {
  conversation: Conversation;
  currentUserId: string;
}) {
  const [messages, setMessages] =
    useState<PortalMessage[]>([]);

  const [receipts, setReceipts] =
    useState<MessageReceipt[]>([]);

  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(0);

  const [failedMessage, setFailedMessage] =
    useState<PendingMessage | null>(null);

  const busy = useRef(false);
  const sendingRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const markedRead = useRef(new Set<string>());

  const load = useCallback(
    async (requestedPage = 0) => {
      if (busy.current) return;

      busy.current = true;

      try {
        const result = await loadMessagesAction(
          conversation.id,
          requestedPage
        );

        if (
          !result.success ||
          result.currentUserId !== currentUserId
        ) {
          setSyncError(true);
          return;
        }

        setSyncError(false);

        setMessages((previous) =>
          mergeMessages(previous, result.messages)
        );

        setReceipts((previous) => {
          const merged = new Map<string, MessageReceipt>();

          for (const receipt of [
            ...previous,
            ...result.receipts,
          ]) {
            merged.set(
              `${receipt.message_id}:${receipt.user_id}`,
              receipt
            );
          }

          return [...merged.values()];
        });

        if (requestedPage > 0) {
          setPage(requestedPage);
          setHasMore(result.hasMore);
        } else {
          setHasMore((previous) =>
            previous || result.hasMore
          );
        }

        if (document.visibilityState === "visible") {
          const unreadIds = result.messages
            .filter(
              (message) =>
                message.sender_id !== currentUserId &&
                !markedRead.current.has(message.id) &&
                !result.receipts.some(
                  (receipt) =>
                    receipt.message_id === message.id &&
                    receipt.user_id === currentUserId
                )
            )
            .map((message) => message.id);

          if (unreadIds.length > 0) {
            const readResult =
              await markMessagesReadAction(unreadIds);

            if (readResult.success) {
              unreadIds.forEach((id) =>
                markedRead.current.add(id)
              );
            }
          }
        }
      } catch {
        setSyncError(true);
      } finally {
        busy.current = false;
        setLoading(false);
        setLoadingOlder(false);
      }
    },
    [conversation.id, currentUserId]
  );

  useEffect(() => {
    const initialLoad = window.setTimeout(() => { void load(); }, 0);

    const timer = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        navigator.onLine
      ) {
        void load();
      }
    }, 10000);

    function refresh() {
      if (document.visibilityState === "visible") {
        void load();
      }
    }

    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);

    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener(
        "visibilitychange",
        refresh
      );
    };
  }, [load]);

  async function loadOlder() {
    if (busy.current || loadingOlder) return;

    const container = scrollRef.current;
    const previousHeight = container?.scrollHeight ?? 0;

    setLoadingOlder(true);
    await load(page + 1);

    window.requestAnimationFrame(() => {
      if (container) {
        container.scrollTop +=
          container.scrollHeight - previousHeight;
      }
    });
  }

  async function deliver(pending: PendingMessage) {
    if (sendingRef.current) return;

    sendingRef.current = true;
    setSending(true);
    setError("");

    try {
      const result = await sendMessageAction(
        pending.conversationId,
        pending.requestId,
        pending.body
      );

      if (!result.success) {
        setFailedMessage(pending);
        setError(result.error);
        return;
      }

      setMessages((previous) =>
        mergeMessages(previous, [result.message])
      );

      setDraft("");
      setFailedMessage(null);

      window.requestAnimationFrame(() => {
        bottomRef.current?.scrollIntoView({
          behavior: window.matchMedia(
            "(prefers-reduced-motion: reduce)"
          ).matches ? "auto" : "smooth",
          block: "nearest",
        });
      });

      void load();
    } catch {
      setFailedMessage(pending);
      setError("Message could not be sent. Please retry.");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  async function send() {
    if (
      sendingRef.current ||
      !draft.trim() ||
      draft.trim().length > 5000 ||
      conversation.status !== "active"
    ) {
      return;
    }

    await deliver({
      requestId: crypto.randomUUID(),
      conversationId: conversation.id,
      body: draft.trim(),
    });
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-[#e5dfd7] bg-white shadow-sm">
      <header className="flex flex-wrap items-center gap-3 border-b border-[#e5dfd7] p-3 sm:flex-nowrap sm:gap-4 sm:p-5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#253471] text-lg font-semibold text-white">
          {agentName(conversation.agent_slug)
            .split(" ")
            .slice(0, 2)
            .map((part) => part[0])
            .join("")}
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-[#253471]">
            {agentName(conversation.agent_slug)}
          </h2>

          <p className="text-sm text-gray-500">
            {conversation.status === "active"
              ? "Sandstone Real Estate Group"
              : "Archived conversation"}
          </p>
        </div>

        <span className="rounded-full bg-[#f8f6f3] px-3 py-1 text-xs text-[#8b7355]">
          Private
        </span>
      </header>

      {syncError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 px-5 py-3 text-sm text-amber-800"
        >
          Messages could not be refreshed.

          <button
            type="button"
            onClick={() => void load()}
            className="font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}

      <div
        ref={scrollRef}
        role="region"
        aria-label="Conversation message history"
        tabIndex={0}
        className="h-[clamp(240px,48dvh,560px)] overflow-y-auto overscroll-contain bg-[#f8f6f3] p-3 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#253471] sm:p-6"
      >
        {hasMore && (
          <div className="mb-5 text-center">
            <button
              type="button"
              disabled={loadingOlder}
              onClick={() => void loadOlder()}
              className="rounded-lg border border-[#d0ae8c] bg-white px-4 py-2 text-sm font-medium text-[#253471] disabled:opacity-50"
            >
              {loadingOlder
                ? "Loading..."
                : "Load older messages"}
            </button>
          </div>
        )}

        {loading ? (
          <p className="py-20 text-center text-sm text-gray-500">
            Loading your conversation...
          </p>
        ) : messages.length === 0 ? (
          <div className="py-20 text-center">
            <h3 className="font-semibold text-[#253471]">
              {syncError
                ? "Conversation unavailable"
                : "Start the conversation"}
            </h3>

            <p className="mt-2 text-sm text-gray-500">
              {syncError
                ? "Please refresh your messages."
                : "Your messages will appear here."}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {messages.map((message) => {
              const own =
                message.sender_id === currentUserId;

              const read = receipts.some(
                (receipt) =>
                  receipt.message_id === message.id &&
                  receipt.user_id !== currentUserId
              );

              return (
                <div
                  key={message.id}
                  className={`flex ${
                    own ? "justify-end" : "justify-start"
                  }`}
                >
                  <div className="min-w-0 max-w-[90%] sm:max-w-[75%]">
                    <div
                      className={`whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        own
                          ? "rounded-br-sm bg-[#253471] text-white"
                          : "rounded-bl-sm border border-[#e5dfd7] bg-white text-[#2d2f36]"
                      }`}
                    >
                      {message.body}
                    </div>

                    <p
                      className={`mt-1 text-xs text-gray-500 ${
                        own ? "text-right" : "text-left"
                      }`}
                    >
                      {formatTime(message.created_at)}
                      {own && (read ? " - Read" : " - Sent")}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {conversation.status === "active" ? (
        <div className="border-t border-[#e5dfd7] p-3 sm:p-5">
          {error && (
            <div
              role="alert"
              className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700"
            >
              {error}

              {failedMessage && (
                <button
                  type="button"
                  disabled={sending}
                  onClick={() =>
                    void deliver(failedMessage)
                  }
                  className="ml-3 font-semibold underline"
                >
                  Retry message
                </button>
              )}
            </div>
          )}

          <form
            onSubmit={(event) => {
              event.preventDefault();

              if (failedMessage) {
                void deliver(failedMessage);
              } else {
                void send();
              }
            }}
          >
            <label
              htmlFor="message-draft"
              className="sr-only"
            >
              Your message
            </label>

            <textarea
              id="message-draft"
              aria-describedby="message-character-count"
              value={draft}
              maxLength={5000}
              rows={3}
              disabled={sending || !!failedMessage}
              onChange={(event) =>
                setDraft(event.target.value)
              }
              placeholder="Write a message to your agent..."
              className="w-full resize-y rounded-xl border border-[#e5dfd7] p-3 text-sm text-[#2d2f36] outline-none focus:border-[#253471] disabled:bg-gray-50"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <span
                id="message-character-count"
                className="text-xs text-gray-500"
              >
                {draft.length.toLocaleString()} / 5,000
              </span>

              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="rounded-xl bg-[#253471] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#1d2858] disabled:opacity-50"
              >
                {sending
                  ? "Sending..."
                  : failedMessage
                    ? "Retry"
                    : "Send message"}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="border-t border-[#e5dfd7] p-4 text-center text-sm text-gray-500">
          This conversation is archived. You can still view
          your message history.
        </div>
      )}
    </section>
  );
}

export default function MessageCenter({
  conversations,
  currentUserId,
}: Props) {
  const [selectedId, setSelectedId] = useState(
    conversations.find(
      (conversation) => conversation.status === "active"
    )?.id ??
      conversations[0]?.id ??
      ""
  );

  const selected =
    conversations.find(
      (conversation) => conversation.id === selectedId
    ) ??
    conversations.find(
      (conversation) => conversation.status === "active"
    ) ??
    conversations[0];

  if (!selected) {
    return (
      <section className="rounded-2xl border border-[#e5dfd7] bg-white px-6 py-16 text-center shadow-sm">
        <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-[#f8f6f3] text-[#b79678]">
          <svg
            width="36"
            height="36"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" />
          </svg>
        </div>

        <h2 className="text-xl font-semibold text-[#253471]">
          Your conversation starts here
        </h2>

        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-gray-500">
          Once your Sandstone team establishes your private
          conversation, you will be able to communicate
          with your agent directly through your portal.
        </p>

        <Link
          href="/portal/agent"
          className="mt-6 inline-flex rounded-xl bg-[#253471] px-6 py-3 text-sm font-semibold text-white hover:bg-[#1d2858]"
        >
          View My Agent
        </Link>
      </section>
    );
  }

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="min-w-0 rounded-2xl border border-[#e5dfd7] bg-white p-3 shadow-sm sm:p-4">
        <h2 className="mb-4 font-semibold text-[#253471]">
          Conversations
        </h2>

        <div className="flex gap-2 overflow-x-auto pb-2 xl:block xl:max-h-[65dvh] xl:space-y-2 xl:overflow-y-auto">
          {conversations.map((conversation) => (
            <button
              key={conversation.id}
              type="button"
              aria-pressed={
                selected.id === conversation.id
              }
              onClick={() =>
                setSelectedId(conversation.id)
              }
              className={`w-[180px] shrink-0 rounded-xl sm:w-[220px] border p-3 text-left focus-visible:outline-2 focus-visible:outline-[#253471] xl:w-full ${
                selected.id === conversation.id
                  ? "border-[#b79678] bg-[#f8f6f3]"
                  : "border-transparent hover:bg-gray-50"
              }`}
            >
              <p className="text-sm font-semibold text-[#253471]">
                {agentName(conversation.agent_slug)}
              </p>

              <p className="mt-1 text-xs text-gray-500">
                {conversation.status === "active"
                  ? "Active conversation"
                  : "Archived conversation"}
              </p>
            </button>
          ))}
        </div>
      </aside>

      <ConversationPanel
        key={selected.id}
        conversation={selected}
        currentUserId={currentUserId}
      />
    </div>
  );
}