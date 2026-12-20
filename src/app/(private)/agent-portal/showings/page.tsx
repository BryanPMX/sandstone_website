import Link from "next/link";
import { getShowingReferenceTime } from "@/lib/supabase/showings";
import {
  CalendarDays,
  Clock,
  CheckCircle2,
  LockKeyhole,
  MapPin,
} from "lucide-react";

import { requireAgentSession } from "@/lib/supabase/agent-session";

import {
  createShowing,
  updateShowing,
  addShowingNote,
  deleteShowingNote,
} from "./actions";

import AppointmentForm from "./AppointmentForm";

export const dynamic = "force-dynamic";

const filters = [
  "all",
  "pending",
  "confirmed",
  "completed",
  "declined",
  "cancelled",
];

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Denver",
});

function formatDate(value: string | null) {
  return value
    ? dateFormatter.format(new Date(value))
    : "Not scheduled";
}

export default async function AgentShowingsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { supabase, agent } = await requireAgentSession();
  const params = await searchParams;
  const referenceTime = await getShowingReferenceTime();

  const selected =
    typeof params.status === "string" &&
    filters.includes(params.status)
      ? params.status
      : "all";

  const assignments = await supabase
    .from("client_agent_assignments")
    .select("user_id")
    .eq("agent_slug", agent.slug);

  if (assignments.error) {
    throw new Error("Unable to load assigned clients.");
  }

  const ids = (assignments.data ?? []).map(
    (item) => item.user_id
  );

  const [showingResult, profileResult] = ids.length
    ? await Promise.all([
        supabase
          .from("showing_requests")
          .select(
            "id, user_id, listing_id, requested_at, confirmed_at, status, client_notes"
          )
          .in("user_id", ids)
          .order("requested_at", { ascending: true })
          .limit(200),

        supabase
          .from("profiles")
          .select("id, first_name, last_name")
          .in("id", ids),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];

  if (showingResult.error || profileResult.error) {
    throw new Error("Unable to load showing information.");
  }

  const showings = showingResult.data ?? [];
  const profiles = profileResult.data ?? [];

  const visible = showings.filter(
    (showing) =>
      selected === "all" || showing.status === selected
  );

  const showingIds = visible.map((showing) => showing.id);

  const notesResult = showingIds.length
    ? await supabase
        .from("agent_showing_notes")
        .select("id, showing_id, body, created_at")
        .in("showing_id", showingIds)
        .order("created_at", { ascending: false })
    : { data: [], error: null };

  if (notesResult.error) {
    throw new Error("Unable to load private showing notes.");
  }

  const notes = notesResult.data ?? [];

  const metrics = [
    {
      label: "Pending requests",
      value: showings.filter((s) => s.status === "pending").length,
      icon: Clock,
    },
    {
      label: "Confirmed showings",
      value: showings.filter((s) => s.status === "confirmed").length,
      icon: CalendarDays,
    },
    {
      label: "Completed showings",
      value: showings.filter((s) => s.status === "completed").length,
      icon: CheckCircle2,
    },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-[#253471] p-7 text-white">
        <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
          Sandstone Agent Portal
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          Showing Management
        </h1>

        <p className="mt-3 text-sm text-white/80">
          Manage appointments for your assigned clients.
        </p>
      </section>

            <section className="rounded-xl border bg-white p-4 sm:p-6">
        <h2 className="text-lg font-bold text-[#253471]">
          Schedule a Showing
        </h2>

        <p className="mb-5 mt-2 text-sm text-gray-500">
          Schedule a property appointment for an assigned client.
        </p>

        {profiles.length > 0 ? (
          <AppointmentForm
            action={createShowing}
            label="Schedule Showing"
          >
            <label className="block text-sm font-medium">
              Assigned client
              <select
                name="client_id"
                required
                defaultValue=""
                className="mt-2 w-full rounded-lg border p-3"
              >
                <option value="" disabled>Select a client</option>

                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.first_name} {profile.last_name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-medium">
              Sandstone property link
              <input
                name="listing"
                required
                maxLength={1000}
                placeholder="https://www.sandstone.homes/listings/..."
                className="mt-2 w-full rounded-lg border p-3"
              />
            </label>

            <Link
              href="/listings"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-sm font-semibold text-[#253471] underline"
            >
              Browse properties
            </Link>
          </AppointmentForm>
        ) : (
          <p className="text-sm text-gray-500">
            Assign a client before scheduling showings.
          </p>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        {metrics.map((metric) => (
          <section
            key={metric.label}
            className="rounded-xl border bg-white p-5"
          >
            <metric.icon className="mb-4 h-6 w-6 text-[#b79678]" />
            <p className="text-sm text-gray-500">{metric.label}</p>
            <p className="mt-2 text-3xl font-bold text-[#253471]">
              {metric.value}
            </p>
          </section>
        ))}
      </div>

      <nav className="flex flex-wrap gap-2">
        {filters.map((filter) => (
          <Link
            key={filter}
            href={`/agent-portal/showings?status=${filter}`}
            className={`rounded-lg px-4 py-2 text-sm capitalize ${
              selected === filter
                ? "bg-[#253471] text-white"
                : "border bg-white text-gray-600"
            }`}
          >
            {filter}
          </Link>
        ))}
      </nav>

      <p className="text-xs text-gray-500">
        Showing up to 200 appointments. Displayed times are Mountain Time.
      </p>

      {!visible.length && (
        <section className="rounded-xl border bg-white p-10 text-center">
          <CalendarDays className="mx-auto mb-4 h-10 w-10 text-gray-400" />
          <h2 className="font-semibold text-[#253471]">
            No showing requests
          </h2>
          <p className="mt-2 text-sm text-gray-500">
            Matching appointments will appear here.
          </p>
        </section>
      )}

      {visible.map((showing) => {
        const client = profiles.find(
          (profile) => profile.id === showing.user_id
        );

        const clientName = client
          ? `${client.first_name} ${client.last_name}`
          : "Assigned client";

        const privateNotes = notes.filter(
          (note) => note.showing_id === showing.id
        );

        return (
          <section
            key={showing.id}
            className="space-y-5 rounded-xl border bg-white p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link
                href={`/agent-portal/clients/${showing.user_id}`}
                className="text-lg font-bold text-[#253471] hover:underline"
              >
                {clientName}
              </Link>

              <span className="rounded-full bg-gray-100 px-3 py-2 text-xs capitalize">
                {showing.status}
              </span>
            </div>

            <div className="flex items-center gap-2 text-sm text-gray-600">
              <MapPin className="h-4 w-4" />
              Property reference: {showing.listing_id}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-gray-50 p-4">
                <p className="text-xs text-gray-500">
                  Requested appointment
                </p>
                <p className="mt-1 text-sm font-medium">
                  {formatDate(showing.requested_at)}
                </p>
              </div>

              <div className="rounded-lg bg-gray-50 p-4">
                <p className="text-xs text-gray-500">
                  Confirmed appointment
                </p>
                <p className="mt-1 text-sm font-medium">
                  {formatDate(showing.confirmed_at)}
                </p>
              </div>
            </div>

            {showing.client_notes && (
              <div className="rounded-lg border p-4">
                <p className="text-xs font-semibold text-gray-500">
                  Client notes
                </p>
                <p className="mt-2 whitespace-pre-wrap text-sm">
                  {showing.client_notes}
                </p>
              </div>
            )}

            {showing.status === "pending" && (
              <div className="space-y-4 rounded-lg border p-4">
                <AppointmentForm
                  action={updateShowing.bind(
                    null,
                    showing.user_id,
                    showing.id,
                    "confirm"
                  )}
                  label="Confirm Showing"
                />

                <form action={updateShowing.bind(
                  null,
                  showing.user_id,
                  showing.id,
                  "decline"
                )}>
                  <button className="rounded-lg border border-red-200 px-4 py-2 text-sm text-red-700">
                    Decline Request
                  </button>
                </form>
              </div>
            )}

            {showing.status === "confirmed" && (
              <div className="space-y-4 rounded-lg border p-4">
                <AppointmentForm
                  action={updateShowing.bind(
                    null,
                    showing.user_id,
                    showing.id,
                    "reschedule"
                  )}
                  label="Reschedule Showing"
                />

                <div className="flex flex-wrap gap-3">
                  {showing.confirmed_at &&
                    new Date(showing.confirmed_at).getTime() <= referenceTime && (
                    <form action={updateShowing.bind(
                      null,
                      showing.user_id,
                      showing.id,
                      "complete"
                    )}>
                      <button className="rounded-lg bg-[#253471] px-4 py-2 text-sm text-white">
                        Mark Completed
                      </button>
                    </form>
                  )}

                  <form action={updateShowing.bind(
                    null,
                    showing.user_id,
                    showing.id,
                    "cancel"
                  )}>
                    <button className="rounded-lg border border-red-200 px-4 py-2 text-sm text-red-700">
                      Cancel Appointment
                    </button>
                  </form>
                </div>
              </div>
            )}

            <details className="rounded-lg border p-4">
              <summary className="cursor-pointer font-semibold text-[#253471]">
                <LockKeyhole className="mr-2 inline h-4 w-4" />
                Private Showing Notes ({privateNotes.length})
              </summary>

              <div className="mt-4 space-y-4">
                <p className="text-xs text-gray-500">
                  Visible only to you and the authorized owner.
                </p>

                {privateNotes.map((note) => (
                  <div
                    key={note.id}
                    className="rounded-lg bg-gray-50 p-4"
                  >
                    <p className="whitespace-pre-wrap text-sm">
                      {note.body}
                    </p>

                    <p className="mt-2 text-xs text-gray-500">
                      {formatDate(note.created_at)}
                    </p>

                    <form
                      action={deleteShowingNote.bind(
                        null,
                        showing.user_id,
                        showing.id,
                        note.id
                      )}
                      className="mt-3 space-y-2"
                    >
                      <label className="flex items-center gap-2 text-xs">
                        <input type="checkbox" name="confirm" required />
                        Confirm permanent note deletion
                      </label>

                      <button className="text-xs text-red-700">
                        Delete Note
                      </button>
                    </form>
                  </div>
                ))}

                <form
                  action={addShowingNote.bind(
                    null,
                    showing.user_id,
                    showing.id
                  )}
                  className="space-y-3"
                >
                  <textarea
                    name="body"
                    required
                    maxLength={10000}
                    rows={4}
                    placeholder="Add observations, feedback or follow-up details..."
                    className="w-full rounded-lg border p-3 text-sm"
                  />

                  <button className="rounded-lg bg-[#253471] px-4 py-3 text-sm font-semibold text-white">
                    Save Private Note
                  </button>
                </form>
              </div>
            </details>
          </section>
        );
      })}
    </div>
  );
}