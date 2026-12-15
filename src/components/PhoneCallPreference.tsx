"use client";

export function PhoneCallPreference({
    disabled = false,
}: {
    disabled?: boolean;
}) {
    return (
        <fieldset
            disabled={disabled}
            className="space-y-3 rounded-xl border border-[var(--sandstone-navy)]/15 bg-white p-4"
        >
            <legend className="px-1 text-sm font-semibold text-[var(--sandstone-navy)]">
                Phone Call Preferences
            </legend>

            <p className="text-sm text-gray-600">
                Please let us know how you prefer to be contacted.
            </p>

            <label className="flex cursor-pointer items-start gap-3 text-sm">
                <input
                    type="radio"
                    name="phoneCallPreference"
                    value="allow"
                    className="mt-1 h-4 w-4 accent-[#253471]"
                />
                <span>You may contact me by phone.</span>
            </label>

            <label className="flex cursor-pointer items-start gap-3 text-sm">
                <input
                    type="radio"
                    name="phoneCallPreference"
                    value="deny"
                    className="mt-1 h-4 w-4 accent-[#253471]"
                />
                <span>Do not contact me by phone.</span>
            </label>

            <p className="text-xs leading-5 text-gray-500">
                Optional. Choosing not to receive phone calls adds your
                number to our internal Do Not Call List. This preference
                is separate from email and text message preferences.
            </p>
        </fieldset>
    );
}