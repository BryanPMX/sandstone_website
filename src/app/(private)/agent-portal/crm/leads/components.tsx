import { manageAgentLead } from "./actions";

export const fieldClass =
    "w-full rounded-lg border bg-white px-3 py-2.5 text-sm";

export const buttonClass =
    "rounded-lg bg-[#253471] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1d2858]";

export const panelClass =
    "rounded-xl border bg-white p-5";

export const statuses = [
    "new", "contacted", "qualified",
    "unqualified", "converted", "lost",
];

export const priorities = [
    "low", "normal", "high", "urgent",
];

export const interests = [
    "buying", "selling", "both", "investing", "unknown",
];

export type Lead = {
    id: string;
    contact_id: string;
    title: string;
    source: string;
    interest: string;
    priority: string;
    status: string;
    estimated_budget: number | string | null;
    notes: string | null;
    next_follow_up_at: string | null;
    last_contacted_at: string | null;
    updated_at: string;
};

export function formatDate(value: string | null) {
    if (!value) return "Not scheduled";

    return new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Denver",
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(value));
}

export function ResultMessage({
    result,
}: {
    result?: string;
}) {
    const messages: Record<string, string> = {
        saved: "Lead changes saved successfully.",
        invalid: "Review the submitted information and try again.",
        conflict: "This lead has changed. Review the latest information before retrying.",
        forbidden: "This contact or lead is no longer available to you.",
        protected: "This operation is not permitted in the current lead status.",
        error: "Unable to save changes. Please try again.",
    };

    if (!result || !messages[result]) return null;

    return (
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
    );
}

export function OperationFields({
    operation,
    lead,
}: {
    operation: string;
    lead: Lead;
}) {
    return (
        <>
            <input type="hidden" name="operation" value={operation} />
            <input type="hidden" name="id" value={lead.id} />
            <input type="hidden" name="version" value={lead.updated_at} />
        </>
    );
}

export function LeadForm({
    lead,
    contacts,
    selectedContact,
}: {
    lead?: Lead;
    contacts?: { id: string; name: string }[];
    selectedContact?: string;
}) {
    return (
        <form action={manageAgentLead} className="space-y-4">
            {lead ? (
                <OperationFields operation="edit" lead={lead} />
            ) : (
                <>
                    <input type="hidden" name="operation" value="create" />

                    <label className="block space-y-1 text-sm font-medium">
                        <span>Assigned contact</span>
                        <select
                            name="contact_id"
                            required
                            defaultValue={selectedContact ?? ""}
                            className={fieldClass}
                        >
                            <option value="">Select a contact</option>
                            {contacts?.map(contact => (
                                <option key={contact.id} value={contact.id}>
                                    {contact.name}
                                </option>
                            ))}
                        </select>
                    </label>
                </>
            )}

            <label className="block space-y-1 text-sm font-medium">
                <span>Lead title</span>
                <input
                    name="title"
                    required
                    maxLength={200}
                    defaultValue={lead?.title ?? ""}
                    className={fieldClass}
                />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm font-medium">
                    <span>Interest</span>
                    <select
                        name="interest"
                        defaultValue={lead?.interest ?? "unknown"}
                        className={fieldClass}
                    >
                        {interests.map(item => (
                            <option key={item} value={item}>{item}</option>
                        ))}
                    </select>
                </label>

                <label className="block space-y-1 text-sm font-medium">
                    <span>Priority</span>
                    <select
                        name="priority"
                        defaultValue={lead?.priority ?? "normal"}
                        className={fieldClass}
                    >
                        {priorities.map(item => (
                            <option key={item} value={item}>{item}</option>
                        ))}
                    </select>
                </label>

                <label className="block space-y-1 text-sm font-medium">
                    <span>Source</span>
                    <input
                        name="source"
                        maxLength={100}
                        defaultValue={lead?.source ?? "manual"}
                        className={fieldClass}
                    />
                </label>

                <label className="block space-y-1 text-sm font-medium">
                    <span>Estimated budget ($)</span>
                    <input
                        name="estimated_budget"
                        type="number"
                        min="0"
                        max="999999999999.99"
                        step="0.01"
                        defaultValue={lead?.estimated_budget ?? ""}
                        className={fieldClass}
                    />
                </label>
            </div>

            <label className="block space-y-1 text-sm font-medium">
                <span>Lead notes</span>
                <textarea
                    name="notes"
                    rows={5}
                    maxLength={20000}
                    defaultValue={lead?.notes ?? ""}
                    className={fieldClass}
                />
            </label>

            <button type="submit" className={buttonClass}>
                {lead ? "Save changes" : "Create lead"}
            </button>
        </form>
    );
}