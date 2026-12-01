"use server";

import { requireAgentSession } from "@/lib/supabase/agent-session";
import { revalidatePath } from "next/cache";
import type { MoveResult } from "./types";

const UUID =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function moveAgentOpportunity(
    input: {
        id: string;
        stageId: string;
        version: string;
    }
): Promise<MoveResult> {
    const { supabase } = await requireAgentSession();

    if (
        !UUID.test(input.id)
        || !UUID.test(input.stageId)
        || !Number.isFinite(Date.parse(input.version))
    ) {
        return {
            ok: false,
            message: "Invalid opportunity information.",
        };
    }

    const result = await supabase.rpc(
        "crm_agent_manage_opportunity",
        {
            p_operation: "move_stage",
            p_opportunity_id: input.id,
            p_expected_updated_at: input.version,
            p_data: {
                stage_id: input.stageId,
            },
        }
    );

    if (result.error) {
        if (result.error.code === "40001") {
            return {
                ok: false,
                message: "This opportunity has changed. Refresh and try again.",
            };
        }

        if (result.error.code === "42501") {
            return {
                ok: false,
                message: "This opportunity is no longer available to you.",
            };
        }

        return {
            ok: false,
            message: "Unable to move this opportunity.",
        };
    }

    revalidatePath("/agent-portal", "layout");
    revalidatePath("/owner-portal", "layout");

    return {
        ok: true,
        message: "Opportunity stage updated.",
    };
}