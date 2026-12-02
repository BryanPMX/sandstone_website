"use client";

import { useFormStatus } from "react-dom";

type WorkspaceSubmitButtonProps = {
  label: string;
  pendingLabel?: string;
  disabled?: boolean;
};

export default function WorkspaceSubmitButton({
  label,
  pendingLabel = "Saving...",
  disabled = false,
}: WorkspaceSubmitButtonProps) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={disabled || pending}
      aria-busy={pending}
      className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#253471] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1d2858] disabled:opacity-50"
    >
      {pending ? pendingLabel : label}
    </button>
  );
}