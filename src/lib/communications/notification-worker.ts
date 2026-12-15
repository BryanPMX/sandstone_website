import "server-only";

import { createCommunicationDatabase } from "./database";
import { canSendNotificationEmail } from "./notification-config";
import { buildNotificationEmail } from "./notification-templates";
import { ResendProvider } from "./providers/resend";
import type { DeliveryResult } from "./types";

interface Claim {
  delivery_id: string;
  claim_token: string;
  recipient_role: "client" | "agent";
  category: string;
  attempt_number: number;
}

export async function runNotificationEmailWorker(
  requestedBatchSize = 3
) {
  const summary = {
    disabled: false,
    processed: 0,
    accepted: 0,
    blocked: 0,
    failed: 0,
    retry: 0,
    uncertain: 0,
  };

  if (!canSendNotificationEmail()) {
    summary.disabled = true;
    return summary;
  }

  const db = createCommunicationDatabase();

  const reconciliation = await db.rpc(
    "portal_notification_reconcile_pending_email",
    { p_limit: 100 }
  );

  if (reconciliation.error) {
    throw new Error("Notification reconciliation failed");
  }
  const provider = new ResendProvider("notification");

  const batchSize = Math.max(
    1,
    Math.min(3, Math.floor(requestedBatchSize))
  );

  for (let i = 0; i < batchSize; i++) {
    if (!canSendNotificationEmail()) break;

    const claimed = await db.rpc(
      "portal_notification_claim_email"
    );

    if (claimed.error) {
      throw new Error("Notification claim failed");
    }

    if (!Array.isArray(claimed.data)) {
      throw new Error("Invalid notification claim response");
    }

    const claim = claimed.data[0] as Claim | undefined;

    if (!claim) break;

    if (
      !claim.delivery_id ||
      !claim.claim_token ||
      !["client", "agent"].includes(claim.recipient_role)
    ) {
      throw new Error("Invalid notification claim");
    }

    const email = buildNotificationEmail(
      claim.recipient_role,
      claim.category
    );

    const recipient = await db.rpc(
      "portal_notification_email_recipient",
      {
        p_delivery_id: claim.delivery_id,
        p_lock_token: claim.claim_token,
      }
    );

    if (recipient.error) {
      throw new Error("Notification authorization failed");
    }

    let result: DeliveryResult;

    if (
      typeof recipient.data !== "string" ||
      !recipient.data.trim()
    ) {
      result = {
        status: "blocked",
        errorCode: "recipient_not_eligible",
      };
    } else {
      try {
        result = await provider.send({
          communicationId: claim.delivery_id,
          channel: "email",
          purpose: "transactional",
          recipient: recipient.data,
          subject: email.subject,
          body: email.body,
          idempotencyKey: `portal-email-${claim.delivery_id}`,
        });
      } catch {
        result = {
          status: "uncertain",
          errorCode: "provider_outcome_unknown",
        };
      }
    }

    const finished = await db.rpc(
      "portal_notification_finish_email",
      {
        p_delivery_id: claim.delivery_id,
        p_lock_token: claim.claim_token,
        p_result: result.status,
        p_provider_message_id:
          result.status === "accepted"
            ? result.providerMessageId
            : null,
        p_error_code:
          result.status === "accepted"
            ? null
            : result.errorCode,
      }
    );

    if (finished.error || finished.data !== true) {
      throw new Error("Notification result persistence failed");
    }

    summary.processed++;
    summary[result.status]++;
  }

  return summary;
}