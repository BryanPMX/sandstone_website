import Link from "next/link";
import {
  Route,
  House,
  KeyRound,
  CheckCircle2,
  Circle,
  Clock,
} from "lucide-react";

import { requireAgentSession } from "@/lib/supabase/agent-session";
import {
  startJourney,
  updateJourneyProgress,
} from "./actions";

export const dynamic = "force-dynamic";

const milestones = {
  buying: [
    "Consultation",
    "Home Search",
    "Make an Offer",
    "Under Contract",
    "Closing",
  ],
  selling: [
    "Consultation",
    "Prepare Home",
    "List Property",
    "Under Contract",
    "Closing",
  ],
};

const filters = [
  "all",
  "buying",
  "selling",
  "completed",
  "not-started",
];

export default async function AgentJourneysPage({
  searchParams,
}: {
  searchParams: Promise<{
    filter?: string;
    client?: string;
  }>;
}) {
  const { supabase, agent } = await requireAgentSession();
  const params = await searchParams;

  const selected =
    typeof params.filter === "string" &&
    filters.includes(params.filter)
      ? params.filter
      : "all";

  const selectedClient =
    typeof params.client === "string"
      ? params.client
      : "";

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

  const [profileResult, journeyResult] = ids.length
    ? await Promise.all([
        supabase
          .from("profiles")
          .select("id, first_name, last_name, interest")
          .in("id", ids)
          .order("first_name"),

        supabase
          .from("client_journeys")
          .select(
            "user_id, journey_type, completed_milestones, updated_at"
          )
          .in("user_id", ids),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];

  if (profileResult.error || journeyResult.error) {
    throw new Error("Unable to load client journeys.");
  }

  const clients = profileResult.data ?? [];
  const journeys = journeyResult.data ?? [];

  const records = clients.map((client) => ({
    client,
    journey: journeys.find(
      (journey) => journey.user_id === client.id
    ),
  }));

  const visible = records.filter(({ client, journey }) => {
    if (selectedClient && client.id !== selectedClient) {
      return false;
    }

    if (selected === "all") return true;
    if (selected === "not-started") return !journey;

    if (selected === "completed") {
      return journey?.completed_milestones === 5;
    }

    return journey?.journey_type === selected;
  });

  const metrics = [
    {
      label: "Active buyers",
      value: journeys.filter(
        (j) => j.journey_type === "buying" &&
          j.completed_milestones < 5
      ).length,
      icon: House,
    },
    {
      label: "Active sellers",
      value: journeys.filter(
        (j) => j.journey_type === "selling" &&
          j.completed_milestones < 5
      ).length,
      icon: KeyRound,
    },
    {
      label: "Completed journeys",
      value: journeys.filter(
        (j) => j.completed_milestones === 5
      ).length,
      icon: CheckCircle2,
    },
    {
      label: "Awaiting journey",
      value: records.filter((r) => !r.journey).length,
      icon: Clock,
    },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-[#253471] p-7 text-white">
        <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
          Sandstone Agent Portal
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          Client Journeys
        </h1>

        <p className="mt-3 text-sm text-white/80">
          Guide your clients from consultation to closing.
        </p>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <section
            key={metric.label}
            className="rounded-xl border bg-white p-5"
          >
            <metric.icon className="mb-4 h-6 w-6 text-[#b79678]" />
            <p className="text-sm text-gray-500">
              {metric.label}
            </p>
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
            href={`/agent-portal/journeys?filter=${filter}`}
            className={`rounded-lg px-4 py-2 text-sm capitalize ${
              selected === filter
                ? "bg-[#253471] text-white"
                : "border bg-white text-gray-600"
            }`}
          >
            {filter.replaceAll("-", " ")}
          </Link>
        ))}
      </nav>

      {selectedClient && (
        <Link
          href="/agent-portal/journeys"
          className="text-sm font-medium text-[#253471] underline"
        >
          View all assigned client journeys
        </Link>
      )}

      {!visible.length && (
        <section className="rounded-xl border bg-white p-10 text-center">
          <Route className="mx-auto mb-4 h-10 w-10 text-gray-400" />

          <h2 className="font-semibold text-[#253471]">
            No matching client journeys
          </h2>

          <p className="mt-2 text-sm text-gray-500">
            Assigned clients and their progress will appear here.
          </p>
        </section>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        {visible.map(({ client, journey }) => {
          const completed = journey?.completed_milestones ?? 0;

          const type =
            journey?.journey_type === "selling"
              ? "selling"
              : "buying";

          const steps = milestones[type];

          return (
            <section
              key={client.id}
              className="space-y-5 rounded-xl border bg-white p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link
                    href={`/agent-portal/clients/${client.id}`}
                    className="text-lg font-bold text-[#253471] hover:underline"
                  >
                    {client.first_name} {client.last_name}
                  </Link>

                  <p className="mt-1 text-xs capitalize text-gray-500">
                    Interest: {client.interest}
                  </p>
                </div>

                <span className="rounded-full bg-gray-100 px-3 py-2 text-xs capitalize">
                  {!journey
                    ? "Awaiting journey"
                    : completed === 5
                      ? "Completed"
                      : `${type} journey`}
                </span>
              </div>

              {!journey ? (
                <form
                  action={startJourney.bind(null, client.id)}
                  className="space-y-4 rounded-lg border p-4"
                >
                  <label className="block text-sm font-medium">
                    Journey type

                    <select
                      name="journeyType"
                      defaultValue={
                        client.interest === "selling"
                          ? "selling"
                          : "buying"
                      }
                      className="mt-2 w-full rounded-lg border px-3 py-3"
                    >
                      <option value="buying">
                        Buying a Home
                      </option>
                      <option value="selling">
                        Selling a Home
                      </option>
                    </select>
                  </label>

                  <p className="text-xs text-gray-500">
                    Starting a journey will notify the client.
                  </p>

                  <button className="w-full rounded-lg bg-[#253471] px-4 py-3 text-sm font-semibold text-white">
                    Start Client Journey
                  </button>
                </form>
              ) : (
                <>
                  <div className="rounded-xl bg-[#f8f6f3] p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium text-gray-600">
                        Overall progress
                      </p>

                      <p className="text-2xl font-bold text-[#253471]">
                        {completed * 20}%
                      </p>
                    </div>

                    <div
                      role="progressbar"
                      aria-label="Journey progress"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={completed * 20}
                      className="mt-3 h-2 overflow-hidden rounded-full bg-gray-200"
                    >
                      <div
                        className="h-full rounded-full bg-[#b79678]"
                        style={{ width: `${completed * 20}%` }}
                      />
                    </div>

                    <p className="mt-2 text-xs text-gray-500">
                      {completed} of 5 milestones completed
                    </p>
                  </div>

                  <div className="space-y-2">
                    {steps.map((step, index) => (
                      <div
                        key={step}
                        className={`flex items-center gap-3 rounded-lg border p-3 ${
                          index === completed
                            ? "border-[#b79678] bg-[#f8f6f3]"
                            : "border-gray-100"
                        }`}
                      >
                        {index < completed ? (
                          <CheckCircle2 className="h-5 w-5 text-green-700" />
                        ) : (
                          <Circle className="h-5 w-5 text-gray-400" />
                        )}

                        <div className="flex-1 text-sm font-medium">
                          {index + 1}. {step}
                        </div>

                        <span className="text-xs text-gray-500">
                          {index < completed
                            ? "Completed"
                            : index === completed
                              ? "Current"
                              : "Upcoming"}
                        </span>
                      </div>
                    ))}
                  </div>

                  {completed < 5 && (
                    <form action={updateJourneyProgress.bind(
                      null,
                      client.id,
                      completed,
                      "advance"
                    )}>
                      <button className="w-full rounded-lg bg-[#253471] px-4 py-3 text-sm font-semibold text-white">
                        {completed === 4
                          ? "Complete Client Journey"
                          : `Complete ${steps[completed]}`}
                      </button>
                    </form>
                  )}

                  {completed === 5 && (
                    <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-800">
                      All five milestones are complete.
                    </div>
                  )}

                  {completed > 0 && (
                    <details className="rounded-lg border p-3">
                      <summary className="cursor-pointer text-sm text-gray-600">
                        Correct previous milestone
                      </summary>

                      <form
                        action={updateJourneyProgress.bind(
                          null,
                          client.id,
                          completed,
                          "reopen"
                        )}
                        className="mt-3 space-y-3"
                      >
                        <label className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            name="confirm"
                            required
                          />
                          Confirm reopening the previous milestone
                        </label>

                        <button className="rounded-lg border px-4 py-2 text-sm">
                          Reopen {steps[completed - 1]}
                        </button>
                      </form>
                    </details>
                  )}

                  <p className="text-xs text-gray-500">
                    Progress changes are reflected in the Client Portal.
                  </p>
                </>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}