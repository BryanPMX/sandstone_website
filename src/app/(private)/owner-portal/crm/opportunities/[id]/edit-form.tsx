import { editOpportunity } from "./edit-actions";

type Opportunity = {
    id: string;
    title: string;
    status: string;
    updated_at: string;
    estimated_value: number | string | null;
    estimated_commission: number | string | null;
    expected_close_date: string | null;
    property_address: string | null;
    listing_id: string | null;
    notes: string | null;
};

const fieldClass =
    "mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm";

const messages: Record<string, string> = {
    saved: "Opportunity updated successfully.",
    conflict: "This opportunity changed. Review the latest information before saving again.",
    invalid: "Please review the submitted information.",
    protected: "This change is restricted by the current opportunity or transaction status.",
    error: "Unable to save the opportunity.",
};

export function OpportunityEditForm({
    opportunity,
    result,
}: {
    opportunity: Opportunity;
    result?: string;
}) {
    return (
        <div className="space-y-4">
            {result && messages[result] && (
                <p
                    role="status"
                    className={`rounded-lg border p-4 text-sm ${
                        result === "saved"
                            ? "border-green-200 bg-green-50 text-green-800"
                            : "border-red-200 bg-red-50 text-red-800"
                    }`}
                >
                    {messages[result]}
                </p>
            )}

            {opportunity.status === "open" && (
                <details className="rounded-xl border border-gray-200 bg-white p-6">
                    <summary className="cursor-pointer font-semibold text-[#253471]">
                        Edit opportunity
                    </summary>

                    <form
                        action={editOpportunity}
                        className="mt-6 space-y-5"
                    >
                        <input
                            type="hidden"
                            name="id"
                            value={opportunity.id}
                        />

                        <input
                            type="hidden"
                            name="version"
                            value={opportunity.updated_at}
                        />

                        <label className="block text-sm font-medium">
                            Opportunity title
                            <input
                                name="title"
                                required
                                maxLength={200}
                                defaultValue={opportunity.title}
                                className={fieldClass}
                            />
                        </label>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <label className="block text-sm font-medium">
                                Estimated property value ($)
                                <input
                                    name="estimated_value"
                                    type="number"
                                    min="0"
                                    max="999999999999.99"
                                    step="0.01"
                                    defaultValue={opportunity.estimated_value ?? ""}
                                    className={fieldClass}
                                />
                            </label>

                            <label className="block text-sm font-medium">
                                Estimated commission ($)
                                <input
                                    name="estimated_commission"
                                    type="number"
                                    min="0"
                                    max="999999999999.99"
                                    step="0.01"
                                    defaultValue={opportunity.estimated_commission ?? ""}
                                    className={fieldClass}
                                />
                            </label>

                            <label className="block text-sm font-medium">
                                Expected closing date
                                <input
                                    name="expected_close_date"
                                    type="date"
                                    defaultValue={opportunity.expected_close_date ?? ""}
                                    className={fieldClass}
                                />
                            </label>

                            <label className="block text-sm font-medium">
                                MLS listing reference
                                <input
                                    name="listing_id"
                                    maxLength={200}
                                    defaultValue={opportunity.listing_id ?? ""}
                                    className={fieldClass}
                                />
                            </label>
                        </div>

                        <label className="block text-sm font-medium">
                            Property address
                            <input
                                name="property_address"
                                maxLength={500}
                                defaultValue={opportunity.property_address ?? ""}
                                className={fieldClass}
                            />
                        </label>

                        <label className="block text-sm font-medium">
                            Internal notes
                            <textarea
                                name="notes"
                                rows={5}
                                maxLength={20000}
                                defaultValue={opportunity.notes ?? ""}
                                className={fieldClass}
                            />
                        </label>

                        <p className="text-xs text-gray-500">
                            These are opportunity estimates.
                            Contract and final sale figures are managed
                            separately in the transaction record.
                        </p>

                        <button
                            type="submit"
                            className="rounded-lg bg-[#253471] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1d2858]"
                        >
                            Save opportunity
                        </button>
                    </form>
                </details>
            )}
        </div>
    );
}