import "server-only";

import Link from "next/link";
import { PhoneOff } from "lucide-react";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export async function DoNotCallWarning({
    contactId,
    compact = false,
}: {
    contactId: string;
    compact?: boolean;
}) {
    const { supabase } = await requireOwnerSession();

    const { data, error } = await supabase.rpc(
        "dnc_check_contact",
        { p_contact_id: contactId }
    );

    if (!error && data === false) {
        return null;
    }

    const unavailable = Boolean(error) || data !== true;

    const label = unavailable
        ? "CALL STATUS UNAVAILABLE"
        : "DO NOT CALL";

    if (compact) {
        return (
            <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">
                <PhoneOff className="h-3 w-3" />
                {label}
            </span>
        );
    }

    return (
        <section
            role="status"
            className="my-4 rounded-xl border border-red-300 bg-red-50 p-4 text-red-800"
        >
            <div className="flex items-center gap-2 font-semibold">
                <PhoneOff className="h-5 w-5" />
                {label}
            </div>

            <p className="mt-2 text-sm">
                {unavailable
                    ? "Calling restrictions could not be verified. Do not call until verified."
                    : "This contact has a calling restriction or no valid callable phone number. Do not call."}
            </p>

            <Link
                href="/owner-portal/do-not-call"
                className="mt-3 inline-block text-sm font-semibold underline"
            >
                View Do Not Call List
            </Link>
        </section>
    );
}