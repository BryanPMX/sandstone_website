import "server-only";

import {
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/;

export function generateInvitationToken(): string {
  return randomBytes(32).toString("base64url");
}

export function isValidInvitationToken(
  token: unknown
): token is string {
  return (
    typeof token === "string" &&
    TOKEN_PATTERN.test(token)
  );
}

export function hashInvitationToken(
  token: string
): string {
  if (!isValidInvitationToken(token)) {
    throw new Error("Invalid invitation credential.");
  }

  return createHash("sha256")
    .update(token, "utf8")
    .digest("hex");
}

export function matchesInvitationToken(
  token: unknown,
  expectedHash: unknown
): boolean {
  if (
    !isValidInvitationToken(token) ||
    typeof expectedHash !== "string" ||
    !HASH_PATTERN.test(expectedHash)
  ) {
    return false;
  }

  const actual = Buffer.from(
    hashInvitationToken(token),
    "hex"
  );

  const expected = Buffer.from(
    expectedHash,
    "hex"
  );

  return timingSafeEqual(actual, expected);
}

export function normalizeInvitationEmail(
  email: string
): string {
  return email.trim().toLowerCase();
}