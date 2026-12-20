import { CalendarDays } from "lucide-react";
import {
  getGoogleCalendarStatus,
  getAgentGoogleClientCodes,
} from "@/lib/google-calendar/connection";
import {
  connectGoogleCalendar,
  disconnectGoogleCalendar,
  syncGoogleCalendarShowings,
  importGoogleCalendarEvents,
} from "./google-actions";

export default async function GoogleCalendarConnection({
  result,
}: {
  result?: string;
}) {
  const status = await getGoogleCalendarStatus();
  const codes = status === "connected"
    ? await getAgentGoogleClientCodes()
    : [];

  return (
    <section className="rounded-xl border bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#f8f6f3] p-3">
            <CalendarDays className="h-6 w-6 text-[#253471]" />
          </div>
          <div>
            <h2 className="font-bold text-[#253471]">
              Google Calendar
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Sandstone Showings
            </p>
          </div>
        </div>

        {status === "connected" && (
          <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
            Connected
          </span>
        )}
      </div>

      {result === "error" && (
        <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Google Calendar could not be connected. Confirm your
          test account has permission and try again if available.
        </p>
      )}

      {result === "imported" && (
        <p role="status" className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">
          Google Calendar appointments imported successfully.
        </p>
      )}

      {result === "import-error" && (
        <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Calendar import failed. Please retry or reconnect Google.
        </p>
      )}

      {result === "synced" && (
        <p role="status" className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">
          Upcoming showings successfully synchronized.
        </p>
      )}

      {result === "sync-error" && (
        <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Some appointments could not be synchronized. Your Sandstone
          appointments are unchanged. Retry or reconnect Google Calendar.
        </p>
      )}

      {result === "sync-limit" && (
        <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          More than 20 upcoming appointment records require review.
          Contact your administrator for bulk synchronization.
        </p>
      )}

      {status === "unavailable" ? (
        <p className="mt-4 text-sm text-gray-500">
          Google Calendar integration is not available yet.
        </p>
      ) : status === "incomplete" ? (
        <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Calendar setup is incomplete. Contact your administrator
          before creating another calendar.
        </p>
      ) : status === "connected" ? (
        <>
          <p className="mt-4 text-sm text-gray-600">
            Sandstone automatically syncs scheduled showings to your
            dedicated Google Calendar. Use Sync Showings to copy existing
            upcoming appointments or retry failed synchronization.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <a
              href="https://calendar.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center rounded-lg bg-[#253471] px-4 py-3 text-sm font-semibold text-white"
            >
              Open Google Calendar
            </a>
            <form action={importGoogleCalendarEvents}>
              <button className="min-h-[44px] rounded-lg bg-[#253471] px-4 py-2 text-sm font-semibold text-white">
                Import Google Events
              </button>
            </form>

            <form action={syncGoogleCalendarShowings}>
              <button className="min-h-[44px] rounded-lg border border-[#253471] px-4 py-2 text-sm font-semibold text-[#253471]">
                Sync Showings
              </button>
            </form>

            <form action={connectGoogleCalendar}>
              <button className="min-h-[44px] rounded-lg border px-4 py-2 text-sm font-medium">
                Reconnect Google
              </button>
            </form>

            <form action={disconnectGoogleCalendar}>
              <button className="min-h-[44px] rounded-lg border px-4 py-2 text-sm font-medium">
                Disconnect from Sandstone
              </button>
            </form>
          </div>
          <details className="mt-5 rounded-xl border p-4">
            <summary className="cursor-pointer font-semibold text-[#253471]">
              Share appointments with clients
            </summary>

            <p className="mt-3 text-sm text-gray-600">
              Create a timed event in Sandstone Showings. Copy the
              matching reference into the Google event description.
              The event title and time will be shared with that client.
              Events without a valid reference remain agent-only.
            </p>

            <div className="mt-4 space-y-3">
              {codes.map((client) => (
                <div key={client.code} className="rounded-lg bg-gray-50 p-3">
                  <p className="text-sm font-semibold">{client.name}</p>
                  <code className="mt-1 block select-all break-all text-xs">
                    Sandstone-Client: {client.code}
                  </code>
                </div>
              ))}

              {!codes.length && (
                <p className="text-sm text-gray-500">
                  No assigned client references available.
                </p>
              )}
            </div>
          </details>

          <a
            href="https://myaccount.google.com/connections"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block text-xs text-gray-500 underline"
          >
            Manage Google account permissions
          </a>
        </>
      ) : (
        <>
          <p className="mt-4 text-sm text-gray-600">
            Connect a dedicated showing calendar without sharing
            your personal calendars or changing your Sandstone login.
          </p>
          <form action={connectGoogleCalendar} className="mt-4">
            <button className="min-h-[44px] rounded-lg bg-[#253471] px-5 py-3 text-sm font-semibold text-white">
              Connect Google Calendar
            </button>
          </form>
        </>
      )}
    </section>
  );
}
