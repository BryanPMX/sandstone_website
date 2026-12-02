import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

export async function ClientAccountAccess({
    clientId,
}: {
    clientId: string;
}) {
    const { supabase } = await requireOwnerSession();

    const [suspension, history] = await Promise.all([
        supabase
            .from("client_account_suspensions")
            .select("suspended_at, reason")
            .eq("user_id", clientId)
            .maybeSingle(),

        supabase
            .from("owner_audit_log")
            .select("id, action, details, created_at")
            .eq("target_user_id", clientId)
            .in("action", [
                "client_account_suspended",
                "client_account_reactivated",
            ])
            .order("created_at", { ascending: false })
            .limit(25),
    ]);

    if (suspension.error || history.error) {
        return (
            <section className="rounded-xl border bg-white p-6">
                <h2 className="font-semibold text-[#253471]">
                    Portal access management
                </h2>
                <p role="alert" className="mt-3 text-sm text-red-700">
                    Unable to load account access information.
                </p>
            </section>
        );
    }

    return (
        <section className="rounded-xl border bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold text-[#253471]">
                    Portal access management
                </h2>

                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    suspension.data
                        ? "bg-red-50 text-red-700"
                        : "bg-green-50 text-green-700"
                }`}>
                    {suspension.data
                        ? "Portal suspended"
                        : "No portal suspension"}
                </span>
            </div>

            <p className="mt-3 text-sm text-gray-600">
                Account access restrictions preserve client records,
                documents, transactions, and agent assignments.
            </p>

            {suspension.data && (
                <div className="mt-4 rounded-lg bg-red-50 p-4 text-sm text-red-800">
                    <p className="font-semibold">
                        Suspension reason
                    </p>
                    <p className="mt-2 break-words">
                        {suspension.data.reason}
                    </p>
                    <p className="mt-2">
                        Since: {new Date(
                            suspension.data.suspended_at
                        ).toLocaleString()}
                    </p>
                </div>
            )}

            <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                Administrative access changes are unavailable until
                privileged authorization enforcement is completed.
            </div>

            <div className="mt-6 border-t pt-5">
                <h3 className="text-sm font-semibold text-[#253471]">
                    Account access history
                </h3>

                {!history.data?.length ? (
                    <p className="mt-3 text-sm text-gray-500">
                        No account access changes recorded.
                    </p>
                ) : (
                    <div className="mt-3 space-y-3">
                        {history.data.map((event) => (
                            <div
                                key={event.id}
                                className="rounded-lg border p-4"
                            >
                                <p className="text-sm font-medium text-[#253471]">
                                    {event.action === "client_account_suspended"
                                        ? "Portal access suspended"
                                        : "Portal access restored"}
                                </p>

                                <p className="mt-1 text-xs text-gray-500">
                                    {new Date(event.created_at).toLocaleString()}
                                </p>

                                <p className="mt-2 break-words text-sm text-gray-600">
                                    {event.details?.reason ?? "No reason recorded"}
                                </p>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
}