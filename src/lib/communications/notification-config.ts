import "server-only";

function readValue(name: string): string | null {
  return process.env[name]?.trim() || null;
}

export function getNotificationConfig() {
  return {
    emailEnabled:
      process.env.SANDSTONE_NOTIFICATION_EMAIL_ENABLED === "true",

    resend: {
      apiKey: readValue(
        "SANDSTONE_NOTIFICATION_RESEND_API_KEY"
      ),
      from: readValue(
        "SANDSTONE_NOTIFICATION_FROM_EMAIL"
      ),
      webhookSecret: readValue(
        "SANDSTONE_NOTIFICATION_RESEND_WEBHOOK_SECRET"
      ),
      replyTo: null,
    },
  };
}

export function canSendNotificationEmail(): boolean {
  const config = getNotificationConfig();

  return Boolean(
    config.emailEnabled &&
    config.resend.apiKey &&
    config.resend.from &&
    config.resend.webhookSecret
  );
}