"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export async function manageOwnerOperation(formData: FormData) {
    const { supabase } = await requireOwnerSession();

    const entity = String(formData.get("entity") ?? "");
    const id = String(formData.get("id") ?? "");
    const operation = String(formData.get("operation") ?? "");
    const version = String(formData.get("version") ?? "");
    const value = String(formData.get("value") ?? "");
    const appointment = String(formData.get("appointment") ?? "");
    const offset = String(formData.get("offset") ?? "");

    const base = "/owner-portal/operations/manage";

    const allowed: Record<string, string[]> = {
        showing: [
            "confirm", "reschedule", "decline",
            "cancel", "complete",
        ],
        journey: ["start", "advance", "reopen"],
        task: ["set_status"],
        document: ["set_status"],
    };

    if (
        !Object.hasOwn(allowed, entity) ||
        !allowed[entity].includes(operation) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ) {
        redirect(`${base}?result=invalid`);
    }

    if (!(entity === "journey" && operation === "start")) {
        if (!version || !Number.isFinite(Date.parse(version))) {
            redirect(`${base}?result=invalid`);
        }
    }

    let appointmentIso: string | null = null;

    if (["confirm", "reschedule"].includes(operation)) {
        if (
            !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(appointment) ||
            !["-07:00", "-06:00"].includes(offset)
        ) {
            redirect(`${base}?result=invalid`);
        }

        const date = new Date(`${appointment}:00${offset}`);

        if (
            !Number.isFinite(date.getTime()) ||
            date.getTime() <= Date.now()
        ) {
            redirect(`${base}?result=invalid`);
        }

        appointmentIso = date.toISOString();
    }

    const result = await supabase.rpc("owner_manage_operation", {
        p_entity: entity,
        p_id: id,
        p_operation: operation,
        p_expected_updated_at: version || null,
        p_value: value || null,
        p_appointment: appointmentIso,
    });

    if (result.error) {
        console.error("Owner operation failed", {
            entity,
            operation,
            code: result.error.code,
        });

        redirect(
            `${base}?result=${
                result.error.code === "40001"
                    ? "conflict"
                    : "error"
            }`
        );
    }

    revalidatePath("/owner-portal", "layout");
    revalidatePath("/agent-portal", "layout");
    revalidatePath("/client-portal", "layout");

    redirect(`${base}?result=saved`);
}