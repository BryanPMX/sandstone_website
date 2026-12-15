import Link from "next/link";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import {
    statuses,
    priorities,
    fieldClass,
    buttonClass,
    panelClass,
    formatDate,
    ResultMessage,
    type Lead,
} from "./components";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

export default async function AgentLeadsPage({
    searchParams,
}: {
    searchParams: Promise<{
        q?: string;
        status?: string;
        priority?: string;
        followup?: string;
        page?: string;
        result?: string;
    }>;
}) {
    const { supabase } = await requireAgentSession();
    const params = await searchParams;

    const q = (params.q ?? "")
        .trim()
        .slice(0, 100)
        .replace(/[%_*\\]/g, " ");

    const status = statuses.includes(params.status ?? "")
        ? params.status! : "";

    const priority = priorities.includes(params.priority ?? "")
        ? params.priority! : "";

    const followup = ["overdue", "upcoming"].includes(params.followup ?? "")
        ? params.followup! : "";

    const requestedPage = Number(params.page ?? "1");

    const page = Number.isSafeInteger(requestedPage)
        ? Math.min(10000, Math.max(1, requestedPage))
        : 1;

    const now = new Date();
    const nextWeek = new Date(now.getTime() + 604800000);

    let query = supabase
        .from("crm_leads")
        .select("*", { count: "exact" }).is("deleted_at", null);

    if (q) query = query.ilike("title", `%${q}%`);
    if (status) query = query.eq("status", status);
    if (priority) query = query.eq("priority", priority);

    if (followup) {
        query = query.in("status", ["new", "contacted", "qualified"]);

        if (followup === "overdue") {
            query = query.lt("next_follow_up_at", now.toISOString());
        } else {
            query = query
                .gte("next_follow_up_at", now.toISOString())
                .lte("next_follow_up_at", nextWeek.toISOString());
        }
    }

    const response = await query
        .order("updated_at", { ascending: false })
        .order("id")
        .range(
            (page - 1) * PAGE_SIZE,
            page * PAGE_SIZE - 1
        );

    if (response.error) {
        throw new Error("Unable to load assigned leads.");
    }

    const leads = (response.data ?? []) as Lead[];

    const ids = Array.from(
        new Set(leads.map(lead => lead.contact_id))
    );

    const names = new Map<string, string>();

    if (ids.length) {
        const contacts = await supabase
            .from("crm_contacts")
            .select("id, first_name, last_name, company")
            .in("id", ids);

        if (contacts.error) {
            throw new Error("Unable to load lead contacts.");
        }

        for (const contact of contacts.data ?? []) {
            names.set(
                contact.id,
                `${contact.first_name} ${contact.last_name}`.trim()
                    || contact.company
                    || "Unnamed contact"
            );
        }
    }

    const total = response.count ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

    function pageLink(next: number) {
        const search = new URLSearchParams();

        if (q) search.set("q", q);
        if (status) search.set("status", status);
        if (priority) search.set("priority", priority);
        if (followup) search.set("followup", followup);

        search.set("page", String(next));

        return `/agent-portal/crm/leads?${search}`;
    }

    return (
        <div className="space-y-6">
            <header className="rounded-xl bg-[#253471] p-6 text-white">
                <Link href="/agent-portal/crm" className="text-sm text-[#d0ae8c]">
                    Back to My CRM
                </Link>

                <h1 className="mt-3 text-2xl font-semibold">My leads</h1>

                <p className="mt-2 text-sm text-white/75">
                    Track prospects and manage follow-ups.
                </p>

                <Link
                    href="/agent-portal/crm/leads/new"
                    className="mt-5 inline-block rounded-lg bg-white px-4 py-2 text-sm font-medium text-[#253471]"
                >
                    + Create lead
                </Link>
            </header>

            <ResultMessage result={params.result} />

            <form method="get" className={`${panelClass} grid items-end gap-3 md:grid-cols-5`}>
                <label className="space-y-1 text-sm">
                    <span>Search</span>
                    <input name="q" defaultValue={q} placeholder="Lead title" className={fieldClass} />
                </label>

                <label className="space-y-1 text-sm">
                    <span>Status</span>
                    <select name="status" defaultValue={status} className={fieldClass}>
                        <option value="">All statuses</option>
                        {statuses.map(item => (
                            <option key={item} value={item}>{item}</option>
                        ))}
                    </select>
                </label>

                <label className="space-y-1 text-sm">
                    <span>Priority</span>
                    <select name="priority" defaultValue={priority} className={fieldClass}>
                        <option value="">All priorities</option>
                        {priorities.map(item => (
                            <option key={item} value={item}>{item}</option>
                        ))}
                    </select>
                </label>

                <label className="space-y-1 text-sm">
                    <span>Follow-up</span>
                    <select name="followup" defaultValue={followup} className={fieldClass}>
                        <option value="">All follow-ups</option>
                        <option value="overdue">Overdue</option>
                        <option value="upcoming">Next 7 days</option>
                    </select>
                </label>

                <button className={buttonClass} type="submit">
                    Apply filters
                </button>
            </form>

            <section className="overflow-hidden rounded-xl border bg-white">
                <div className="border-b p-5">
                    <h2 className="font-semibold text-[#253471]">
                        Assigned leads ({total})
                    </h2>
                </div>

                <div className="divide-y">
                    {leads.map(lead => (
                        <Link
                            key={lead.id}
                            href={`/agent-portal/crm/leads/${lead.id}`}
                            className="flex flex-wrap items-center justify-between gap-4 p-5 hover:bg-[#f8f6f3]"
                        >
                            <div>
                                <h3 className="font-semibold text-[#253471]">
                                    {lead.title}
                                </h3>
                                <p className="mt-1 text-sm text-gray-500">
                                    {names.get(lead.contact_id) ?? "Contact unavailable"}
                                </p>
                                <p className="mt-2 text-xs text-gray-500">
                                    Follow-up: {formatDate(lead.next_follow_up_at)}
                                </p>
                            </div>

                            <div className="flex gap-2 text-xs capitalize">
                                <span className="rounded-full bg-gray-100 px-3 py-1">
                                    {lead.status}
                                </span>
                                <span className="rounded-full bg-[#f8f6f3] px-3 py-1 text-[#8b7355]">
                                    {lead.priority}
                                </span>
                            </div>
                        </Link>
                    ))}

                    {!leads.length && (
                        <p className="p-12 text-center text-sm text-gray-500">
                            No matching leads.
                        </p>
                    )}
                </div>

                <footer className="flex items-center justify-between border-t p-5 text-sm">
                    <span>Page {page} of {totalPages}</span>

                    <div className="flex gap-4">
                        {page > 1 && (
                            <Link href={pageLink(page - 1)}>Previous</Link>
                        )}

                        {page < totalPages && (
                            <Link href={pageLink(page + 1)}>Next</Link>
                        )}
                    </div>
                </footer>
            </section>
        </div>
    );
}