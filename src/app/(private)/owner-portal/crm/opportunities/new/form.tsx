"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { createOpportunity } from "../actions";

type Contact = {
    id: string;
    first_name: string;
    last_name: string;
    email: string | null;
    company: string | null;
};

type Pipeline = {
    id: string;
    name: string;
};

type Stage = {
    id: string;
    pipeline_id: string;
    name: string;
    probability: number;
};

const field =
    "w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm";

const panel =
    "rounded-xl border border-gray-200 bg-white p-6";

function SubmitButton({ disabled }: { disabled: boolean }) {
    const { pending } = useFormStatus();

    return (
        <button
            disabled={pending || disabled}
            className="rounded-lg bg-[#253471] px-5 py-3 text-sm font-medium text-white disabled:opacity-50"
        >
            {pending ? "Creating opportunity..." : "Create opportunity"}
        </button>
    );
}

export default function OpportunityForm({
    contacts,
    pipelines,
    stages,
    initialContact,
    initialPipeline,
}: {
    contacts: Contact[];
    pipelines: Pipeline[];
    stages: Stage[];
    initialContact: string;
    initialPipeline: string;
}) {
    const [contact, setContact] = useState(initialContact);
    const [pipeline, setPipeline] = useState(initialPipeline);
    const [stage, setStage] = useState(
        stages.find(s => s.pipeline_id === initialPipeline)?.id ?? ""
    );

    const [value, setValue] = useState("");
    const [commission, setCommission] = useState("");

    const availableStages = stages.filter(
        s => s.pipeline_id === pipeline
    );

    const selectedStage = availableStages.find(
        s => s.id === stage
    );

    const format = (amount: number) =>
        new Intl.NumberFormat("en-US", {
            style: "currency",
            currency: "USD",
            maximumFractionDigits: 2,
        }).format(amount);

    const estimatedValue = Math.max(0, Number(value) || 0);

    const weightedValue =
        estimatedValue *
        (selectedStage?.probability ?? 0) / 100;

    const commissionRate =
        estimatedValue > 0
            ? (Number(commission) || 0) / estimatedValue * 100
            : 0;

    return (
        <form action={createOpportunity} className="space-y-6">
            <section className={panel}>
                <h2 className="text-lg font-semibold text-[#253471]">
                    Contact and sales pipeline
                </h2>

                <div className="mt-5 grid gap-5 sm:grid-cols-2">
                    <label className="block space-y-2 text-sm sm:col-span-2">
                        <span className="font-medium">CRM contact</span>

                        <select
                            name="contact_id"
                            required
                            value={contact}
                            onChange={event => setContact(event.target.value)}
                            className={field}
                        >
                            <option value="">Select a contact</option>

                            {contacts.map(item => (
                                <option key={item.id} value={item.id}>
                                    {
                                        [item.first_name, item.last_name]
                                            .filter(Boolean).join(" ") ||
                                        item.company ||
                                        item.email ||
                                        "Unnamed contact"
                                    }
                                    {item.email ? ` - ${item.email}` : ""}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className="block space-y-2 text-sm">
                        <span className="font-medium">Sales pipeline</span>

                        <select
                            name="pipeline_id"
                            required
                            value={pipeline}
                            onChange={event => {
                                const id = event.target.value;

                                setPipeline(id);
                                setStage(
                                    stages.find(
                                        item => item.pipeline_id === id
                                    )?.id ?? ""
                                );
                            }}
                            className={field}
                        >
                            <option value="">Select pipeline</option>

                            {pipelines.map(item => (
                                <option key={item.id} value={item.id}>
                                    {item.name}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className="block space-y-2 text-sm">
                        <span className="font-medium">Starting stage</span>

                        <select
                            name="stage_id"
                            required
                            value={stage}
                            onChange={event => setStage(event.target.value)}
                            className={field}
                        >
                            <option value="">Select stage</option>

                            {availableStages.map(item => (
                                <option key={item.id} value={item.id}>
                                    {item.name} ({item.probability}%)
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
            </section>

            <section className={panel}>
                <h2 className="text-lg font-semibold text-[#253471]">
                    Opportunity details
                </h2>

                <div className="mt-5 grid gap-5 sm:grid-cols-2">
                    <label className="block space-y-2 text-sm sm:col-span-2">
                        <span className="font-medium">Opportunity title</span>

                        <input
                            name="title"
                            required
                            maxLength={200}
                            placeholder="Residential property purchase"
                            className={field}
                        />
                    </label>

                    <label className="block space-y-2 text-sm">
                        <span>Estimated property value ($)</span>

                        <input
                            name="estimated_value"
                            type="number"
                            min={0}
                            max={999999999999.99}
                            step="0.01"
                            value={value}
                            onChange={event => setValue(event.target.value)}
                            className={field}
                        />
                    </label>

                    <label className="block space-y-2 text-sm">
                        <span>Estimated commission ($)</span>

                        <input
                            name="estimated_commission"
                            type="number"
                            min={0}
                            max={999999999999.99}
                            step="0.01"
                            value={commission}
                            onChange={event => setCommission(event.target.value)}
                            className={field}
                        />
                    </label>

                    <label className="block space-y-2 text-sm">
                        <span>Expected closing date</span>

                        <input
                            name="expected_close_date"
                            type="date"
                            className={field}
                        />
                    </label>

                    <label className="block space-y-2 text-sm sm:col-span-2">
                        <span>Property address</span>

                        <input
                            name="property_address"
                            maxLength={500}
                            className={field}
                        />
                    </label>

                    <label className="block space-y-2 text-sm sm:col-span-2">
                        <span>Internal notes</span>

                        <textarea
                            name="notes"
                            rows={5}
                            maxLength={20000}
                            className={field}
                        />
                    </label>
                </div>
            </section>

            <section className={panel}>
                <h2 className="text-lg font-semibold text-[#253471]">
                    Opportunity forecast
                </h2>

                <div className="mt-5 grid gap-4 sm:grid-cols-3">
                    {[
                        ["Estimated value", format(estimatedValue)],
                        ["Weighted value", format(weightedValue)],
                        ["Implied commission rate", `${commissionRate.toFixed(2)}%`],
                    ].map(([label, amount]) => (
                        <div key={label} className="rounded-lg bg-[#f8f6f3] p-4">
                            <p className="text-xs text-gray-500">{label}</p>

                            <p className="mt-2 text-xl font-semibold text-[#253471]">
                                {amount}
                            </p>
                        </div>
                    ))}
                </div>

                <p className="mt-4 text-xs text-gray-500">
                    Forecasts are estimates, not confirmed revenue.
                    Commission amounts are entered manually.
                </p>
            </section>

            <SubmitButton disabled={!contact || !pipeline || !stage} />
        </form>
    );
}