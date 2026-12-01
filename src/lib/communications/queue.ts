import "server-only";

import { createCommunicationDatabase } from "./database";

import type {
  QueueClaim,
  DeliveryResult,
} from "./types";

type CommunicationDatabase = ReturnType<
  typeof createCommunicationDatabase
>;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isQueueClaim(value: unknown): value is QueueClaim {
  if (!value || typeof value !== "object") {
    return false;
  }

  const row = value as Record<string, unknown>;

  return (
    typeof row.queue_id === "string" &&
    UUID_PATTERN.test(row.queue_id) &&
    typeof row.communication_id === "string" &&
    UUID_PATTERN.test(row.communication_id) &&
    typeof row.lock_token === "string" &&
    UUID_PATTERN.test(row.lock_token) &&
    typeof row.attempt_number === "number" &&
    Number.isInteger(row.attempt_number) &&
    row.attempt_number > 0 &&
    (row.channel === "email" || row.channel === "sms") &&
    (row.provider === "resend" || row.provider === "twilio") &&
    (row.purpose === "transactional" ||
      row.purpose === "marketing") &&
    typeof row.recipient === "string" &&
    (row.subject === null ||
      typeof row.subject === "string") &&
    typeof row.body === "string" &&
    typeof row.idempotency_key === "string"
  );
}

export class CommunicationQueue {
  private readonly db: CommunicationDatabase;

  constructor(db?: CommunicationDatabase) {
    this.db = db ?? createCommunicationDatabase();
  }

  async claim(
    worker: string,
    channel: "email" | "sms"
  ): Promise<QueueClaim | null> {
    const { data, error } = await this.db.rpc(
      "communication_worker_claim_channel",
      {
        p_worker: worker,
        p_channel: channel,
      }
    );

    if (error) {
      throw new Error("Communication queue claim failed");
    }

    if (data === null) {
      return null;
    }

    if (!isQueueClaim(data) || data.channel !== channel) {
      throw new Error("Invalid communication queue claim");
    }

    return data;
  }

  async preflight(claim: QueueClaim): Promise<boolean> {
    const { data, error } = await this.db.rpc(
      "communication_worker_preflight",
      {
        p_queue_id: claim.queue_id,
        p_lock_token: claim.lock_token,
      }
    );

    if (error) {
      throw new Error(
        "Communication authorization check failed"
      );
    }

    return data === true;
  }

  async finish(
    claim: QueueClaim,
    result: DeliveryResult
  ): Promise<void> {
    const { error } = await this.db.rpc(
      "communication_worker_finish",
      {
        p_queue_id: claim.queue_id,
        p_lock_token: claim.lock_token,
        p_result: result.status,
        p_provider_message_id:
          result.status === "accepted"
            ? result.providerMessageId
            : null,
        p_error_code:
          result.status === "accepted"
            ? null
            : result.errorCode.slice(0, 200),
      }
    );

    if (error) {
      throw new Error(
        "Communication delivery result could not be recorded"
      );
    }
  }

  async recoverExpired(): Promise<number> {
    const { data, error } = await this.db.rpc(
      "communication_worker_recover"
    );

    if (
      error ||
      typeof data !== "number" ||
      !Number.isInteger(data) ||
      data < 0
    ) {
      throw new Error(
        "Communication claim recovery failed"
      );
    }

    return data;
  }
}