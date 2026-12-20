import "server-only";

import {
  randomBytes,
  createHash,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { cookies } from "next/headers";
import { createHmac } from "node:crypto";
import { getPortalProfile } from "@/lib/supabase/profile";
import { createClient as createSessionClient } from "@/lib/supabase/server";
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

  const cleanup = await database()
    .from("agent_google_event_snapshots")
    .delete()
    .eq("agent_id", user.id);

  if (cleanup.error) {
    throw new Error("Calendar disconnected but data cleanup requires attention.");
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


type CalendarAccess = {
  calendarId: string;
  accessToken: string;
};

type CalendarShowing = {
  id: string;
  user_id: string;
  listing_id: string;
  spark_id: string | null;
  listing_source: string | null;
  confirmed_at: string | null;
  status: string;
  updated_at: string;
};

type GoogleShowingEvent = {
  etag?: string;
  status?: string;
  extendedProperties?: {
    private?: Record<string, string>;
  };
};

type AgentSession = Awaited<ReturnType<typeof requireAgentSession>>;

async function getCalendarAccess(
  agentId: string
): Promise<CalendarAccess | null> {
  const connection = await readConnection(agentId);

  if (
    !connection?.calendar_id ||
    !connection.encrypted_refresh_token
  ) {
    return null;
  }

  const settings = config();

  const refreshToken = open(
    connection.encrypted_refresh_token,
    `refresh:${agentId}`
  );

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: settings.clientId,
      client_secret: settings.secret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new Error("Google Calendar authorization needs attention.");
  }

  const token = await response.json() as {
    access_token?: string;
  };

  if (!token.access_token) {
    throw new Error("Google Calendar authorization failed.");
  }

  return {
    calendarId: connection.calendar_id,
    accessToken: token.access_token,
  };
}

function showingEventId(showingId: string) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      showingId
    )
  ) {
    throw new Error("Invalid showing identifier.");
  }

  return `s${showingId.replace(/-/g, "").toLowerCase()}`;
}

async function writeGoogleShowing(
  access: CalendarAccess,
  showing: CalendarShowing
) {
  if (
    showing.status !== "confirmed" &&
    showing.status !== "cancelled"
  ) {
    return;
  }

  const id = showingEventId(showing.id);

  const base =
    `${CALENDAR_URL}/${encodeURIComponent(access.calendarId)}/events`;

  const eventUrl = `${base}/${id}`;

  const headers = {
    Authorization: `Bearer ${access.accessToken}`,
    "Content-Type": "application/json",
  };

  const existingResponse = await fetch(eventUrl, {
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });

  let existing: GoogleShowingEvent | null = null;

  if (existingResponse.ok) {
    existing = await existingResponse.json() as GoogleShowingEvent;
  } else if (
    existingResponse.status !== 404 &&
    existingResponse.status !== 410
  ) {
    throw new Error("Unable to inspect Google Calendar event.");
  }

  if (
    existing?.status === "cancelled" ||
    existingResponse.status === 410
  ) {
    if (showing.status === "cancelled") return;

    throw new Error("Google event was removed outside Sandstone.");
  }

  if (existing) {
    const metadata = existing.extendedProperties?.private;

    if (
      metadata?.sandstoneManaged !== "1" ||
      metadata.sandstoneShowingId !== showing.id ||
      !existing.etag
    ) {
      throw new Error("Calendar event ownership could not be verified.");
    }

    if (
      metadata.sandstoneVersion &&
      Date.parse(metadata.sandstoneVersion) >
        Date.parse(showing.updated_at)
    ) {
      return;
    }
  }

  if (showing.status === "cancelled") {
    if (!existing) return;

    const response = await fetch(
      `${eventUrl}?sendUpdates=none`,
      {
        method: "DELETE",
        headers: {
          ...headers,
          "If-Match": existing.etag!,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      }
    );

    if (
      !response.ok &&
      response.status !== 404 &&
      response.status !== 410
    ) {
      throw new Error("Unable to remove cancelled Google event.");
    }

    return;
  }

  if (!showing.confirmed_at) {
    throw new Error("Showing appointment time is missing.");
  }

  const start = new Date(showing.confirmed_at);

  if (!Number.isFinite(start.getTime())) {
    throw new Error("Invalid showing appointment time.");
  }

  const end = new Date(start.getTime() + 30 * 60 * 1000);

  const propertyUrl = new URL(
    `/listings/${encodeURIComponent(showing.listing_id)}`,
    "https://www.sandstone.homes"
  );

  if (showing.spark_id) {
    propertyUrl.searchParams.set("sparkId", showing.spark_id);
  }

  if (
    showing.listing_source === "active" ||
    showing.listing_source === "my"
  ) {
    propertyUrl.searchParams.set("src", showing.listing_source);
  }

  const event = {
    summary: "Sandstone Property Showing",
    description:
      `Property: ${propertyUrl.toString()}\n\n` +
      "Manage this appointment through the Sandstone Agent Portal.",
    start: {
      dateTime: start.toISOString(),
      timeZone: "America/Denver",
    },
    end: {
      dateTime: end.toISOString(),
      timeZone: "America/Denver",
    },
    visibility: "private",
    transparency: "opaque",
    extendedProperties: {
      private: {
        sandstoneManaged: "1",
        sandstoneShowingId: showing.id,
        sandstoneVersion: showing.updated_at,
      },
    },
  };

  const response = await fetch(
    `${existing ? eventUrl : base}?sendUpdates=none`,
    {
      method: existing ? "PATCH" : "POST",
      headers: existing
        ? { ...headers, "If-Match": existing.etag! }
        : headers,
      body: JSON.stringify(
        existing ? event : { ...event, id }
      ),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    }
  );

  if (!response.ok) {
    throw new Error("Google Calendar event synchronization failed.");
  }
}

async function syncAssignedShowing(
  session: AgentSession,
  access: CalendarAccess,
  clientId: string,
  showingId: string
) {
  const assignment = await session.supabase
    .from("client_agent_assignments")
    .select("user_id")
    .eq("user_id", clientId)
    .eq("agent_slug", session.agent.slug)
    .maybeSingle();

  if (assignment.error || !assignment.data) {
    throw new Error("Client assignment could not be verified.");
  }

  const { data, error } = await session.supabase
    .from("showing_requests")
    .select(
      "id, user_id, listing_id, spark_id, listing_source, confirmed_at, status, updated_at"
    )
    .eq("id", showingId)
    .eq("user_id", clientId)
    .maybeSingle();

  if (error || !data) {
    throw new Error("Showing unavailable for synchronization.");
  }

  await writeGoogleShowing(access, data as CalendarShowing);
}

export async function syncShowingToGoogleBestEffort(
  clientId: string,
  showingId: string
) {
  try {
    const session = await requireAgentSession();
    const access = await getCalendarAccess(session.user.id);

    if (!access) return;

    await syncAssignedShowing(
      session,
      access,
      clientId,
      showingId
    );
  } catch {
    // Never undo a valid Sandstone appointment because Google failed.
    // Do not log Google credentials, client data or API response bodies.
    console.warn("Showing calendar synchronization requires retry.");
  }
}

export async function syncUpcomingGoogleShowings(): Promise<
  "synced" | "sync-error" | "sync-limit"
> {
  const session = await requireAgentSession();

  try {
    const access = await getCalendarAccess(session.user.id);

    if (!access) return "sync-error";

    const assignments = await session.supabase
      .from("client_agent_assignments")
      .select("user_id")
      .eq("agent_slug", session.agent.slug);

    if (assignments.error) return "sync-error";

    const ids = (assignments.data ?? []).map(
      (assignment) => assignment.user_id
    );

    if (!ids.length) return "synced";

    const showings = await session.supabase
      .from("showing_requests")
      .select("id, user_id")
      .in("user_id", ids)
      .in("status", ["confirmed", "cancelled"])
      .gte("confirmed_at", new Date().toISOString())
      .order("confirmed_at")
      .limit(21);

    if (showings.error) return "sync-error";

    const rows = showings.data ?? [];

    if (rows.length > 20) return "sync-limit";

    let failed = false;

    for (let i = 0; i < rows.length; i += 4) {
      const results = await Promise.allSettled(
        rows.slice(i, i + 4).map((showing) =>
          syncAssignedShowing(
            session,
            access,
            showing.user_id,
            showing.id
          )
        )
      );

      if (results.some((result) => result.status === "rejected")) {
        failed = true;
      }
    }

    return failed ? "sync-error" : "synced";
  } catch {
    return "sync-error";
  }
}


type ImportedAppointment = {
  id: string;
  title: string;
  start: string;
  end: string;
  clientId: string | null;
};

type IncomingGoogleEvent = {
  id?: string;
  summary?: string;
  description?: string;
  status?: string;
  eventType?: string;
  visibility?: string;
  start?: { dateTime?: string };
  end?: { dateTime?: string };
  extendedProperties?: {
    private?: Record<string, string>;
  };
};

function calendarClientCode(agentId: string, clientId: string) {
  return createHmac("sha256", config().key)
    .update(`calendar-client:${agentId}:${clientId}`)
    .digest("hex")
    .slice(0, 24);
}

function extractClientCode(description: string) {
  const normalized = description
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(?:div|p)>/gi, "\n")
    .replace(/\r\n/g, "\n");

  const matches = [
    ...normalized.matchAll(
      /^Sandstone-Client:[ \t]*([a-f0-9]{24})[ \t]*$/gm
    ),
  ];

  return matches.length === 1 ? matches[0][1] : null;
}

async function importGoogleEventsForAgent(agentId: string) {
  const db = database();

  const account = await db
    .from("agent_accounts")
    .select("agent_slug")
    .eq("user_id", agentId)
    .eq("active", true)
    .eq("must_change_password", false)
    .maybeSingle();

  const role = await db
    .from("user_roles")
    .select("role")
    .eq("user_id", agentId)
    .maybeSingle();

  if (
    account.error || !account.data ||
    role.error || role.data?.role !== "agent"
  ) {
    return false;
  }

  const access = await getCalendarAccess(agentId);

  if (!access) return false;

  const started = new Date();
  const assignments = await db
    .from("client_agent_assignments")
    .select("user_id")
    .eq("agent_slug", account.data.agent_slug);

  if (assignments.error) {
    throw new Error("Unable to verify calendar assignments.");
  }

  const clients = new Map<string, string>();

  for (const assignment of assignments.data ?? []) {
    clients.set(
      calendarClientCode(agentId, assignment.user_id),
      assignment.user_id
    );
  }

  const appointments: ImportedAppointment[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 4; page++) {
    const url = new URL(
      `${CALENDAR_URL}/${encodeURIComponent(access.calendarId)}/events`
    );

    url.search = new URLSearchParams({
      timeMin: new Date(
        started.getTime() - 86400000
      ).toISOString(),
      timeMax: new Date(
        started.getTime() + 90 * 86400000
      ).toISOString(),
      singleEvents: "true",
      showDeleted: "false",
      maxResults: "250",
      ...(pageToken ? { pageToken } : {}),
    }).toString();

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${access.accessToken}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error("Google Calendar import failed.");
    }

    const result = await response.json() as {
      items?: IncomingGoogleEvent[];
      nextPageToken?: string;
    };

    for (const event of result.items ?? []) {
      if (
        !event.id ||
        event.status === "cancelled" ||
        (event.eventType && event.eventType !== "default") ||
        event.extendedProperties?.private?.sandstoneManaged === "1" ||
        /^s[0-9a-f]{32}$/.test(event.id) ||
        !event.start?.dateTime ||
        !event.end?.dateTime
      ) {
        continue;
      }

      const start = new Date(event.start.dateTime);
      const end = new Date(event.end.dateTime);

      if (
        !Number.isFinite(start.getTime()) ||
        !Number.isFinite(end.getTime()) ||
        end.getTime() <= start.getTime()
      ) {
        continue;
      }

      const code = extractClientCode(event.description ?? "");

      appointments.push({
        id: event.id,
        title: event.summary?.trim().slice(0, 160) || "Appointment",
        start: start.toISOString(),
        end: end.toISOString(),
        clientId: code ? clients.get(code) ?? null : null,
      });
    }

    pageToken = result.nextPageToken;

    if (!pageToken) break;
  }

  if (pageToken) {
    throw new Error("Calendar import exceeded the supported event limit.");
  }

  const current = await readConnection(agentId);

  if (
    current?.calendar_id !== access.calendarId ||
    !current.encrypted_refresh_token
  ) {
    return false;
  }

  const snapshot = {
    agent_id: agentId,
    calendar_id: access.calendarId,
    events: appointments,
    synced_at: started.toISOString(),
  };

  const initial = await db
    .from("agent_google_event_snapshots")
    .upsert(snapshot, {
      onConflict: "agent_id",
      ignoreDuplicates: true,
    });

  if (initial.error) {
    throw new Error("Unable to initialize calendar import.");
  }

  const updated = await db
    .from("agent_google_event_snapshots")
    .update(snapshot)
    .eq("agent_id", agentId)
    .lt("synced_at", started.toISOString());

  if (updated.error) {
    throw new Error("Unable to save calendar import.");
  }

  return true;
}

export async function importMyGoogleEvents() {
  const { user } = await requireAgentSession();

  try {
    return await importGoogleEventsForAgent(user.id);
  } catch {
    return false;
  }
}

export async function getAgentGoogleClientCodes() {
  const session = await requireAgentSession();

  const assignments = await session.supabase
    .from("client_agent_assignments")
    .select("user_id")
    .eq("agent_slug", session.agent.slug);

  if (assignments.error) return [];

  const ids = (assignments.data ?? []).map((row) => row.user_id);

  if (!ids.length) return [];

  const profiles = await session.supabase
    .from("profiles")
    .select("id, first_name, last_name")
    .in("id", ids);

  if (profiles.error) return [];

  return (profiles.data ?? []).map((profile) => ({
    name: `${profile.first_name} ${profile.last_name}`.trim(),
    code: calendarClientCode(session.user.id, profile.id),
  }));
}

async function readImportedEvents(
  agentId: string
): Promise<ImportedAppointment[]> {
  const connection = await readConnection(agentId);

  if (
    !connection?.calendar_id ||
    !connection.encrypted_refresh_token
  ) {
    return [];
  }

  const { data, error } = await database()
    .from("agent_google_event_snapshots")
    .select("events, synced_at")
    .eq("agent_id", agentId)
    .eq("calendar_id", connection.calendar_id)
    .gte(
      "synced_at",
      new Date(Date.now() - 20 * 60000).toISOString()
    )
    .maybeSingle();

  if (error || !data || !Array.isArray(data.events)) {
    return [];
  }

  return data.events as ImportedAppointment[];
}

export async function getMyImportedGoogleEvents() {
  const { user } = await requireAgentSession();

  try {
    return await readImportedEvents(user.id);
  } catch {
    return [];
  }
}

export async function getClientGoogleAppointments() {
  await getPortalProfile();

  const supabase = await createSessionClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (
    error || !user ||
    user.is_anonymous || !user.email_confirmed_at
  ) {
    return [];
  }

  try {
    const db = database();

    const assignment = await db
      .from("client_agent_assignments")
      .select("agent_slug")
      .eq("user_id", user.id)
      .maybeSingle();

    if (assignment.error || !assignment.data) return [];

    const account = await db
      .from("agent_accounts")
      .select("user_id")
      .eq("agent_slug", assignment.data.agent_slug)
      .eq("active", true)
      .eq("must_change_password", false)
      .maybeSingle();

    if (account.error || !account.data) return [];

    const role = await db
      .from("user_roles")
      .select("role")
      .eq("user_id", account.data.user_id)
      .maybeSingle();

    if (role.error || role.data?.role !== "agent") return [];

    const events = await readImportedEvents(account.data.user_id);

    return events
      .filter((event) =>
        event.clientId === user.id &&
        Date.parse(event.end) > Date.now()
      )
      .sort((a, b) => a.start.localeCompare(b.start))
      .map(({ id, title, start, end }) => ({
        id, title, start, end,
      }));
  } catch {
    return [];
  }
}

export async function importConnectedGoogleCalendars() {
  const db = database();

  const connections = await db
    .from("agent_google_calendar_connections")
    .select("agent_id")
    .not("calendar_id", "is", null)
    .not("encrypted_refresh_token", "is", null)
    .limit(100);

  if (connections.error) {
    throw new Error("Unable to load connected calendars.");
  }

  const ids = (connections.data ?? []).map((row) => row.agent_id);

  if (!ids.length) {
    return { imported: 0, failed: 0 };
  }

  const snapshots = await db
    .from("agent_google_event_snapshots")
    .select("agent_id, synced_at")
    .in("agent_id", ids);

  if (snapshots.error) {
    throw new Error("Unable to load calendar sync status.");
  }

  const times = new Map<string, number>(
    (snapshots.data ?? []).map((row) => [
      row.agent_id,
      Date.parse(row.synced_at),
    ])
  );

  const selected = ids.sort(
    (a, b) => (times.get(a) ?? 0) - (times.get(b) ?? 0)
  ).slice(0, 10);

  const results = await Promise.allSettled(
    selected.map((agentId) => importGoogleEventsForAgent(agentId))
  );

  const imported = results.filter(
    (result) => result.status === "fulfilled" && result.value
  ).length;

  return {
    imported,
    failed: selected.length - imported,
  };
}
