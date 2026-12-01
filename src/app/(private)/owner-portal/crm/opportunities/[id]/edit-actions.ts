"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function editOpportunity(formData: FormData) {
    const { supabase } = await requireOwnerSession();

    const id = String(formData.get("id") ?? "");
    const version = String(formData.get("version") ?? "");

    if (!uuid.test(id)) {
        redirect("/owner-portal/crm/board");
    }

    const path = `/owner-portal/crm/opportunities/${id}`;

    if (!version || !Number.isFinite(Date.parse(version))) {
        redirect(`${path}?result=invalid`);
    }

    const fields = [
        "title",
        "estimated_value",
        "estimated_commission",
        "expected_close_date",
        "property_address",
        "listing_id",
        "notes",
    ] as const;

    const data: Record<string, string> = {};

    for (const field of fields) {
        const value = formData.get(field);

        if (typeof value !== "string") {
            redirect(`${path}?result=invalid`);
        }

        data[field] = value.trim();
    }

    if (
        !data.title ||
        data.title.length > 200 ||
        data.property_address.length > 500 ||
        data.listing_id.length > 200 ||
        data.notes.length > 20000
    ) {
        redirect(`${path}?result=invalid`);
    }

    for (const field of [
        "estimated_value",
        "estimated_commission",
    ]) {
        if (!data[field]) continue;

        if (
            !/^\d{1,12}(\.\d{1,2})?$/.test(data[field]) ||
            Number(data[field]) > 999999999999.99
        ) {
            redirect(`${path}?result=invalid`);
        }
    }

    const { error } = await supabase.rpc(
        "crm_edit_opportunity",
        {
            p_opportunity_id: id,
            p_expected_updated_at: version,
            p_data: data,
        }
    );

    if (error) {
        const result =
            error.code === "40001"
                ? "conflict"
                : error.code === "P0001"
                    ? "protected"
                    : "error";

        redirect(`${path}?result=${result}`);
    }

    revalidatePath("/owner-portal", "layout");
    revalidatePath("/agent-portal", "layout");

    redirect(`${path}?result=saved`);
}