import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

import {
  runScheduledNotifications,
} from "@/lib/communications/notification-scheduler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const headers = {
  "Cache-Control": "no-store, max-age=0",
};

function authorized(
  request: Request,
  secret: string | undefined
): boolean {
  const expectedSecret = secret?.trim();

  if (!expectedSecret || expectedSecret.length < 32) {
    return false;
  }

  const authorization =
    request.headers.get("authorization");

  if (!authorization || authorization.length > 4096) {
    return false;
  }

  const actual = Buffer.from(authorization, "utf8");

  const expected = Buffer.from(
    `Bearer ${expectedSecret}`,
    "utf8"
  );

  return (
    actual.length === expected.length &&
    timingSafeEqual(actual, expected)
  );
}

async function execute(
  request: Request,
  source: "cron" | "manual"
) {
  const secret =
    source === "cron"
      ? process.env.CRON_SECRET
      : process.env.SANDSTONE_NOTIFICATION_WORKER_SECRET;

  if (!authorized(request, secret)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers }
    );
  }

  if (
    process.env.SANDSTONE_NOTIFICATION_WORKER_ENABLED !==
    "true"
  ) {
    return NextResponse.json(
      { status: "disabled" },
      { headers }
    );
  }

  if (
    source === "cron" &&
    process.env.SANDSTONE_NOTIFICATION_CRON_ENABLED !==
      "true"
  ) {
    return NextResponse.json(
      { status: "disabled" },
      { headers }
    );
  }

  try {
    const result = await runScheduledNotifications(source);

    return NextResponse.json(result, { headers });
  } catch {
    console.error("Portal notification worker execution failed");

    return NextResponse.json(
      { error: "Notification worker unavailable" },
      { status: 503, headers }
    );
  }
}

// Vercel Cron uses authenticated GET requests.
export async function GET(request: Request) {
  return execute(request, "cron");
}

// Existing manual worker endpoint remains supported.
export async function POST(request: Request) {
  return execute(request, "manual");
}