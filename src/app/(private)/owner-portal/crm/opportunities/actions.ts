"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function createOpportunity(formData: FormData) {
    const { supabase } = await requireOwnerSession();

    const read = (key: string) =>
        String(formData.get(key) ?? "").trim();

    const contactId = read("contact_id");
    const pipelineId = read("pipeline_id");
    const stageId = read("stage_id");

    const title = read("title");
    const value = read("estimated_value");
    const commission = read("estimated_commission");
    const closeDate = read("expected_close_date");
    const address = read("property_address");
    const notes = read("notes");

    const params = new URLSearchParams();

    if (uuid.test(contactId)) {
        params.set("contact", contactId);
    }

    if (uuid.test(pipelineId)) {
        params.set("pipeline", pipelineId);
    }

    function fail(result: string): never {
        params.set("result", result);

        redirect(
            `/owner-portal/crm/opportunities/new?${params.toString()}`
        );
    }

    const validMoney = (input: string) =>
        input === "" ||
        (
            /^\d{1,12}(\.\d{1,2})?$/.test(input) &&
            Number(input) <= 999999999999.99
        );

    if (
        !uuid.test(contactId) ||
        !uuid.test(pipelineId) ||
        !uuid.test(stageId) ||
        !title ||
        title.length > 200 ||
        address.length > 500 ||
        notes.length > 20000 ||
        !validMoney(value) ||
        !validMoney(commission)
    ) {
        fail("invalid");
    }

    if (closeDate) {
        const parsed = new Date(`${closeDate}T00:00:00Z`);

        if (
            !/^\d{4}-\d{2}-\d{2}$/.test(closeDate) ||
            !Number.isFinite(parsed.getTime()) ||
            parsed.toISOString().slice(0, 10) !== closeDate
        ) {
            fail("invalid");
        }
    }

    const { data: opportunityId, error } = await supabase.rpc(
        "crm_manage_opportunity",
        {
            p_operation: "create",
            p_opportunity_id: null,
            p_expected_updated_at: null,
            p_data: {
                contact_id: contactId,
                pipeline_id: pipelineId,
                stage_id: stageId,
                title,
                estimated_value: value || null,
                estimated_commission: commission || null,
                expected_close_date: closeDate || null,
                property_address: address || null,
                notes: notes || null,
            },
        }
    );

    if (error) {
        console.error("Opportunity creation failed", error.code);

        fail(
            error.code === "23505" ? "duplicate" :
            error.code === "P0001" ? "protected" :
            "error"
        );
    }

    if (
        typeof opportunityId !== "string" ||
        !uuid.test(opportunityId)
    ) {
        fail("error");
    }

    revalidatePath("/owner-portal", "layout");

    redirect(
        `/owner-portal/crm/board?pipeline=${pipelineId}&result=created`
    );
}