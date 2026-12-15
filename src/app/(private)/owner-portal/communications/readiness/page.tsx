import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export const dynamic = "force-dynamic";

const requirements = [
  {
    title: "Email delivery",
    description:
      "Verify sender identity, domain authentication, provider credentials and signed delivery callbacks.",
  },
  {
    title: "SMS delivery",
    description:
      "Verify messaging registration, approved sender configuration, signed callbacks and opt-out handling.",
  },
  {
    title: "Consent and suppression",
    description:
      "Verify destination-specific authorization, recipient opt-outs and suppression enforcement.",
  },
  {
    title: "Marketing unsubscribe",
    description:
      "Complete and verify unsubscribe processing before authorizing marketing delivery.",
  },
  {
    title: "Queue recovery",
    description:
      "Verify retry limits, duplicate prevention and uncertain provider submission handling.",
  },
  {
    title: "Production authorization",
    description:
      "Obtain explicit approval before enabling external communication providers.",
  },
];

export default async function CommunicationReadinessPage() {
  await requireOwnerSession();

  return (
    <div className="space-y-6">
      <Link
        href="/owner-portal/communications"
        className="text-sm text-[#253471] underline"
      >
        Back to communications
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <h1 className="text-3xl font-semibold">
          Communication readiness
        </h1>

        <p className="mt-2 text-sm text-white/80">
          Production preparation requirements.
          This page does not activate or verify providers.
        </p>
      </header>

      <div className="rounded-xl border bg-amber-50 p-5 text-sm">
        Live delivery is not authorized during development.
        Provider configuration and execution controls must remain
        disabled until release approval.
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {requirements.map(item => (
          <section
            key={item.title}
            className="rounded-xl border bg-white p-5"
          >
            <h2 className="font-semibold text-[#253471]">
              {item.title}
            </h2>

            <p className="mt-2 text-sm text-gray-600">
              {item.description}
            </p>

            <p className="mt-4 text-xs text-gray-500">
              Verification required before release
            </p>
          </section>
        ))}
      </div>

      <nav
        aria-label="Communication administration"
        className="flex flex-wrap gap-3"
      >
        {[
          ["Notification Center", "/owner-portal/communications/notifications"],
          ["Settings", "/owner-portal/communications/settings"],
          ["Templates", "/owner-portal/communications/templates"],
          ["Suppressions", "/owner-portal/communications/suppressions"],
          ["Message history", "/owner-portal/communications"],
        ].map(([label, href]) => (
          <Link
            key={href}
            href={href}
            className="rounded-lg border bg-white px-4 py-3 text-sm text-[#253471]"
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}