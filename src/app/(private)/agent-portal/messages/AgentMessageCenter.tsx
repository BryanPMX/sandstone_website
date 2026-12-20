"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  loadAgentMessages,
  sendAgentMessage,
  readAgentMessages,
} from "./actions";

type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

type Receipt = {
  message_id: string;
  user_id: string;
  read_at: string;
};

type Thread = {
  messages: Message[];
  receipts: Receipt[];
  hasMore: boolean;
  currentUserId: string;
};

export default function AgentMessageCenter({
  conversationId,
  initial,
}: {
  conversationId: string;
  initial: Thread;
}) {
  const [messages, setMessages] = useState(initial.messages);
  const [receipts, setReceipts] = useState(initial.receipts);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [page, setPage] = useState(0);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState("");

  const request = useRef<{
    id: string;
    body: string;
  } | null>(null);

  const bottom = useRef<HTMLDivElement>(null);

  function mergeMessages(incoming: Message[]) {
    setMessages((current) => {
      const merged = new Map(
        current.map((message) => [message.id, message])
      );

      for (const message of incoming) {
        merged.set(message.id, message);
      }

      return [...merged.values()].sort(
        (a, b) =>
          a.created_at.localeCompare(b.created_at) ||
          a.id.localeCompare(b.id)
      );
    });
  }

  function mergeReceipts(incoming: Receipt[]) {
    setReceipts((current) => {
      const merged = new Map(
        current.map((receipt) => [
          `${receipt.message_id}:${receipt.user_id}`,
          receipt,
        ])
      );

      for (const receipt of incoming) {
        merged.set(
          `${receipt.message_id}:${receipt.user_id}`,
          receipt
        );
      }

      return [...merged.values()];
    });
  }

  useEffect(() => {
    let active = true;
    let refreshing = false;

    async function refresh() {
      if (
        refreshing ||
        document.visibilityState !== "visible"
      ) return;

      refreshing = true;

      try {
        const result = await loadAgentMessages(
          conversationId
        );

        if (!active) return;

        mergeMessages(result.messages);
        mergeReceipts(result.receipts);

        const unread = result.messages.filter(
          (message) =>
            message.sender_id !== initial.currentUserId &&
            !result.receipts.some(
              (receipt) =>
                receipt.message_id === message.id &&
                receipt.user_id === initial.currentUserId
            )
        );

        if (unread.length) {
          await readAgentMessages(
            conversationId,
            unread.map((message) => message.id)
          );
        }
      } catch {
        if (active) {
          setError("Unable to refresh messages.");
        }
      } finally {
        refreshing = false;
      }
    }

    void refresh();

    const timer = window.setInterval(refresh, 8000);

    document.addEventListener(
      "visibilitychange",
      refresh
    );

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener(
        "visibilitychange",
        refresh
      );
    };
  }, [conversationId, initial.currentUserId]);

  useEffect(() => {
    bottom.current?.scrollIntoView({
      behavior: "instant",
      block: "nearest",
    });
  }, []);

  async function send() {
    const content = body.trim();

    if (!content || busy || content.length > 5000) {
      return;
    }

    setBusy(true);
    setError("");

    if (request.current?.body !== content) {
      request.current = {
        id: crypto.randomUUID(),
        body: content,
      };
    }

    try {
      const message = await sendAgentMessage(
        conversationId,
        request.current.id,
        content
      );

      mergeMessages([message]);

      request.current = null;
      setBody("");

      window.requestAnimationFrame(() =>
        bottom.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        })
      );
    } catch {
      setError("Message not sent. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  async function loadOlder() {
    if (loadingOlder || !hasMore) return;

    setLoadingOlder(true);

    try {
      const result = await loadAgentMessages(
        conversationId,
        page + 1
      );

      mergeMessages(result.messages);
      mergeReceipts(result.receipts);
      setPage((current) => current + 1);
      setHasMore(result.hasMore);

      if (document.visibilityState === "visible") {
        await readAgentMessages(
          conversationId,
          result.messages
            .filter(
              (message) =>
                message.sender_id !== initial.currentUserId
            )
            .map((message) => message.id)
        );
      }
    } catch {
      setError("Unable to load older messages.");
    } finally {
      setLoadingOlder(false);
    }
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-col xl:min-h-[560px]">
      <div className="h-[clamp(240px,42dvh,420px)] min-w-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[#f8f6f3] p-3 xl:h-auto xl:max-h-[560px] xl:p-4">
        {hasMore && (
          <button
            onClick={loadOlder}
            disabled={loadingOlder}
            className="mx-auto block rounded-lg border bg-white px-4 py-2 text-xs"
          >
            {loadingOlder
              ? "Loading..."
              : "Load older messages"}
          </button>
        )}

        {!messages.length && (
          <p className="py-16 text-center text-sm text-gray-500">
            Start a conversation with your client.
          </p>
        )}

        {messages.map((message) => {
          const mine =
            message.sender_id === initial.currentUserId;

          const read = receipts.some(
            (receipt) =>
              receipt.message_id === message.id &&
              receipt.user_id !== initial.currentUserId
          );

          return (
            <div
              key={message.id}
              className={`flex ${
                mine ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`min-w-0 max-w-[90%] rounded-2xl px-3 py-3 sm:max-w-[85%] sm:px-4 ${
                  mine
                    ? "bg-[#253471] text-white"
                    : "border bg-white text-gray-800"
                }`}
              >
                <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm">
                  {message.body}
                </p>

                <div className="mt-2 flex justify-end gap-2 text-[10px] opacity-70">
                  <span>
                    {new Date(
                      message.created_at
                    ).toLocaleString("en-US", {
                      timeZone: "America/Denver",
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>

                  {mine && (
                    <span>{read ? "Read" : "Sent"}</span>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        <div ref={bottom} />
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        className="space-y-3 border-t bg-white p-4"
      >
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}

        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          disabled={busy}
          maxLength={5000}
          rows={3}
          placeholder="Write a message to your client..."
          aria-label="Message"
          className="w-full resize-none rounded-xl border p-3 text-sm"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-gray-500">
            {body.length}/5000
          </span>

          <button
            disabled={busy || !body.trim()}
            className="rounded-lg bg-[#253471] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Sending..." : "Send Message"}
          </button>
        </div>
      </form>
    </div>
  );
}