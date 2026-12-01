"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAgentSession } from "@/lib/supabase/agent-session";

const UUID =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function createAgentOpportunity(formData: FormData) {
    const { supabase } = await requireAgentSession();

    const field = (name: string) =>
        String(formData.get(name) ?? "").trim();

    const leadId = field("lead_id");
    const contactId = field("contact_id");
    const pipelineId = field("pipeline_id");
    const version = field("version");

    const title = field("title");
    const value = field("estimated_value");
    const address = field("property_address");
    const notes = field("notes");
    const closeDate = field("expected_close_date");

    function fail(result: string): never {
        const search = new URLSearchParams({ result });

        if (UUID.test(leadId)) search.set("lead", leadId);
        if (UUID.test(contactId)) search.set("contact", contactId);
        if (UUID.test(pipelineId)) search.set("pipeline", pipelineId);

        redirect(`/agent-portal/crm/opportunities/new?${search}`);
    }

    if (
        !UUID.test(pipelineId)
        || !title
        || title.length > 200
        || address.length > 500
        || notes.length > 20000
        || (value && !/^\d{1,12}(\.\d{1,2})?$/.test(value))
        || (closeDate && !/^\d{4}-\d{2}-\d{2}$/.test(closeDate))
    ) {
        fail("invalid");
    }

    if (leadId) {
        if (
            !UUID.test(leadId)
            || !Number.isFinite(Date.parse(version))
        ) fail("invalid");
    } else if (!UUID.test(contactId)) {
        fail("invalid");
    }

    const data = {
        contact_id: contactId || null,
        lead_id: leadId || null,
        pipeline_id: pipelineId,
        title,
        estimated_value: value || null,
        property_address: address || null,
        notes: notes || null,
        expected_close_date: closeDate || null,
    };

    const response = await supabase.rpc(
        "crm_agent_manage_opportunity",
        {
            p_operation: leadId ? "convert_lead" : "create",
            p_opportunity_id: null,
            p_expected_updated_at: leadId ? version : null,
            p_data: data,
        }
    );

    if (response.error) {
        if (response.error.code === "40001") fail("conflict");
        if (response.error.code === "42501") fail("forbidden");
        if (response.error.code === "P0001") fail("protected");

        fail("error");
    }

    const id = String(response.data ?? "");

    if (!UUID.test(id)) fail("error");

    revalidatePath("/agent-portal", "layout");
    revalidatePath("/owner-portal", "layout");

    redirect(`/agent-portal/crm/opportunities/${id}?result=saved`);
}