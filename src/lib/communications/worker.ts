import "server-only";

import { randomUUID } from "node:crypto";

import {
  canSendEmail,
  getCommunicationConfig,
} from "./config";

import { canSendSms } from "./twilio-config";
import { reconcilePendingSmsEvents } from "./twilio-events";
import { CommunicationQueue } from "./queue";
import { getDeliveryProvider } from "./providers";

import {
  reconcilePendingEmailEvents,
} from "./resend-events";

import type {
  CommunicationChannel,
  DeliveryResult,
  QueueClaim,
} from "./types";

export interface WorkerSummary {
  workerId: string;
  disabled: boolean;
  recovered: number;
  claimed: number;
  accepted: number;
  retried: number;
  failed: number;
  blocked: number;
  uncertain: number;
  persistenceFailures: number;
  emailClaimed: number;
  smsClaimed: number;
}

// SMS stays disconnected until signed callbacks
// and inbound opt-out handling are implemented.
const SMS_WEBHOOKS_IMPLEMENTED = false;

function channelEnabled(
  channel: CommunicationChannel
): boolean {
  const config = getCommunicationConfig();

  if (
    !config.outboundEnabled ||
    config.developmentMode
  ) {
    return false;
  }

  if (channel === "email") {
    return canSendEmail();
  }

  return SMS_WEBHOOKS_IMPLEMENTED && canSendSms();
}

function enabledChannels(): CommunicationChannel[] {
  const channels: CommunicationChannel[] = [];

  if (channelEnabled("email")) {
    channels.push("email");
  }

  if (channelEnabled("sms")) {
    channels.push("sms");
  }

  return channels;
}

async function deliver(
  queue: CommunicationQueue,
  claim: QueueClaim
): Promise<DeliveryResult> {
  if (!channelEnabled(claim.channel)) {
    return {
      status: "retry",
      errorCode: "channel_disabled_after_claim",
    };
  }

  if (claim.purpose !== "transactional") {
    return {
      status: "blocked",
      errorCode: "marketing_delivery_disabled",
    };
  }

  const provider = getDeliveryProvider(claim.provider);

  if (
    !provider ||
    provider.channel !== claim.channel
  ) {
    return {
      status: "failed",
      errorCode: "provider_channel_mismatch",
    };
  }

  let authorized: boolean;

  try {
    authorized = await queue.preflight(claim);
  } catch {
    return {
      status: "retry",
      errorCode: "preflight_unavailable",
    };
  }

  if (!authorized) {
    return {
      status: "blocked",
      errorCode: "delivery_authorization_denied",
    };
  }

  try {
    return await provider.send({
      communicationId: claim.communication_id,
      channel: claim.channel,
      purpose: claim.purpose,
      recipient: claim.recipient,
      subject: claim.subject,
      body: claim.body,
      idempotencyKey: claim.idempotency_key,
    });
  } catch {
    return {
      status: "uncertain",
      errorCode: "unexpected_provider_failure",
    };
  }
}

export async function runCommunicationWorker(
  requestedBatchSize = 5
): Promise<WorkerSummary> {
  const workerId = `sandstone-${randomUUID()}`;

  const summary: WorkerSummary = {
    workerId,
    disabled: false,
    recovered: 0,
    claimed: 0,
    accepted: 0,
    retried: 0,
    failed: 0,
    blocked: 0,
    uncertain: 0,
    persistenceFailures: 0,
    emailClaimed: 0,
    smsClaimed: 0,
  };

  const channels = enabledChannels();

  if (channels.length === 0) {
    summary.disabled = true;
    return summary;
  }

  const batchSize = Number.isFinite(requestedBatchSize)
    ? Math.max(
        1,
        Math.min(10, Math.floor(requestedBatchSize))
      )
    : 5;

  const queue = new CommunicationQueue();

  summary.recovered = await queue.recoverExpired();

  await reconcilePendingEmailEvents();
  await reconcilePendingSmsEvents();

  const exhausted = new Set<CommunicationChannel>();

  let cursor = 0;

  while (
    summary.claimed < batchSize &&
    exhausted.size < channels.length
  ) {
    const channel =
      channels[cursor % channels.length];

    cursor++;

    if (exhausted.has(channel)) {
      continue;
    }

    if (!channelEnabled(channel)) {
      exhausted.add(channel);
      continue;
    }

    const claim = await queue.claim(
      workerId,
      channel
    );

    if (!claim) {
      exhausted.add(channel);
      continue;
    }

    summary.claimed++;

    if (channel === "email") {
      summary.emailClaimed++;
    } else {
      summary.smsClaimed++;
    }

    const result = await deliver(queue, claim);

    try {
      await queue.finish(claim, result);
    } catch {
      // Never automatically resend when provider
      // acceptance may already have occurred.
      summary.persistenceFailures++;
      break;
    }

    switch (result.status) {
      case "accepted":
        summary.accepted++;
        break;

      case "retry":
        summary.retried++;
        break;

      case "failed":
        summary.failed++;
        break;

      case "blocked":
        summary.blocked++;
        break;

      case "uncertain":
        summary.uncertain++;
        break;
    }
  }

  return summary;
}