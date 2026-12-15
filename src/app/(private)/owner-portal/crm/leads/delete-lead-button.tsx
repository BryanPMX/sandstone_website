"use client";

import { useRef } from "react";
import { useFormStatus } from "react-dom";
import { Trash2 } from "lucide-react";
import { setLeadDeleted } from "./actions";

function SubmitButton() {
    const { pending } = useFormStatus();

    return (
        <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-red-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
        >
            {pending ? "Deleting..." : "Delete Lead"}
        </button>
    );
}

function CancelButton({ close }: { close: () => void }) {
    const { pending } = useFormStatus();

    return (
        <button
            type="button"
            disabled={pending}
            onClick={close}
            className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 disabled:opacity-50"
        >
            Cancel
        </button>
    );
}

export default function DeleteLeadButton({
    id,
    version,
    title,
    compact = false,
}: {
    id: string;
    version: string;
    title: string;
    compact?: boolean;
}) {
    const dialog = useRef<HTMLDialogElement>(null);

    return (
        <>
            <button
                type="button"
                onClick={() => dialog.current?.showModal()}
                className={
                    compact
                        ? "inline-flex items-center gap-1.5 text-sm font-medium text-red-700 hover:underline"
                        : "inline-flex items-center gap-2 rounded-lg bg-red-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-800"
                }
            >
                <Trash2 size={15} aria-hidden="true" />
                {compact ? "Delete" : "Delete Lead"}
            </button>

            <dialog
                ref={dialog}
                aria-labelledby={`delete-title-${id}`}
                className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-gray-200 bg-white p-6 text-gray-900 shadow-xl backdrop:bg-black/50"
            >
                <h2
                    id={`delete-title-${id}`}
                    className="text-xl font-semibold text-gray-900"
                >
                    Delete this lead?
                </h2>

                <p className="mt-3 break-words text-sm font-medium">
                    {title}
                </p>

                <p className="mt-2 text-sm leading-relaxed text-gray-600">
                    This lead will be removed from the active CRM.
                    Its contact information, existing opportunities,
                    and history will be preserved. You can restore
                    it from Deleted Leads.
                </p>

                <form
                    action={setLeadDeleted}
                    className="mt-5 space-y-4"
                >
                    <input type="hidden" name="lead_id" value={id} />
                    <input type="hidden" name="version" value={version} />
                    <input type="hidden" name="operation" value="delete" />
                    <input type="hidden" name="confirm" value="yes" />

                    <label className="block space-y-2 text-sm">
                        <span className="font-medium">
                            Reason for deletion (optional)
                        </span>

                        <textarea
                            name="reason"
                            rows={3}
                            maxLength={1000}
                            placeholder="Enter a reason..."
                            className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm"
                        />
                    </label>

                    <div className="flex justify-end gap-3">
                        <CancelButton
                            close={() => dialog.current?.close()}
                        />
                        <SubmitButton />
                    </div>
                </form>
            </dialog>
        </>
    );
}