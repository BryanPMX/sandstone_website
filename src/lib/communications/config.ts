import "server-only";

function readFlag(name: string): boolean {
  return process.env[name] === "true";
}

function readValue(name: string): string | null {
  return process.env[name]?.trim() || null;
}

export function getCommunicationConfig() {
  return {
    outboundEnabled: readFlag(
      "COMMUNICATION_OUTBOUND_ENABLED"
    ),
    emailEnabled: readFlag(
      "COMMUNICATION_EMAIL_ENABLED"
    ),
    smsEnabled: readFlag(
      "COMMUNICATION_SMS_ENABLED"
    ),
    marketingEnabled: readFlag(
      "COMMUNICATION_MARKETING_ENABLED"
    ),
    developmentMode:
      process.env.COMMUNICATION_DEVELOPMENT_MODE !== "false",
    resend: {
      apiKey: readValue("RESEND_API_KEY"),
      from: readValue("RESEND_FROM_EMAIL"),
      replyTo: readValue("RESEND_REPLY_TO"),
      webhookSecret: readValue("RESEND_WEBHOOK_SECRET"),
    },
  };
}

export function canSendEmail(): boolean {
  const config = getCommunicationConfig();

  return Boolean(
    config.outboundEnabled &&
      config.emailEnabled &&
      !config.developmentMode &&
      config.resend.apiKey &&
      config.resend.from
  );
}