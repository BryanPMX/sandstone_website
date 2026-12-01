import "server-only";

import {
  canSendSms,
  getTwilioConfig,
} from "../twilio-config";

import { normalizePhoneNumber } from "../phone";

import type {
  DeliveryProvider,
  DeliveryRequest,
  DeliveryResult,
} from "../types";

export class TwilioProvider implements DeliveryProvider {
  readonly name = "twilio" as const;
  readonly channel = "sms" as const;

  async send(
    request: DeliveryRequest
  ): Promise<DeliveryResult> {
    const config = getTwilioConfig();

    if (!canSendSms()) {
      return {
        status: "blocked",
        errorCode: "sms_delivery_disabled",
      };
    }

    if (request.channel !== "sms") {
      return {
        status: "failed",
        errorCode: "invalid_sms_channel",
      };
    }

    if (request.purpose !== "transactional") {
      return {
        status: "blocked",
        errorCode: "marketing_sms_not_available",
      };
    }

    const recipient = normalizePhoneNumber(
      request.recipient
    );

    if (!recipient) {
      return {
        status: "failed",
        errorCode: "invalid_sms_recipient",
      };
    }

    if (
      !request.body.trim() ||
      request.body.length > 1600 ||
      request.subject !== null
    ) {
      return {
        status: "failed",
        errorCode: "invalid_sms_content",
      };
    }

    const authorization = Buffer.from(
      `${config.apiKeySid}:${config.apiKeySecret}`,
      "utf8"
    ).toString("base64");

    const parameters = new URLSearchParams({
      To: recipient,
      Body: request.body,
      MessagingServiceSid:
        config.messagingServiceSid!,
      StatusCallback: config.statusCallbackUrl!,
      ValidityPeriod: "300",
    });

    try {
      const response = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${config.accountSid}/Messages.json`,
        {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(15000),
          headers: {
            Authorization: `Basic ${authorization}`,
            "Content-Type":
              "application/x-www-form-urlencoded",
          },
          body: parameters.toString(),
        }
      );

      if (response.ok) {
        const data: unknown = await response.json();

        if (
          typeof data === "object" &&
          data !== null &&
          "sid" in data &&
          typeof data.sid === "string" &&
          /^SM[0-9a-f]{32}$/i.test(data.sid)
        ) {
          return {
            status: "accepted",
            providerMessageId: data.sid,
          };
        }

        return {
          status: "uncertain",
          errorCode: "twilio_missing_message_sid",
        };
      }

      if (response.status === 429) {
        return {
          status: "retry",
          errorCode: "twilio_rate_limited",
        };
      }

      if (
        response.status >= 500 ||
        response.status === 408 ||
        response.status === 409
      ) {
        return {
          status: "uncertain",
          errorCode: `twilio_http_${response.status}`,
        };
      }

      return {
        status: "failed",
        errorCode: `twilio_http_${response.status}`,
      };
    } catch {
      return {
        status: "uncertain",
        errorCode: "twilio_network_uncertain",
      };
    }
  }
}