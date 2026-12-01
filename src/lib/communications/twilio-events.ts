import "server-only";

import { NextResponse } from "next/server";

import {
  getTwilioConfig,
  isValidWebhookUrl,
} from "./twilio-config";

import {
  verifyTwilioSignature,
} from "./twilio-signature";

import {
  createCommunicationDatabase,
} from "./database";

import { normalizePhoneNumber } from "./phone";

const MAX_BODY_BYTES = 65536;

const SMS_STATUSES = new Set([
  "accepted",
  "queued",
  "sending",
  "sent",
  "delivered",
  "undelivered",
  "failed",
  "scheduled",
  "canceled",
]);

type WebhookKind = "inbound" | "status";

function emptyTwiml() {
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?><Response/>',
    {
      status: 200,
      headers: {
        "Content-Type": "text/xml; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }
  );
}

async function readForm(
  request: Request
): Promise<URLSearchParams> {
  const contentType =
    request.headers.get("content-type") || "";

  if (
    !contentType.toLowerCase().startsWith(
      "application/x-www-form-urlencoded"
    )
  ) {
    throw new Error("Unsupported content type");
  }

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

  const raw = new TextDecoder("utf-8", {
    fatal: true,
  }).decode(Buffer.concat(chunks));

  return new URLSearchParams(raw);
}

function singleValue(
  form: URLSearchParams,
  key: string
): string | null {
  const values = form.getAll(key);

  if (values.length > 1) {
    throw new Error("Ambiguous webhook parameter");
  }

  return values[0] ?? null;
}

export async function handleTwilioWebhook(
  request: Request,
  kind: WebhookKind
): Promise<Response> {
  const config = getTwilioConfig();

  const url =
    kind === "inbound"
      ? config.inboundWebhookUrl
      : config.statusCallbackUrl;

  if (
    !config.authToken ||
    !config.accountSid ||
    !url ||
    !isValidWebhookUrl(url)
  ) {
    return NextResponse.json(
      { error: "Webhook unavailable" },
      { status: 503 }
    );
  }

  const signature =
    request.headers.get("x-twilio-signature");

  if (!signature) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  let form: URLSearchParams;

  try {
    form = await readForm(request);
  } catch {
    return NextResponse.json(
      { error: "Invalid request" },
      { status: 400 }
    );
  }

  if (
    !verifyTwilioSignature({
      url,
      parameters: form,
      signature,
      authToken: config.authToken,
    })
  ) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  let rpcName: string;
  let rpcParameters: Record<
    string,
    string | null
  >;

  try {
    if (
      singleValue(form, "AccountSid") !==
      config.accountSid
    ) {
      return NextResponse.json(
        { error: "Unauthorized account" },
        { status: 403 }
      );
    }

    const messageId =
      singleValue(form, "MessageSid");

    if (
      !messageId ||
      !/^SM[0-9a-f]{32}$/i.test(messageId)
    ) {
      throw new Error("Invalid message SID");
    }

    if (kind === "inbound") {
      const from = normalizePhoneNumber(
        singleValue(form, "From") || ""
      );

      const to = normalizePhoneNumber(
        singleValue(form, "To") || ""
      );

      const body = singleValue(form, "Body");

      if (
        !from ||
        !to ||
        body === null ||
        body.length > 10000
      ) {
        throw new Error("Invalid inbound message");
      }

      rpcName = "communication_ingest_sms";

      rpcParameters = {
        p_message_id: messageId,
        p_sender: from,
        p_recipient: to,
        p_body: body,
        p_opt_out_type:
          singleValue(form, "OptOutType"),
      };
    } else {
      const status = (
        singleValue(form, "MessageStatus") ||
        ""
      ).toLowerCase();

      const errorCode =
        singleValue(form, "ErrorCode") || null;

      if (
        !SMS_STATUSES.has(status) ||
        (
          errorCode !== null &&
          !/^\d{1,10}$/.test(errorCode)
        )
      ) {
        throw new Error("Invalid message status");
      }

      rpcName =
        "communication_ingest_sms_status";

      rpcParameters = {
        p_message_id: messageId,
        p_status: status,
        p_error_code: errorCode,
      };
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid provider event" },
      { status: 400 }
    );
  }

  try {
    const db = createCommunicationDatabase();

    const { error } = await db.rpc(
      rpcName,
      rpcParameters
    );

    if (error) {
      throw new Error("Persistence failed");
    }

    if (kind === "inbound") {
      // Do not generate an automatic SMS response.
      return emptyTwiml();
    }

    return new Response(null, {
      status: 204,
    });
  } catch {
    return NextResponse.json(
      { error: "Event persistence unavailable" },
      { status: 503 }
    );
  }
}

export async function reconcilePendingSmsEvents():
  Promise<number> {
  const db = createCommunicationDatabase();

  const { data, error } = await db.rpc(
    "communication_reconcile_pending_sms"
  );

  if (
    error ||
    typeof data !== "number" ||
    !Number.isInteger(data) ||
    data < 0
  ) {
    throw new Error("SMS reconciliation failed");
  }

  return data;
}