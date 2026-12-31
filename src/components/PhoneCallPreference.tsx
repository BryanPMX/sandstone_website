"use client";

const phoneOptions = [
    { value: "allow", label: "You may contact me by phone." },
    { value: "deny", label: "Do not contact me by phone." },
] as const;

export function PhoneCallPreference({
    disabled = false,
    compact = false,
}: {
    disabled?: boolean;
    compact?: boolean;
}) {
    const preference = (
        <fieldset
            disabled={disabled}
            className={compact
                ? "min-w-0 space-y-2"
                : "space-y-3 rounded-xl border border-[var(--sandstone-navy)]/15 bg-white p-4"}
        >
            <legend className={compact
                ? "text-sm font-semibold text-[var(--sandstone-navy)]"
                : "px-1 text-sm font-semibold text-[var(--sandstone-navy)]"}>
                {compact ? "Phone calls (optional)" : "Phone Call Preferences"}
            </legend>

            {!compact && (
                <p className="text-sm text-gray-600">
                    Please let us know how you prefer to be contacted.
                </p>
            )}

            <div className={compact ? "grid gap-2 sm:grid-cols-2" : "space-y-3"}>
                {phoneOptions.map(({ value, label }) => (
                    <label key={value} className={compact
                        ? "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-[var(--sandstone-navy)]/15 bg-white px-3 py-2.5 text-sm leading-5 text-[var(--sandstone-charcoal)] focus-within:ring-2 focus-within:ring-sandstone-navy"
                        : "flex cursor-pointer items-start gap-3 text-sm"}>
                        <input
                            type="radio"
                            name="phoneCallPreference"
                            value={value}
                            className={compact ? "h-4 w-4 shrink-0 accent-[#253471]" : "mt-1 h-4 w-4 accent-[#253471]"}
                        />
                        <span>{label}</span>
                    </label>
                ))}
            </div>

            <p className={compact
                ? "text-xs leading-5 text-[var(--sandstone-charcoal)]/90"
                : "text-xs leading-5 text-gray-500"}>
                Optional. Choosing not to receive phone calls adds your
                number to our internal Do Not Call List. This preference
                is separate from email and text message preferences.
            </p>
        </fieldset>
    );

    return compact ? (
        <div className="border-t border-[var(--sandstone-navy)]/10 px-3.5 pb-3.5 pt-3 sm:px-4">
            {preference}
        </div>
    ) : preference;
}
