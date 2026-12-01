"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

const base = "/owner-portal/crm/pipelines";

const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const operations = [
    "create_pipeline",
    "edit_pipeline",
    "set_pipeline_active",
    "create_stage",
    "edit_stage",
    "set_stage_active",
    "move_stage",
];

export async function managePipeline(formData: FormData) {
    const { supabase } = await requireOwnerSession();

    const read = (key: string) =>
        String(formData.get(key) ?? "").trim();

    const operation = read("operation");
    const pipelineId = read("pipeline_id");
    const stageId = read("stage_id");
    const version = read("version");

    const creating = operation === "create_pipeline";

    const destination = creating
        ? `${base}/new`
        : uuid.test(pipelineId)
            ? `${base}/${pipelineId}`
            : base;

    if (!operations.includes(operation)) {
        redirect(`${base}?result=invalid`);
    }

    if (!creating && (
        !uuid.test(pipelineId) ||
        !Number.isFinite(Date.parse(version))
    )) {
        redirect(`${destination}?result=invalid`);
    }

    if (
        ["edit_stage", "set_stage_active", "move_stage"]
            .includes(operation) &&
        !uuid.test(stageId)
    ) {
        redirect(`${destination}?result=invalid`);
    }

    const data: Record<string, string | number | boolean> = {};

    if (["create_pipeline", "edit_pipeline"].includes(operation)) {
        data.name = read("name");
        data.description = read("description");

        if (!data.name || data.name.length > 120 ||
            data.description.length > 5000) {
            redirect(`${destination}?result=invalid`);
        }
    }

    if (creating) {
        data.slug = read("slug").toLowerCase();
        data.pipeline_type = read("pipeline_type");

        if (!["buyer", "seller", "other"].includes(data.pipeline_type)) {
            redirect(`${destination}?result=invalid`);
        }
    }

    if (["create_stage", "edit_stage"].includes(operation)) {
        data.name = read("name");
        data.stage_type = read("stage_type");
        data.color = read("color");

        const probability = Number(read("probability"));

        if (
            !data.name ||
            data.name.length > 120 ||
            !["open", "won", "lost"].includes(data.stage_type) ||
            !/^#[0-9a-f]{6}$/i.test(data.color)
        ) {
            redirect(`${destination}?result=invalid`);
        }

        if (
            data.stage_type === "open" &&
            (!Number.isInteger(probability) ||
                probability < 0 || probability > 99)
        ) {
            redirect(`${destination}?result=invalid`);
        }

        data.probability =
            data.stage_type === "won" ? 100 :
            data.stage_type === "lost" ? 0 :
            probability;

        if (operation === "create_stage") {
            data.slug = read("slug").toLowerCase();
        }
    }

    if ("slug" in data && (
        typeof data.slug !== "string" ||
        data.slug.length > 100 ||
        !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(data.slug)
    )) {
        redirect(`${destination}?result=invalid`);
    }

    if (["set_pipeline_active", "set_stage_active"].includes(operation)) {
        const active = read("active");

        if (!["true", "false"].includes(active)) {
            redirect(`${destination}?result=invalid`);
        }

        if (active === "false" && read("confirm") !== "yes") {
            redirect(`${destination}?result=invalid`);
        }

        data.active = active === "true";
    }

    if (operation === "move_stage") {
        data.direction = read("direction");

        if (!["up", "down"].includes(data.direction)) {
            redirect(`${destination}?result=invalid`);
        }
    }

    const { data: savedId, error } = await supabase.rpc(
        "crm_manage_pipeline",
        {
            p_operation: operation,
            p_pipeline_id: creating ? null : pipelineId,
            p_stage_id: stageId || null,
            p_expected_updated_at: creating ? null : version,
            p_data: data,
        }
    );

    if (error) {
        console.error("Pipeline configuration failed", error.code);

        const result =
            error.code === "40001" ? "conflict" :
            error.code === "23505" ? "duplicate" :
            error.code === "P0001" ? "protected" :
            "error";

        redirect(`${destination}?result=${result}`);
    }

    if (typeof savedId !== "string" || !uuid.test(savedId)) {
        redirect(`${base}?result=error`);
    }

    revalidatePath("/owner-portal", "layout");
    revalidatePath("/agent-portal", "layout");

    redirect(`${base}/${savedId}?result=saved`);
}