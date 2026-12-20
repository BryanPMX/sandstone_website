import { CalendarDays } from "lucide-react";
import { getClientGoogleAppointments } from "@/lib/google-calendar/connection";

const format = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver",
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

const endFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export default async function GoogleAppointments() {
  const appointments = await getClientGoogleAppointments();

  if (!appointments.length) return null;

  return (
    <section className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6">
      <div className="flex items-center gap-3">
        <CalendarDays className="h-6 w-6 shrink-0 text-[#253471]" />
        <h2 className="text-lg font-bold text-[#253471]">
          Upcoming Appointments
        </h2>
      </div>

      <div className="mt-4 divide-y">
        {appointments.map((event) => (
          <div key={event.id} className="py-4">
            <p className="break-words font-semibold text-[#253471]">
              {event.title}
            </p>
            <p className="mt-1 text-sm text-gray-600">
              {format.format(new Date(event.start))}
              {" - "}
              {endFormat.format(new Date(event.end))}
            </p>
          </div>
        ))}
      </div>

      <p className="mt-2 text-xs text-gray-500">
        Contact your agent if an appointment needs to change.
      </p>
    </section>
  );
}
