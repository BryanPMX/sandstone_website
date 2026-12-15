import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  runNotificationEmailWorker,
} from "@/lib/communications/notification-worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const secret =
    process.env.SANDSTONE_NOTIFICATION_WORKER_SECRET?.trim();

  if (
    process.env.SANDSTONE_NOTIFICATION_WORKER_ENABLED !== "true" ||
    !secret ||
    secret.length < 32
  ) {
    return NextResponse.json(
      { error: "Worker unavailable" },
      { status: 503 }
    );
  }

  const supplied = Buffer.from(
    request.headers.get("authorization") ?? ""
  );

  const expected = Buffer.from(`Bearer ${secret}`);

  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  try {
    const result = await runNotificationEmailWorker(3);

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Notification worker failed" },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}