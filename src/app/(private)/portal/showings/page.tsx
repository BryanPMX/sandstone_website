import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  CalendarCheck,
  Clock,
  CheckCircle2,
  House,
  MapPin,
  AlertCircle,
} from "lucide-react";
import { getPortalProfile } from "@/lib/supabase/profile";
import {
  getShowingRequests,
  getUpcomingShowingCount,
  getPendingShowingCount,
  type ShowingStatus,
} from "@/lib/supabase/showings";
import { fetchPropertyCardById } from "@/services/listings.service";
import { CancelShowingButton } from "@/components/portal/CancelShowingButton";

export const dynamic = "force-dynamic";

const statusStyles: Record<ShowingStatus, string> = {
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  confirmed: "bg-green-50 text-green-800 border-green-200",
  declined: "bg-red-50 text-red-700 border-red-200",
  cancelled: "bg-gray-100 text-gray-600 border-gray-200",
  completed: "bg-blue-50 text-blue-800 border-blue-200",
};

const statusLabels: Record<ShowingStatus, string> = {
  pending: "Pending approval",
  confirmed: "Confirmed",
  declined: "Declined",
  cancelled: "Cancelled",
  completed: "Completed",
};

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver",
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

const timeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

export default async function MyShowingsPage() {
  await getPortalProfile();

  const [requests, upcoming, pending] = await Promise.all([
    getShowingRequests().catch(() => null),
    getUpcomingShowingCount().catch(() => null),
    getPendingShowingCount().catch(() => null),
  ]);

  const completed = requests?.filter(
    (request) => request.status === "completed"
  ).length ?? null;

  const stats = [
    {
      label: "Upcoming",
      value: upcoming,
      icon: CalendarCheck,
    },
    {
      label: "Pending",
      value: pending,
      icon: Clock,
    },
    {
      label: "Completed",
      value: completed,
      icon: CheckCircle2,
    },
  ];

  const entries = [];

  for (const request of requests ?? []) {
    const sourceHint =
      request.listing_source === "active" ||
      request.listing_source === "my"
        ? request.listing_source
        : undefined;

    const candidate = await fetchPropertyCardById(
      request.listing_id,
      request.spark_id ?? undefined,
      sourceHint
    ).catch(() => null);

    const property =
      candidate &&
      candidate.routeId === request.listing_id &&
      (!request.spark_id ||
        candidate.sparkId === request.spark_id) &&
      !/^demo-/i.test(candidate.routeId)
        ? candidate
        : null;

    entries.push({ request, property });
  }

  return (
    <div className="space-y-7">
      <Link
        href="/portal"
        className="inline-flex items-center gap-2 text-sm font-medium text-sandstone-navy hover:underline"
      >
        <ArrowLeft size={16} />
        Back to overview
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-sandstone-bronze">
            Your Sandstone Experience
          </p>

          <h1 className="mt-2 font-heading text-3xl font-bold text-sandstone-navy sm:text-4xl">
            My Showings
          </h1>

          <p className="mt-2 text-sm text-gray-500">
            Manage your property tours and appointment requests.
          </p>
        </div>

        <Link
          href="/listings"
          className="inline-flex items-center gap-2 rounded-xl bg-sandstone-navy px-5 py-3 text-sm font-semibold text-white hover:opacity-90"
        >
          Browse Properties
          <ArrowUpRight size={16} />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {stats.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-gray-500">
                {label}
              </p>

              <div className="rounded-xl bg-sandstone-off-white p-3">
                <Icon size={21} className="text-sandstone-navy" />
              </div>
            </div>

            <p className="mt-3 text-3xl font-bold text-sandstone-navy">
              {value ?? "Unavailable"}
            </p>
          </div>
        ))}
      </div>

      <section className="space-y-4">
        <h2 className="font-heading text-xl font-bold text-sandstone-navy">
          Your showing requests
        </h2>

        {requests === null ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
            <AlertCircle size={24} className="text-amber-700" />
            <p className="mt-3 text-sm text-amber-800">
              Unable to load your showing requests. Please refresh
              and try again.
            </p>
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center shadow-sm">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-sandstone-off-white">
              <CalendarDays
                size={30}
                className="text-sandstone-navy"
              />
            </div>

            <h3 className="mt-5 text-lg font-bold text-sandstone-navy">
              No showing requests yet
            </h3>

            <p className="mx-auto mt-2 max-w-md text-sm text-gray-500">
              Find a property you love and request a private showing.
              Your appointments will appear here.
            </p>

            <Link
              href="/listings"
              className="mt-5 inline-flex rounded-xl bg-sandstone-navy px-5 py-3 text-sm font-semibold text-white"
            >
              Explore Properties
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {entries.map(({ request, property }) => {
              const appointment = new Date(
                request.confirmed_at ?? request.requested_at
              );

              const query = new URLSearchParams();

              if (request.spark_id) {
                query.set("sparkId", request.spark_id);
              }

              if (request.listing_source) {
                query.set("src", request.listing_source);
              }

              const propertyHref =
                `/listings/${encodeURIComponent(request.listing_id)}` +
                (query.size ? `?${query.toString()}` : "");

              return (
                <article
                  key={request.id}
                  className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6"
                >
                  <div className="flex items-start gap-4">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-sandstone-off-white">
                      <House size={25} className="text-sandstone-navy" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="break-words font-semibold text-sandstone-navy">
                        {property?.title ?? "Property details unavailable"}
                      </h3>

                      {property && (
                        <p className="mt-1 flex items-center gap-1 text-xs text-gray-500">
                          <MapPin size={13} />
                          {property.location}
                        </p>
                      )}

                      <span
                        className={`mt-3 inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusStyles[request.status]}`}
                      >
                        {statusLabels[request.status]}
                      </span>
                    </div>
                  </div>

                  <div className="my-5 space-y-3 border-y border-gray-100 py-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                      {request.confirmed_at
                        ? "Confirmed appointment"
                        : "Preferred appointment"}
                    </p>

                    <div className="flex items-center gap-3 text-sm text-gray-700">
                      <CalendarDays
                        size={18}
                        className="shrink-0 text-sandstone-navy"
                      />
                      {dateFormatter.format(appointment)}
                    </div>

                    <div className="flex items-center gap-3 text-sm text-gray-700">
                      <Clock
                        size={18}
                        className="shrink-0 text-sandstone-navy"
                      />
                      {timeFormatter.format(appointment)}
                    </div>

                    {request.client_notes && (
                      <div className="rounded-xl bg-sandstone-off-white p-3">
                        <p className="text-xs font-semibold text-sandstone-navy">
                          Your notes
                        </p>
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-600">
                          {request.client_notes}
                        </p>
                      </div>
                    )}
                  </div>

                  {request.status === "pending" && (
                    <p className="mb-4 text-xs text-amber-700">
                      Your appointment is awaiting agent approval.
                    </p>
                  )}

                  <div className="flex flex-wrap items-start gap-3">
                    {property && (
                      <Link
                        href={propertyHref}
                        className="inline-flex items-center gap-2 rounded-xl bg-sandstone-navy px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
                      >
                        View Property
                        <ArrowUpRight size={15} />
                      </Link>
                    )}

                    {request.status === "pending" && (
                      <CancelShowingButton requestId={request.id} />
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}