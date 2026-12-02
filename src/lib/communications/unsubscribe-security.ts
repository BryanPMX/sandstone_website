import "server-only";

import {
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const hashPattern = /^[a-f0-9]{64}$/;

export function createUnsubscribeCredential() {
  const token = randomBytes(32).toString("base64url");

  return {
    token,
    tokenHash: hashUnsubscribeToken(token),
  };
}

export function hashUnsubscribeToken(token: string): string {
  if (!tokenPattern.test(token)) {
    throw new Error("Invalid unsubscribe credential.");
  }

  return createHash("sha256")
    .update(token, "utf8")
    .digest("hex");
}

export function matchesUnsubscribeToken(
  token: string,
  expectedHash: string
): boolean {
  if (
    !tokenPattern.test(token) ||
    !hashPattern.test(expectedHash)
  ) {
    return false;
  }

  const actual = Buffer.from(
    hashUnsubscribeToken(token),
    "hex"
  );

  const expected = Buffer.from(expectedHash, "hex");

  return timingSafeEqual(actual, expected);
}