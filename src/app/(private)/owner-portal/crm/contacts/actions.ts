"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

const base = "/owner-portal/crm/contacts";

const operations = [
    "create",
    "edit",
    "assign",
    "link_client",
    "archive",
    "restore",
    "add_tag",
    "remove_tag",
    "add_note",
];

const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function manageContact(formData: FormData) {
    const { supabase } = await requireOwnerSession();

    const read = (key: string) =>
        String(formData.get(key) ?? "").trim();

    const operation = read("operation");
    const id = read("contact_id");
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
            !version ||
            !Number.isFinite(Date.parse(version)))
    ) {
        redirect(`${destination}?result=invalid`);
    }

    const data: Record<string, string> = {};

    if (operation === "create" || operation === "edit") {
        for (const key of [
            "first_name",
            "last_name",
            "email",
            "phone",
            "company",
            "contact_type",
            "source",
            "notes",
        ]) {
            data[key] = read(key);
        }
    }

    if (operation === "assign") {
        data.agent_id = read("agent_id");
    }

    if (operation === "link_client") {
        data.client_user_id = read("client_user_id");
    }

    if (
        operation === "add_tag" ||
        operation === "remove_tag"
    ) {
        data.tag_id = read("tag_id");
    }

    if (operation === "add_note") {
        data.note = read("note");
    }

    const { data: contactId, error } = await supabase.rpc(
        "crm_manage_contact",
        {
            p_operation: operation,
            p_contact_id: operation === "create" ? null : id,
            p_expected_updated_at:
                operation === "create" ? null : version,
            p_data: data,
        }
    );

    if (error) {
        console.error("CRM contact operation failed", error.code);

        const result =
            error.code === "40001"
                ? "conflict"
                : error.code === "23505"
                    ? "duplicate"
                    : "error";

        redirect(`${destination}?result=${result}`);
    }

    if (
        typeof contactId !== "string" ||
        !uuidPattern.test(contactId)
    ) {
        redirect(`${base}?result=error`);
    }

    revalidatePath("/owner-portal", "layout");
    revalidatePath("/agent-portal", "layout");
    revalidatePath("/portal", "layout");

    redirect(`${base}/${contactId}?result=saved`);
}