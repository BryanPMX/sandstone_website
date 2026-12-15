import { readBoundedBody, RequestValidationError } from "@/lib/security/request-validation";
import { NextResponse } from "next/server";
import { getNotificationConfig } from "@/lib/communications/notification-config";
import { createCommunicationDatabase } from "@/lib/communications/database";

import {
  getCommunicationConfig,
} from "@/lib/communications/config";

import {
  verifyWebhookSignature,
} from "@/lib/communications/webhook-signature";

import {
  parseResendEvent,
  ingestResendEvent,
} from "@/lib/communications/resend-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 262144;

async function readLimitedBody(
  request: Request
): Promise<string> {
  const bytes = await readBoundedBody(
    request,
    MAX_BODY_BYTES,
    10000,
  );

  return new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(bytes);
}

export async function POST(request: Request) {
  const config = getCommunicationConfig();
  const secret = config.resend.webhookSecret;

  const notificationSecret = getNotificationConfig().resend.webhookSecret;

  if (!secret && !notificationSecret) {
    return NextResponse.json(
      { error: "Webhook unavailable" },
      { status: 503 }
    );
  }

  const eventId = request.headers.get("svix-id");
  const timestamp = request.headers.get("svix-timestamp");
  const signature = request.headers.get("svix-signature");

  if (
    !eventId ||
    eventId.length > 255 ||
    !timestamp ||
    timestamp.length > 20 ||
    !/^\d+$/.test(timestamp) ||
    !signature ||
    signature.length > 4096
  ) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  let rawBody: string;

  try {
    rawBody = await readLimitedBody(request);
  } catch (error) {
    return NextResponse.json(
      { error: "Invalid request body" },
      {
        status:
          error instanceof RequestValidationError
            ? error.status
            : 400,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const matches = (key: string | null) => Boolean(key && verifyWebhookSignature({ rawBody, eventId, timestamp, signature, secret: key }));
  const crmVerified = matches(secret);
  const notificationVerified = matches(notificationSecret);
  if (!crmVerified && !notificationVerified) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  let event;

  try {
    event = parseResendEvent(eventId, rawBody);
  } catch {
    return NextResponse.json(
      { error: "Invalid provider event" },
      { status: 400 }
    );
  }

  if (!event) {
    return NextResponse.json({
      received: true,
      ignored: true,
    });
  }

  try {
    if (notificationVerified) {
      const db = createCommunicationDatabase();
      const { error } = await db.from("portal_notification_provider_events").upsert({
        provider: "resend",
        event_id: event.eventId,
        provider_message_id: event.messageId,
        event_type: event.eventType,
        occurred_at: event.occurredAt,
      }, { onConflict: "provider,event_id", ignoreDuplicates: true });
      if (error) throw new Error("Notification event persistence failed");
    }
    if (crmVerified) await ingestResendEvent(event);

    return NextResponse.json({
      received: true,
    });
  } catch {
    return NextResponse.json(
      { error: "Event persistence unavailable" },
      { status: 503 }
    );
  }
}