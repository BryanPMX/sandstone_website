import "server-only";

import { requireAgentSession } from "@/lib/supabase/agent-session";
import {
  isPortalUuid,
  getConversationMessages,
  getMessageReceipts,
} from "@/lib/supabase/communication";

export async function requireAgentConversation(id: string) {
  const session = await requireAgentSession();

  if (!isPortalUuid(id)) {
    throw new Error("Invalid conversation.");
  }

  const { data, error } = await session.supabase
    .from("conversations")
    .select("id, client_id, agent_slug, status")
    .eq("id", id)
    .eq("agent_slug", session.agent.slug)
    .eq("status", "active")
    .maybeSingle();

  if (error || !data) {
    throw new Error("Conversation unavailable.");
  }

  return { ...session, conversation: data };
}

export async function getAgentInbox() {
  const { supabase, user, agent } =
    await requireAgentSession();

  const { data: conversations, error } = await supabase
    .from("conversations")
    .select("id, client_id, created_at")
    .eq("agent_slug", agent.slug)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    throw new Error("Unable to load inbox.");
  }

  return Promise.all(
    (conversations ?? []).map(async (conversation) => {
      const [profile, latest, incoming] = await Promise.all([
        supabase
          .from("profiles")
          .select("first_name, last_name")
          .eq("id", conversation.client_id)
          .maybeSingle(),

        supabase
          .from("messages")
          .select("body, created_at")
          .eq("conversation_id", conversation.id)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(1)
          .maybeSingle(),

        supabase
          .from("messages")
          .select("id")
          .eq("conversation_id", conversation.id)
          .neq("sender_id", user.id)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

      if (profile.error || latest.error || incoming.error) {
        throw new Error("Unable to load conversation.");
      }

      const ids = (incoming.data ?? []).map(
        (message) => message.id
      );

      let unread = ids.length;

      if (ids.length) {
        const receipts = await supabase
          .from("message_receipts")
          .select("message_id")
          .eq("user_id", user.id)
          .in("message_id", ids);

        if (receipts.error) {
          throw new Error("Unable to load unread status.");
        }

        unread -= receipts.data?.length ?? 0;
      }

      return {
        id: conversation.id as string,
        clientId: conversation.client_id as string,
        name: profile.data
          ? `${profile.data.first_name} ${profile.data.last_name}`
          : "Assigned client",
        preview: latest.data?.body ?? "Start a conversation",
        updatedAt:
          latest.data?.created_at ?? conversation.created_at,
        unread,
      };
    })
  ).then((items) =>
    items.sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    )
  );
}

export async function getAgentMessageThread(
  conversationId: string,
  page = 0
) {
  const { user } =
    await requireAgentConversation(conversationId);

  const history = await getConversationMessages(
    conversationId,
    page
  );

  const receipts = await getMessageReceipts(
    history.messages.map((message) => message.id)
  );

  return {
    ...history,
    receipts,
    currentUserId: user.id,
  };
}