import Link from "next/link";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import {
    CalendarClock,
    AlertCircle,
    CalendarDays,
    Clock,
} from "lucide-react";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;
const TIME_ZONE = "America/Denver";

type FollowUp = {
    id: string;
    contact_id: string;
    title: string;
    status: string;
    priority: string;
    next_follow_up_at: string;
    last_contacted_at: string | null;
};

type Contact = {
    id: string;
    first_name: string;
    last_name: string;
    company: string | null;
    status: string;
};

function dateKey(value: Date) {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(value);

    const part = (type: string) =>
        parts.find(item => item.type === type)?.value ?? "";

    return `${part("year")}-${part("month")}-${part("day")}`;
}

function addDays(value: string, days: number) {
    const date = new Date(`${value}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

function formatDate(value: string | null) {
    if (!value) return "Not recorded";

    return new Intl.DateTimeFormat("en-US", {
        timeZone: TIME_ZONE,
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(value));
}

export default async function FollowUpPage({
    searchParams,
}: {
    searchParams: Promise<{
        period?: string;
        priority?: string;
        page?: string;
    }>;
}) {
    const { supabase, user } = await requireAgentSession();
    const params = await searchParams;

    const period = [
        "all",
        "overdue",
        "today",
        "upcoming",
        "later",
    ].includes(params.period ?? "")
        ? params.period!
        : "all";

    const priority = [
        "low",
        "normal",
        "high",
        "urgent",
    ].includes(params.priority ?? "")
        ? params.priority!
        : "";

    const requestedPage = Number(params.page ?? "1");

    const page =
        Number.isSafeInteger(requestedPage)
        && requestedPage > 0
            ? Math.min(requestedPage, 10000)
            : 1;

    const now = new Date();
    const today = dateKey(now);
    const nextSeven = addDays(today, 7);

    const leads: FollowUp[] = [];
    const LIMIT = 10000;
    const BATCH = 500;

    for (let offset = 0; offset < LIMIT; offset += BATCH) {
        const response = await supabase
            .from("crm_leads")
            .select(
                "id, contact_id, title, status, priority, next_follow_up_at, last_contacted_at"
            ).is("deleted_at", null)
            .in("status", ["new", "contacted", "qualified"])
            .not("next_follow_up_at", "is", null)
            .order("next_follow_up_at")
            .order("id")
            .range(offset, offset + BATCH - 1);

        if (response.error) {
            throw new Error("Unable to load follow-ups.");
        }

        const rows = (response.data ?? []) as FollowUp[];

        leads.push(...rows);

        if (rows.length < BATCH) break;
    }

    const contactIds = Array.from(
        new Set(leads.map(item => item.contact_id))
    );

    const contacts = new Map<string, Contact>();

    for (let offset = 0; offset < contactIds.length; offset += 100) {
        const response = await supabase
            .from("crm_contacts")
            .select("id, first_name, last_name, company, status")
            .eq("assigned_agent_id", user.id)
            .eq("status", "active")
            .in("id", contactIds.slice(offset, offset + 100));

        if (response.error) {
            throw new Error("Unable to load follow-up contacts.");
        }

        for (const contact of (response.data ?? []) as Contact[]) {
            contacts.set(contact.id, contact);
        }
    }

    function classify(item: FollowUp) {
        const scheduled = new Date(item.next_follow_up_at);
        const day = dateKey(scheduled);

        if (scheduled.getTime() < now.getTime()) return "overdue";
        if (day === today) return "today";
        if (day <= nextSeven) return "upcoming";
        return "later";
    }

    const assigned = leads.filter(
        item => contacts.has(item.contact_id)
    );

    const counts = {
        overdue: assigned.filter(
            item => classify(item) === "overdue"
        ).length,
        today: assigned.filter(
            item => classify(item) === "today"
        ).length,
        upcoming: assigned.filter(
            item => classify(item) === "upcoming"
        ).length,
        later: assigned.filter(
            item => classify(item) === "later"
        ).length,
    };

    const filtered = assigned.filter(item =>
        (period === "all" || classify(item) === period)
        && (!priority || item.priority === priority)
    );

    const pages = Math.max(
        1,
        Math.ceil(filtered.length / PAGE_SIZE)
    );

    const currentPage = Math.min(page, pages);

    const visible = filtered.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE
    );

    function pageLink(number: number) {
        const search = new URLSearchParams({
            period,
            priority,
            page: String(number),
        });

        return `/agent-portal/crm/follow-ups?${search}`;
    }

    return (
        <div className="space-y-6">
            <header className="rounded-xl bg-[#253471] p-6 text-white">
                <Link
                    href="/agent-portal/crm"
                    className="text-sm text-[#d0ae8c]"
                >
                    Back to My CRM
                </Link>

                <h1 className="mt-3 text-2xl font-semibold">
                    Follow-up center
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    Stay on top of your assigned leads and scheduled outreach.
                </p>

                <p className="mt-3 text-xs text-white/60">
                    Mountain Time
                </p>
            </header>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                    {
                        label: "Overdue",
                        value: counts.overdue,
                        icon: AlertCircle,
                        period: "overdue",
                        color: "text-red-700",
                    },
                    {
                        label: "Remaining today",
                        value: counts.today,
                        icon: CalendarClock,
                        period: "today",
                        color: "text-[#253471]",
                    },
                    {
                        label: "Next 7 days",
                        value: counts.upcoming,
                        icon: CalendarDays,
                        period: "upcoming",
                        color: "text-[#253471]",
                    },
                    {
                        label: "Later",
                        value: counts.later,
                        icon: Clock,
                        period: "later",
                        color: "text-[#8b7355]",
                    },
                ].map(item => (
                    <Link
                        key={item.period}
                        href={`/agent-portal/crm/follow-ups?period=${item.period}`}
                        className="rounded-xl border bg-white p-5 hover:bg-[#f8f6f3]"
                    >
                        <div className="flex items-center justify-between">
                            <p className="text-sm text-gray-500">
                                {item.label}
                            </p>
                            <item.icon className={`h-5 w-5 ${item.color}`} />
                        </div>

                        <p className={`mt-3 text-3xl font-semibold ${item.color}`}>
                            {item.value}
                        </p>
                    </Link>
                ))}
            </section>

            {leads.length >= LIMIT && (
                <p className="rounded-lg border bg-amber-50 p-4 text-sm">
                    Results are limited to the earliest 10,000
                    scheduled follow-ups. Counts reflect loaded records.
                </p>
            )}

            <form
                method="get"
                className="flex flex-wrap items-end gap-4 rounded-xl border bg-white p-4"
            >
                <label className="space-y-1 text-sm">
                    <span className="block">Schedule</span>

                    <select
                        name="period"
                        defaultValue={period}
                        className="rounded-lg border px-3 py-2"
                    >
                        <option value="all">All follow-ups</option>
                        <option value="overdue">Overdue</option>
                        <option value="today">Remaining today</option>
                        <option value="upcoming">Next 7 days</option>
                        <option value="later">Later</option>
                    </select>
                </label>

                <label className="space-y-1 text-sm">
                    <span className="block">Priority</span>

                    <select
                        name="priority"
                        defaultValue={priority}
                        className="rounded-lg border px-3 py-2"
                    >
                        <option value="">All priorities</option>
                        <option value="urgent">Urgent</option>
                        <option value="high">High</option>
                        <option value="normal">Normal</option>
                        <option value="low">Low</option>
                    </select>
                </label>

                <button className="rounded-lg bg-[#253471] px-4 py-2 text-sm text-white">
                    Apply filters
                </button>

                <Link
                    href="/agent-portal/crm/follow-ups"
                    className="pb-2 text-sm text-gray-500"
                >
                    Reset
                </Link>
            </form>

            <section className="overflow-hidden rounded-xl border bg-white">
                <header className="border-b p-5">
                    <h2 className="font-semibold text-[#253471]">
                        Scheduled follow-ups
                    </h2>

                    <p className="mt-1 text-sm text-gray-500">
                        {filtered.length} matching records
                    </p>
                </header>

                <div className="divide-y">
                    {visible.map(item => {
                        const contact = contacts.get(item.contact_id)!;

                        const name =
                            `${contact.first_name} ${contact.last_name}`.trim()
                            || contact.company
                            || "Unnamed contact";

                        const category = classify(item);

                        return (
                            <article
                                key={item.id}
                                className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center"
                            >
                                <div className="min-w-0 flex-1">
                                    <Link
                                        href={`/agent-portal/crm/leads/${item.id}`}
                                        className="font-semibold text-[#253471] hover:underline"
                                    >
                                        {item.title}
                                    </Link>

                                    <Link
                                        href={`/agent-portal/crm/contacts/${item.contact_id}`}
                                        className="mt-1 block text-sm text-gray-500 hover:underline"
                                    >
                                        {name}
                                    </Link>

                                    <p className="mt-2 text-xs capitalize text-gray-500">
                                        {item.status} - {item.priority} priority
                                    </p>
                                </div>

                                <div className="text-sm lg:w-52">
                                    <p className={
                                        category === "overdue"
                                            ? "font-semibold text-red-700"
                                            : "font-medium text-[#253471]"
                                    }>
                                        {formatDate(item.next_follow_up_at)}
                                    </p>

                                    <p className="mt-1 text-xs text-gray-500">
                                        Last contact: {formatDate(item.last_contacted_at)}
                                    </p>
                                </div>

                                <Link
                                    href={`/agent-portal/crm/leads/${item.id}`}
                                    className="rounded-lg border px-4 py-2 text-center text-sm font-medium text-[#253471] hover:bg-[#f8f6f3]"
                                >
                                    Manage follow-up
                                </Link>
                            </article>
                        );
                    })}

                    {!visible.length && (
                        <p className="p-10 text-center text-sm text-gray-500">
                            No follow-ups match your filters.
                        </p>
                    )}
                </div>

                <footer className="flex items-center justify-between border-t p-4 text-sm">
                    {currentPage > 1 ? (
                        <Link href={pageLink(currentPage - 1)}>
                            Previous
                        </Link>
                    ) : <span />}

                    <span className="text-gray-500">
                        Page {currentPage} of {pages}
                    </span>

                    {currentPage < pages ? (
                        <Link href={pageLink(currentPage + 1)}>
                            Next
                        </Link>
                    ) : <span />}
                </footer>
            </section>
        </div>
    );
}