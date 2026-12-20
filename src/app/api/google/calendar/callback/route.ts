import { NextRequest, NextResponse } from "next/server";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import {
  completeGoogleCalendarConnection,
  calendarCallbackDestination,
} from "@/lib/google-calendar/connection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  await requireAgentSession();

  let result: "connected" | "error" = "error";

  try {
    await completeGoogleCalendarConnection(
      request.nextUrl.searchParams.get("code"),
      request.nextUrl.searchParams.get("state")
    );

    result = "connected";
  } catch {
    // Never log raw OAuth codes, credentials, or provider responses.
  }

  try {
    const response = NextResponse.redirect(
      calendarCallbackDestination(result)
    );

    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");

    return response;
  } catch {
    return new NextResponse("Calendar integration unavailable.", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}