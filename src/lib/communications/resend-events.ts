import "server-only";

import { createCommunicationDatabase } from "./database";

const SUPPORTED_EVENTS = new Set([
  "email.sent",
  "email.delivered",
  "email.delivery_delayed",
  "email.bounced",
  "email.complained",
  "email.failed",
  "email.opened",
  "email.clicked",
  "email.suppressed",
]);

function asObject(
  value: unknown
): Record<string, unknown> | null {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export interface ResendEvent {
  eventId: string;
  messageId: string;
  eventType: string;
  occurredAt: string;
  payload: Record<string, string>;
}

export function parseResendEvent(
  eventId: string,
  rawBody: string
): ResendEvent | null {
  const root = asObject(JSON.parse(rawBody));

  if (!root || typeof root.type !== "string") {
    throw new Error("Invalid provider event");
  }

  if (!SUPPORTED_EVENTS.has(root.type)) {
    return null;
  }

  const data = asObject(root.data);

  if (
    !data ||
    typeof data.email_id !== "string" ||
    !data.email_id ||
    data.email_id.length > 255 ||
    typeof root.created_at !== "string"
  ) {
    throw new Error("Invalid provider event");
  }

  const timestamp = new Date(root.created_at);

  if (!Number.isFinite(timestamp.getTime())) {
    throw new Error("Invalid provider event timestamp");
  }

  const payload: Record<string, string> = {};

  const bounce = asObject(data.bounce);

  if (
    bounce &&
    typeof bounce.type === "string"
  ) {
    payload.bounce_type = bounce.type.slice(0, 100);
  }

  if (
    bounce &&
    typeof bounce.subType === "string"
  ) {
    payload.bounce_subtype = bounce.subType.slice(0, 100);
  }

  // Do not persist full provider payloads, email bodies,
  // recipient lists, IP addresses or clicked URLs.

  return {
    eventId,
    messageId: data.email_id,
    eventType: root.type,
    occurredAt: timestamp.toISOString(),
    payload,
  };
}

export async function ingestResendEvent(
  event: ResendEvent
): Promise<void> {
  const db = createCommunicationDatabase();

  const { error } = await db.rpc(
    "communication_ingest_email_event",
    {
      p_event_id: event.eventId,
      p_message_id: event.messageId,
      p_event_type: event.eventType,
      p_occurred_at: event.occurredAt,
      p_payload: event.payload,
    }
  );

  if (error) {
    throw new Error("Provider event persistence failed");
  }
}

export async function reconcilePendingEmailEvents():
  Promise<number> {
  const db = createCommunicationDatabase();

  const { data, error } = await db.rpc(
    "communication_reconcile_pending_email"
  );

  if (
    error ||
    typeof data !== "number" ||
    !Number.isInteger(data) ||
    data < 0
  ) {
    throw new Error("Provider reconciliation failed");
  }

  return data;
}