"use client";

import { useActionState } from "react";
import Link from "next/link";
import { LockKeyhole, ShieldCheck } from "lucide-react";

type PasswordState = {
  success: boolean;
  message: string;
} | null;

type Props = {
  action: (
    previous: PasswordState,
    formData: FormData
  ) => Promise<PasswordState>;
  backHref: string;
};

const inputClass =
  "mt-2 w-full rounded-xl border border-[#e5dfd7] bg-white px-4 py-3 text-sm outline-none focus:border-[#253471] focus:ring-2 focus:ring-[#253471]/20";

export default function AccountPasswordForm({
  action,
  backHref,
}: Props) {
  const [state, formAction, pending] =
    useActionState(action, null);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        href={backHref}
        className="text-sm font-medium text-[#253471] hover:underline"
      >
        Back to account settings
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <LockKeyhole className="mb-4 h-8 w-8" />
        <h1 className="text-3xl font-semibold">
          Change password
        </h1>
        <p className="mt-2 text-sm text-white/80">
          Keep your Sandstone account secure.
        </p>
      </header>

      <form
        action={formAction}
        className="space-y-5 rounded-2xl border border-[#e5dfd7] bg-white p-6 shadow-sm"
      >
        <label className="block text-sm font-medium text-[#253471]">
          Current password
          <input
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
            className={inputClass}
          />
        </label>

        <label className="block text-sm font-medium text-[#253471]">
          New password
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            aria-describedby="password-requirements"
            className={inputClass}
          />
        </label>

        <label className="block text-sm font-medium text-[#253471]">
          Confirm new password
          <input
            name="confirmation"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            className={inputClass}
          />
        </label>

        <div className="flex gap-3 rounded-xl bg-[#f8f6f3] p-4">
          <ShieldCheck className="h-5 w-5 shrink-0 text-[#8b7355]" />
          <div
            id="password-requirements"
            className="space-y-2 text-sm text-gray-600"
          >
            <p className="font-semibold text-[#253471]">
              Password requirements
            </p>
            <p>At least 12 characters.</p>
            <p>Uppercase and lowercase letters.</p>
            <p>At least one number.</p>
            <p>Different from your current password.</p>
            <p>
              You will need to sign in again after changing
              your password.
            </p>
          </div>
        </div>

        {state && (
          <p
            role={state.success ? "status" : "alert"}
            className={`rounded-xl p-4 text-sm ${
              state.success
                ? "bg-green-50 text-green-800"
                : "bg-red-50 text-red-700"
            }`}
          >
            {state.message}
          </p>
        )}

        {state?.success ? (
          <Link
            href="/login"
            className="inline-block rounded-xl bg-[#253471] px-6 py-3 text-sm font-semibold text-white"
          >
            Return to sign in
          </Link>
        ) : (
          <button
            type="submit"
            disabled={pending}
            className="w-full rounded-xl bg-[#253471] px-6 py-3 text-sm font-semibold text-white hover:bg-[#1d2858] disabled:opacity-50 sm:w-auto"
          >
            {pending ? "Updating password..." : "Change password"}
          </button>
        )}
      </form>
    </div>
  );
}