"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

const base = "/owner-portal/crm/leads";

const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const operations = [
    "create",
    "edit",
    "set_status",
    "schedule_follow_up",
    "clear_follow_up",
    "record_interaction",
    "convert",
];

export async function manageLead(formData: FormData) {
    const { supabase } = await requireOwnerSession();

    const read = (key: string) =>
        String(formData.get(key) ?? "").trim();

    const operation = read("operation");
    const id = read("lead_id");
    const version = read("version");

    if (!operations.includes(operation)) {
        redirect(`${base}?result=invalid`);
    }

    const destination =
        operation === "create"
            ? `${base}/new`
            : uuidPattern.test(id)
                ? `${base}/${id}`
                : base;

    if (
        operation !== "create" &&
        (!uuidPattern.test(id) ||
            !Number.isFinite(Date.parse(version)))
    ) {
        redirect(`${destination}?result=invalid`);
    }

    const data: Record<string, string> = {};

    if (operation === "create" || operation === "edit") {
        for (const key of [
            "title",
            "source",
            "interest",
            "priority",
            "estimated_budget",
            "notes",
        ]) {
            data[key] = read(key);
        }
    }

    if (operation === "create") {
        data.contact_id = read("contact_id");

        if (!uuidPattern.test(data.contact_id)) {
            redirect(`${destination}?result=invalid`);
        }
    }

    if (operation === "set_status") {
        data.status = read("status");
    }

    if (operation === "schedule_follow_up") {
        const date = read("follow_up_at");
        const offset = read("offset");

        if (
            !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date) ||
            !["-07:00", "-06:00"].includes(offset)
        ) {
            redirect(`${destination}?result=invalid`);
        }

        const followUp = new Date(`${date}:00${offset}`);

        if (
            !Number.isFinite(followUp.getTime()) ||
            followUp.getTime() <= Date.now()
        ) {
            redirect(`${destination}?result=invalid`);
        }

        const mountainTime = new Intl.DateTimeFormat("en-CA", {
            timeZone: "America/Denver",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
        }).formatToParts(followUp);

        const part = (name: string) =>
            mountainTime.find(item => item.type === name)?.value;

        const local =
            `${part("year")}-${part("month")}-${part("day")}T` +
            `${part("hour")}:${part("minute")}`;

        if (local !== date) {
            redirect(`${destination}?result=invalid`);
        }

        data.follow_up_at = followUp.toISOString();
    }

    if (operation === "record_interaction") {
        data.interaction_type = read("interaction_type");
        data.description = read("description");
    }

    if (operation === "convert") {
        data.pipeline_id = read("pipeline_id");
        data.title = read("opportunity_title");

        if (
            !uuidPattern.test(data.pipeline_id) ||
            read("confirm_conversion") !== "yes"
        ) {
            redirect(`${destination}?result=invalid`);
        }
    }

    const { data: leadId, error } = await supabase.rpc(
        "crm_manage_lead",
        {
            p_operation: operation,
            p_lead_id: operation === "create" ? null : id,
            p_expected_updated_at:
                operation === "create" ? null : version,
            p_data: data,
        }
    );

    if (error) {
        console.error("CRM lead operation failed", error.code);

        const result =
            error.code === "40001"
                ? "conflict"
                : error.code === "23505"
                    ? "duplicate"
                    : "error";

        redirect(`${destination}?result=${result}`);
    }

    if (
        typeof leadId !== "string" ||
        !uuidPattern.test(leadId)
    ) {
        redirect(`${base}?result=error`);
    }

    revalidatePath("/owner-portal", "layout");
    revalidatePath("/agent-portal", "layout");

    redirect(
        `${base}/${leadId}?result=${
            operation === "convert" ? "converted" : "saved"
        }`
    );
}

export async function setLeadDeleted(formData: FormData) {
    const { supabase } = await requireOwnerSession();

    const read = (key: string) =>
        String(formData.get(key) ?? "").trim();

    const id = read("lead_id");
    const version = read("version");
    const operation = read("operation");
    const reason = read("reason");

    const deleted = operation === "delete";

    const destination = deleted && uuidPattern.test(id)
        ? `${base}/${id}`
        : `${base}/deleted`;

    if (
        !["delete", "restore"].includes(operation) ||
        !uuidPattern.test(id) ||
        !Number.isFinite(Date.parse(version)) ||
        reason.length > 1000 ||
        read("confirm") !== "yes"
    ) {
        redirect(`${destination}?result=invalid`);
    }

    const { data: leadId, error } = await supabase.rpc(
        "crm_set_lead_deleted",
        {
            p_lead_id: id,
            p_expected_updated_at: version,
            p_deleted: deleted,
            p_reason: deleted ? reason || null : null,
        }
    );

    if (error) {
        console.error("CRM lead deletion operation failed", error.code);

        const result =
            error.code === "40001"
                ? "conflict"
                : error.code === "42501"
                    ? "denied"
                    : error.code === "55000"
                        ? "automation_blocked"
                        : "error";

        redirect(`${destination}?result=${result}`);
    }

    if (leadId !== id) {
        redirect(`${destination}?result=error`);
    }

    revalidatePath("/owner-portal", "layout");
    revalidatePath("/agent-portal", "layout");

    redirect(
        deleted
            ? `${base}?result=deleted`
            : `${base}/deleted?result=restored`
    );
}
