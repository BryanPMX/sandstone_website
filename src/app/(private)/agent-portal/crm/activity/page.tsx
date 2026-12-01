import Link from "next/link";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import {
    Activity,
    Phone,
    Mail,
    MessageSquare,
    CalendarDays,
    FileText,
    GitBranch,
} from "lucide-react";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

const TYPES = [
    "note",
    "call",
    "email",
    "sms",
    "meeting",
    "task",
    "showing",
    "status_change",
    "assignment",
    "pipeline_change",
    "system",
];

type ActivityRow = {
    id: string;
    contact_id: string;
    lead_id: string | null;
    opportunity_id: string | null;
    activity_type: string;
    title: string;
    description: string | null;
    performed_by: string | null;
    occurred_at: string;
};

type Contact = {
    id: string;
    first_name: string;
    last_name: string;
    company: string | null;
};

function formatDate(value: string) {
    return new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Denver",
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(value));
}

function activityIcon(type: string) {
    switch (type) {
        case "call": return Phone;
        case "email": return Mail;
        case "sms": return MessageSquare;
        case "meeting": return CalendarDays;
        case "note": return FileText;
        case "pipeline_change": return GitBranch;
        default: return Activity;
    }
}

export default async function AgentActivityPage({
    searchParams,
}: {
    searchParams: Promise<{
        type?: string;
        period?: string;
        scope?: string;
        page?: string;
    }>;
}) {
    const { supabase, user } = await requireAgentSession();
    const params = await searchParams;

    const type = TYPES.includes(params.type ?? "")
        ? params.type!
        : "";

    const scope = params.scope === "mine" ? "mine" : "all";

    const period = ["7", "30", "90"].includes(params.period ?? "")
        ? params.period!
        : "30";

    const requestedPage = Number(params.page ?? "1");

    const page =
        Number.isSafeInteger(requestedPage)
        && requestedPage > 0
            ? Math.min(requestedPage, 10000)
            : 1;

    const since = new Date(
        Date.now() - Number(period) * 86400000
    ).toISOString();

    const personalSince = new Date(
        Date.now() - 7 * 86400000
    ).toISOString();

    async function countPersonal(activityType?: string) {
        let query = supabase
            .from("crm_activities")
            .select("id", { count: "exact", head: true })
            .eq("performed_by", user.id)
            .gte("occurred_at", personalSince);

        if (activityType) {
            query = query.eq("activity_type", activityType);
        }

        const response = await query;

        if (response.error) {
            throw new Error("Unable to load activity metrics.");
        }

        return response.count ?? 0;
    }

    let query = supabase
        .from("crm_activities")
        .select(
            "id, contact_id, lead_id, opportunity_id, activity_type, title, description, performed_by, occurred_at",
            { count: "exact" }
        )
        .gte("occurred_at", since);

    if (type) query = query.eq("activity_type", type);

    if (scope === "mine") {
        query = query.eq("performed_by", user.id);
    }

    const [response, total, calls, meetings, emails, messages] =
        await Promise.all([
            query
                .order("occurred_at", { ascending: false })
                .order("id")
                .range(
                    (page - 1) * PAGE_SIZE,
                    page * PAGE_SIZE - 1
                ),
            countPersonal(),
            countPersonal("call"),
            countPersonal("meeting"),
            countPersonal("email"),
            countPersonal("sms"),
        ]);

    if (response.error) {
        throw new Error("Unable to load CRM activity.");
    }

    const rows = (response.data ?? []) as ActivityRow[];

    const contactIds = Array.from(
        new Set(rows.map(item => item.contact_id))
    );

    const contacts = new Map<string, string>();

    if (contactIds.length) {
        const contactResponse = await supabase
            .from("crm_contacts")
            .select("id, first_name, last_name, company")
            .eq("assigned_agent_id", user.id)
            .in("id", contactIds);

        if (contactResponse.error) {
            throw new Error("Unable to load activity contacts.");
        }

        for (const item of (contactResponse.data ?? []) as Contact[]) {
            contacts.set(
                item.id,
                `${item.first_name} ${item.last_name}`.trim()
                    || item.company
                    || "Unnamed contact"
            );
        }
    }

    const visible = rows.filter(
        item => contacts.has(item.contact_id)
    );

    const pages = Math.max(
        1,
        Math.ceil((response.count ?? 0) / PAGE_SIZE)
    );

    function pageLink(number: number) {
        const search = new URLSearchParams({
            type,
            period,
            scope,
            page: String(number),
        });

        return `/agent-portal/crm/activity?${search}`;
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
                    CRM activity
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    Review interactions and changes for your assigned contacts.
                </p>
            </header>

            <section>
                <h2 className="mb-3 font-semibold text-[#253471]">
                    My recorded activity - last 7 days
                </h2>

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                    {[
                        ["All activity", total],
                        ["Calls", calls],
                        ["Meetings", meetings],
                        ["Emails", emails],
                        ["Text messages", messages],
                    ].map(([label, value]) => (
                        <article
                            key={label}
                            className="rounded-xl border bg-white p-5"
                        >
                            <p className="text-sm text-gray-500">{label}</p>

                            <p className="mt-2 text-2xl font-semibold text-[#253471]">
                                {value}
                            </p>
                        </article>
                    ))}
                </div>

                <p className="mt-3 text-xs text-gray-500">
                    Metrics count recorded CRM activities for contacts
                    currently assigned to you, not independently verified
                    calls or delivered communications.
                </p>
            </section>

            <form
                method="get"
                className="flex flex-wrap items-end gap-4 rounded-xl border bg-white p-4"
            >
                <label className="space-y-1 text-sm">
                    <span className="block">Activity type</span>

                    <select
                        name="type"
                        defaultValue={type}
                        className="rounded-lg border px-3 py-2"
                    >
                        <option value="">All activity types</option>

                        {TYPES.map(item => (
                            <option key={item} value={item}>
                                {item.replaceAll("_", " ")}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="space-y-1 text-sm">
                    <span className="block">Period</span>

                    <select
                        name="period"
                        defaultValue={period}
                        className="rounded-lg border px-3 py-2"
                    >
                        <option value="7">Last 7 days</option>
                        <option value="30">Last 30 days</option>
                        <option value="90">Last 90 days</option>
                    </select>
                </label>

                <label className="space-y-1 text-sm">
                    <span className="block">Recorded by</span>

                    <select
                        name="scope"
                        defaultValue={scope}
                        className="rounded-lg border px-3 py-2"
                    >
                        <option value="all">All assigned contact activity</option>
                        <option value="mine">My activity only</option>
                    </select>
                </label>

                <button className="rounded-lg bg-[#253471] px-4 py-2 text-sm text-white">
                    Apply filters
                </button>

                <Link
                    href="/agent-portal/crm/activity"
                    className="pb-2 text-sm text-gray-500"
                >
                    Reset
                </Link>
            </form>

            <section className="overflow-hidden rounded-xl border bg-white">
                <header className="border-b p-5">
                    <h2 className="font-semibold text-[#253471]">
                        Activity timeline
                    </h2>

                    <p className="mt-1 text-sm text-gray-500">
                        {response.count ?? 0} matching activities
                    </p>
                </header>

                <div className="divide-y">
                    {visible.map(item => {
                        const Icon = activityIcon(item.activity_type);

                        return (
                            <article key={item.id} className="flex gap-4 p-5">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#f8f6f3] text-[#253471]">
                                    <Icon className="h-5 w-5" />
                                </div>

                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h3 className="font-semibold text-[#253471]">
                                            {item.title}
                                        </h3>

                                        <span className="text-xs text-gray-500">
                                            {formatDate(item.occurred_at)}
                                        </span>
                                    </div>

                                    <p className="mt-1 text-xs capitalize text-gray-500">
                                        {item.activity_type.replaceAll("_", " ")}
                                        {" - "}
                                        {item.performed_by === user.id
                                            ? "Recorded by you"
                                            : "Other authorized activity"}
                                    </p>

                                    {item.description && (
                                        <p className="mt-3 whitespace-pre-wrap break-words text-sm text-gray-600">
                                            {item.description}
                                        </p>
                                    )}

                                    <div className="mt-4 flex flex-wrap gap-4 text-sm font-medium text-[#253471]">
                                        <Link
                                            href={`/agent-portal/crm/contacts/${item.contact_id}`}
                                            className="hover:underline"
                                        >
                                            {contacts.get(item.contact_id)}
                                        </Link>

                                        {item.lead_id && (
                                            <Link
                                                href={`/agent-portal/crm/leads/${item.lead_id}`}
                                                className="hover:underline"
                                            >
                                                View lead
                                            </Link>
                                        )}

                                        {item.opportunity_id && (
                                            <Link
                                                href={`/agent-portal/crm/opportunities/${item.opportunity_id}`}
                                                className="hover:underline"
                                            >
                                                View opportunity
                                            </Link>
                                        )}
                                    </div>
                                </div>
                            </article>
                        );
                    })}

                    {!visible.length && (
                        <p className="p-10 text-center text-sm text-gray-500">
                            No activity matches your filters.
                        </p>
                    )}
                </div>

                <footer className="flex items-center justify-between border-t p-4 text-sm">
                    {page > 1 ? (
                        <Link href={pageLink(page - 1)}>Previous</Link>
                    ) : <span />}

                    <span className="text-gray-500">
                        Page {page} of {pages}
                    </span>

                    {page < pages ? (
                        <Link href={pageLink(page + 1)}>Next</Link>
                    ) : <span />}
                </footer>
            </section>
        </div>
    );
}