import { PhoneOff } from "lucide-react";
import type { ClientCallStatus } from "@/lib/supabase/client-call-status";

export default function ClientCallWarning({
    status,
    compact = false,
}: {
    status: ClientCallStatus;
    compact?: boolean;
}) {
    if (status === "not_listed") return null;

    const unavailable = status === "unavailable";

    return (
        <div
            role="status"
            className={
                compact
                    ? "mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800"
                    : "rounded-xl border border-red-300 bg-red-50 p-5 text-red-800"
            }
        >
            <div className="flex items-center gap-2">
                <PhoneOff
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0"
                />

                <span className="text-sm font-bold">
                    {unavailable
                        ? "CALL STATUS UNAVAILABLE"
                        : "DO NOT CALL"}
                </span>
            </div>

            <p className="mt-2 text-xs leading-relaxed">
                {unavailable
                    ? "Calling status could not be verified. Do not call until verified."
                    : "An active calling restriction or invalid phone number was found. Do not contact this client by phone."}
            </p>
        </div>
    );
}