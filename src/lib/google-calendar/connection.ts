import "server-only";

import {
  randomBytes,
  createHash,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { requireAgentSession } from "@/lib/supabase/agent-session";

const SCOPE =
  "https://www.googleapis.com/auth/calendar.app.created";

const COOKIE = "sandstone_google_calendar_oauth";
const CALLBACK = "/api/google/calendar/callback";

const AUTH_URL =
  "https://accounts.google.com/o/oauth2/v2/auth";

const TOKEN_URL =
  "https://oauth2.googleapis.com/token";

const CALENDAR_URL =
  "https://www.googleapis.com/calendar/v3/calendars";

type Connection = {
  agent_id: string;
  calendar_id: string | null;
  encrypted_refresh_token: string | null;
};

type OAuthState = {
  state: string;
  verifier: string;
  expires: number;
};

function config() {
  const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID;
  const secret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_CALENDAR_REDIRECT_URI;
  const encodedKey =
    process.env.GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY;

  if (!clientId || !secret || !redirectUri || !encodedKey) {
    throw new Error("Calendar integration is unavailable.");
  }

  if (
    ![
      "http://localhost:3000/api/google/calendar/callback",
      "https://www.sandstone.homes/api/google/calendar/callback",
    ].includes(redirectUri)
  ) {
    throw new Error("Invalid calendar callback configuration.");
  }

  const key = Buffer.from(encodedKey, "base64");

  if (key.length !== 32) {
    throw new Error("Invalid calendar encryption configuration.");
  }

  return { clientId, secret, redirectUri, key };
}

function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secret || !secret.startsWith("sb_secret_")) {
    throw new Error("Calendar storage is unavailable.");
  }

  return createClient(url, secret, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

function seal(value: string, context: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", config().key, iv);

  cipher.setAAD(Buffer.from(context, "utf8"));

  const data = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);

  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    data.toString("base64url"),
  ].join(".");
}

function open(value: string, context: string) {
  const [version, iv, tag, data, extra] = value.split(".");

  if (version !== "v1" || !iv || !tag || !data || extra) {
    throw new Error("Invalid encrypted calendar data.");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    config().key,
    Buffer.from(iv, "base64url")
  );

  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));

  return Buffer.concat([
    decipher.update(Buffer.from(data, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

async function readConnection(agentId: string) {
  const { data, error } = await database()
    .from("agent_google_calendar_connections")
    .select("agent_id, calendar_id, encrypted_refresh_token")
    .eq("agent_id", agentId)
    .maybeSingle();

  if (error) {
    throw new Error("Unable to read calendar connection.");
  }

  return data as Connection | null;
}

export async function getGoogleCalendarStatus() {
  const { user } = await requireAgentSession();

  try {
    config();

    const row = await readConnection(user.id);

    if (!row) return "disconnected" as const;
    if (!row.calendar_id) return "incomplete" as const;

    return row.encrypted_refresh_token
      ? "connected" as const
      : "disconnected" as const;
  } catch {
    return "unavailable" as const;
  }
}

export async function beginGoogleCalendarConnection() {
  const { user } = await requireAgentSession();
  const settings = config();
  const existing = await readConnection(user.id);

  if (existing && !existing.calendar_id) {
    throw new Error("An unfinished calendar setup requires review.");
  }

  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");

  const challenge = createHash("sha256")
    .update(verifier)
    .digest("base64url");

  const payload: OAuthState = {
    state,
    verifier,
    expires: Date.now() + 10 * 60 * 1000,
  };

  const jar = await cookies();

  jar.set(
    COOKIE,
    seal(JSON.stringify(payload), `oauth:${user.id}`),
    {
      httpOnly: true,
      secure: settings.redirectUri.startsWith("https:"),
      sameSite: "lax",
      path: CALLBACK,
      maxAge: 600,
    }
  );

  const url = new URL(AUTH_URL);

  url.search = new URLSearchParams({
    client_id: settings.clientId,
    redirect_uri: settings.redirectUri,
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();

  return url.toString();
}

export async function completeGoogleCalendarConnection(
  code: string | null,
  state: string | null
) {
  const { user } = await requireAgentSession();
  const settings = config();
  const jar = await cookies();

  const saved = jar.get(COOKIE)?.value;

  jar.set(COOKIE, "", {
    path: CALLBACK,
    httpOnly: true,
    secure: settings.redirectUri.startsWith("https:"),
    sameSite: "lax",
    maxAge: 0,
  });

  if (
    !saved || !code || !state ||
    code.length > 4096 || state.length > 128
  ) {
    throw new Error("Invalid calendar authorization.");
  }

  const payload = JSON.parse(
    open(saved, `oauth:${user.id}`)
  ) as OAuthState;

  if (
    payload.state !== state ||
    !payload.verifier ||
    payload.expires <= Date.now()
  ) {
    throw new Error("Calendar authorization expired.");
  }

  const tokenResponse = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: settings.clientId,
      client_secret: settings.secret,
      redirect_uri: settings.redirectUri,
      code,
      code_verifier: payload.verifier,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });

  if (!tokenResponse.ok) {
    throw new Error("Google authorization failed.");
  }

  const token = await tokenResponse.json() as {
    access_token?: string;
    refresh_token?: string;
    scope?: string;
  };

  if (
    !token.access_token ||
    !token.refresh_token ||
    !token.scope?.split(" ").includes(SCOPE)
  ) {
    throw new Error("Required Google Calendar permissions were not granted.");
  }

  const db = database();
  const existing = await readConnection(user.id);

  const headers = {
    Authorization: `Bearer ${token.access_token}`,
    "Content-Type": "application/json",
  };

  let calendarId = existing?.calendar_id;

  if (existing && !calendarId) {
    throw new Error("Calendar setup requires review.");
  }

  if (calendarId) {
    const response = await fetch(
      `${CALENDAR_URL}/${encodeURIComponent(calendarId)}`,
      {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }
    );

    if (!response.ok) {
      throw new Error("Reconnect using the original Google account.");
    }
  } else {
    // Reserve one connection before creating an external calendar.
    const { error: reserveError } = await db
      .from("agent_google_calendar_connections")
      .insert({ agent_id: user.id });

    if (reserveError) {
      throw new Error("Calendar setup is already in progress.");
    }

    const response = await fetch(CALENDAR_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({
        summary: "Sandstone Showings",
        description: "Property appointments managed by Sandstone.",
        timeZone: "America/Denver",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error("Unable to create Google Calendar.");
    }

    const created = await response.json() as { id?: string };

    if (!created.id) {
      throw new Error("Google Calendar creation was not confirmed.");
    }

    calendarId = created.id;
  }

  const { data, error } = await db
    .from("agent_google_calendar_connections")
    .update({
      calendar_id: calendarId,
      encrypted_refresh_token: seal(
        token.refresh_token,
        `refresh:${user.id}`
      ),
      connected_at: new Date().toISOString(),
    })
    .eq("agent_id", user.id)
    .select("agent_id")
    .single();

  if (error || !data) {
    throw new Error("Unable to store calendar connection.");
  }
}

export async function disconnectGoogleCalendarConnection() {
  const { user } = await requireAgentSession();

  const { error } = await database()
    .from("agent_google_calendar_connections")
    .update({
      encrypted_refresh_token: null,
      connected_at: null,
    })
    .eq("agent_id", user.id);

  if (error) {
    throw new Error("Unable to disconnect calendar.");
  }
}

export function calendarCallbackDestination(
  result: "connected" | "error"
) {
  const url = new URL(
    "/agent-portal/calendar",
    config().redirectUri
  );

  url.searchParams.set("google", result);

  return url;
}