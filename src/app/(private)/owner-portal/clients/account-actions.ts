"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

const schema = z.object({
    clientId: z.string().uuid(),
    operation: z.enum(["suspend", "reactivate"]),
    reason: z.string().trim().min(3).max(500),
    expected: z.string().max(80),
    confirmation: z.literal("on"),
});

export type AccountAccessState = {
    success: boolean;
    message: string;
} | null;

export async function updateClientAccountAccess(
    _previousState: AccountAccessState,
    formData: FormData
): Promise<AccountAccessState> {
    const { supabase } = await requireOwnerSession();

    const parsed = schema.safeParse({
        clientId: formData.get("client_id"),
        operation: formData.get("operation"),
        reason: formData.get("reason"),
        expected: formData.get("expected_suspended_at"),
        confirmation: formData.get("confirmation"),
    });

    if (!parsed.success) {
        return {
            success: false,
            message: "Provide a valid reason and confirm the requested change.",
        };
    }

    const { clientId, operation, reason, expected } = parsed.data;

    if (expected && Number.isNaN(Date.parse(expected))) {
        return {
            success: false,
            message: "Invalid account status. Refresh the page.",
        };
    }

    const { error } = await supabase.rpc(
        "owner_update_client_access",
        {
            p_client_id: clientId,
            p_suspend: operation === "suspend",
            p_reason: reason,
            p_expected_suspended_at: expected || null,
        }
    );

    if (error) {
        return {
            success: false,
            message: error.code === "40001"
                ? "Account status changed. Refresh and try again."
                : "Unable to update client account access.",
        };
    }

    revalidatePath(`/owner-portal/clients/${clientId}`);
    revalidatePath("/owner-portal/clients");

    return {
        success: true,
        message: operation === "suspend"
            ? "Client portal access suspended."
            : "Client portal access restored.",
    };
}