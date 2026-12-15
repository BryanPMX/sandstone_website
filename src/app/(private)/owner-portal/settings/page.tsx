import SessionSecurity from "@/components/auth/SessionSecurity";
import { revokeOwnerSessions } from "@/actions/session-security";

import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export const dynamic = "force-dynamic";

export default async function OwnerSettingsPage() {
    const { user } = await requireOwnerSession();

    const sections = [
        {
            title: "Account invitations",
            description: "Prepare and manage client and employee invitation drafts.",
            href: "/owner-portal/settings/invitations",
            action: "Manage invitations",
        },
        {
            title: "Password management",
            description: "Update your owner account password securely.",
            href: "/owner-portal/settings/password",
            action: "Change password",
        },
        {
            title: "Employee administration",
            description: "Manage authorized employee accounts and account access.",
            href: "/owner-portal/agents",
            action: "Manage employees",
        },
        {
            title: "Administrative audit",
            description: "Review recorded owner administrative activity.",
            href: "/owner-portal/audit",
            action: "View audit history",
        },
        {
            title: "Client administration",
            description: "Review registered clients and manage agent assignments.",
            href: "/owner-portal/clients",
            action: "Manage clients",
        },
        {
            title: "Brokerage operations",
            description: "Manage appointments, journeys, tasks and document statuses.",
            href: "/owner-portal/operations/manage",
            action: "Manage operations",
        },
    ];

    return (
        <div className="space-y-8">
            <header>
                <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                    Brokerage administration
                </p>

                <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
                    Administrative settings
                </h1>

                <p className="mt-2 text-sm text-gray-500">
                    Owner account and administrative controls.
                </p>
            </header>

            <section className="rounded-xl border bg-white p-6">
                <h2 className="font-semibold text-[#253471]">
                    Owner account
                </h2>

                <p className="mt-3 text-sm text-gray-500">
                    Signed in as
                </p>

                <p className="mt-1 font-medium">
                    {user.email}
                </p>

                <p className="mt-4 text-sm text-gray-600">
                    Shared administrative authorization is enforced through
                    server-side session and database authorization checks.
                </p>
            </section>

            <SessionSecurity action={revokeOwnerSessions} />

      <section className="grid gap-4 md:grid-cols-2">
                {sections.map(section => (
                    <article
                        key={section.title}
                        className="rounded-xl border bg-white p-6"
                    >
                        <h2 className="font-semibold text-[#253471]">
                            {section.title}
                        </h2>

                        <p className="mt-2 text-sm text-gray-500">
                            {section.description}
                        </p>

                        <Link
                            href={section.href}
                            className="mt-4 inline-block rounded-lg border px-4 py-2 text-sm text-[#253471]"
                        >
                            {section.action}
                        </Link>
                    </article>
                ))}
            </section>

            <section className="rounded-xl border bg-white p-6">
                <h2 className="font-semibold text-[#253471]">
                    Integration roadmap
                </h2>

                <div className="mt-4 divide-y">
                    {[
                        ["MLS property data", "Existing listing service"],
                        ["CRM pipelines", "Phase 4"],
                        ["Resend email", "Phase 5 - not configured here"],
                        ["Twilio SMS", "Phase 5 - not configured here"],
                        ["Marketing automation", "Phase 6"],
                        ["Reporting and analytics", "Phase 7"],
                        ["GoHighLevel migration", "Phase 8"],
                    ].map(([name, status]) => (
                        <div
                            key={name}
                            className="flex flex-wrap justify-between gap-2 py-4 text-sm"
                        >
                            <span className="font-medium">{name}</span>
                            <span className="text-gray-500">{status}</span>
                        </div>
                    ))}
                </div>

                <p className="mt-4 text-xs text-gray-500">
                    This roadmap is informational. It does not change
                    integration settings or report live provider health.
                </p>
            </section>
        </div>
    );
}