import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  UserRound,
  Phone,
  Mail,
  Building2,
  ShieldCheck,
  MessageSquare,
  AlertCircle,
} from "lucide-react";

import { getPortalProfile } from "@/lib/supabase/profile";
import { getAssignedAgent } from "@/lib/supabase/agent";

export const dynamic = "force-dynamic";

export default async function MyAgentPage() {
  await getPortalProfile();

  const result = await getAssignedAgent()
    .then((assignment) => ({ assignment, failed: false }))
    .catch(() => ({ assignment: null, failed: true }));

  const agent = result.assignment?.agent;

  const assignmentDate = result.assignment?.assignedAt
    ? new Date(result.assignment.assignedAt)
    : null;

  const assignedSince =
    assignmentDate &&
    Number.isFinite(assignmentDate.getTime())
      ? new Intl.DateTimeFormat("en-US", {
          dateStyle: "long",
          timeZone: "America/Denver",
        }).format(assignmentDate)
      : null;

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
          My Agent
        </h1>

        <p className="mt-2 text-sm text-gray-500">
          Your dedicated real estate professional.
        </p>
      </div>

      {result.failed ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <AlertCircle className="text-amber-700" />

          <p className="mt-3 text-sm text-amber-800">
            Agent information is temporarily unavailable.
            Please refresh and try again.
          </p>
        </section>
      ) : !agent ? (
        <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm sm:p-12">
          <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-[#f3ebe2]">
            <UserRound
              size={42}
              className="text-sandstone-bronze"
            />
          </div>

          <p className="mt-6 text-xs font-semibold uppercase tracking-widest text-sandstone-bronze">
            Awaiting assignment
          </p>

          <h2 className="mt-3 text-2xl font-bold text-sandstone-navy">
            Meet your future agent
          </h2>

          <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-gray-500">
            Your dedicated Sandstone agent will appear here
            once assigned. In the meantime, our team is
            available to help with your real estate needs.
          </p>

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link
              href="/#contact"
              className="inline-flex items-center gap-2 rounded-xl bg-sandstone-navy px-5 py-3 text-sm font-semibold text-white"
            >
              Contact Sandstone
              <ArrowRight size={16} />
            </Link>

            <Link
              href="/join#meet-the-agents"
              className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-5 py-3 text-sm font-semibold text-sandstone-navy"
            >
              Meet Our Team
              <ArrowRight size={16} />
            </Link>
          </div>
        </section>
      ) : (
        <>
          <section className="overflow-hidden rounded-2xl bg-sandstone-navy p-6 text-white sm:p-8">
            <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
              <div className="relative h-36 w-36 shrink-0 overflow-hidden rounded-2xl bg-white/10">
                <Image
                  src={agent.image}
                  alt={agent.name}
                  fill
                  sizes="144px"
                  className="object-cover object-top"
                />
              </div>

              <div className="flex-1">
                <p className="text-xs font-semibold uppercase tracking-widest text-[#d0ae8c]">
                  Your assigned agent
                </p>

                <h2 className="mt-3 text-3xl font-bold">
                  {agent.name}
                </h2>

                <p className="mt-2 text-sm text-white/80">
                  {agent.role}
                </p>

                <p className="mt-2 text-sm text-white/60">
                  Sandstone Real Estate Group
                </p>

                {assignedSince && (
                  <p className="mt-3 text-xs text-white/70">
                    Assigned since {assignedSince}
                  </p>
                )}

                <div className="mt-5 flex flex-wrap gap-3">

                  <Link
                    href="/portal/messages"
                    className="inline-flex items-center gap-2 rounded-xl bg-[#d0ae8c] px-4 py-3 text-sm font-semibold text-[#1d2858] transition hover:bg-[#e0c3a7]"
                  >
                    <MessageSquare size={16} aria-hidden="true" />
                    Open Messages
                  </Link>
                  {agent.phone && (
                    <a
                      href={`tel:${agent.phone}`}
                      className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-sandstone-navy"
                    >
                      <Phone size={16} />
                      Call Agent
                    </a>
                  )}

                  {agent.email && (
                    <a
                      href={`mailto:${agent.email}`}
                      className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-sandstone-navy"
                    >
                      <Mail size={16} />
                      Email Agent
                    </a>
                  )}

                  <Link
                    href={`/agents/${agent.slug}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-sandstone-navy"
                  >
                    <MessageSquare size={16} />
                    View Agent Profile
                  </Link>
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-[#e5dfd7] bg-[#f8f6f3] p-6">
            <h2 className="text-xl font-bold text-sandstone-navy">
              Work with your agent
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-gray-600">
              Keep your property search, appointments, documents,
              and real estate milestones organized in one place.
            </p>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                {
                  title: "My Journey",
                  description: "Review your milestones",
                  href: "/portal/journey",
                },
                {
                  title: "Saved Properties",
                  description: "Review your favorites",
                  href: "/portal/saved-properties",
                },
                {
                  title: "My Showings",
                  description: "Manage appointments",
                  href: "/portal/showings",
                },
                {
                  title: "My Documents",
                  description: "Access shared documents",
                  href: "/portal/documents",
                },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-xl border border-[#e5dfd7] bg-white p-4 transition hover:border-[#b79678]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-sandstone-navy">
                      {item.title}
                    </span>

                    <ArrowRight
                      size={16}
                      className="shrink-0 text-sandstone-bronze"
                      aria-hidden="true"
                    />
                  </div>

                  <p className="mt-2 text-xs text-gray-500">
                    {item.description}
                  </p>
                </Link>
              ))}
            </div>
          </section>

          <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
            <div className="space-y-6">
              <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                <h2 className="text-xl font-bold text-sandstone-navy">
                  About Your Agent
                </h2>

                <p className="mt-4 text-sm leading-7 text-gray-600">
                  {agent.bio}
                </p>

                {agent.license && (
                  <div className="mt-5 flex items-start gap-3 rounded-xl bg-sandstone-off-white p-4">
                    <ShieldCheck
                      size={22}
                      className="shrink-0 text-sandstone-bronze"
                    />
                    <p className="text-sm leading-relaxed text-sandstone-navy">
                      {agent.license}
                    </p>
                  </div>
                )}
              </section>

              {Boolean(agent.specialties?.length) && (
                <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                  <h2 className="text-xl font-bold text-sandstone-navy">
                    Areas of Expertise
                  </h2>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {agent.specialties?.map((specialty) => (
                      <span
                        key={specialty}
                        className="rounded-full bg-[#f3ebe2] px-4 py-2 text-xs font-medium text-[#725b43]"
                      >
                        {specialty}
                      </span>
                    ))}
                  </div>
                </section>
              )}
            </div>

            <section className="self-start rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-bold text-sandstone-navy">
                Contact Information
              </h2>

              <div className="mt-5 space-y-5">
                <div className="flex items-start gap-3">
                  <Building2
                    size={22}
                    className="shrink-0 text-sandstone-bronze"
                  />
                  <div>
                    <p className="text-xs text-gray-500">
                      Brokerage
                    </p>
                    <p className="mt-1 text-sm font-semibold text-sandstone-navy">
                      Sandstone Real Estate Group
                    </p>
                  </div>
                </div>

                {agent.phone && (
                  <div className="flex items-start gap-3">
                    <Phone
                      size={22}
                      className="shrink-0 text-sandstone-bronze"
                    />
                    <div>
                      <p className="text-xs text-gray-500">
                        Phone
                      </p>
                      <a
                        href={`tel:${agent.phone}`}
                        className="mt-1 block text-sm font-semibold text-sandstone-navy hover:underline"
                      >
                        {agent.phone}
                      </a>
                    </div>
                  </div>
                )}

                {agent.email && (
                  <div className="flex items-start gap-3">
                    <Mail
                      size={22}
                      className="shrink-0 text-sandstone-bronze"
                    />
                    <div className="min-w-0">
                      <p className="text-xs text-gray-500">
                        Email
                      </p>
                      <a
                        href={`mailto:${agent.email}`}
                        className="mt-1 block break-all text-sm font-semibold text-sandstone-navy hover:underline"
                      >
                        {agent.email}
                      </a>
                    </div>
                  </div>
                )}
              </div>

              {!agent.phone && !agent.email && (
                <p className="mt-5 text-sm leading-relaxed text-gray-500">
                  You can reach your agent through their
                  Sandstone profile and contact form.
                </p>
              )}

              <Link
                href={`/agents/${agent.slug}`}
                className="mt-6 flex items-center justify-between rounded-xl bg-sandstone-navy px-4 py-3 text-sm font-semibold text-white"
              >
                View Agent Profile
                <ArrowRight size={16} />
              </Link>
            </section>
          </div>
        </>
      )}
    </div>
  );
}