import Link from "next/link";

import {
    Users,
    Target,
    TrendingUp,
    Clock,
    CalendarClock,
    BriefcaseBusiness,
    ArrowUpRight,
} from "lucide-react";

import {
    getAgentCrmDashboard,
} from "@/lib/supabase/agent-crm";

export const dynamic = "force-dynamic";

function formatDate(value: string | null) {
    if (!value) return "Not scheduled";

    return new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Denver",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
    }).format(new Date(value));
}

function money(value: number | string | null) {
    if (value === null) return "Not estimated";

    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
    }).format(Number(value));
}

export default async function AgentCrmPage() {
    const dashboard = await getAgentCrmDashboard();

    const metrics = [
        {
            label: "Active contacts",
            value: dashboard.metrics.contacts,
            icon: Users,
        },
        {
            label: "Active leads",
            value: dashboard.metrics.leads,
            icon: Target,
        },
        {
            label: "Open opportunities",
            value: dashboard.metrics.opportunities,
            icon: TrendingUp,
        },
        {
            label: "Overdue follow-ups",
            value: dashboard.metrics.overdue,
            icon: Clock,
        },
        {
            label: "Next 7 days",
            value: dashboard.metrics.upcoming,
            icon: CalendarClock,
        },
        {
            label: "Active transactions",
            value: dashboard.metrics.transactions,
            icon: BriefcaseBusiness,
        },
    ];

    return (
        <div className="space-y-6">
            <section className="rounded-2xl bg-[#253471] p-7 text-white sm:p-9">
                <p className="text-xs uppercase tracking-[0.25em] text-[#d0ae8c]">
                    Agent workspace
                </p>

                <h1 className="mt-3 text-3xl font-semibold">
                    My CRM
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    Manage your relationships, follow-ups,
                    opportunities and transactions.
                </p>

                <p className="mt-5 text-sm font-medium text-[#d0ae8c]">
                    {dashboard.agentName}
                </p>
            </section>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {metrics.map(({ label, value, icon: Icon }) => (
                    <article
                        key={label}
                        className="rounded-xl border border-gray-200 bg-white p-5"
                    >
                        <div className="flex items-center justify-between">
                            <p className="text-sm text-gray-500">
                                {label}
                            </p>

                            <Icon className="h-5 w-5 text-[#b79678]" />
                        </div>

                        <p className={`mt-3 text-3xl font-semibold ${
                            label === "Overdue follow-ups" && value > 0
                                ? "text-red-700"
                                : "text-[#253471]"
                        }`}>
                            {value}
                        </p>
                    </article>
                ))}
            </section>

            {dashboard.metrics.overdue > 0 && (
                <section
                    role="alert"
                    className="rounded-xl border border-amber-200 bg-amber-50 p-5"
                >
                    <h2 className="font-semibold text-amber-900">
                        Follow-ups require attention
                    </h2>

                    <p className="mt-1 text-sm text-amber-800">
                        You have {dashboard.metrics.overdue} overdue
                        follow-up(s). Review your priority list below.
                    </p>
                </section>
            )}

            <div className="grid items-start gap-6 xl:grid-cols-2">
                <section className="rounded-xl border bg-white p-6">
                    <h2 className="text-lg font-semibold text-[#253471]">
                        Priority follow-ups
                    </h2>

                    <p className="mt-1 text-sm text-gray-500">
                        Overdue and upcoming within seven days.
                        Times are Mountain Time.
                    </p>

                    <div className="mt-5 divide-y">
                        {dashboard.followUps.length === 0 && (
                            <p className="py-8 text-center text-sm text-gray-500">
                                No follow-ups due within seven days.
                            </p>
                        )}

                        {dashboard.followUps.map(item => (
                            <article key={item.id} className="py-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="font-medium text-[#253471]">
                                        {item.title}
                                    </p>

                                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                                        item.overdue
                                            ? "bg-red-50 text-red-700"
                                            : "bg-[#f8f6f3] text-[#8b7355]"
                                    }`}>
                                        {item.overdue
                                            ? "Overdue"
                                            : "Upcoming"}
                                    </span>
                                </div>

                                <p className="mt-1 text-sm text-gray-500">
                                    {item.contactName}
                                </p>

                                <div className="mt-2 flex flex-wrap gap-3 text-xs text-gray-600">
                                    <span>
                                        {formatDate(item.next_follow_up_at)}
                                    </span>

                                    <span className="capitalize">
                                        {item.priority} priority
                                    </span>
                                </div>
                            </article>
                        ))}
                    </div>
                </section>

                <section className="rounded-xl border bg-white p-6">
                    <h2 className="text-lg font-semibold text-[#253471]">
                        Recent activity
                    </h2>

                    <p className="mt-1 text-sm text-gray-500">
                        Latest activity across your assigned contacts.
                    </p>

                    <div className="mt-5 divide-y">
                        {dashboard.activities.length === 0 && (
                            <p className="py-8 text-center text-sm text-gray-500">
                                No CRM activity recorded yet.
                            </p>
                        )}

                        {dashboard.activities.map(item => (
                            <article key={item.id} className="py-4">
                                <p className="font-medium text-[#253471]">
                                    {item.title}
                                </p>

                                <p className="mt-1 text-sm text-gray-500">
                                    {item.contactName}
                                </p>

                                <p className="mt-2 text-xs text-gray-500">
                                    {formatDate(item.occurred_at)}
                                </p>
                            </article>
                        ))}
                    </div>
                </section>
            </div>

            <section className="rounded-xl border bg-white p-6">
                <h2 className="text-lg font-semibold text-[#253471]">
                    Recent open opportunities
                </h2>

                <p className="mt-1 text-sm text-gray-500">
                    Your most recently updated open deals.
                </p>

                <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {dashboard.opportunities.length === 0 && (
                        <p className="py-6 text-sm text-gray-500">
                            No open opportunities assigned to you.
                        </p>
                    )}

                    {dashboard.opportunities.map(item => (
                        <article
                            key={item.id}
                            className="rounded-lg border bg-[#f8f6f3] p-4"
                        >
                            <h3 className="font-semibold text-[#253471]">
                                {item.title}
                            </h3>

                            <p className="mt-1 text-sm text-gray-500">
                                {item.contactName}
                            </p>

                            <p className="mt-4 text-xs uppercase tracking-wider text-gray-500">
                                Estimated value
                            </p>

                            <p className="mt-1 text-xl font-semibold text-[#253471]">
                                {money(item.estimated_value)}
                            </p>

                            <p className="mt-3 text-xs text-gray-500">
                                Expected close: {
                                    item.expected_close_date
                                        ?? "Not scheduled"
                                }
                            </p>
                        </article>
                    ))}
                </div>
            </section>

            <section className="rounded-xl border bg-white p-6">
                <h2 className="text-lg font-semibold text-[#253471]">
                    CRM workspace
                </h2>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <Link
                        href="/agent-portal/crm/transactions"
                        className="flex items-center justify-between rounded-lg border p-4 text-sm font-medium text-[#253471] hover:bg-[#f8f6f3]"
                    >
                        My transactions
                        <ArrowUpRight className="h-4 w-4" />
                    </Link>

                    <Link
                        href="/agent-portal/crm/follow-ups"
                        className="flex items-center justify-between rounded-lg border p-4 text-sm font-medium text-[#253471] hover:bg-[#f8f6f3]"
                    >
                        Follow-up center
                        <ArrowUpRight className="h-4 w-4" />
                    </Link>

                    <Link
                        href="/agent-portal/crm/activity"
                        className="flex items-center justify-between rounded-lg border p-4 text-sm font-medium text-[#253471] hover:bg-[#f8f6f3]"
                    >
                        CRM activity history
                        <ArrowUpRight className="h-4 w-4" />
                    </Link>

                    <Link
                        href="/agent-portal/crm/board"
                        className="flex items-center justify-between rounded-lg border p-4 text-sm font-medium text-[#253471] hover:bg-[#f8f6f3]"
                    >
                        My sales pipeline
                        <ArrowUpRight className="h-4 w-4" />
                    </Link>

                    <Link
                        href="/agent-portal/crm/leads"
                        className="flex items-center justify-between rounded-lg border p-4 text-sm font-medium text-[#253471] hover:bg-[#f8f6f3]"
                    >
                        My CRM leads
                        <ArrowUpRight className="h-4 w-4" />
                    </Link>

                    <Link
                        href="/agent-portal/crm/contacts"
                        className="flex items-center justify-between rounded-lg border p-4 text-sm font-medium text-[#253471] hover:bg-[#f8f6f3]"
                    >
                        My CRM contacts
                        <ArrowUpRight className="h-4 w-4" />
                    </Link>

                    <Link
                        href="/agent-portal/clients"
                        className="flex items-center justify-between rounded-lg border p-4 text-sm font-medium text-[#253471] hover:bg-[#f8f6f3]"
                    >
                        Client Portal relationships
                        <ArrowUpRight className="h-4 w-4" />
                    </Link>

                    <Link
                        href="/agent-portal/tasks"
                        className="flex items-center justify-between rounded-lg border p-4 text-sm font-medium text-[#253471] hover:bg-[#f8f6f3]"
                    >
                        My tasks
                        <ArrowUpRight className="h-4 w-4" />
                    </Link>

                    <Link
                        href="/agent-portal/calendar"
                        className="flex items-center justify-between rounded-lg border p-4 text-sm font-medium text-[#253471] hover:bg-[#f8f6f3]"
                    >
                        My calendar
                        <ArrowUpRight className="h-4 w-4" />
                    </Link>

                    <Link
                        href="/agent-portal/messages"
                        className="flex items-center justify-between rounded-lg border p-4 text-sm font-medium text-[#253471] hover:bg-[#f8f6f3]"
                    >
                        Client messages
                        <ArrowUpRight className="h-4 w-4" />
                    </Link>
                </div>
            </section>

            <p className="text-xs text-gray-500">
                CRM records are limited to your current assignments.
                Company-wide reporting and administrative controls
                are restricted to the owner.
            </p>
        </div>
    );
}