"use server";

import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import type { MovementRequest } from "./types";

const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function moveOpportunity(input: MovementRequest) {
    const { supabase } = await requireOwnerSession();

    if (
        !input ||
        typeof input.opportunityId !== "string" ||
        typeof input.stageId !== "string" ||
        typeof input.version !== "string" ||
        typeof input.reason !== "string" ||
        typeof input.confirmed !== "boolean" ||
        !uuid.test(input.opportunityId) ||
        !uuid.test(input.stageId) ||
        !Number.isFinite(Date.parse(input.version)) ||
        !["move_stage", "reopen"].includes(input.operation) ||
        input.reason.length > 5000
    ) {
        return {
            ok: false,
            message: "Invalid movement request.",
        };
    }

    const { error } = await supabase.rpc(
        "crm_manage_opportunity",
        {
            p_operation: input.operation,
            p_opportunity_id: input.opportunityId,
            p_expected_updated_at: input.version,
            p_data: {
                stage_id: input.stageId,
                confirmed: input.confirmed,
                reason: input.reason.trim(),
            },
        }
    );

    if (error) {
        console.error("Opportunity movement failed", error.code);

        return {
            ok: false,
            message:
                error.code === "40001"
                    ? "This opportunity changed. Refresh the board and try again."
                    : error.code === "P0001"
                        ? "Movement blocked by pipeline or transaction safeguards."
                        : "Unable to move the opportunity.",
        };
    }

    revalidatePath("/owner-portal", "layout");

    return {
        ok: true,
        message: "Opportunity updated.",
    };
}