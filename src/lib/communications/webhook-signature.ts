import "server-only";

import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

const MAX_CLOCK_SKEW_SECONDS = 300;

export function verifyWebhookSignature(input: {
  rawBody: string;
  eventId: string;
  timestamp: string;
  signature: string;
  secret: string;
}): boolean {
  if (
    !input.eventId ||
    input.eventId.length > 255 ||
    !/^\d{1,12}$/.test(input.timestamp) ||
    !input.secret.startsWith("whsec_")
  ) {
    return false;
  }

  const timestamp = Number(input.timestamp);

  if (
    !Number.isSafeInteger(timestamp) ||
    Math.abs(
      Math.floor(Date.now() / 1000) - timestamp
    ) > MAX_CLOCK_SKEW_SECONDS
  ) {
    return false;
  }

  const encodedSecret = input.secret.slice(6);

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encodedSecret)) {
    return false;
  }

  const key = Buffer.from(encodedSecret, "base64");

  if (key.length < 16) {
    return false;
  }

  const expected = createHmac("sha256", key)
    .update(
      `${input.eventId}.${input.timestamp}.${input.rawBody}`
    )
    .digest();

  const signatures = input.signature.trim().split(/\s+/);

  for (const signature of signatures) {
    const [version, encoded, extra] = signature.split(",");

    if (
      version !== "v1" ||
      !encoded ||
      extra !== undefined ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
    ) {
      continue;
    }

    const supplied = Buffer.from(encoded, "base64");

    if (
      supplied.length === expected.length &&
      timingSafeEqual(supplied, expected)
    ) {
      return true;
    }
  }

  return false;
}