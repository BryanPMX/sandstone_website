import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  House,
  KeyRound,
  Handshake,
  ClipboardList,
  FileCheck,
  Route,
  AlertCircle,
  MessageSquare,
} from "lucide-react";

import { getPortalProfile } from "@/lib/supabase/profile";
import { getClientJourney } from "@/lib/supabase/journey";
import { AssignedAgentCard } from "@/components/portal/AssignedAgentCard";

export const dynamic = "force-dynamic";

const buyingSteps = [
  {
    title: "Consultation",
    description:
      "Discuss your goals, budget, preferred neighborhoods, and timeline with your real estate team.",
    icon: Handshake,
  },
  {
    title: "Home Search",
    description:
      "Explore available properties, save your favorites, and request private showings.",
    icon: House,
  },
  {
    title: "Make an Offer",
    description:
      "Work with your agent to prepare and submit an offer on your preferred property.",
    icon: ClipboardList,
  },
  {
    title: "Under Contract",
    description:
      "Coordinate inspections, financing, required documents, and closing preparations.",
    icon: FileCheck,
  },
  {
    title: "Closing",
    description:
      "Finalize your purchase and receive the keys to your new home.",
    icon: KeyRound,
  },
];

const sellingSteps = [
  {
    title: "Consultation",
    description:
      "Discuss your selling goals, property details, and preferred timeline.",
    icon: Handshake,
  },
  {
    title: "Prepare Home",
    description:
      "Review market conditions, establish a pricing strategy, and prepare your property.",
    icon: House,
  },
  {
    title: "List Property",
    description:
      "Market your home, coordinate showings, and review offers with your agent.",
    icon: ClipboardList,
  },
  {
    title: "Under Contract",
    description:
      "Manage inspections, negotiations, documents, and closing preparations.",
    icon: FileCheck,
  },
  {
    title: "Closing",
    description:
      "Complete the final paperwork and finalize the sale of your property.",
    icon: KeyRound,
  },
];

export default async function MyJourneyPage() {
  const profile = await getPortalProfile();

  const result = await getClientJourney()
    .then((journey) => ({ journey, failed: false }))
    .catch(() => ({ journey: null, failed: true }));

  const { journey, failed } = result;

  const journeyType =
    journey?.journey_type ??
    (profile.interest === "buying" ||
    profile.interest === "selling"
      ? profile.interest
      : null);

  const steps =
    journeyType === "selling" ? sellingSteps : buyingSteps;

  const storedCompleted = journey?.completed_milestones ?? 0;

  const completed = Number.isFinite(storedCompleted)
    ? Math.max(
        0,
        Math.min(steps.length, Math.trunc(storedCompleted))
      )
    : 0;

  const progress = Math.round(
    (completed / steps.length) * 100
  );

  const currentStep = steps[completed];
  const isFinished = completed === steps.length;

  const updatedDate = journey?.updated_at
    ? new Date(journey.updated_at)
    : null;

  const lastUpdated =
    updatedDate && Number.isFinite(updatedDate.getTime())
      ? new Intl.DateTimeFormat("en-US", {
          dateStyle: "medium",
          timeZone: "America/Denver",
        }).format(updatedDate)
      : null;

  const nextActions = isFinished
    ? [
        {
          title: "Review your documents",
          href: "/portal/documents",
        },
        {
          title: "Stay connected with your agent",
          href: "/portal/messages",
        },
      ]
    : journeyType === "selling"
      ? completed < 2
        ? [
            {
              title: "Discuss your selling plan",
              href: "/portal/messages",
            },
            {
              title: "Review shared documents",
              href: "/portal/documents",
            },
          ]
        : [
            {
              title: "Review transaction documents",
              href: "/portal/documents",
            },
            {
              title: "Ask your agent about next steps",
              href: "/portal/messages",
            },
          ]
      : completed < 2
        ? [
            {
              title: "Explore available properties",
              href: "/listings",
            },
            {
              title: "Review saved properties",
              href: "/portal/saved-properties",
            },
            {
              title: "Review showing requests",
              href: "/portal/showings",
            },
          ]
        : [
            {
              title: "Review shared documents",
              href: "/portal/documents",
            },
            {
              title: "Discuss next steps with your agent",
              href: "/portal/messages",
            },
          ];

  return (
    <div className="space-y-7">
      <Link
        href="/portal"
        className="inline-flex items-center gap-2 text-sm font-medium text-sandstone-navy hover:underline"
      >
        <ArrowLeft size={16} />
        Back to overview
      </Link>

      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-sandstone-bronze">
          Your Sandstone Experience
        </p>

        <h1 className="mt-2 font-heading text-3xl font-bold text-sandstone-navy sm:text-4xl">
          My Journey
        </h1>

        <p className="mt-2 text-sm text-gray-500">
          Follow your real estate journey from consultation to closing.
        </p>
      </div>

      {failed ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <AlertCircle size={24} className="text-amber-700" />
          <p className="mt-3 text-sm text-amber-800">
            Your journey is temporarily unavailable.
            Please refresh and try again.
          </p>
        </section>
      ) : !journeyType ? (
        <section className="rounded-2xl border border-gray-200 bg-white p-10 text-center shadow-sm">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl bg-sandstone-off-white">
            <Route size={36} className="text-sandstone-bronze" />
          </div>

          <h2 className="mt-6 text-xl font-bold text-sandstone-navy">
            Your journey starts here
          </h2>

          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-gray-500">
            Your personalized journey will become available once
            Sandstone establishes your buying or selling plan.
          </p>

          <Link
            href="/#contact"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-sandstone-navy px-5 py-3 text-sm font-semibold text-white"
          >
            Contact Sandstone
            <ArrowRight size={16} />
          </Link>
        </section>
      ) : (
        <>
          <section className="rounded-2xl bg-sandstone-navy p-6 text-white sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#d0ae8c]">
                  {journey ? "Your personalized journey" : "Journey preview"}
                </p>

                <h2 className="mt-3 text-2xl font-bold">
                  {journeyType === "selling"
                    ? "Selling Your Home"
                    : "Buying Your Home"}
                </h2>

                <p className="mt-2 text-sm text-white/70">
                  Every milestone brings you closer to your next chapter.
                </p>
              </div>

              <span className="rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold">
                {!journey
                  ? "Awaiting assignment"
                  : isFinished
                    ? "Completed"
                    : completed === 0
                      ? "Not started"
                      : "In progress"}
              </span>
            </div>

            <div className="mt-8 flex items-end justify-between">
              <p className="text-sm text-white/70">
                Overall progress
              </p>
              <p className="text-4xl font-bold">{progress}%</p>
            </div>

            <div
              role="progressbar"
              aria-label="Journey progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              className="mt-4 h-3 overflow-hidden rounded-full bg-white/15"
            >
              <div
                className="h-full rounded-full bg-[#d0ae8c]"
                style={{ width: `${progress}%` }}
              />
            </div>

            <p className="mt-3 text-xs text-white/70">
              {completed} of {steps.length} milestones completed
            </p>

            {lastUpdated && (
              <p className="mt-2 text-xs text-white/60">
                Last updated {lastUpdated}
              </p>
            )}

            {!journey && (
              <p className="mt-4 rounded-xl border border-white/20 bg-white/10 p-4 text-sm leading-relaxed text-white/80">
                This is a preview based on your account preferences.
                Your official progress will appear when Sandstone
                establishes your personalized journey.
              </p>
            )}
          </section>

          <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
            <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-bold text-sandstone-navy">
                Your Milestones
              </h2>

              <div className="mt-6 space-y-4">
                {steps.map((step, index) => {
                  const Icon = step.icon;
                  const isComplete = index < completed;
                  const isCurrent =
                    Boolean(journey) && index === completed;

                  return (
                    <article
                      key={step.title}
                      className={`flex items-start gap-4 rounded-xl border p-4 ${
                        isCurrent
                          ? "border-[#b79678] bg-sandstone-off-white"
                          : "border-gray-100"
                      }`}
                    >
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
                          isComplete
                            ? "bg-green-50 text-green-700"
                            : isCurrent
                              ? "bg-sandstone-navy text-white"
                              : "bg-gray-100 text-gray-400"
                        }`}
                      >
                        {isComplete ? (
                          <Check size={23} />
                        ) : (
                          <Icon size={23} />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-semibold text-sandstone-navy">
                            {index + 1}. {step.title}
                          </h3>

                          <span
                            className={`rounded-full px-3 py-1 text-xs font-medium ${
                              isComplete
                                ? "bg-green-50 text-green-700"
                                : isCurrent
                                  ? "bg-[#f3ebe2] text-sandstone-navy"
                                  : "bg-gray-100 text-gray-500"
                            }`}
                          >
                            {isComplete
                              ? "Completed"
                              : isCurrent
                                ? "Current stage"
                                : "Upcoming"}
                          </span>
                        </div>

                        <p className="mt-2 text-sm leading-relaxed text-gray-500">
                          {step.description}
                        </p>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>

            <div className="space-y-6">
              <AssignedAgentCard />

              <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-widest text-sandstone-bronze">
                  What&apos;s next
                </p>

                <h2 className="mt-3 text-xl font-bold text-sandstone-navy">
                  {isFinished
                    ? "Congratulations!"
                    : currentStep?.title ?? "Next steps"}
                </h2>

                <p className="mt-3 text-sm leading-relaxed text-gray-500">
                  {isFinished
                    ? "You have completed your real estate journey with Sandstone."
                    : currentStep?.description ?? "Contact your agent for guidance."}
                </p>

                <div className="mt-5 space-y-3">
                  {nextActions.map((action) => (
                    <Link
                      key={action.href}
                      href={action.href}
                      className="flex items-center justify-between gap-3 rounded-xl bg-sandstone-off-white p-4 text-sm font-semibold text-sandstone-navy transition hover:bg-[#f3ebe2]"
                    >
                      {action.title}

                      <ArrowRight
                        size={16}
                        className="shrink-0"
                        aria-hidden="true"
                      />
                    </Link>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                <MessageSquare
                  size={25}
                  className="text-sandstone-bronze"
                />

                <h2 className="mt-4 text-lg font-bold text-sandstone-navy">
                  We&apos;re here for you
                </h2>

                <p className="mt-2 text-sm leading-relaxed text-gray-500">
                  Your Sandstone team will guide you through each
                  milestone and keep your official progress updated.
                </p>

                <Link
                  href="/portal/messages"
                  className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-sandstone-navy px-4 py-3 text-sm font-semibold text-white"
                >
                  Message my team
                  <ArrowRight size={16} />
                </Link>
              </section>
            </div>
          </div>

          <p className="text-center text-xs text-gray-500">
            {journey
              ? "Official milestone progress is managed by Sandstone."
              : "This is a preview. Official progress begins when your journey is assigned."}
          </p>
        </>
      )}
    </div>
  );
}