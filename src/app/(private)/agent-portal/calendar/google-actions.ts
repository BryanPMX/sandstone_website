"use server";

import { redirect } from "next/navigation";
import {
  beginGoogleCalendarConnection,
  disconnectGoogleCalendarConnection,
} from "@/lib/google-calendar/connection";

export async function connectGoogleCalendar() {
  redirect(await beginGoogleCalendarConnection());
}

export async function disconnectGoogleCalendar() {
  await disconnectGoogleCalendarConnection();

  redirect("/agent-portal/calendar?google=disconnected");
}