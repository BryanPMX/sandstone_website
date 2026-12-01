"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export async function updateClientAssignment(formData: FormData) {
    const { supabase } = await requireOwnerSession();

    const id = String(formData.get("client_id") ?? "");
    const agent = String(formData.get("agent_slug") ?? "");
    const expected = String(formData.get("expected_agent") ?? "");

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        throw new Error("Invalid client identifier.");
    }

    const { error } = await supabase.rpc(
        "owner_set_client_assignment",
        {
            p_client_id: id,
            p_agent_slug: agent || null,
            p_expected_agent_slug: expected || null,
        }
    );

    const path = `/owner-portal/clients/${id}`;

    if (error) {
        console.error("Owner assignment failed", error.code);

        redirect(
            `${path}?result=${error.code === "40001"
                ? "conflict"
                : "error"}`
        );
    }

    revalidatePath("/owner-portal");
    revalidatePath("/owner-portal/clients");
    revalidatePath(path);

    redirect(`${path}?result=saved`);
}