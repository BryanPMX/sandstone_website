import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getOwnerClient } from "@/lib/supabase/owner-clients";

export const dynamic = "force-dynamic";

type Props = {
    params: Promise<{ id: string }>;
    searchParams: Promise<{
        conversation?: string;
        page?: string;
    }>;
};

export default async function OwnerCommunicationsPage({
    params,
    searchParams,
}: Props) {
    const { id } = await params;
    const filters = await searchParams;
    const { supabase } = await requireOwnerSession();

    const client = await getOwnerClient(id);
    if (!client) notFound();

    const conversations = client.conversations;

    const selected = filters.conversation
        ? conversations.find(row => row.id === filters.conversation)
        : conversations[0];

    if (filters.conversation && !selected) notFound();

    const rawPage = Number(filters.page ?? "1");

    const page = Number.isSafeInteger(rawPage)
        ? Math.min(100000, Math.max(1, rawPage))
        : 1;

    const pageSize = 50;
    const offset = (page - 1) * pageSize;

    const messages = selected
        ? await supabase.from("messages")
            .select("id, sender_id, body, created_at", {
                count: "exact",
            })
            .eq("conversation_id", selected.id)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .range(offset, offset + pageSize - 1)
        : { data: [], count: 0, error: null };

    if (messages.error) {
        throw new Error(messages.error.message);
    }

    const rows = messages.data ?? [];

    const senderIds = Array.from(
        new Set(rows.map(row => row.sender_id))
    );

    const senders = senderIds.length
        ? await supabase.from("profiles")
            .select("id, first_name, last_name")
            .in("id", senderIds)
        : { data: [], error: null };

    if (senders.error) {
        throw new Error(senders.error.message);
    }

    const names = new Map(
        (senders.data ?? []).map(row => [
            row.id,
            `${row.first_name ?? ""} ${row.last_name ?? ""}`.trim(),
        ])
    );

    const base = `/owner-portal/clients/${id}/communications`;

    const totalPages = Math.max(
        1,
        Math.ceil((messages.count ?? 0) / pageSize)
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
                <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                    Communication oversight
                </p>

                <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
                    Client communications
                </h1>

                <p className="mt-2 text-sm text-gray-500">
                    Read-only conversation history for {client.profile.first_name} {client.profile.last_name}.
                </p>
            </header>

            <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
                <aside className="rounded-xl border bg-white p-4">
                    <h2 className="font-semibold text-[#253471]">
                        Conversations
                    </h2>

                    <div className="mt-4 space-y-2">
                        {conversations.map(row => (
                            <Link
                                key={row.id}
                                href={`${base}?conversation=${row.id}`}
                                className={`block rounded-lg p-3 text-sm ${
                                    selected?.id === row.id
                                        ? "bg-[#253471] text-white"
                                        : "bg-[#f8f6f3]"
                                }`}
                            >
                                <p className="font-medium capitalize">
                                    {row.agent_slug.replaceAll("-", " ")}
                                </p>

                                <p className="mt-1 text-xs capitalize">
                                    {row.status}
                                </p>
                            </Link>
                        ))}

                        {!conversations.length && (
                            <p className="text-sm text-gray-500">
                                No conversations.
                            </p>
                        )}
                    </div>
                </aside>

                <section className="rounded-xl border bg-white p-5">
                    <div className="flex items-center justify-between">
                        <h2 className="font-semibold text-[#253471]">
                            Message history
                        </h2>

                        <span className="text-xs text-gray-500">
                            {messages.count ?? 0} messages
                        </span>
                    </div>

                    <div className="mt-5 space-y-4">
                        {[...rows].reverse().map(message => {
                            const isClient = message.sender_id === id;

                            return (
                                <div
                                    key={message.id}
                                    className={`flex ${
                                        isClient
                                            ? "justify-start"
                                            : "justify-end"
                                    }`}
                                >
                                    <div className={`max-w-[85%] rounded-xl p-4 ${
                                        isClient
                                            ? "bg-[#f8f6f3]"
                                            : "bg-[#253471] text-white"
                                    }`}>
                                        <p className="text-xs font-semibold">
                                            {names.get(message.sender_id)
                                                || (isClient ? "Client" : "Staff member")}
                                        </p>

                                        <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                                            {message.body}
                                        </p>

                                        <p className="mt-2 text-[11px] opacity-70">
                                            {new Date(message.created_at).toLocaleString()}
                                        </p>
                                    </div>
                                </div>
                            );
                        })}

                        {!rows.length && (
                            <p className="py-10 text-center text-sm text-gray-500">
                                No messages on this page.
                            </p>
                        )}
                    </div>

                    {selected && (
                        <div className="mt-6 flex items-center justify-between border-t pt-4 text-sm">
                            {page > 1 ? (
                                <Link href={`${base}?conversation=${selected.id}&page=${page - 1}`}>
                                    Newer messages
                                </Link>
                            ) : <span />}

                            <span className="text-gray-500">
                                Page {page} of {totalPages}
                            </span>

                            {page < totalPages ? (
                                <Link href={`${base}?conversation=${selected.id}&page=${page + 1}`}>
                                    Older messages
                                </Link>
                            ) : <span />}
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}