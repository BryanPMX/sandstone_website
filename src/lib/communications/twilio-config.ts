import "server-only";

import { getCommunicationConfig } from "./config";

function readValue(name: string): string | null {
  return process.env[name]?.trim() || null;
}

export function getTwilioConfig() {
  return {
    accountSid: readValue("TWILIO_ACCOUNT_SID"),
    authToken: readValue("TWILIO_AUTH_TOKEN"),
    apiKeySid: readValue("TWILIO_API_KEY_SID"),
    apiKeySecret: readValue("TWILIO_API_KEY_SECRET"),
    messagingServiceSid: readValue(
      "TWILIO_MESSAGING_SERVICE_SID"
    ),
    statusCallbackUrl: readValue(
      "TWILIO_STATUS_CALLBACK_URL"
    ),
    inboundWebhookUrl: readValue(
      "TWILIO_INBOUND_WEBHOOK_URL"
    ),
    deliveryReady:
      process.env.TWILIO_DELIVERY_READY === "true",
  };
}

export function isValidWebhookUrl(
  value: string | null
): boolean {
  if (!value) {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.hash &&
      !url.search
    );
  } catch {
    return false;
  }
}

export function canSendSms(): boolean {
  const config = getCommunicationConfig();
  const twilio = getTwilioConfig();

  return Boolean(
    config.outboundEnabled &&
      config.smsEnabled &&
      !config.developmentMode &&
      twilio.deliveryReady &&
      twilio.accountSid &&
      /^AC[0-9a-f]{32}$/i.test(twilio.accountSid) &&
      twilio.authToken &&
      twilio.apiKeySid &&
      /^SK[0-9a-f]{32}$/i.test(twilio.apiKeySid) &&
      twilio.apiKeySecret &&
      twilio.messagingServiceSid &&
      /^MG[0-9a-f]{32}$/i.test(
        twilio.messagingServiceSid
      ) &&
      isValidWebhookUrl(twilio.statusCallbackUrl) &&
      isValidWebhookUrl(twilio.inboundWebhookUrl)
  );
}