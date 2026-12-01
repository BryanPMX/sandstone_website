import "server-only";

import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import { cookies } from "next/headers";
import { getRecoveryDatabase } from "@/lib/supabase/recovery-db";

export const RECOVERY_AUTH_COOKIE =
  "sandstone-recovery-authorization";

const RECOVERY_LIFETIME = 600;

type RecoveryAuthorization = {
  userId: string;
  sessionId: string;
  expiresAt: number;
  nonce: string;
};

function getSecret() {
  const secret = process.env.AUTH_RECOVERY_SECRET;

  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new Error("Invalid recovery signing configuration.");
  }

  return Buffer.from(secret, "hex");
}

function sign(payload: string) {
  return createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
}

function hashToken(token: string) {
  return createHash("sha256")
    .update(token)
    .digest("hex");
}

export async function issueRecoveryAuthorization(
  userId: string,
  sessionId: string,
) {
  const authorization: RecoveryAuthorization = {
    userId,
    sessionId,
    expiresAt:
      Math.floor(Date.now() / 1000) + RECOVERY_LIFETIME,
    nonce: randomBytes(32).toString("hex"),
  };

  const payload = Buffer.from(
    JSON.stringify(authorization),
  ).toString("base64url");

  const token = `${payload}.${sign(payload)}`;
  const tokenHash = hashToken(token);
  const sql = getRecoveryDatabase();

  const rows = await sql`
    WITH issued AS (
      SELECT clock_timestamp() AS created_at
    )
    INSERT INTO private.recovery_authorizations (
      user_id,
      session_id,
      token_hash,
      created_at,
      expires_at
    )
    SELECT
      ${userId}::uuid,
      ${sessionId}::uuid,
      ${tokenHash},
      issued.created_at,
      issued.created_at + interval '10 minutes'
    FROM issued
    WHERE EXISTS (
      SELECT 1
      FROM private.recovery_active_sessions
      WHERE id = ${sessionId}::uuid
        AND user_id = ${userId}::uuid
        AND (
          not_after IS NULL
          OR not_after > clock_timestamp()
        )
    )
    ON CONFLICT (session_id) DO NOTHING
    RETURNING session_id
  `;

  if (rows.length !== 1) {
    throw new Error("Unable to issue recovery authorization.");
  }

  const cookieStore = await cookies();

  cookieStore.set(RECOVERY_AUTH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV !== "development",
    sameSite: "lax",
    path: "/",
    maxAge: RECOVERY_LIFETIME,
  });
}

async function getVerifiedToken(
  userId: string,
  sessionId: string,
): Promise<string | null> {
  try {
    const cookieStore = await cookies();

    const token =
      cookieStore.get(RECOVERY_AUTH_COOKIE)?.value;

    if (!token || token.length > 2048) {
      return null;
    }

    const parts = token.split(".");

    if (parts.length !== 2) {
      return null;
    }

    const [payload, signature] = parts;

    const expected = Buffer.from(sign(payload), "utf8");
    const received = Buffer.from(signature, "utf8");

    if (
      expected.length !== received.length ||
      !timingSafeEqual(expected, received)
    ) {
      return null;
    }

    const authorization = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as RecoveryAuthorization;

    const now = Math.floor(Date.now() / 1000);

    if (
      authorization.userId !== userId ||
      authorization.sessionId !== sessionId ||
      !Number.isSafeInteger(authorization.expiresAt) ||
      authorization.expiresAt <= now ||
      authorization.expiresAt > now + RECOVERY_LIFETIME ||
      typeof authorization.nonce !== "string" ||
      !/^[a-f0-9]{64}$/.test(authorization.nonce)
    ) {
      return null;
    }

    return token;
  } catch {
    return null;
  }
}

export async function verifyRecoveryAuthorization(
  userId: string,
  sessionId: string,
): Promise<boolean> {
  try {
    const token = await getVerifiedToken(userId, sessionId);

    if (!token) {
      return false;
    }

    const sql = getRecoveryDatabase();

    const rows = await sql`
      SELECT EXISTS (
        SELECT 1
        FROM private.recovery_authorizations AS r
        JOIN private.recovery_active_sessions AS s
          ON s.id = r.session_id
          AND s.user_id = r.user_id
        WHERE r.user_id = ${userId}::uuid
          AND r.session_id = ${sessionId}::uuid
          AND r.token_hash = ${hashToken(token)}
          AND r.consumed_at IS NULL
          AND r.expires_at > clock_timestamp()
          AND (
            s.not_after IS NULL
            OR s.not_after > clock_timestamp()
          )
      ) AS authorized
    `;

    return rows[0]?.authorized === true;
  } catch {
    return false;
  }
}

export async function consumeRecoveryAuthorization(
  userId: string,
  sessionId: string,
): Promise<boolean> {
  try {
    const token = await getVerifiedToken(userId, sessionId);

    if (!token) {
      return false;
    }

    const sql = getRecoveryDatabase();

    const rows = await sql`
      SELECT private.consume_recovery_authorization(
        ${userId}::uuid,
        ${sessionId}::uuid,
        ${hashToken(token)}
      ) AS consumed
    `;

    return rows[0]?.consumed === true;
  } catch {
    return false;
  }
}

export async function clearRecoveryAuthorization() {
  const cookieStore = await cookies();

  cookieStore.delete(RECOVERY_AUTH_COOKIE);
}