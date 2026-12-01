"use server";

import {
  requireAgentConversation,
  getAgentMessageThread,
} from "@/lib/supabase/agent-messaging";

import {
  sendPortalMessage,
  markMessagesRead,
  isPortalUuid,
} from "@/lib/supabase/communication";

import { revalidatePath } from "next/cache";

export async function loadAgentMessages(
  conversationId: string,
  page = 0
) {
  return getAgentMessageThread(conversationId, page);
}

export async function sendAgentMessage(
  conversationId: string,
  requestId: string,
  body: string
) {
  await requireAgentConversation(conversationId);

  const message = await sendPortalMessage(
    conversationId,
    requestId,
    body
  );

  revalidatePath("/agent-portal/messages");
  revalidatePath("/portal/messages");

  return message;
}

export async function readAgentMessages(
  conversationId: string,
  ids: string[]
) {
  const { supabase, user } =
    await requireAgentConversation(conversationId);

  if (
    !Array.isArray(ids) ||
    ids.length > 100 ||
    !ids.every(isPortalUuid)
  ) {
    throw new Error("Invalid message selection.");
  }

  if (!ids.length) return;

  const { data, error } = await supabase
    .from("messages")
    .select("id")
    .eq("conversation_id", conversationId)
    .neq("sender_id", user.id)
    .in("id", ids);

  if (error) {
    throw new Error("Unable to verify messages.");
  }

  await markMessagesRead(
    (data ?? []).map((message) => message.id)
  );

  revalidatePath("/agent-portal/messages");
}