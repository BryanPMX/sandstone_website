import { NextResponse } from "next/server";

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
  const reader = request.body?.getReader();

  if (!reader) {
    throw new Error("Missing request body");
  }

  const chunks: Uint8Array[] = [];
  let size = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      size += value.byteLength;

      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new Error("Request body too large");
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return new TextDecoder("utf-8", {
    fatal: true,
  }).decode(Buffer.concat(chunks));
}

export async function POST(request: Request) {
  const config = getCommunicationConfig();
  const secret = config.resend.webhookSecret;

  if (!secret) {
    return NextResponse.json(
      { error: "Webhook unavailable" },
      { status: 503 }
    );
  }

  const eventId = request.headers.get("svix-id");
  const timestamp = request.headers.get("svix-timestamp");
  const signature = request.headers.get("svix-signature");

  if (!eventId || !timestamp || !signature) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  let rawBody: string;

  try {
    rawBody = await readLimitedBody(request);
  } catch {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 }
    );
  }

  if (
    !verifyWebhookSignature({
      rawBody,
      eventId,
      timestamp,
      signature,
      secret,
    })
  ) {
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
    await ingestResendEvent(event);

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