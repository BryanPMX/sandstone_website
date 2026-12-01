"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { GripVertical } from "lucide-react";
import { moveAgentOpportunity } from "./actions";
import type { Opportunity, Stage } from "./types";

function money(value: number | string | null) {
    if (value === null) return "Not estimated";

    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
    }).format(Number(value));
}

export function AgentKanban({
    stages,
    opportunities,
}: {
    stages: Stage[];
    opportunities: Opportunity[];
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [dragging, setDragging] = useState<string | null>(null);
    const [target, setTarget] = useState<string | null>(null);

    const [message, setMessage] = useState<{
        ok: boolean;
        text: string;
    } | null>(null);

    const movableStages = stages.filter(
        stage => stage.active && stage.stage_type === "open"
    );

    function canMove(item: Opportunity) {
        return item.status === "open"
            && item.contact_status === "active";
    }

    function move(item: Opportunity, stageId: string) {
        if (
            pending
            || !canMove(item)
            || item.stage_id === stageId
            || !movableStages.some(stage => stage.id === stageId)
        ) return;

        setMessage(null);

        startTransition(async () => {
            try {
                const result = await moveAgentOpportunity({
                    id: item.id,
                    stageId,
                    version: item.updated_at,
                });

                setMessage({
                    ok: result.ok,
                    text: result.message,
                });

                router.refresh();
            } catch {
                setMessage({
                    ok: false,
                    text: "Unable to save stage movement.",
                });
            }
        });
    }

    return (
        <div className="space-y-4">
            {message && (
                <p
                    role="status"
                    className={`rounded-lg border p-4 text-sm ${
                        message.ok
                            ? "border-green-200 bg-green-50 text-green-800"
                            : "border-red-200 bg-red-50 text-red-800"
                    }`}
                >
                    {message.text}
                </p>
            )}

            {pending && (
                <p role="status" className="text-sm text-gray-500">
                    Saving opportunity changes...
                </p>
            )}

            <div className="overflow-x-auto pb-5">
                <div className="flex min-w-max items-start gap-4">
                    {stages.map(stage => {
                        const cards = opportunities.filter(
                            item => item.stage_id === stage.id
                        );

                        const value = cards.reduce(
                            (sum, item) =>
                                sum + Number(item.estimated_value ?? 0),
                            0
                        );

                        const droppable =
                            stage.active
                            && stage.stage_type === "open";

                        return (
                            <section
                                key={stage.id}
                                onDragOver={event => {
                                    if (droppable && !pending && dragging) {
                                        event.preventDefault();
                                        setTarget(stage.id);
                                    }
                                }}
                                onDragLeave={() => setTarget(null)}
                                onDrop={event => {
                                    event.preventDefault();

                                    const item = opportunities.find(
                                        opportunity =>
                                            opportunity.id === dragging
                                    );

                                    setDragging(null);
                                    setTarget(null);

                                    if (item && droppable) {
                                        move(item, stage.id);
                                    }
                                }}
                                className={`w-72 shrink-0 rounded-xl border p-3 ${
                                    target === stage.id
                                        ? "border-[#253471] bg-blue-50"
                                        : "bg-[#f8f6f3]"
                                }`}
                            >
                                <header className="mb-4 space-y-2">
                                    <div className="flex items-center gap-2">
                                        <span
                                            className="h-3 w-3 rounded-full"
                                            style={{
                                                backgroundColor:
                                                    /^#[0-9a-f]{6}$/i.test(stage.color)
                                                        ? stage.color
                                                        : "#253471",
                                            }}
                                        />

                                        <h2 className="font-semibold text-[#253471]">
                                            {stage.name}
                                        </h2>

                                        <span className="ml-auto text-xs text-gray-500">
                                            {cards.length}
                                        </span>
                                    </div>

                                    <p className="text-sm font-medium">
                                        {money(value)}
                                    </p>

                                    <p className="text-xs text-gray-500">
                                        {stage.probability}% probability
                                    </p>

                                    {!droppable && (
                                        <p className="text-xs text-gray-500">
                                            Owner-managed or inactive stage
                                        </p>
                                    )}
                                </header>

                                <div className="space-y-3">
                                    {cards.map(item => (
                                        <article
                                            key={item.id}
                                            draggable={!pending && canMove(item)}
                                            onDragStart={event => {
                                                if (!canMove(item)) {
                                                    event.preventDefault();
                                                    return;
                                                }

                                                event.dataTransfer.effectAllowed = "move";
                                                event.dataTransfer.setData(
                                                    "text/plain",
                                                    item.id
                                                );

                                                setDragging(item.id);
                                            }}
                                            onDragEnd={() => {
                                                setDragging(null);
                                                setTarget(null);
                                            }}
                                            className="rounded-lg border bg-white p-4 shadow-sm"
                                        >
                                            <div className="flex items-start gap-2">
                                                <Link
                                                    href={`/agent-portal/crm/opportunities/${item.id}`}
                                                    className="flex-1 font-semibold text-[#253471] hover:underline"
                                                >
                                                    {item.title}
                                                </Link>

                                                {canMove(item) && (
                                                    <GripVertical className="h-4 w-4 cursor-grab text-gray-400" />
                                                )}
                                            </div>

                                            <Link
                                                href={`/agent-portal/crm/contacts/${item.contact_id}`}
                                                className="mt-2 block text-sm text-gray-500 hover:underline"
                                            >
                                                {item.contact_name}
                                            </Link>

                                            <p className="mt-3 font-semibold text-[#8b7355]">
                                                {money(item.estimated_value)}
                                            </p>

                                            {item.property_address && (
                                                <p className="mt-2 break-words text-xs text-gray-500">
                                                    {item.property_address}
                                                </p>
                                            )}

                                            <p className="mt-2 text-xs text-gray-500">
                                                Close: {
                                                    item.expected_close_date
                                                    ?? "Not scheduled"
                                                }
                                            </p>

                                            {canMove(item) && (
                                                <label className="mt-4 block text-xs text-gray-500">
                                                    Move stage

                                                    <select
                                                        disabled={pending}
                                                        value={item.stage_id}
                                                        onChange={event =>
                                                            move(item, event.target.value)
                                                        }
                                                        className="mt-1 w-full rounded-md border bg-white px-2 py-2 text-xs"
                                                    >
                                                        {!movableStages.some(
                                                            option => option.id === item.stage_id
                                                        ) && (
                                                            <option value={item.stage_id}>
                                                                Current stage
                                                            </option>
                                                        )}

                                                        {movableStages.map(option => (
                                                            <option
                                                                key={option.id}
                                                                value={option.id}
                                                            >
                                                                {option.name}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </label>
                                            )}

                                            {!canMove(item) && (
                                                <p className="mt-3 text-xs capitalize text-gray-500">
                                                    {item.status} - read only
                                                </p>
                                            )}
                                        </article>
                                    ))}

                                    {!cards.length && (
                                        <div className="rounded-lg border border-dashed p-5 text-center text-xs text-gray-500">
                                            {droppable
                                                ? "Drop opportunity here"
                                                : "No opportunities"}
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