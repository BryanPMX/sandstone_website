export type CommunicationChannel = "email" | "sms";

export type CommunicationPurpose =
  | "transactional"
  | "marketing";

export type CommunicationProvider =
  | "resend"
  | "twilio";

export interface DeliveryRequest {
  communicationId: string;
  channel: CommunicationChannel;
  purpose: CommunicationPurpose;
  recipient: string;
  subject: string | null;
  body: string;
  idempotencyKey: string;
}

export type DeliveryResult =
  | {
      status: "accepted";
      providerMessageId: string;
    }
  | {
      status: "retry" | "failed" | "uncertain" | "blocked";
      errorCode: string;
    };

export interface DeliveryProvider {
  readonly name: CommunicationProvider;
  readonly channel: CommunicationChannel;

  send(request: DeliveryRequest): Promise<DeliveryResult>;
}

export interface QueueClaim {
  queue_id: string;
  communication_id: string;
  lock_token: string;
  attempt_number: number;
  channel: CommunicationChannel;
  provider: CommunicationProvider;
  purpose: CommunicationPurpose;
  recipient: string;
  subject: string | null;
  body: string;
  idempotency_key: string;
}