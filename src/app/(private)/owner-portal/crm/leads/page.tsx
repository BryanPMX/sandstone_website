import DeleteLeadButton from "./delete-lead-button";
import Link from "next/link";
import {
    getWebsiteLeadSources,
    getWebsiteFormLabel,
    getWebsitePageLabel,
    websiteFormLabels,
} from "@/lib/supabase/crm-lead-sources";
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
        formSource?: string;
        pageSource?: string;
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

    const formSource = Object.keys(websiteFormLabels)
        .includes(filters.formSource ?? "")
        ? filters.formSource! : "";

    const requestedPage = (filters.pageSource ?? "").slice(0, 500);

    const pageSource =
        requestedPage === "__unknown__" ||
        (requestedPage.startsWith("/") &&
         !requestedPage.startsWith("//") &&
         !/[?#\\]/.test(requestedPage))
            ? requestedPage
            : "";

    const hasSourceFilters = Boolean(formSource || pageSource);

    let query = hasSourceFilters
        ? supabase
            .from("crm_leads")
            .select("*,website_source!inner(form_type,page_path)", {
                count: "exact",
            }).is("deleted_at", null)
        : supabase
            .from("crm_leads")
            .select("*", {
                count: "exact",
            }).is("deleted_at", null);

    if (formSource) {
        query = query.eq("website_source.form_type", formSource);
    }

    if (pageSource === "__unknown__") {
        query = query.is("website_source.page_path", null);
    } else if (pageSource) {
        query = query.eq("website_source.page_path", pageSource);
    }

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
                .select("id", { count: "exact", head: true }).is("deleted_at", null),
            supabase.from("crm_leads")
                .select("id", { count: "exact", head: true }).is("deleted_at", null)
                .eq("status", "qualified"),
            supabase.from("crm_leads")
                .select("id", { count: "exact", head: true }).is("deleted_at", null)
                .in("status", activeStatuses)
                .lt("next_follow_up_at", now),
            supabase.from("crm_leads")
                .select("id", { count: "exact", head: true }).is("deleted_at", null)
                .eq("status", "converted"),
        ]);

    if ([leads, total, qualified, overdue, converted]
        .some(item => item.error)) {
        throw new Error("Unable to load CRM leads.");
    }

    const analyticsResult = await supabase.rpc(
        "crm_website_source_analytics"
    );

    if (analyticsResult.error) {
        throw new Error("Unable to load website source analytics.");
    }

    const analytics = (analyticsResult.data ?? []) as {
        dimension: string;
        source_value: string | null;
        submission_count: number;
    }[];

    const formAnalytics = analytics
        .filter(item => item.dimension === "form")
        .sort((a, b) => b.submission_count - a.submission_count);

    const pageAnalytics = analytics
        .filter(item => item.dimension === "page")
        .sort((a, b) => b.submission_count - a.submission_count);

    const websiteTotal = formAnalytics.reduce(
        (sum, item) => sum + Number(item.submission_count),
        0
    );

    const sourceMap = await getWebsiteLeadSources(
        (leads.data ?? []).map(lead => lead.id)
    );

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
            formSource,
            pageSource,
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

                <div className="flex flex-wrap items-center gap-3">
                    <Link
                        href={`${base}/deleted`}
                        className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                    >
                        Deleted Leads
                    </Link>

                    <Link href={`${base}/new`} className={buttonClass}>
                    + Create lead
                </Link>
                </div>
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

            <section className={panelClass}>
                <h2 className="text-lg font-semibold text-[#253471]">
                    Website lead performance
                </h2>

                <p className="mt-1 text-sm text-gray-500">
                    All-time website lead attribution.
                </p>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <div className="rounded-lg bg-[#f8f6f3] p-4">
                        <p className="text-sm text-gray-500">
                            Website leads
                        </p>
                        <p className="mt-2 text-3xl font-semibold text-[#253471]">
                            {websiteTotal}
                        </p>
                    </div>

                    <div className="rounded-lg bg-[#f8f6f3] p-4">
                        <p className="text-sm text-gray-500">
                            Top performing form
                        </p>
                        <p className="mt-2 text-xl font-semibold text-[#253471]">
                            {formAnalytics[0]?.source_value
                                ? websiteFormLabels[formAnalytics[0].source_value]
                                    ?? formAnalytics[0].source_value
                                : "No submissions"}
                        </p>
                    </div>
                </div>

                <div className="mt-6 grid gap-6 lg:grid-cols-2">
                    <div className="space-y-3">
                        <h3 className="font-semibold text-[#253471]">
                            Leads by form
                        </h3>

                        {formAnalytics.map(item => (
                            <div key={item.source_value} className="space-y-1">
                                <div className="flex justify-between gap-3 text-sm">
                                    <span>
                                        {websiteFormLabels[item.source_value ?? ""]
                                            ?? item.source_value
                                            ?? "Not recorded"}
                                    </span>
                                    <span className="font-semibold">
                                        {item.submission_count}
                                    </span>
                                </div>
                                <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                                    <div
                                        className="h-full rounded-full bg-[#253471]"
                                        style={{
                                            width: `${websiteTotal
                                                ? item.submission_count / websiteTotal * 100
                                                : 0}%`,
                                        }}
                                    />
                                </div>
                            </div>
                        ))}

                        {!formAnalytics.length && (
                            <p className="text-sm text-gray-500">
                                No website submissions yet.
                            </p>
                        )}
                    </div>

                    <div className="space-y-3">
                        <h3 className="font-semibold text-[#253471]">
                            Top originating pages
                        </h3>

                        {pageAnalytics.slice(0, 10).map(item => (
                            <div
                                key={item.source_value ?? "__unknown__"}
                                className="flex justify-between gap-4 border-b pb-2 text-sm"
                            >
                                <span className="break-all">
                                    {item.source_value === "/"
                                        ? "Homepage"
                                        : item.source_value ?? "Not recorded"}
                                </span>
                                <span className="font-semibold text-[#253471]">
                                    {item.submission_count}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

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

                <div className="grid gap-3 md:grid-cols-2">
                    <select
                        name="formSource"
                        defaultValue={formSource}
                        aria-label="Form source"
                        className={fieldClass}
                    >
                        <option value="">All website forms</option>

                        {Object.entries(websiteFormLabels).map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </select>

                    <select
                        name="pageSource"
                        defaultValue={pageSource}
                        aria-label="Originating page"
                        className={fieldClass}
                    >
                        <option value="">All originating pages</option>

                        {pageAnalytics.map(item => (
                            <option
                                key={item.source_value ?? "__unknown__"}
                                value={item.source_value ?? "__unknown__"}
                            >
                                {item.source_value === "/"
                                    ? "Homepage"
                                    : item.source_value ?? "Not recorded"}
                            </option>
                        ))}
                    </select>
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
                                "Lead", "Contact", "Form Source", "Page Source", "Status",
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
                            const source = sourceMap.get(lead.id);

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

                                    <td className="p-4">
                                        {source
                                            ? getWebsiteFormLabel(source)
                                            : "Not recorded"}
                                    </td>

                                    <td className="p-4">
                                        <p className="font-medium text-[#253471]">
                                            {source
                                                ? getWebsitePageLabel(source)
                                                : "Not recorded"}
                                        </p>

                                        {source?.page_path && (
                                            <p className="mt-1 break-all text-xs text-gray-500">
                                                {source.page_path}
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
                                        <div className="flex items-center gap-4 whitespace-nowrap">
                                            <Link
                                            href={`${base}/${lead.id}`}
                                            className="font-medium text-[#253471] hover:underline"
                                        >
                                            View
                                        </Link>

                                            <DeleteLeadButton
                                                id={lead.id}
                                                version={lead.updated_at}
                                                title={lead.title}
                                                compact
                                            />
                                        </div>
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