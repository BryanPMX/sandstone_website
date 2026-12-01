import { manageContact } from "./actions";

export const contactTypes = [
    "prospect",
    "buyer",
    "seller",
    "buyer_seller",
    "past_client",
    "other",
];

export const fieldClass =
    "w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm";

export const buttonClass =
    "rounded-lg bg-[#253471] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1d2858]";

export const panelClass =
    "rounded-xl border border-gray-200 bg-white p-5";

export type ContactFields = {
    first_name: string;
    last_name: string;
    email: string | null;
    phone: string | null;
    company: string | null;
    contact_type: string;
    source: string;
    notes: string | null;
};

export function ResultMessage({
    result,
}: {
    result?: string;
}) {
    const messages: Record<string, string> = {
        saved: "Contact changes saved successfully.",
        conflict: "This contact changed. Review the latest information and try again.",
        duplicate: "This registered client is already linked to a CRM contact.",
        invalid: "The submitted information was invalid.",
        error: "The contact operation could not be completed.",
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

export function ContactForm({
    contact,
    id,
    version,
}: {
    contact?: ContactFields;
    id?: string;
    version?: string;
}) {
    return (
        <form action={manageContact} className="space-y-5">
            <input
                type="hidden"
                name="operation"
                value={id ? "edit" : "create"}
            />

            <input type="hidden" name="contact_id" value={id ?? ""} />
            <input type="hidden" name="version" value={version ?? ""} />

            <div className="grid gap-4 sm:grid-cols-2">
                {[
                    ["first_name", "First name", contact?.first_name, 100],
                    ["last_name", "Last name", contact?.last_name, 100],
                    ["email", "Email address", contact?.email, 320],
                    ["phone", "Phone number", contact?.phone, 50],
                    ["company", "Company", contact?.company, 200],
                    ["source", "Contact source", contact?.source ?? "manual", 100],
                ].map(([name, label, value, limit]) => (
                    <label key={String(name)} className="space-y-2 text-sm">
                        <span className="font-medium text-[#253471]">
                            {label}
                        </span>

                        <input
                            name={String(name)}
                            type={name === "email" ? "email" : name === "phone" ? "tel" : "text"}
                            defaultValue={String(value ?? "")}
                            maxLength={Number(limit)}
                            className={fieldClass}
                        />
                    </label>
                ))}

                <label className="space-y-2 text-sm">
                    <span className="font-medium text-[#253471]">
                        Contact type
                    </span>

                    <select
                        name="contact_type"
                        defaultValue={contact?.contact_type ?? "prospect"}
                        className={fieldClass}
                    >
                        {contactTypes.map(type => (
                            <option key={type} value={type}>
                                {type.replaceAll("_", " ")}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            <label className="block space-y-2 text-sm">
                <span className="font-medium text-[#253471]">
                    General contact notes
                </span>

                <textarea
                    name="notes"
                    defaultValue={contact?.notes ?? ""}
                    rows={5}
                    maxLength={20000}
                    className={fieldClass}
                />
            </label>

            <button type="submit" className={buttonClass}>
                {id ? "Save contact changes" : "Create contact"}
            </button>
        </form>
    );
}

export function ContactOperationFields({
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
            <input type="hidden" name="contact_id" value={id} />
            <input type="hidden" name="version" value={version} />
        </>
    );
}