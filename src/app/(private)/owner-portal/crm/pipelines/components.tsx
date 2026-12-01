import { managePipeline } from "./actions";

export const fieldClass =
    "w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm";

export const buttonClass =
    "rounded-lg bg-[#253471] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1d2858]";

export const panelClass =
    "rounded-xl border border-gray-200 bg-white p-5";

export type Pipeline = {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    pipeline_type: string;
    active: boolean;
    updated_at: string;
};

export type Stage = {
    id: string;
    name: string;
    slug: string;
    stage_type: string;
    probability: number;
    color: string;
    active: boolean;
    sort_order: number;
};

export function ResultMessage({ result }: { result?: string }) {
    const messages: Record<string, string> = {
        saved: "Pipeline configuration saved.",
        conflict: "Configuration changed. Review the latest version and try again.",
        duplicate: "A pipeline or stage with this identifier already exists.",
        protected: "This change violates pipeline safeguards. Preserve required stages and move affected open opportunities first.",
        invalid: "Review the submitted configuration.",
        error: "The configuration could not be saved.",
    };

    if (!result || !messages[result]) return null;

    return (
        <div
            role="status"
            className={`rounded-lg border p-4 text-sm ${
                result === "saved"
                    ? "border-green-200 bg-green-50 text-green-800"
                    : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
        >
            {messages[result]}
        </div>
    );
}

export function OperationFields({
    operation,
    pipeline,
    stageId,
}: {
    operation: string;
    pipeline?: Pipeline;
    stageId?: string;
}) {
    return (
        <>
            <input type="hidden" name="operation" value={operation} />
            <input type="hidden" name="pipeline_id" value={pipeline?.id ?? ""} />
            <input type="hidden" name="stage_id" value={stageId ?? ""} />
            <input type="hidden" name="version" value={pipeline?.updated_at ?? ""} />
        </>
    );
}

export function PipelineForm({ pipeline }: { pipeline?: Pipeline }) {
    return (
        <form action={managePipeline} className="space-y-4">
            <OperationFields
                operation={pipeline ? "edit_pipeline" : "create_pipeline"}
                pipeline={pipeline}
            />

            <label className="block space-y-2 text-sm">
                <span className="font-medium">Pipeline name</span>
                <input
                    name="name"
                    required
                    maxLength={120}
                    defaultValue={pipeline?.name ?? ""}
                    className={fieldClass}
                />
            </label>

            {!pipeline && (
                <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block space-y-2 text-sm">
                        <span>Identifier</span>
                        <input
                            name="slug"
                            required
                            maxLength={100}
                            pattern="[a-z0-9]+(-[a-z0-9]+)*"
                            placeholder="commercial-sales"
                            className={fieldClass}
                        />
                    </label>

                    <label className="block space-y-2 text-sm">
                        <span>Pipeline type</span>
                        <select
                            name="pipeline_type"
                            defaultValue="other"
                            className={fieldClass}
                        >
                            <option value="buyer">Buyer</option>
                            <option value="seller">Seller</option>
                            <option value="other">Other</option>
                        </select>
                    </label>
                </div>
            )}

            <label className="block space-y-2 text-sm">
                <span>Description</span>
                <textarea
                    name="description"
                    rows={3}
                    maxLength={5000}
                    defaultValue={pipeline?.description ?? ""}
                    className={fieldClass}
                />
            </label>

            <button className={buttonClass}>
                {pipeline ? "Save pipeline details" : "Create pipeline"}
            </button>
        </form>
    );
}

export function StageForm({
    pipeline,
    stage,
}: {
    pipeline: Pipeline;
    stage?: Stage;
}) {
    return (
        <form action={managePipeline} className="space-y-4">
            <OperationFields
                operation={stage ? "edit_stage" : "create_stage"}
                pipeline={pipeline}
                stageId={stage?.id}
            />

            <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-2 text-sm">
                    <span>Stage name</span>
                    <input
                        name="name"
                        required
                        maxLength={120}
                        defaultValue={stage?.name ?? ""}
                        className={fieldClass}
                    />
                </label>

                {!stage && (
                    <label className="block space-y-2 text-sm">
                        <span>Identifier</span>
                        <input
                            name="slug"
                            required
                            maxLength={100}
                            pattern="[a-z0-9]+(-[a-z0-9]+)*"
                            placeholder="initial-consultation"
                            className={fieldClass}
                        />
                    </label>
                )}

                <label className="block space-y-2 text-sm">
                    <span>Stage type</span>
                    <select
                        name="stage_type"
                        defaultValue={stage?.stage_type ?? "open"}
                        className={fieldClass}
                    >
                        <option value="open">Open</option>
                        <option value="won">Won</option>
                        <option value="lost">Lost</option>
                    </select>
                </label>

                <label className="block space-y-2 text-sm">
                    <span>Probability (%)</span>
                    <input
                        name="probability"
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        defaultValue={stage?.probability ?? 10}
                        className={fieldClass}
                    />
                </label>

                <label className="block space-y-2 text-sm">
                    <span>Stage color</span>
                    <input
                        name="color"
                        type="color"
                        defaultValue={stage?.color ?? "#253471"}
                        className="block h-11 w-full rounded-lg border p-1"
                    />
                </label>
            </div>

            <p className="text-xs text-gray-500">
                Open stages support 0-99%. Won stages always use 100%
                and lost stages always use 0%.
            </p>

            <button className={buttonClass}>
                {stage ? "Save stage" : "Add stage"}
            </button>
        </form>
    );
}

export function ActivationForm({
    pipeline,
    stage,
}: {
    pipeline: Pipeline;
    stage?: Stage;
}) {
    const active = stage?.active ?? pipeline.active;

    return (
        <form action={managePipeline} className="space-y-3">
            <OperationFields
                operation={stage ? "set_stage_active" : "set_pipeline_active"}
                pipeline={pipeline}
                stageId={stage?.id}
            />

            <input type="hidden" name="active" value={String(!active)} />

            {active && (
                <label className="flex items-start gap-2 text-xs text-gray-600">
                    <input
                        type="checkbox"
                        name="confirm"
                        value="yes"
                        required
                    />
                    Confirm deactivation
                </label>
            )}

            <button className={`rounded-lg border px-4 py-2 text-sm ${
                active
                    ? "border-red-200 text-red-700"
                    : "border-green-200 text-green-700"
            }`}>
                {active ? "Deactivate" : "Activate"}
                {" "}{stage ? "stage" : "pipeline"}
            </button>
        </form>
    );
}