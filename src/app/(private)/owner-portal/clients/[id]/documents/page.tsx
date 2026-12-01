import Link from "next/link";
import { notFound } from "next/navigation";
import { getOwnerClient } from "@/lib/supabase/owner-clients";

export const dynamic = "force-dynamic";

export default async function OwnerDocumentsPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    const client = await getOwnerClient(id);

    if (!client) notFound();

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
                    Client documents
                </h1>

                <p className="mt-2 text-sm text-gray-500">
                    Private documents for {client.profile.first_name} {client.profile.last_name}.
                    Downloads are recorded in the administrative audit log.
                </p>
            </header>

            <div className="space-y-3">
                {client.documents.map(document => (
                    <article
                        key={document.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-white p-5"
                    >
                        <div>
                            <h2 className="font-semibold text-[#253471]">
                                {document.title}
                            </h2>

                            <p className="mt-1 text-sm capitalize text-gray-500">
                                {document.category} - {document.status}
                            </p>

                            <p className="mt-1 text-xs text-gray-500">
                                {new Date(document.created_at).toLocaleDateString()}
                            </p>
                        </div>

                        <a
                            href={`/api/owner-portal/documents/${document.id}`}
                            className="rounded-lg bg-[#253471] px-5 py-3 text-sm text-white"
                        >
                            Download PDF
                        </a>
                    </article>
                ))}

                {!client.documents.length && (
                    <p className="rounded-xl border bg-white p-8 text-center text-gray-500">
                        No client documents available.
                    </p>
                )}
            </div>
        </div>
    );
}