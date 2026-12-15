import { manageLead } from "./actions";

export const fieldClass =
    "w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm";

export const buttonClass =
    "rounded-lg bg-[#253471] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1d2858]";

export const panelClass =
    "rounded-xl border border-gray-200 bg-white p-5";

export const statuses = [
    "new",
    "contacted",
    "qualified",
    "unqualified",
    "converted",
    "lost",
];

export const priorities = [
    "low",
    "normal",
    "high",
    "urgent",
];

export const interests = [
    "buying",
    "selling",
    "both",
    "investing",
    "unknown",
];

export type LeadFields = {
    title: string;
    source: string;
    interest: string;
    priority: string;
    estimated_budget: number | null;
    notes: string | null;
};

export function formatDate(value: string | null) {
    if (!value) return "Not scheduled";

    return new Date(value).toLocaleString("en-US", {
        timeZone: "America/Denver",
        dateStyle: "medium",
        timeStyle: "short",
    }) + " MT";
}

export function formatMoney(value: number | null) {
    if (value === null) return "Not recorded";

    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
    }).format(value);
}

export function ResultMessage({
    result,
}: {
    result?: string;
}) {
    const messages: Record<string, string> = {
        saved: "Lead changes saved successfully.",
        deleted: "Lead deleted successfully. You can restore it from Deleted Leads.",
        restored: "Lead restored successfully.",
        denied: "You are not authorized to perform this operation.",
        automation_blocked: "This lead has outstanding automation or communications. Resolve them before deleting the lead.",
        converted: "Lead converted into a sales opportunity.",
        conflict: "This lead changed. Review the latest information and try again.",
        duplicate: "This lead may already have an associated opportunity.",
        invalid: "Invalid information. Check the submitted fields and appointment timezone.",
        error: "The lead operation could not be completed.",
    };

    if (!result || !messages[result]) return null;

    const success = ["saved", "converted", "deleted", "restored"].includes(result);

    return (
        <div
            role="status"
            className={`rounded-lg border p-4 text-sm ${
                success
                    ? "border-green-200 bg-green-50 text-green-800"
                    : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
        >
            {messages[result]}
        </div>
    );
}

export function LeadOperationFields({
    operation,
    id,
    version,
}: {
    operation: string;
    id: string;
    version: string;
}) {
    return (
        <>
            <input type="hidden" name="operation" value={operation} />
            <input type="hidden" name="lead_id" value={id} />
            <input type="hidden" name="version" value={version} />
        </>
    );
}

export function LeadForm({
    lead,
    id,
    version,
    contacts = [],
    selectedContact = "",
}: {
    lead?: LeadFields;
    id?: string;
    version?: string;
    contacts?: { id: string; name: string }[];
    selectedContact?: string;
}) {
    return (
        <form action={manageLead} className="space-y-5">
            <LeadOperationFields
                operation={id ? "edit" : "create"}
                id={id ?? ""}
                version={version ?? ""}
            />

            {!id && (
                <label className="block space-y-2 text-sm">
                    <span className="font-medium text-[#253471]">
                        CRM contact
                    </span>

                    <select
                        name="contact_id"
                        required
                        defaultValue={selectedContact}
                        className={fieldClass}
                    >
                        <option value="">Select contact</option>

                        {contacts.map(contact => (
                            <option key={contact.id} value={contact.id}>
                                {contact.name}
                            </option>
                        ))}
                    </select>
                </label>
            )}

            <label className="block space-y-2 text-sm">
                <span className="font-medium text-[#253471]">
                    Lead title
                </span>

                <input
                    name="title"
                    required
                    maxLength={200}
                    defaultValue={lead?.title ?? ""}
                    placeholder="Residential buyer inquiry"
                    className={fieldClass}
                />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-2 text-sm">
                    <span className="font-medium text-[#253471]">
                        Lead source
                    </span>

                    <input
                        name="source"
                        list="lead-sources"
                        maxLength={100}
                        defaultValue={lead?.source ?? "manual"}
                        className={fieldClass}
                    />

                    <datalist id="lead-sources">
                        {[
                            "manual",
                            "website",
                            "referral",
                            "social media",
                            "open house",
                            "phone inquiry",
                            "email inquiry",
                            "other",
                        ].map(source => (
                            <option key={source} value={source} />
                        ))}
                    </datalist>
                </label>

                <label className="space-y-2 text-sm">
                    <span className="font-medium text-[#253471]">
                        Interest
                    </span>

                    <select
                        name="interest"
                        defaultValue={lead?.interest ?? "unknown"}
                        className={fieldClass}
                    >
                        {interests.map(item => (
                            <option key={item} value={item}>
                                {item}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="space-y-2 text-sm">
                    <span className="font-medium text-[#253471]">
                        Priority
                    </span>

                    <select
                        name="priority"
                        defaultValue={lead?.priority ?? "normal"}
                        className={fieldClass}
                    >
                        {priorities.map(item => (
                            <option key={item} value={item}>
                                {item}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="space-y-2 text-sm">
                    <span className="font-medium text-[#253471]">
                        Estimated budget ($)
                    </span>

                    <input
                        type="number"
                        name="estimated_budget"
                        min="0"
                        max="999999999999.99"
                        step="0.01"
                        defaultValue={lead?.estimated_budget ?? ""}
                        className={fieldClass}
                    />
                </label>
            </div>

            <label className="block space-y-2 text-sm">
                <span className="font-medium text-[#253471]">
                    Lead notes
                </span>

                <textarea
                    name="notes"
                    rows={5}
                    maxLength={20000}
                    defaultValue={lead?.notes ?? ""}
                    className={fieldClass}
                />
            </label>

            <button
                disabled={!id && contacts.length === 0}
                className={`${buttonClass} disabled:opacity-50`}
            >
                {id ? "Save lead changes" : "Create lead"}
            </button>
        </form>
    );
}