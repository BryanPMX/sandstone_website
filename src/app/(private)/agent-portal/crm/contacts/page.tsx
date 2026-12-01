import Link from "next/link";
import { requireAgentSession } from "@/lib/supabase/agent-session";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

const contactTypes = [
    "prospect",
    "buyer",
    "seller",
    "buyer_seller",
    "past_client",
    "other",
];

type Contact = {
    id: string;
    client_user_id: string | null;
    first_name: string;
    last_name: string;
    email: string | null;
    phone: string | null;
    company: string | null;
    contact_type: string;
    status: string;
    source: string;
    updated_at: string;
};

export default async function AgentContactsPage({
    searchParams,
}: {
    searchParams: Promise<{
        q?: string;
        type?: string;
        status?: string;
        page?: string;
    }>;
}) {
    const { supabase, user } = await requireAgentSession();
    const params = await searchParams;

    const q = (params.q ?? "")
        .trim()
        .slice(0, 100)
        .replace(/[,%_*()"\\]/g, " ");

    const type = contactTypes.includes(params.type ?? "")
        ? params.type!
        : "";

    const status = ["active", "inactive"].includes(
        params.status ?? ""
    ) ? params.status! : "";

    const requestedPage = Number(params.page ?? "1");

    const page = Number.isSafeInteger(requestedPage)
        ? Math.min(10000, Math.max(1, requestedPage))
        : 1;

    const offset = (page - 1) * PAGE_SIZE;

    let query = supabase
        .from("crm_contacts")
        .select(
            "id, client_user_id, first_name, last_name, email, phone, company, contact_type, status, source, updated_at",
            { count: "exact" }
        )
        .eq("assigned_agent_id", user.id)
        .neq("status", "archived");

    if (q) {
        query = query.or(
            [
                `first_name.ilike.%${q}%`,
                `last_name.ilike.%${q}%`,
                `email.ilike.%${q}%`,
                `phone.ilike.%${q}%`,
                `company.ilike.%${q}%`,
            ].join(",")
        );
    }

    if (type) query = query.eq("contact_type", type);
    if (status) query = query.eq("status", status);

    const result = await query
        .order("last_name", { ascending: true })
        .order("first_name", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

    if (result.error) {
        throw new Error("Unable to load assigned contacts.");
    }

    const contacts = (result.data ?? []) as Contact[];

    const total = result.count ?? 0;

    const totalPages = Math.max(
        1,
        Math.ceil(total / PAGE_SIZE)
    );

    function pageLink(nextPage: number) {
        const search = new URLSearchParams();

        if (q) search.set("q", q);
        if (type) search.set("type", type);
        if (status) search.set("status", status);

        search.set("page", String(nextPage));

        return `/agent-portal/crm/contacts?${search}`;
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
                    My contacts
                </h1>

                <p className="mt-2 text-sm text-white/75">
                    View and manage your assigned relationships.
                </p>
            </header>

            <section className="rounded-xl border bg-white p-5">
                <form
                    method="get"
                    className="grid items-end gap-4 md:grid-cols-4"
                >
                    <label className="text-sm font-medium">
                        Search contacts

                        <input
                            name="q"
                            defaultValue={q}
                            maxLength={100}
                            placeholder="Name, email or phone"
                            className="mt-1 w-full rounded-lg border px-3 py-2.5"
                        />
                    </label>

                    <label className="text-sm font-medium">
                        Contact type

                        <select
                            name="type"
                            defaultValue={type}
                            className="mt-1 w-full rounded-lg border bg-white px-3 py-2.5"
                        >
                            <option value="">All types</option>

                            {contactTypes.map(item => (
                                <option key={item} value={item}>
                                    {item.replaceAll("_", " ")}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className="text-sm font-medium">
                        Status

                        <select
                            name="status"
                            defaultValue={status}
                            className="mt-1 w-full rounded-lg border bg-white px-3 py-2.5"
                        >
                            <option value="">All statuses</option>
                            <option value="active">Active</option>
                            <option value="inactive">Inactive</option>
                        </select>
                    </label>

                    <div className="flex items-center gap-3">
                        <button
                            type="submit"
                            className="rounded-lg bg-[#253471] px-4 py-2.5 text-sm text-white"
                        >
                            Search
                        </button>

                        <Link
                            href="/agent-portal/crm/contacts"
                            className="text-sm text-gray-500"
                        >
                            Reset
                        </Link>
                    </div>
                </form>
            </section>

            <section className="overflow-hidden rounded-xl border bg-white">
                <div className="flex items-center justify-between border-b p-5">
                    <h2 className="font-semibold text-[#253471]">
                        Assigned contacts
                    </h2>

                    <span className="text-sm text-gray-500">
                        {total} contacts
                    </span>
                </div>

                <div className="divide-y">
                    {contacts.map(contact => {
                        const name =
                            `${contact.first_name} ${contact.last_name}`.trim()
                            || contact.company
                            || "Unnamed contact";

                        return (
                            <Link
                                key={contact.id}
                                href={`/agent-portal/crm/contacts/${contact.id}`}
                                className="flex flex-wrap items-center justify-between gap-4 p-5 hover:bg-[#f8f6f3]"
                            >
                                <div className="flex items-center gap-4">
                                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#253471] text-sm font-semibold text-white">
                                        {name.slice(0, 1).toUpperCase()}
                                    </div>

                                    <div>
                                        <p className="font-semibold text-[#253471]">
                                            {name}
                                        </p>

                                        <p className="mt-1 text-sm text-gray-500">
                                            {contact.email
                                                || contact.phone
                                                || "No contact details"}
                                        </p>

                                        {contact.client_user_id && (
                                            <p className="mt-1 text-xs text-[#8b7355]">
                                                Registered portal client
                                            </p>
                                        )}
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-3">
                                    <span className="rounded-full bg-[#f8f6f3] px-3 py-1 text-xs capitalize text-[#8b7355]">
                                        {contact.contact_type.replaceAll("_", " ")}
                                    </span>

                                    <span className={`rounded-full px-3 py-1 text-xs capitalize ${
                                        contact.status === "active"
                                            ? "bg-green-50 text-green-800"
                                            : "bg-gray-100 text-gray-600"
                                    }`}>
                                        {contact.status}
                                    </span>

                                    <span className="text-sm font-medium text-[#253471]">
                                        View contact
                                    </span>
                                </div>
                            </Link>
                        );
                    })}

                    {!contacts.length && (
                        <div className="p-12 text-center">
                            <h3 className="font-medium text-[#253471]">
                                No matching contacts
                            </h3>

                            <p className="mt-2 text-sm text-gray-500">
                                Contacts assigned to you by the owner
                                will appear here.
                            </p>
                        </div>
                    )}
                </div>

                <footer className="flex items-center justify-between border-t p-5">
                    <p className="text-sm text-gray-500">
                        Page {page} of {totalPages}
                    </p>

                    <div className="flex gap-3">
                        {page > 1 && (
                            <Link
                                href={pageLink(page - 1)}
                                className="rounded-lg border px-4 py-2 text-sm"
                            >
                                Previous
                            </Link>
                        )}

                        {page < totalPages && (
                            <Link
                                href={pageLink(page + 1)}
                                className="rounded-lg border px-4 py-2 text-sm"
                            >
                                Next
                            </Link>
                        )}
                    </div>
                </footer>
            </section>
        </div>
    );
}