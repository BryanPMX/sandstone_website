import "server-only";

import {
  canSendNotificationEmail,
  getNotificationConfig,
} from "../notification-config";

import {
  canSendEmail,
  getCommunicationConfig,
} from "../config";

import type {
  DeliveryProvider,
  DeliveryRequest,
  DeliveryResult,
} from "../types";

export class ResendProvider implements DeliveryProvider {
  constructor(
    private readonly mode:
      | "communication"
      | "notification" = "communication"
  ) {}
  readonly name = "resend" as const;
  readonly channel = "email" as const;

  async send(
    request: DeliveryRequest
  ): Promise<DeliveryResult> {
    const config =
      this.mode === "notification"
        ? getNotificationConfig()
        : getCommunicationConfig();

    const enabled =
      this.mode === "notification"
        ? canSendNotificationEmail()
        : canSendEmail();

    if (!enabled) {
      return {
        status: "blocked",
        errorCode: "email_delivery_disabled",
      };
    }

    if (request.channel !== "email") {
      return {
        status: "failed",
        errorCode: "invalid_email_channel",
      };
    }

    // Marketing remains blocked until unsubscribe
    // enforcement and provider reconciliation exist.
    if (request.purpose !== "transactional") {
      return {
        status: "blocked",
        errorCode: "marketing_email_not_available",
      };
    }

    const recipient = request.recipient.trim();

    if (
      recipient.length > 254 ||
      !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(
        recipient
      ) ||
      /[\x00-\x1f\x7f]/.test(recipient)
    ) {
      return {
        status: "failed",
        errorCode: "invalid_email_recipient",
      };
    }

    if (
      !request.subject?.trim() ||
      request.subject.length > 500 ||
      /[\x00-\x1f\x7f]/.test(request.subject) ||
      !request.body.trim() ||
      request.body.length > 100000
    ) {
      return {
        status: "failed",
        errorCode: "invalid_email_content",
      };
    }

    if (
      !request.idempotencyKey ||
      request.idempotencyKey.length > 256 ||
      !/^[\x21-\x7e]+$/.test(request.idempotencyKey)
    ) {
      return {
        status: "failed",
        errorCode: "invalid_idempotency_key",
      };
    }

    try {
      const response = await fetch(
        "https://api.resend.com/emails",
        {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(15000),
          headers: {
            Authorization: `Bearer ${config.resend.apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": request.idempotencyKey,
          },
          body: JSON.stringify({
            from: config.resend.from,
            to: [recipient],
            subject: request.subject,
            text: request.body,
            ...(config.resend.replyTo
              ? { reply_to: config.resend.replyTo }
              : {}),
          }),
        }
      );

      if (response.ok) {
        const data: unknown = await response.json();

        if (
          typeof data === "object" &&
          data !== null &&
          "id" in data &&
          typeof data.id === "string" &&
          data.id.length > 0
        ) {
          return {
            status: "accepted",
            providerMessageId: data.id,
          };
        }

        return {
          status: "uncertain",
          errorCode: "resend_missing_message_id",
        };
      }

      if (response.status === 429) {
        return {
          status: "retry",
          errorCode: "resend_rate_limited",
        };
      }

      if (
        response.status >= 500 ||
        response.status === 408 ||
        response.status === 409
      ) {
        return {
          status: "uncertain",
          errorCode: `resend_http_${response.status}`,
        };
      }

      return {
        status: "failed",
        errorCode: `resend_http_${response.status}`,
      };
    } catch {
      // A network failure does not prove that the
      // provider failed to accept the email.
      return {
        status: "uncertain",
        errorCode: "resend_network_uncertain",
      };
    }
  }
}