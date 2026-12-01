"use server";

import { revalidatePath } from "next/cache";
import {
  requireCommunicationSession,
  getConversations,
  getConversationMessages,
  getMessageReceipts,
  sendPortalMessage,
  markMessagesRead,
  markNotificationRead,
  markAllNotificationsRead,
  saveClientPreferences,
  updateClientProfile,
  isPortalUuid,
  type ClientPreferences,
} from "@/lib/supabase/communication";

async function requireClient() {
  const session = await requireCommunicationSession();

  const { data, error } = await session.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", session.user.id)
    .single();

  if (error || data?.role !== "client") {
    throw new Error("Client access required.");
  }

  return session;
}

async function requireConversation(conversationId: string) {
  if (
    typeof conversationId !== "string" ||
    !isPortalUuid(conversationId)
  ) {
    throw new Error("Invalid conversation.");
  }

  const conversations = await getConversations();

  const conversation = conversations.find(
    (entry) => entry.id === conversationId
  );

  if (!conversation) {
    throw new Error("Conversation unavailable.");
  }

  return conversation;
}

// Load message history.

export async function loadMessagesAction(
  conversationId: string,
  page = 0
) {
  try {
    const { user } = await requireClient();

    await requireConversation(conversationId);

    const result = await getConversationMessages(
      conversationId,
      page
    );

    const receipts = await getMessageReceipts(
      result.messages.map((message) => message.id)
    );

    return {
      success: true as const,
      messages: result.messages,
      receipts,
      hasMore: result.hasMore,
      currentUserId: user.id,
    };
  } catch {
    return {
      success: false as const,
      error: "Unable to load messages. Please retry.",
    };
  }
}

// Send messages.

export async function sendMessageAction(
  conversationId: string,
  requestId: string,
  body: string
) {
  try {
    await requireClient();

    if (
      typeof body !== "string" ||
      typeof requestId !== "string" ||
      !isPortalUuid(requestId) ||
      body.trim().length < 1 ||
      body.trim().length > 5000
    ) {
      return {
        success: false as const,
        error: "Enter a message between 1 and 5,000 characters.",
      };
    }

    const conversation =
      await requireConversation(conversationId);

    if (conversation.status !== "active") {
      return {
        success: false as const,
        error: "This conversation is closed.",
      };
    }

    const message = await sendPortalMessage(
      conversationId,
      requestId,
      body
    );

    revalidatePath("/portal");
    revalidatePath("/portal/messages");

    return {
      success: true as const,
      message,
    };
  } catch {
    return {
      success: false as const,
      error: "Message could not be sent. Please retry.",
    };
  }
}

// Read receipts.

export async function markMessagesReadAction(
  messageIds: string[]
) {
  try {
    await requireClient();

    if (
      !Array.isArray(messageIds) ||
      messageIds.length > 100 ||
      !messageIds.every(
        (id) =>
          typeof id === "string" &&
          isPortalUuid(id)
      )
    ) {
      throw new Error("Invalid message selection.");
    }

    await markMessagesRead(messageIds);

    revalidatePath("/portal");

    return { success: true as const };
  } catch {
    return {
      success: false as const,
      error: "Unable to update read status.",
    };
  }
}

// Notifications.

export async function markNotificationReadAction(
  notificationId: string
) {
  try {
    await requireClient();

    if (
      typeof notificationId !== "string" ||
      !isPortalUuid(notificationId)
    ) {
      throw new Error("Invalid notification.");
    }

    await markNotificationRead(notificationId);

    revalidatePath("/portal");
    revalidatePath("/portal/notifications");

    return { success: true as const };
  } catch {
    return {
      success: false as const,
      error: "Unable to update notification.",
    };
  }
}

export async function markAllNotificationsReadAction() {
  try {
    await requireClient();

    await markAllNotificationsRead();

    revalidatePath("/portal");
    revalidatePath("/portal/notifications");

    return { success: true as const };
  } catch {
    return {
      success: false as const,
      error: "Unable to update notifications.",
    };
  }
}

// Profile settings.

export async function updateProfileAction(input: {
  firstName: string;
  lastName: string;
  interest: string;
}) {
  try {
    await requireClient();

    if (
      !input ||
      typeof input.firstName !== "string" ||
      typeof input.lastName !== "string" ||
      typeof input.interest !== "string" ||
      input.firstName.trim().length < 1 ||
      input.firstName.trim().length > 100 ||
      input.lastName.trim().length < 1 ||
      input.lastName.trim().length > 100 ||
      !["buying", "selling", "both", "browsing"].includes(
        input.interest
      )
    ) {
      return {
        success: false as const,
        error: "Please check your profile information.",
      };
    }

    await updateClientProfile(input);

    revalidatePath("/portal", "layout");

    return {
      success: true as const,
      message: "Your profile has been updated.",
    };
  } catch {
    return {
      success: false as const,
      error: "Unable to save your profile.",
    };
  }
}

// Notification and account preferences.

export async function savePreferencesAction(
  input: ClientPreferences
) {
  try {
    await requireClient();

    if (!input || typeof input !== "object") {
      throw new Error("Invalid preferences.");
    }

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

    await saveClientPreferences(preferences);

    revalidatePath("/portal/settings");

    return {
      success: true as const,
      message: "Your preferences have been saved.",
    };
  } catch {
    return {
      success: false as const,
      error: "Unable to save your preferences.",
    };
  }
}