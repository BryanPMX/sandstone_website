import Link from "next/link";
import { ArrowLeft, RotateCcw, Trash2 } from "lucide-react";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { setLeadDeleted } from "../actions";
import { ResultMessage } from "../components";

export const dynamic = "force-dynamic";

export const metadata = {
    title: "Deleted Leads | Sandstone Business Portal",
};

const base = "/owner-portal/crm/leads";
const pageSize = 25;

type DeletedLead = {
    id: string;
    title: string;
    status: string;
    source: string;
    updated_at: string;
    deleted_at: string;
    deletion_reason: string | null;
};

export default async function DeletedLeadsPage({
    searchParams,
}: {
    searchParams: Promise<{
        page?: string;
        result?: string;
    }>;
}) {
    const { supabase } = await requireOwnerSession();
    const params = await searchParams;

    const requestedPage = Number(params.page ?? "1");

    const page =
        Number.isSafeInteger(requestedPage) &&
        requestedPage > 0 &&
        requestedPage <= 100000
            ? requestedPage
            : 1;

    const { data, count, error } = await supabase
        .from("crm_leads")
        .select(
            "id,title,status,source,updated_at,deleted_at,deletion_reason",
            { count: "exact" }
        )
        .not("deleted_at", "is", null)
        .order("deleted_at", { ascending: false })
        .order("id", { ascending: false })
        .range(
            (page - 1) * pageSize,
            page * pageSize - 1
        );

    if (error) {
        throw new Error("Unable to load deleted leads.");
    }

    const leads = (data ?? []) as DeletedLead[];
    const total = count ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));

    return (
        <div className="space-y-6">
            <Link
                href={base}
                className="inline-flex items-center gap-2 text-sm font-medium text-[#253471] hover:underline"
            >
                <ArrowLeft size={16} />
                Back to Leads
            </Link>

            <header>
                <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                    Sandstone CRM
                </p>

                <h1 className="mt-2 flex items-center gap-3 text-3xl font-semibold text-[#253471]">
                    <Trash2 size={24} />
                    Deleted Leads
                </h1>

                <p className="mt-2 text-sm text-gray-500">
                    Review and restore leads removed from the active CRM.
                </p>
            </header>

            <ResultMessage result={params.result} />

            <div className="rounded-xl border border-gray-200 bg-white p-5">
                <p className="text-sm text-gray-500">
                    Total deleted leads
                </p>

                <p className="mt-2 text-3xl font-semibold text-[#253471]">
                    {total}
                </p>
            </div>

            {leads.length === 0 ? (
                <div className="rounded-xl border border-gray-200 bg-white p-12 text-center">
                    <Trash2
                        size={32}
                        className="mx-auto text-gray-400"
                    />

                    <h2 className="mt-4 font-semibold text-gray-900">
                        {total === 0
                            ? "No deleted leads"
                            : "No leads on this page"}
                    </h2>

                    <p className="mt-2 text-sm text-gray-500">
                        Deleted leads will appear here and can be restored.
                    </p>
                </div>
            ) : (
                <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                    <table className="w-full text-left text-sm">
                        <thead className="border-b bg-gray-50 text-gray-600">
                            <tr>
                                <th className="p-4">Lead</th>
                                <th className="p-4">Previous status</th>
                                <th className="p-4">Deleted on</th>
                                <th className="p-4">Reason</th>
                                <th className="p-4">Action</th>
                            </tr>
                        </thead>

                        <tbody className="divide-y divide-gray-100">
                            {leads.map((lead) => (
                                <tr key={lead.id}>
                                    <td className="p-4">
                                        <p className="font-medium text-[#253471]">
                                            {lead.title}
                                        </p>

                                        <p className="mt-1 text-xs text-gray-500">
                                            {lead.source}
                                        </p>
                                    </td>

                                    <td className="p-4 capitalize">
                                        {lead.status.replaceAll("_", " ")}
                                    </td>

                                    <td className="whitespace-nowrap p-4">
                                        {new Intl.DateTimeFormat("en-US", {
                                            dateStyle: "medium",
                                            timeStyle: "short",
                                            timeZone: "America/Denver",
                                        }).format(new Date(lead.deleted_at))}
                                        {" MT"}
                                    </td>

                                    <td className="max-w-xs break-words p-4 text-gray-600">
                                        {lead.deletion_reason || "No reason provided"}
                                    </td>

                                    <td className="p-4">
                                        <form action={setLeadDeleted}>
                                            <input
                                                type="hidden"
                                                name="lead_id"
                                                value={lead.id}
                                            />

                                            <input
                                                type="hidden"
                                                name="version"
                                                value={lead.updated_at}
                                            />

                                            <input
                                                type="hidden"
                                                name="operation"
                                                value="restore"
                                            />

                                            <input
                                                type="hidden"
                                                name="confirm"
                                                value="yes"
                                            />

                                            <button
                                                type="submit"
                                                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-green-200 bg-green-50 px-3 py-2 font-medium text-green-800 hover:bg-green-100"
                                            >
                                                <RotateCcw size={15} />
                                                Restore Lead
                                            </button>
                                        </form>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            <div className="flex items-center justify-between text-sm">
                <span className="text-gray-500">
                    Page {page} of {totalPages}
                </span>

                <div className="flex gap-3">
                    {page > 1 && (
                        <Link
                            href={`${base}/deleted?page=${page - 1}`}
                            className="rounded-lg border px-4 py-2"
                        >
                            Previous
                        </Link>
                    )}

                    {page < totalPages && (
                        <Link
                            href={`${base}/deleted?page=${page + 1}`}
                            className="rounded-lg border px-4 py-2"
                        >
                            Next
                        </Link>
                    )}
                </div>
            </div>
        </div>
    );
}