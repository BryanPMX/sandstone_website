"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAgentSession } from "@/lib/supabase/agent-session";

const UUID =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function manageAgentLead(formData: FormData) {
    const { supabase } = await requireAgentSession();

    const field = (name: string) =>
        String(formData.get(name) ?? "").trim();

    const operation = field("operation");
    const id = field("id");
    const version = field("version");
    const contactId = field("contact_id");

    const creating = operation === "create";

    const destination = creating
        ? `/agent-portal/crm/leads/new?contact=${encodeURIComponent(contactId)}`
        : UUID.test(id)
            ? `/agent-portal/crm/leads/${id}`
            : "/agent-portal/crm/leads";

    function fail(result: string): never {
        redirect(
            `${destination}${destination.includes("?") ? "&" : "?"}result=${result}`
        );
    }

    if (![
        "create",
        "edit",
        "set_status",
        "schedule_follow_up",
        "clear_follow_up",
        "record_interaction",
    ].includes(operation)) {
        fail("invalid");
    }

    if (creating && !UUID.test(contactId)) {
        fail("invalid");
    }

    if (!creating && (
        !UUID.test(id)
        || !version
        || !Number.isFinite(Date.parse(version))
    )) {
        fail("invalid");
    }

    const data: Record<string, string | null> = {};

    if (operation === "create" || operation === "edit") {
        const title = field("title");
        const source = field("source") || "manual";
        const interest = field("interest");
        const priority = field("priority");
        const budget = field("estimated_budget");
        const notes = field("notes");

        if (
            !title
            || title.length > 200
            || source.length > 100
            || notes.length > 20000
            || !["buying", "selling", "both", "investing", "unknown"].includes(interest)
            || !["low", "normal", "high", "urgent"].includes(priority)
            || (budget && !/^\d{1,12}(\.\d{1,2})?$/.test(budget))
        ) {
            fail("invalid");
        }

        Object.assign(data, {
            title,
            source,
            interest,
            priority,
            estimated_budget: budget || null,
            notes: notes || null,
        });

        if (creating) data.contact_id = contactId;
    }

    if (operation === "set_status") {
        const status = field("status");

        if (![
            "new",
            "contacted",
            "qualified",
            "unqualified",
            "lost",
        ].includes(status)) {
            fail("invalid");
        }

        data.status = status;
    }

    if (operation === "schedule_follow_up") {
        const local = field("follow_up_at");
        const offset = field("offset");

        if (
            !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)
            || !["-07:00", "-06:00"].includes(offset)
        ) {
            fail("invalid");
        }

        const date = new Date(`${local}:00${offset}`);

        if (
            !Number.isFinite(date.getTime())
            || date.getTime() <= Date.now()
        ) {
            fail("invalid");
        }

        const parts = new Intl.DateTimeFormat("en-CA", {
            timeZone: "America/Denver",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
        }).formatToParts(date);

        const part = (type: string) =>
            parts.find(item => item.type === type)?.value;

        const roundTrip =
            `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;

        if (roundTrip !== local) fail("invalid");

        data.follow_up_at = date.toISOString();
    }

    if (operation === "record_interaction") {
        const type = field("interaction_type");
        const description = field("description");

        if (
            !["note", "call", "email", "sms", "meeting"].includes(type)
            || !description
            || description.length > 10000
        ) {
            fail("invalid");
        }

        data.interaction_type = type;
        data.description = description;
    }

    const response = await supabase.rpc(
        "crm_agent_manage_lead",
        {
            p_operation: operation,
            p_lead_id: creating ? null : id,
            p_expected_updated_at: creating ? null : version,
            p_data: data,
        }
    );

    if (response.error) {
        if (response.error.code === "40001") fail("conflict");
        if (response.error.code === "42501") fail("forbidden");
        if (response.error.code === "P0001") fail("protected");

        fail("error");
    }

    const leadId = String(response.data ?? "");

    if (!UUID.test(leadId)) fail("error");

    revalidatePath("/agent-portal", "layout");
    revalidatePath("/owner-portal", "layout");

    redirect(`/agent-portal/crm/leads/${leadId}?result=saved`);
}