import ProfileCompletion from "@/components/portal/ProfileCompletion";
import Image from "next/image";
import Link from "next/link";
import { AssignedAgentCard } from "@/components/portal/AssignedAgentCard";
import { getPortalProfile } from "@/lib/supabase/profile";
import { getClientJourney } from "@/lib/supabase/journey";
import { getDocumentCount } from "@/lib/supabase/documents";
import { getUnreadMessageCount } from "@/lib/supabase/communication";
import RecentActivity from "./RecentActivity";
import { getSavedPropertyCount } from "@/lib/supabase/saved-properties";
import { getUpcomingShowingCount, getPendingShowingCount } from "@/lib/supabase/showings";
import {
  ArrowRight,
  ArrowUpRight,
  Heart,
  CalendarDays,
  MessageSquare,
  FolderClosed,
  AlertCircle,
  MapPin,
} from "lucide-react";

const stats = [
  { label: "Saved Properties", icon: Heart },
  { label: "Upcoming Showings", icon: CalendarDays },
  { label: "Messages", icon: MessageSquare },
  { label: "Documents", icon: FolderClosed },
];

const buyingSteps = [
  "Consultation",
  "Home Search",
  "Make an Offer",
  "Under Contract",
  "Closing",
];

const sellingSteps = [
  "Consultation",
  "Prepare Home",
  "List Property",
  "Under Contract",
  "Closing",
];

const discovery = [
  {
    title: "Find your next home",
    description: "Discover properties that fit your lifestyle.",
    image: "/house1.webp",
    href: "/listings",
    label: "Browse properties",
  },
  {
    title: "Explore our communities",
    description: "Find a neighborhood that feels like home.",
    image: "/house2.webp",
    href: "/areas",
    label: "Explore areas",
  },
];

export default async function PortalPage() {
  const profile = await getPortalProfile();
  const [
    savedPropertyCount,
    upcomingShowingCount,
    pendingShowingCount,
    documentCount, unreadMessageCount] = await Promise.all([
    getSavedPropertyCount().catch(() => null),
    getUpcomingShowingCount().catch(() => null),
    getPendingShowingCount().catch(() => null),
    getDocumentCount().catch(() => null), getUnreadMessageCount().catch(() => null),
  ]);
  const journeyResult = await getClientJourney()
    .then((journey) => ({ journey, failed: false }))
    .catch(() => ({ journey: null, failed: true }));

  const { journey, failed: journeyFailed } = journeyResult;

  const journeyType =
    journey?.journey_type ??
    (profile.interest === "buying" ||
    profile.interest === "selling"
      ? profile.interest
      : null);

  const selling = journeyType === "selling";
  const steps = selling ? sellingSteps : buyingSteps;
  const completedMilestones = journey?.completed_milestones ?? 0;
  const journeyProgress = completedMilestones * 20;

  return (
    <div className="space-y-5 sm:space-y-8">
      {!profile.profileAvailable && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
        >
          <AlertCircle className="h-5 w-5 shrink-0" />
          Your profile is temporarily unavailable.
        </div>
      )}

      <section className="relative isolate overflow-hidden rounded-2xl bg-sandstone-navy text-white">
        <Image
          src="/hero-home.webp"
          alt=""
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 80vw"
          className="object-cover"
        />

        <div className="absolute inset-0 bg-gradient-to-r from-[#1d2858] via-[#253471]/90 to-[#253471]/30" />

        <div className="relative max-w-2xl px-5 py-7 sm:px-10 sm:py-16">
          <p className="mb-4 text-xs font-semibold uppercase tracking-[0.25em] text-[#d0ae8c]">
            Luxury. Lifestyle. Legacy.
          </p>

          <h2 className="text-2xl font-bold tracking-tight sm:text-5xl">
            {profile.firstName
              ? `Welcome back, ${profile.firstName}.`
              : "Welcome back."}
          </h2>

          <p className="mt-5 max-w-md text-sm leading-relaxed text-white/85 sm:text-base">
            Your real estate journey, all in one place.
            Discover your next chapter with Sandstone.
          </p>

          <Link
            href="/listings"
            className="mt-5 inline-flex items-center sm:mt-7 gap-3 rounded-lg bg-[#d0ae8c] px-6 py-3.5 text-sm font-semibold text-[#1d2858] transition hover:bg-[#e0c3a7]"
          >
            Explore Properties
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:gap-3 xl:grid-cols-4">
        {stats.map(({ label, icon: Icon }) => (
          <div
            key={label}
            className="min-w-0 rounded-xl border border-gray-200 bg-white p-3 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <Icon className="h-5 w-5 text-sandstone-bronze" />
              <span className="text-xs text-gray-500">
                {label === "Saved Properties" ||
                label === "Upcoming Showings" ||
                label === "Documents" || label === "Messages" ? (
                  <Link
                    href={
                      label === "Saved Properties"
                        ? "/portal/saved-properties"
                        : label === "Upcoming Showings"
                          ? "/portal/showings"
                          : label === "Documents" ? "/portal/documents" : "/portal/messages"
                    }
                    className="font-medium text-sandstone-navy hover:underline"
                  >
                    View all
                  </Link>
                ) : (
                  "Coming soon"
                )}
              </span>
            </div>

            <p className="mt-4 text-3xl font-bold text-sandstone-navy">
              {label === "Saved Properties"
                ? savedPropertyCount ?? "Unavailable"
                : label === "Upcoming Showings"
                  ? upcomingShowingCount ?? "Unavailable"
                  : label === "Documents"
                    ? documentCount ?? "Unavailable" : unreadMessageCount ?? "Unavailable"}
            </p>

            <p className="mt-2 text-sm font-medium text-gray-600">
              {label}
            </p>
          </div>
        ))}
      </section>

      <ProfileCompletion profile={profile} />

      <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
        <div className="mb-5">
          <p className="text-xs font-semibold uppercase tracking-widest text-sandstone-bronze">
            Your workspace
          </p>

          <h2 className="mt-2 text-xl font-semibold text-sandstone-navy">
            Quick Actions
          </h2>

          <p className="mt-2 text-sm text-gray-500">
            Everything you need to manage your real estate experience.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[
            {
              title: "Browse properties",
              description: "Find your next home.",
              href: "/listings",
              icon: Heart,
            },
            {
              title: "My showings",
              description: "Manage your property tours.",
              href: "/portal/showings",
              icon: CalendarDays,
            },
            {
              title: "Messages",
              description: "Connect with your Sandstone team.",
              href: "/portal/messages",
              icon: MessageSquare,
            },
            {
              title: "My documents",
              description: "Access your shared documents.",
              href: "/portal/documents",
              icon: FolderClosed,
            },
            {
              title: "Notifications",
              description: "Stay informed about your account.",
              href: "/portal/notifications",
              icon: AlertCircle,
            },
            {
              title: "Account settings",
              description: "Manage your profile and preferences.",
              href: "/portal/settings",
              icon: ArrowRight,
            },
          ].map(({ title, description, href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="group flex items-center gap-4 rounded-xl border border-gray-100 bg-[#f8f6f3] p-4 transition hover:border-[#b79678] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#253471]"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-sandstone-navy">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-sandstone-navy">
                  {title}
                </p>

                <p className="mt-1 text-xs leading-relaxed text-gray-500">
                  {description}
                </p>
              </div>

              <ArrowRight
                className="h-4 w-4 shrink-0 text-sandstone-bronze"
                aria-hidden="true"
              />
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-3">
        <section className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-sandstone-bronze">
                Your roadmap
              </p>

              <h2 className="mt-2 text-xl text-sandstone-navy">
                {journeyFailed
                  ? "Your Real Estate Journey"
                  : journeyType === "selling"
                    ? "Your Selling Journey"
                    : journeyType === "buying"
                      ? "Your Buying Journey"
                      : "Your Real Estate Journey"}
              </h2>
            </div>

            <span className="rounded-full bg-[#f3ebe2] px-3 py-1.5 text-xs font-medium text-[#725b43]">
              {journeyFailed
                ? "Unavailable"
                : !journey
                  ? journeyType
                    ? "Journey preview"
                    : "Awaiting assignment"
                  : completedMilestones === 5
                    ? "Completed"
                    : completedMilestones === 0
                      ? "Not started"
                      : "In progress"}
            </span>
          </div>

          {journeyFailed ? (
            <p className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
              Your journey progress is temporarily unavailable.
            </p>
          ) : journeyType ? (
            <>
              <div className="mt-6 flex items-center justify-between">
                <p className="text-sm font-medium text-gray-500">
                  Overall progress
                </p>

                <p className="text-xl font-bold text-sandstone-navy">
                  {journeyProgress}%
                </p>
              </div>

              <div
                role="progressbar"
                aria-label="Journey progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={journeyProgress}
                className="mt-3 h-2.5 overflow-hidden rounded-full bg-gray-100"
              >
                <div
                  className="h-full rounded-full bg-[#b79678]"
                  style={{ width: `${journeyProgress}%` }}
                />
              </div>

              <p className="mt-2 text-xs text-gray-500">
                {completedMilestones} of 5 milestones completed
              </p>

              <div className="mt-7 grid gap-4 sm:grid-cols-5">
                {steps.map((step, index) => {
                  const isComplete = index < completedMilestones;
                  const isCurrent =
                    Boolean(journey) && index === completedMilestones;

                  return (
                    <div
                      key={step}
                      className="flex items-center gap-3 sm:flex-col sm:text-center"
                    >
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-sm font-bold ${
                          isComplete
                            ? "border-green-200 bg-green-50 text-green-700"
                            : isCurrent
                              ? "border-sandstone-navy bg-sandstone-navy text-white"
                              : "border-[#d0ae8c] bg-[#f8f6f3] text-sandstone-navy"
                        }`}
                      >
                        {isComplete ? "\u2713" : index + 1}
                      </div>

                      <div>
                        <p className="text-xs font-medium text-gray-600">
                          {step}
                        </p>

                        <p className="mt-1 text-[10px] text-gray-500">
                          {isComplete
                            ? "Completed"
                            : isCurrent
                              ? "Current stage"
                              : "Upcoming"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="mt-6 text-sm leading-relaxed text-gray-500">
                {!journey
                  ? "Your official progress will begin when Sandstone assigns your journey."
                  : completedMilestones === 5
                    ? "Congratulations on completing your real estate journey!"
                    : `Next milestone: ${steps[completedMilestones]}.`}
              </p>
            </>
          ) : (
            <div className="mt-6 rounded-xl bg-sandstone-off-white p-5">
              <h3 className="font-semibold text-sandstone-navy">
                Your journey starts here
              </h3>

              <p className="mt-2 text-sm leading-relaxed text-gray-500">
                Your personalized roadmap will become available
                once Sandstone establishes your buying or selling plan.
              </p>
            </div>
          )}

          <div className="mt-6 border-t border-gray-100 pt-5">
            <Link
              href="/portal/journey"
              className="inline-flex items-center gap-2 text-sm font-semibold text-sandstone-navy hover:underline"
            >
              View My Journey
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        <AssignedAgentCard />
      </div>

      <section>
        <div className="mb-5">
          <p className="text-xs font-semibold uppercase tracking-widest text-sandstone-bronze">
            Discover
          </p>
          <h2 className="mt-2 text-2xl text-sandstone-navy">
            Make your next move
          </h2>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {discovery.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group overflow-hidden rounded-2xl border border-gray-200 bg-white transition hover:shadow-md"
            >
              <div className="relative h-48 overflow-hidden sm:h-56">
                <Image
                  src={item.image}
                  alt=""
                  fill
                  sizes="(max-width: 768px) 100vw, 40vw"
                  className="object-cover transition duration-500 group-hover:scale-105"
                />
              </div>

              <div className="p-6">
                <h3 className="text-xl text-sandstone-navy">
                  {item.title}
                </h3>

                <p className="mt-2 text-sm text-gray-500">
                  {item.description}
                </p>

                <div className="mt-5 flex items-center justify-between text-sm font-semibold text-sandstone-navy">
                  {item.label}
                  <ArrowUpRight className="h-5 w-5" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6">
          <div className="flex items-center gap-3">
            <CalendarDays className="h-5 w-5 text-sandstone-bronze" />
            <h2 className="text-lg text-sandstone-navy">
              Upcoming Showings
            </h2>
          </div>

          <div className="mt-5 rounded-xl bg-[#f8f6f3] p-6 text-center">
            <MapPin className="mx-auto h-7 w-7 text-sandstone-bronze" />
            <p className="mt-3 text-sm font-semibold text-sandstone-navy">
              {upcomingShowingCount === null
                ? "Showing information unavailable"
                : upcomingShowingCount === 0
                  ? "No confirmed upcoming showings"
                  : `${upcomingShowingCount} upcoming ${upcomingShowingCount === 1 ? "showing" : "showings"}`}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-gray-500">
              {pendingShowingCount === null
                ? "Pending request information is unavailable."
                : pendingShowingCount > 0
                  ? `You have ${pendingShowingCount} pending ${pendingShowingCount === 1 ? "request" : "requests"} awaiting agent approval.`
                  : "Request a private tour of a property you love."}
            </p>

            <Link
              href="/portal/showings"
              className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg bg-sandstone-navy px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
            >
              View My Showings
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        <RecentActivity />
      </div>

      <p className="text-center text-xs tracking-wide text-gray-500">
        Your next chapter begins with Sandstone.
      </p>
    </div>
  );
}