import Link from "next/link";
import { notFound } from "next/navigation";
import { getOwnerClient } from "@/lib/supabase/owner-clients";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export const dynamic = "force-dynamic";

export default async function OwnerActivityPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    const { supabase } = await requireOwnerSession();
    const client = await getOwnerClient(id);

    if (!client) notFound();

    const audit = await supabase.from("owner_audit_log")
        .select("id, action, created_at")
        .eq("target_user_id", id)
        .order("created_at", { ascending: false })
        .limit(200);

    if (audit.error) {
        throw new Error(audit.error.message);
    }

    const events = [
        {
            id: "registration",
            type: "Account",
            title: "Client profile created",
            date: client.profile.created_at,
        },

        ...client.saved.map((row, index) => ({
            id: `saved-${index}`,
            type: "Property",
            title: `Saved property ${row.listing_id}`,
            date: row.created_at,
        })),

        ...client.showings.map(row => ({
            id: `showing-${row.id}`,
            type: "Showing",
            title: `Requested showing: ${row.listing_id}`,
            date: row.requested_at,
        })),

        ...client.documents.map(row => ({
            id: `document-${row.id}`,
            type: "Document",
            title: row.title,
            date: row.created_at,
        })),

        ...client.notes.map(row => ({
            id: `note-${row.id}`,
            type: "Private note",
            title: row.title || "Private note created",
            date: row.created_at,
        })),

        ...client.conversations.map(row => ({
            id: `conversation-${row.id}`,
            type: "Communication",
            title: `Conversation with ${row.agent_slug}`,
            date: row.created_at,
        })),

        ...(audit.data ?? []).map(row => ({
            id: `audit-${row.id}`,
            type: "Administration",
            title: row.action.replaceAll("_", " "),
            date: row.created_at,
        })),
    ].filter(row => row.date)
        .sort((a, b) =>
            new Date(b.date).getTime() -
            new Date(a.date).getTime()
        );

    return (
        <div className="space-y-6">
            <Link
                href={`/owner-portal/clients/${id}`}
                className="text-sm text-[#253471] hover:underline"
            >
                Back to client record
            </Link>

            <header>
                <h1 className="text-3xl font-semibold text-[#253471]">
                    Client activity
                </h1>

                <p className="mt-2 text-sm text-gray-500">
                    Chronological history of available client records and administrative events.
                </p>
            </header>

            <section className="rounded-xl border bg-white p-6">
                <div className="ml-2 border-l-2 border-[#b79678]">
                    {events.map(event => (
                        <article
                            key={event.id}
                            className="relative pb-6 pl-6"
                        >
                            <span className="absolute -left-[7px] top-1 h-3 w-3 rounded-full bg-[#253471]" />

                            <p className="text-xs uppercase tracking-wide text-[#8b7355]">
                                {event.type}
                            </p>

                            <h2 className="mt-1 font-medium capitalize text-[#253471]">
                                {event.title}
                            </h2>

                            <p className="mt-1 text-xs text-gray-500">
                                {new Date(event.date).toLocaleString()}
                            </p>
                        </article>
                    ))}
                </div>
            </section>
        </div>
    );
}