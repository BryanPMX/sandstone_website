import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import {
    statuses,
    priorities,
    interests,
    formatDate,
    formatMoney,
    ResultMessage,
    fieldClass,
    buttonClass,
    panelClass,
} from "./components";

export const dynamic = "force-dynamic";

const base = "/owner-portal/crm/leads";
const pageSize = 50;
const activeStatuses = ["new", "contacted", "qualified"];

export default async function LeadsPage({
    searchParams,
}: {
    searchParams: Promise<{
        q?: string;
        status?: string;
        priority?: string;
        interest?: string;
        followup?: string;
        page?: string;
        result?: string;
    }>;
}) {
    const filters = await searchParams;
    const { supabase } = await requireOwnerSession();

    const q = (filters.q ?? "").slice(0, 100).trim();

    const status = statuses.includes(filters.status ?? "")
        ? filters.status! : "";

    const priority = priorities.includes(filters.priority ?? "")
        ? filters.priority! : "";

    const interest = interests.includes(filters.interest ?? "")
        ? filters.interest! : "";

    const followup = ["overdue", "scheduled", "none"]
        .includes(filters.followup ?? "")
        ? filters.followup! : "";

    const page = Math.min(
        100000,
        Math.max(1, Math.floor(Number(filters.page) || 1))
    );

    const now = new Date().toISOString();

    let query = supabase
        .from("crm_leads")
        .select("*", { count: "exact" });

    if (q) {
        query = query.ilike("title", `%${q.replace(/[%_\\]/g, " ")}%`);
    }

    if (status) query = query.eq("status", status);
    if (priority) query = query.eq("priority", priority);
    if (interest) query = query.eq("interest", interest);

    if (followup === "overdue") {
        query = query
            .in("status", activeStatuses)
            .lt("next_follow_up_at", now);
    }

    if (followup === "scheduled") {
        query = query
            .in("status", activeStatuses)
            .gte("next_follow_up_at", now);
    }

    if (followup === "none") {
        query = query
            .in("status", activeStatuses)
            .is("next_follow_up_at", null);
    }

    const [leads, total, qualified, overdue, converted] =
        await Promise.all([
            query
                .order("created_at", { ascending: false })
                .order("id", { ascending: false })
                .range(
                    (page - 1) * pageSize,
                    page * pageSize - 1
                ),
            supabase.from("crm_leads")
                .select("id", { count: "exact", head: true }),
            supabase.from("crm_leads")
                .select("id", { count: "exact", head: true })
                .eq("status", "qualified"),
            supabase.from("crm_leads")
                .select("id", { count: "exact", head: true })
                .in("status", activeStatuses)
                .lt("next_follow_up_at", now),
            supabase.from("crm_leads")
                .select("id", { count: "exact", head: true })
                .eq("status", "converted"),
        ]);

    if ([leads, total, qualified, overdue, converted]
        .some(item => item.error)) {
        throw new Error("Unable to load CRM leads.");
    }

    const contactIds = [...new Set(
        (leads.data ?? []).map(lead => lead.contact_id)
    )];

    const contacts = contactIds.length
        ? await supabase.from("crm_contacts")
            .select("id, first_name, last_name, company, email, assigned_agent_id, status")
            .in("id", contactIds)
        : { data: [], error: null };

    if (contacts.error) {
        throw new Error("Unable to load lead contacts.");
    }

    const contactMap = new Map(
        (contacts.data ?? []).map(contact => [
            contact.id,
            contact,
        ])
    );

    const totalPages = Math.max(
        1,
        Math.ceil((leads.count ?? 0) / pageSize)
    );

    function pageUrl(next: number) {
        return `${base}?${new URLSearchParams({
            q,
            status,
            priority,
            interest,
            followup,
            page: String(next),
        })}`;
    }

    return (
        <div className="space-y-6">
            <Link href="/owner-portal/crm" className="text-sm text-[#253471]">
                Back to CRM
            </Link>

            <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                        Sandstone CRM
                    </p>

                    <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
                        Leads
                    </h1>

                    <p className="mt-2 text-sm text-gray-500">
                        Qualify prospects and manage follow-ups.
                    </p>
                </div>

                <Link href={`${base}/new`} className={buttonClass}>
                    + Create lead
                </Link>
            </header>

            <ResultMessage result={filters.result} />

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                    ["Total leads", total.count],
                    ["Qualified", qualified.count],
                    ["Overdue follow-ups", overdue.count],
                    ["Converted", converted.count],
                ].map(([label, count]) => (
                    <div key={label} className={panelClass}>
                        <p className="text-sm text-gray-500">{label}</p>
                        <p className="mt-2 text-3xl font-semibold text-[#253471]">
                            {count ?? 0}
                        </p>
                    </div>
                ))}
            </div>

            <form method="get" className={`${panelClass} space-y-4`}>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
                    <input
                        name="q"
                        defaultValue={q}
                        placeholder="Search lead titles..."
                        aria-label="Search leads"
                        className={fieldClass}
                    />

                    {[
                        ["status", status, statuses],
                        ["priority", priority, priorities],
                        ["interest", interest, interests],
                        ["followup", followup, ["overdue", "scheduled", "none"]],
                    ].map(([name, value, options]) => (
                        <select
                            key={String(name)}
                            name={String(name)}
                            defaultValue={String(value)}
                            aria-label={String(name)}
                            className={fieldClass}
                        >
                            <option value="">All {String(name)}</option>

                            {(options as string[]).map(item => (
                                <option key={item} value={item}>
                                    {item}
                                </option>
                            ))}
                        </select>
                    ))}
                </div>

                <div className="flex items-center gap-4">
                    <button className={buttonClass}>Apply filters</button>

                    <Link href={base} className="text-sm text-gray-500">
                        Clear filters
                    </Link>
                </div>
            </form>

            <div className="overflow-x-auto rounded-xl border bg-white">
                <table className="w-full text-left text-sm">
                    <thead className="border-b bg-[#f8f6f3] text-[#253471]">
                        <tr>
                            {[
                                "Lead", "Contact", "Status",
                                "Priority", "Budget", "Follow-up", "",
                            ].map((label, index) => (
                                <th key={index} className="whitespace-nowrap p-4 font-medium">
                                    {label}
                                </th>
                            ))}
                        </tr>
                    </thead>

                    <tbody className="divide-y">
                        {(leads.data ?? []).map(lead => {
                            const contact = contactMap.get(lead.contact_id);

                            const name = contact
                                ? `${contact.first_name} ${contact.last_name}`.trim()
                                    || contact.company
                                    || contact.email
                                    || "Unnamed contact"
                                : "Contact unavailable";

                            const isOverdue =
                                activeStatuses.includes(lead.status) &&
                                lead.next_follow_up_at &&
                                Date.parse(lead.next_follow_up_at) < Date.now();

                            return (
                                <tr key={lead.id}>
                                    <td className="p-4">
                                        <p className="font-medium text-[#253471]">
                                            {lead.title}
                                        </p>

                                        <p className="mt-1 text-xs text-gray-500">
                                            {lead.source} / {lead.interest}
                                        </p>
                                    </td>

                                    <td className="p-4">
                                        <Link
                                            href={`/owner-portal/crm/contacts/${lead.contact_id}`}
                                            className="text-[#253471] hover:underline"
                                        >
                                            {name}
                                        </Link>

                                        {contact?.status === "archived" && (
                                            <p className="text-xs text-amber-700">
                                                Archived contact
                                            </p>
                                        )}
                                    </td>

                                    <td className="p-4 capitalize">
                                        {lead.status}
                                    </td>

                                    <td className={`p-4 capitalize ${
                                        lead.priority === "urgent"
                                            ? "font-medium text-red-700"
                                            : ""
                                    }`}>
                                        {lead.priority}
                                    </td>

                                    <td className="whitespace-nowrap p-4">
                                        {formatMoney(lead.estimated_budget)}
                                    </td>

                                    <td className="whitespace-nowrap p-4">
                                        {formatDate(lead.next_follow_up_at)}

                                        {isOverdue && (
                                            <p className="text-xs font-medium text-red-700">
                                                Overdue
                                            </p>
                                        )}
                                    </td>

                                    <td className="p-4">
                                        <Link
                                            href={`${base}/${lead.id}`}
                                            className="font-medium text-[#253471] hover:underline"
                                        >
                                            View
                                        </Link>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>

                {!leads.data?.length && (
                    <div className="p-12 text-center">
                        <h2 className="font-semibold text-[#253471]">
                            No matching leads
                        </h2>

                        <p className="mt-2 text-sm text-gray-500">
                            Create a lead or adjust your filters.
                        </p>
                    </div>
                )}
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-4 text-sm">
                <p className="text-gray-500">
                    {leads.count ?? 0} matching leads.
                    Page {page} of {totalPages}.
                </p>

                <div className="flex gap-3">
                    {page > 1 && (
                        <Link href={pageUrl(page - 1)} className="rounded-lg border px-4 py-2">
                            Previous
                        </Link>
                    )}

                    {page < totalPages && (
                        <Link href={pageUrl(page + 1)} className="rounded-lg border px-4 py-2">
                            Next
                        </Link>
                    )}
                </div>
            </footer>
        </div>
    );
}