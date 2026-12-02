import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { hasAccountAccess } from "@/lib/supabase/account-access";

export type Conversation = {
  id: string;
  agent_slug: string;
  status: "active" | "closed";
  created_at: string;
};

export type PortalMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

export type MessageReceipt = {
  message_id: string;
  user_id: string;
  read_at: string;
};

export type ClientNotification = {
  id: string;
  title: string;
  body: string;
  category: string;
  destination: string | null;
  read_at: string | null;
  created_at: string;
};

export type ClientPreferences = {
  email_updates: boolean;
  marketing_emails: boolean;
  showing_notifications: boolean;
  document_notifications: boolean;
  journey_notifications: boolean;
  message_notifications: boolean;
};

export const DEFAULT_PREFERENCES: ClientPreferences = {
  email_updates: false,
  marketing_emails: false,
  showing_notifications: true,
  document_notifications: true,
  journey_notifications: true,
  message_notifications: true,
};

export function isPortalUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export const requireCommunicationSession = cache(async () => {
  const supabase = await createClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (
    error ||
    !user ||
    user.is_anonymous ||
    !user.email_confirmed_at
  ) {
    throw new Error("Authentication required.");
  }

  if (!(await hasAccountAccess(supabase))) {
    throw new Error("Account access unavailable.");
  }

  return { supabase, user };
});

export const requireClientCommunicationSession = cache(
  async () => {
    const session = await requireCommunicationSession();

    const { data, error } = await session.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", session.user.id)
      .maybeSingle();

    if (error || data?.role !== "client") {
      throw new Error("Client access required.");
    }

    return session;
  }
);

// Conversations

export const getConversations = cache(async () => {
  const { supabase, user } =
    await requireCommunicationSession();

  const { data, error } = await supabase
    .from("conversations")
    .select("id, agent_slug, status, created_at")
    .eq("client_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    throw new Error("Unable to load conversations.");
  }

  return (data ?? []) as Conversation[];
});

export const getActiveConversation = cache(async () => {
  const { supabase, user } =
    await requireCommunicationSession();

  const { data, error } = await supabase
    .from("conversations")
    .select("id, agent_slug, status, created_at")
    .eq("client_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  if (error) {
    throw new Error("Unable to load active conversation.");
  }

  return data as Conversation | null;
});

export async function getClientConversation(
  conversationId: string
) {
  if (
    typeof conversationId !== "string" ||
    !isPortalUuid(conversationId)
  ) {
    throw new Error("Invalid conversation.");
  }

  const { supabase, user } =
    await requireClientCommunicationSession();

  const { data, error } = await supabase
    .from("conversations")
    .select("id, agent_slug, status, created_at")
    .eq("id", conversationId)
    .eq("client_id", user.id)
    .maybeSingle();

  if (error || !data) {
    throw new Error("Conversation unavailable.");
  }

  return data as Conversation;
}

// Message history

export async function getConversationMessages(
  conversationId: string,
  page = 0
) {
  if (
    !isPortalUuid(conversationId) ||
    !Number.isInteger(page) ||
    page < 0 ||
    page > 10000
  ) {
    throw new Error("Invalid message request.");
  }

  const { supabase } =
    await requireCommunicationSession();

  const pageSize = 50;
  const start = page * pageSize;

  const { data, error } = await supabase
    .from("messages")
    .select("id, conversation_id, sender_id, body, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(start, start + pageSize);

  if (error) {
    throw new Error("Unable to load messages.");
  }

  const messages = (data ?? []) as PortalMessage[];

  return {
    messages: messages.slice(0, pageSize).reverse(),
    hasMore: messages.length > pageSize,
  };
}

// Message read receipts

export async function getMessageReceipts(
  messageIds: string[]
) {
  if (messageIds.length === 0) {
    return [] as MessageReceipt[];
  }

  if (
    messageIds.length > 100 ||
    !messageIds.every(isPortalUuid)
  ) {
    throw new Error("Invalid receipt request.");
  }

  const { supabase } =
    await requireCommunicationSession();

  const { data, error } = await supabase
    .from("message_receipts")
    .select("message_id, user_id, read_at")
    .in("message_id", messageIds);

  if (error) {
    throw new Error("Unable to load message receipts.");
  }

  return (data ?? []) as MessageReceipt[];
}

// Send a message using the authenticated database identity.

export async function sendPortalMessage(
  conversationId: string,
  requestId: string,
  body: string
) {
  const content = body.trim();

  if (
    !isPortalUuid(conversationId) ||
    !isPortalUuid(requestId) ||
    content.length < 1 ||
    content.length > 5000 ||
    content.includes("\u0000")
  ) {
    throw new Error("Invalid message.");
  }

  const { supabase, user } =
    await requireCommunicationSession();

  const existing = await supabase
    .from("messages")
    .select("id, conversation_id, sender_id, body, created_at")
    .eq("sender_id", user.id)
    .eq("client_request_id", requestId)
    .maybeSingle();

  if (existing.error) {
    throw new Error("Unable to verify message request.");
  }

  if (existing.data) {
    if (
      existing.data.conversation_id !== conversationId ||
      existing.data.body !== content
    ) {
      throw new Error("Conflicting message request.");
    }

    return existing.data as PortalMessage;
  }

  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      client_request_id: requestId,
      body: content,
    })
    .select("id, conversation_id, sender_id, body, created_at")
    .single();

  if (error) {
    if (error.code === "23505") {
      const retry = await supabase
        .from("messages")
        .select("id, conversation_id, sender_id, body, created_at")
        .eq("sender_id", user.id)
        .eq("client_request_id", requestId)
        .maybeSingle();

      if (
        !retry.error &&
        retry.data &&
        retry.data.conversation_id === conversationId &&
        retry.data.body === content
      ) {
        return retry.data as PortalMessage;
      }
    }

    throw new Error("Message could not be sent. Please retry.");
  }

  return data as PortalMessage;
}

export async function markMessagesRead(
  messageIds: string[]
) {
  const ids = [...new Set(messageIds)];

  if (ids.length === 0) return;

  if (
    ids.length > 100 ||
    !ids.every(isPortalUuid)
  ) {
    throw new Error("Invalid message selection.");
  }

  const { supabase, user } =
    await requireCommunicationSession();

  const { data: messages, error: messageError } =
    await supabase
      .from("messages")
      .select("id")
      .in("id", ids)
      .neq("sender_id", user.id);

  if (messageError) {
    throw new Error("Unable to verify messages.");
  }

  const readableIds = (messages ?? []).map(
    (message) => message.id as string
  );

  if (readableIds.length === 0) return;

  const { data: receipts, error: receiptError } =
    await supabase
      .from("message_receipts")
      .select("message_id")
      .eq("user_id", user.id)
      .in("message_id", readableIds);

  if (receiptError) {
    throw new Error("Unable to verify read status.");
  }

  const alreadyRead = new Set(
    (receipts ?? []).map((receipt) => receipt.message_id)
  );

  for (const messageId of readableIds) {
    if (alreadyRead.has(messageId)) continue;

    const { error } = await supabase
      .from("message_receipts")
      .insert({ message_id: messageId });

    if (error && error.code !== "23505") {
      throw new Error("Unable to update read status.");
    }
  }
}

export const getUnreadMessageCount = cache(async () => {
  const { supabase, user } =
    await requireCommunicationSession();

  let unread = 0;
  const pageSize = 100;

  for (let start = 0; ; start += pageSize) {
    const { data: messages, error } = await supabase
      .from("messages")
      .select("id")
      .neq("sender_id", user.id)
      .order("id", { ascending: true })
      .range(start, start + pageSize - 1);

    if (error) {
      throw new Error("Unable to count unread messages.");
    }

    if (!messages?.length) break;

    const ids = messages.map((message) => message.id);

    const { data: receipts, error: receiptError } =
      await supabase
        .from("message_receipts")
        .select("message_id")
        .eq("user_id", user.id)
        .in("message_id", ids);

    if (receiptError) {
      throw new Error("Unable to count read messages.");
    }

    unread += ids.length - (receipts?.length ?? 0);

    if (messages.length < pageSize) break;
  }

  return unread;
});

// Notifications

export const getClientNotifications = cache(async () => {
  const { supabase, user } =
    await requireCommunicationSession();

  const { data, error } = await supabase
    .from("client_notifications")
    .select("id, title, body, category, destination, read_at, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(100);

  if (error) {
    throw new Error("Unable to load notifications.");
  }

  return (data ?? []) as ClientNotification[];
});

export const getUnreadNotificationCount = cache(async () => {
  const { supabase, user } =
    await requireCommunicationSession();

  const { count, error } = await supabase
    .from("client_notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .is("read_at", null);

  if (error) {
    throw new Error("Unable to count notifications.");
  }

  return count ?? 0;
});

export async function markNotificationRead(
  notificationId: string
) {
  if (!isPortalUuid(notificationId)) {
    throw new Error("Invalid notification.");
  }

  const { supabase, user } =
    await requireCommunicationSession();

  const { error } = await supabase
    .from("client_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .eq("user_id", user.id)
    .is("read_at", null);

  if (error) {
    throw new Error("Unable to update notification.");
  }
}

export async function markAllNotificationsRead() {
  const { supabase, user } =
    await requireCommunicationSession();

  const { error } = await supabase
    .from("client_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("read_at", null);

  if (error) {
    throw new Error("Unable to update notifications.");
  }
}

// Account settings

export const getClientPreferences = cache(async () => {
  const { supabase, user } =
    await requireCommunicationSession();

  const { data, error } = await supabase
    .from("client_preferences")
    .select(
      "email_updates, marketing_emails, showing_notifications, document_notifications, journey_notifications, message_notifications"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    throw new Error("Unable to load preferences.");
  }

  return data
    ? (data as ClientPreferences)
    : { ...DEFAULT_PREFERENCES };
});

export async function saveClientPreferences(
  input: ClientPreferences
) {
  const { supabase, user } =
    await requireCommunicationSession();

  const preferences: ClientPreferences = {
    email_updates: input.email_updates,
    marketing_emails: input.marketing_emails,
    showing_notifications: input.showing_notifications,
    document_notifications: input.document_notifications,
    journey_notifications: input.journey_notifications,
    message_notifications: input.message_notifications,
  };

  if (
    !Object.values(preferences).every(
      (value) => typeof value === "boolean"
    )
  ) {
    throw new Error("Invalid preferences.");
  }

  const { data, error } = await supabase
    .from("client_preferences")
    .update(preferences)
    .eq("user_id", user.id)
    .select("user_id")
    .maybeSingle();

  if (error) {
    throw new Error("Unable to save preferences.");
  }

  if (!data) {
    const result = await supabase
      .from("client_preferences")
      .insert(preferences);

    if (result.error?.code === "23505") {
      const retry = await supabase
        .from("client_preferences")
        .update(preferences)
        .eq("user_id", user.id)
        .select("user_id")
        .single();

      if (retry.error) {
        throw new Error("Unable to save preferences.");
      }
    } else if (result.error) {
      throw new Error("Unable to save preferences.");
    }
  }
}

export async function updateClientProfile(input: {
  firstName: string;
  lastName: string;
  interest: string;
}) {
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();

  if (
    firstName.length < 1 ||
    firstName.length > 100 ||
    lastName.length < 1 ||
    lastName.length > 100 ||
    /[\u0000-\u001f\u007f]/.test(firstName + lastName) ||
    !["buying", "selling", "both", "browsing"].includes(
      input.interest
    )
  ) {
    throw new Error("Invalid profile information.");
  }

  const { supabase, user } =
    await requireCommunicationSession();

  const { error } = await supabase
    .from("profiles")
    .update({
      first_name: firstName,
      last_name: lastName,
      interest: input.interest,
    })
    .eq("id", user.id)
    .select("id")
    .single();

  if (error) {
    throw new Error("Unable to update profile.");
  }
}

export type ClientNotificationFilter =
  | "all"
  | "unread"
  | "read";

export const getFilteredClientNotifications = cache(
  async (
    filter: ClientNotificationFilter,
    page: number
  ) => {
    const { supabase, user } =
      await requireClientCommunicationSession();

    const pageSize = 50;

    const safePage = Number.isSafeInteger(page)
      ? Math.max(1, Math.min(10000, page))
      : 1;

    let query = supabase
      .from("client_notifications")
      .select(
        "id, title, body, category, destination, read_at, created_at",
        { count: "exact" }
      )
      .eq("user_id", user.id);

    if (filter === "unread") {
      query = query.is("read_at", null);
    }

    if (filter === "read") {
      query = query.not("read_at", "is", null);
    }

    const start = (safePage - 1) * pageSize;

    const { data, count, error } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + pageSize - 1);

    if (error || count === null) {
      throw new Error("Unable to load notifications.");
    }

    return {
      notifications: (data ?? []) as ClientNotification[],
      total: count,
      page: safePage,
      totalPages: Math.max(
        1,
        Math.ceil(count / pageSize)
      ),
    };
  }
);