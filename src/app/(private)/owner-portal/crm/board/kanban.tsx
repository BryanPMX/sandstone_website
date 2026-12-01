"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { moveOpportunity } from "./actions";
import type {
    BoardOpportunity,
    BoardStage,
} from "./types";

const currency = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
});

type PendingMove = {
    opportunity: BoardOpportunity;
    stage: BoardStage;
};

export default function KanbanBoard({
    stages,
    opportunities,
    pipelineActive,
}: {
    stages: BoardStage[];
    opportunities: BoardOpportunity[];
    pipelineActive: boolean;
}) {
    const router = useRouter();

    const [query, setQuery] = useState("");
    const [agent, setAgent] = useState("all");
    const [dragging, setDragging] = useState<string | null>(null);
    const [target, setTarget] = useState<string | null>(null);
    const [pending, setPending] = useState<PendingMove | null>(null);
    const [reason, setReason] = useState("");
    const [message, setMessage] = useState("");
    const [busy, startTransition] = useTransition();

    const agents = Array.from(
        new Map(
            opportunities
                .filter(item => item.assigned_agent_id)
                .map(item => [
                    item.assigned_agent_id!,
                    item.agent_name,
                ])
        ).entries()
    );

    const filtered = opportunities.filter(item => {
        const text = [
            item.title,
            item.contact_name,
            item.property_address ?? "",
            item.agent_name,
        ].join(" ").toLowerCase();

        return (
            text.includes(query.trim().toLowerCase()) &&
            (
                agent === "all" ||
                (agent === "unassigned" && !item.assigned_agent_id) ||
                agent === item.assigned_agent_id
            )
        );
    });

    const open = filtered.filter(item => item.status === "open");

    const openValue = open.reduce(
        (sum, item) => sum + Number(item.estimated_value ?? 0),
        0
    );

    const weightedValue = open.reduce((sum, item) => {
        const stage = stages.find(s => s.id === item.stage_id);

        return sum +
            Number(item.estimated_value ?? 0) *
            Number(stage?.probability ?? 0) / 100;
    }, 0);

    const wonValue = filtered
        .filter(item => item.status === "won")
        .reduce(
            (sum, item) => sum + Number(item.estimated_value ?? 0),
            0
        );

    function executeMove(
        opportunity: BoardOpportunity,
        stage: BoardStage,
        confirmed: boolean,
        movementReason: string
    ) {
        if (busy) return;

        setMessage("");

        startTransition(async () => {
            try {
                const result = await moveOpportunity({
                    opportunityId: opportunity.id,
                    version: opportunity.updated_at,
                    stageId: stage.id,
                    operation:
                        opportunity.status === "open"
                            ? "move_stage"
                            : "reopen",
                    confirmed,
                    reason: movementReason,
                });

                setMessage(result.message);

                if (result.ok) {
                    setPending(null);
                    setReason("");
                }

                router.refresh();
            } catch {
                setMessage("Unable to complete movement. Refresh and try again.");
            }
        });
    }

    function requestMove(
        opportunity: BoardOpportunity,
        stage: BoardStage
    ) {
        if (
            busy ||
            !pipelineActive ||
            !stage.active ||
            stage.id === opportunity.stage_id
        ) return;

        if (
            opportunity.status !== "open" &&
            stage.stage_type !== "open"
        ) {
            setMessage("Closed opportunities must be reopened into an open stage.");
            return;
        }

        if (
            opportunity.status !== "open" ||
            stage.stage_type !== "open"
        ) {
            setPending({ opportunity, stage });
            setReason("");
            return;
        }

        executeMove(opportunity, stage, false, "");
    }

    const requiresReason =
        pending?.stage.stage_type === "lost" ||
        pending?.opportunity.status !== "open";

    return (
        <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                    ["Open opportunities", String(open.length)],
                    ["Open pipeline value", currency.format(openValue)],
                    ["Weighted forecast", currency.format(weightedValue)],
                    ["Won opportunity value", currency.format(wonValue)],
                ].map(([label, value]) => (
                    <div
                        key={label}
                        className="rounded-xl border bg-white p-5"
                    >
                        <p className="text-sm text-gray-500">{label}</p>
                        <p className="mt-2 text-2xl font-semibold text-[#253471]">
                            {value}
                        </p>
                    </div>
                ))}
            </div>

            <div className="flex flex-wrap gap-3 rounded-xl border bg-white p-4">
                <input
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                    placeholder="Search opportunities or contacts"
                    aria-label="Search opportunities"
                    className="min-w-48 flex-1 rounded-lg border px-4 py-2.5 text-sm"
                />

                <select
                    value={agent}
                    onChange={event => setAgent(event.target.value)}
                    aria-label="Filter assigned agent"
                    className="rounded-lg border bg-white px-4 py-2.5 text-sm"
                >
                    <option value="all">All agents</option>
                    <option value="unassigned">Unassigned</option>

                    {agents.map(([id, name]) => (
                        <option key={id} value={id}>{name}</option>
                    ))}
                </select>

                <button
                    onClick={() => router.refresh()}
                    disabled={busy}
                    className="rounded-lg border px-4 py-2.5 text-sm"
                >
                    Refresh
                </button>
            </div>

            <p className="text-xs text-gray-500">
                Forecasts reflect the currently displayed opportunities.
                Weighted forecast is estimated value multiplied by stage probability.
            </p>

            {!pipelineActive && (
                <p className="rounded-lg border bg-gray-50 p-4 text-sm">
                    This pipeline is inactive. Historical records are read-only.
                </p>
            )}

            {message && (
                <div
                    role="status"
                    className="rounded-lg border bg-white p-4 text-sm"
                >
                    {message}
                </div>
            )}

            {busy && (
                <p role="status" className="text-sm text-gray-500">
                    Saving opportunity movement...
                </p>
            )}

            {pending && (
                <section
                    role="region"
                    aria-label="Confirm opportunity movement"
                    className="space-y-4 rounded-xl border border-amber-200 bg-amber-50 p-5"
                >
                    <h2 className="font-semibold text-[#253471]">
                        Confirm opportunity movement
                    </h2>

                    <p className="text-sm">
                        Move {pending.opportunity.title} to {pending.stage.name}?
                    </p>

                    <label className="block space-y-2 text-sm">
                        <span>
                            {requiresReason ? "Reason (required)" : "Reason (optional)"}
                        </span>

                        <textarea
                            value={reason}
                            onChange={event => setReason(event.target.value)}
                            maxLength={5000}
                            rows={3}
                            className="w-full rounded-lg border bg-white p-3"
                        />
                    </label>

                    <div className="flex gap-3">
                        <button
                            disabled={busy || (requiresReason && !reason.trim())}
                            onClick={() => executeMove(
                                pending.opportunity,
                                pending.stage,
                                true,
                                reason
                            )}
                            className="rounded-lg bg-[#253471] px-4 py-2.5 text-sm text-white disabled:opacity-50"
                        >
                            Confirm movement
                        </button>

                        <button
                            disabled={busy}
                            onClick={() => setPending(null)}
                            className="rounded-lg border bg-white px-4 py-2.5 text-sm"
                        >
                            Cancel
                        </button>
                    </div>
                </section>
            )}

            <div className="overflow-x-auto pb-5">
                <div className="flex min-w-max items-start gap-4">
                    {stages.map(stage => {
                        const cards = filtered.filter(
                            item => item.stage_id === stage.id
                        );

                        const total = cards.reduce(
                            (sum, item) =>
                                sum + Number(item.estimated_value ?? 0),
                            0
                        );

                        return (
                            <section
                                key={stage.id}
                                onDragOver={event => {
                                    if (pipelineActive && stage.active && !busy) {
                                        event.preventDefault();
                                        setTarget(stage.id);
                                    }
                                }}
                                onDragLeave={event => {
                                    if (!event.currentTarget.contains(
                                        event.relatedTarget as Node | null
                                    )) {
                                        setTarget(null);
                                    }
                                }}
                                onDrop={event => {
                                    event.preventDefault();

                                    const id = event.dataTransfer.getData(
                                        "text/plain"
                                    );

                                    const item = opportunities.find(
                                        record => record.id === id
                                    );

                                    setDragging(null);
                                    setTarget(null);

                                    if (item) requestMove(item, stage);
                                }}
                                className={`min-h-[400px] w-[290px] shrink-0 rounded-xl border bg-[#f8f6f3] p-3 ${
                                    target === stage.id
                                        ? "ring-2 ring-[#b79678]"
                                        : ""
                                }`}
                            >
                                <div
                                    className="mb-4 rounded-t-lg border-t-4 bg-white p-3"
                                    style={{ borderTopColor: stage.color }}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <h2 className="font-semibold text-[#253471]">
                                            {stage.name}
                                        </h2>

                                        <span className="rounded-full bg-gray-100 px-2 py-1 text-xs">
                                            {cards.length}
                                        </span>
                                    </div>

                                    <p className="mt-2 text-sm font-medium">
                                        {currency.format(total)}
                                    </p>

                                    <p className="mt-1 text-xs text-gray-500">
                                        {stage.probability}% probability
                                        {!stage.active && " / Inactive"}
                                    </p>
                                </div>

                                <div className="space-y-3">
                                    {cards.map(item => (
                                        <article
                                            key={item.id}
                                            draggable={pipelineActive && !busy}
                                            onDragStart={event => {
                                                event.dataTransfer.setData(
                                                    "text/plain",
                                                    item.id
                                                );

                                                event.dataTransfer.effectAllowed = "move";
                                                setDragging(item.id);
                                            }}
                                            onDragEnd={() => {
                                                setDragging(null);
                                                setTarget(null);
                                            }}
                                            className={`rounded-xl border bg-white p-4 shadow-sm ${
                                                dragging === item.id
                                                    ? "opacity-50"
                                                    : ""
                                            }`}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <Link
    href={`/owner-portal/crm/opportunities/${item.id}`}
    className="block font-semibold text-[#253471] hover:underline"
>
    {item.title}
</Link>

                                                <span className="text-xs capitalize text-gray-500">
                                                    {item.status}
                                                </span>
                                            </div>

                                            <Link
                                                href={`/owner-portal/crm/contacts/${item.contact_id}`}
                                                className="mt-2 block text-sm text-[#8b7355] hover:underline"
                                            >
                                                {item.contact_name}
                                            </Link>

                                            <p className="mt-3 text-xl font-semibold text-[#253471]">
                                                {item.estimated_value === null
                                                    ? "Value not set"
                                                    : currency.format(Number(item.estimated_value))}
                                            </p>

                                            {item.property_address && (
                                                <p className="mt-2 text-xs text-gray-600">
                                                    {item.property_address}
                                                </p>
                                            )}

                                            <div className="mt-3 space-y-1 text-xs text-gray-500">
                                                <p>Agent: {item.agent_name}</p>
                                                <p>
                                                    Closing: {item.expected_close_date ?? "Not scheduled"}
                                                </p>
                                            </div>

                                            {item.lost_reason && (
                                                <p className="mt-3 rounded-lg bg-red-50 p-2 text-xs text-red-700">
                                                    {item.lost_reason}
                                                </p>
                                            )}

                                            {pipelineActive && (
                                                <select
                                                    aria-label={`Move ${item.title}`}
                                                    value=""
                                                    disabled={busy}
                                                    onChange={event => {
                                                        const destination = stages.find(
                                                            s => s.id === event.target.value
                                                        );

                                                        if (destination) {
                                                            requestMove(item, destination);
                                                        }
                                                    }}
                                                    className="mt-4 w-full rounded-lg border bg-white p-2 text-xs"
                                                >
                                                    <option value="">
                                                        {item.status === "open"
                                                            ? "Move to stage..."
                                                            : "Reopen into stage..."}
                                                    </option>

                                                    {stages.filter(s =>
                                                        s.active &&
                                                        s.id !== item.stage_id &&
                                                        (
                                                            item.status === "open" ||
                                                            s.stage_type === "open"
                                                        )
                                                    ).map(s => (
                                                        <option key={s.id} value={s.id}>
                                                            {s.name}
                                                        </option>
                                                    ))}
                                                </select>
                                            )}
                                        </article>
                                    ))}

                                    {!cards.length && (
                                        <div className="rounded-lg border border-dashed p-6 text-center text-xs text-gray-400">
                                            No opportunities
                                        </div>
                                    )}
                                </div>
                            </section>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}