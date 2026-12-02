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
  getShowingPage,
  getCompletedShowingCount,
  type ShowingFilter,
  type ShowingSort,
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

type ShowingSearchParameters = {
  status?: string;
  sort?: string;
  page?: string;
};

export default async function MyShowingsPage({
  searchParams,
}: {
  searchParams: Promise<ShowingSearchParameters>;
}) {
  await getPortalProfile();

  const params = await searchParams;

  const allowedStatuses: ShowingFilter[] = [
    "all",
    "pending",
    "confirmed",
    "declined",
    "cancelled",
    "completed",
  ];

  const status: ShowingFilter = allowedStatuses.includes(
    params.status as ShowingFilter
  )
    ? (params.status as ShowingFilter)
    : "all";

  const sort: ShowingSort =
    params.sort === "oldest" ||
    params.sort === "appointment"
      ? params.sort
      : "newest";

  const requestedPage = Number(params.page ?? "1");

  const [result, upcoming, pending, completed] =
    await Promise.all([
      getShowingPage({
        status,
        sort,
        page: requestedPage,
      }).catch(() => null),
      getUpcomingShowingCount().catch(() => null),
      getPendingShowingCount().catch(() => null),
      getCompletedShowingCount().catch(() => null),
    ]);

  const requests = result?.items ?? null;

  function pageHref(page: number) {
    const next = new URLSearchParams();

    if (status !== "all") next.set("status", status);
    if (sort !== "newest") next.set("sort", sort);

    next.set("page", String(page));

    return `/portal/showings?${next.toString()}`;
  }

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

  async function loadShowing(
    request: NonNullable<typeof requests>[number]
  ) {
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

    return { request, property };
  }

  const entries: Awaited<
    ReturnType<typeof loadShowing>
  >[] = [];

  const items = requests ?? [];
  const concurrency = 4;

  for (
    let offset = 0;
    offset < items.length;
    offset += concurrency
  ) {
    const batch = await Promise.all(
      items
        .slice(offset, offset + concurrency)
        .map(loadShowing)
    );

    entries.push(...batch);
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

      <section className="rounded-2xl border border-[#e5dfd7] bg-white p-5">
        <form
          method="get"
          action="/portal/showings"
          className="grid gap-4 sm:grid-cols-[1fr_1fr_auto]"
        >
          <label className="block">
            <span className="text-sm font-semibold text-sandstone-navy">
              Showing status
            </span>

            <select
              name="status"
              defaultValue={status}
              className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm"
            >
              <option value="all">All showings</option>
              <option value="pending">Pending approval</option>
              <option value="confirmed">Confirmed</option>
              <option value="completed">Completed</option>
              <option value="declined">Declined</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-sandstone-navy">
              Sort by
            </span>

            <select
              name="sort"
              defaultValue={sort}
              className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm"
            >
              <option value="newest">Recently requested</option>
              <option value="oldest">Oldest requests</option>
              <option value="appointment">
                Preferred appointment date
              </option>
            </select>
          </label>

          <button
            type="submit"
            className="self-end rounded-xl bg-sandstone-navy px-5 py-3 text-sm font-semibold text-white hover:opacity-90"
          >
            Apply
          </button>
        </form>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-500">
            {result
              ? `${result.total} matching showing ${result.total === 1 ? "request" : "requests"}`
              : "Showing count unavailable"}
          </p>

          {(status !== "all" || sort !== "newest") && (
            <Link
              href="/portal/showings"
              className="text-sm font-semibold text-sandstone-navy hover:underline"
            >
              Clear filters
            </Link>
          )}
        </div>
      </section>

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
        ) : entries.length === 0 && status !== "all" ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center">
            <CalendarDays
              size={30}
              className="mx-auto text-sandstone-bronze"
              aria-hidden="true"
            />

            <h3 className="mt-4 text-lg font-semibold text-sandstone-navy">
              No matching showing requests
            </h3>

            <p className="mt-2 text-sm text-gray-500">
              There are no showing requests with this status.
            </p>

            <Link
              href="/portal/showings"
              className="mt-5 inline-flex rounded-xl bg-sandstone-navy px-5 py-3 text-sm font-semibold text-white"
            >
              View all showings
            </Link>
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
                    <p className="mb-4 rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
                      Your preferred appointment is awaiting agent approval.
                      Please wait for confirmation before attending.
                      You can cancel this pending request below.
                    </p>
                  )}

                  {request.status === "confirmed" && (
                    <div className="mb-4 rounded-lg bg-green-50 p-3 text-xs leading-relaxed text-green-800">
                      {appointment.getTime() > Date.now()
                        ? "Your showing is confirmed."
                        : "The scheduled appointment time has passed."}
                      {" "}Contact your agent if you need to change
                      or cancel this appointment.
                    </div>
                  )}

                  {request.status === "declined" && (
                    <p className="mb-4 rounded-lg bg-red-50 p-3 text-xs leading-relaxed text-red-700">
                      This appointment request was declined.
                      Contact your agent to discuss another time.
                    </p>
                  )}

                  {request.status === "cancelled" && (
                    <p className="mb-4 rounded-lg bg-gray-50 p-3 text-xs leading-relaxed text-gray-600">
                      This request has been cancelled.
                      It remains in your showing history.
                    </p>
                  )}

                  {request.status === "completed" && (
                    <p className="mb-4 rounded-lg bg-blue-50 p-3 text-xs leading-relaxed text-blue-800">
                      This showing has been marked completed.
                      Message your agent to discuss the property
                      or your next steps.
                    </p>
                  )}

                  {!property && (
                    <p className="mb-4 text-xs leading-relaxed text-gray-500">
                      Current listing details are unavailable.
                      Your showing record has been preserved.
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

      {result && result.pageCount > 1 && (
        <nav
          aria-label="Showing request pages"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4"
        >
          {result.page > 1 ? (
            <Link
              href={pageHref(result.page - 1)}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-sandstone-navy"
            >
              Previous
            </Link>
          ) : (
            <span className="px-4 py-2 text-sm text-gray-400">
              Previous
            </span>
          )}

          <p className="text-sm text-gray-600">
            Page {result.page} of {result.pageCount}
          </p>

          {result.page < result.pageCount ? (
            <Link
              href={pageHref(result.page + 1)}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-sandstone-navy"
            >
              Next
            </Link>
          ) : (
            <span className="px-4 py-2 text-sm text-gray-400">
              Next
            </span>
          )}
        </nav>
      )}

      <section className="rounded-2xl border border-[#e5dfd7] bg-[#f8f6f3] p-6">
        <h2 className="text-lg font-semibold text-sandstone-navy">
          Need help planning your next showing?
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-gray-600">
          Review your favorite properties or connect with your
          Sandstone agent to discuss availability and appointments.
        </p>

        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/portal/messages"
            className="rounded-xl bg-sandstone-navy px-4 py-3 text-sm font-semibold text-white"
          >
            Message my team
          </Link>

          <Link
            href="/portal/saved-properties"
            className="rounded-xl border border-[#d0ae8c] bg-white px-4 py-3 text-sm font-semibold text-sandstone-navy"
          >
            Saved properties
          </Link>

          <Link
            href="/portal/agent"
            className="rounded-xl border border-[#d0ae8c] bg-white px-4 py-3 text-sm font-semibold text-sandstone-navy"
          >
            My agent
          </Link>
        </div>
      </section>
    </div>
  );
}