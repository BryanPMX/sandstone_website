import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { importConnectedGoogleCalendars } from "@/lib/google-calendar/connection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();

  const actual = Buffer.from(
    request.headers.get("authorization") ?? ""
  );

  const expected = Buffer.from(`Bearer ${secret ?? ""}`);

  if (
    !secret || secret.length < 32 ||
    actual.length !== expected.length ||
    !timingSafeEqual(actual, expected)
  ) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  try {
    return NextResponse.json(
      await importConnectedGoogleCalendars(),
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Calendar import unavailable" },
      { status: 503 }
    );
  }
}
