"use client";

import { useActionState } from "react";
import { ShieldCheck, LogOut } from "lucide-react";

type SessionState = {
  success: boolean;
  message: string;
} | null;

type Props = {
  action: (
    previous: SessionState,
    formData: FormData
  ) => Promise<SessionState>;
};

export default function SessionSecurity({ action }: Props) {
  const [state, formAction, pending] =
    useActionState(action, null);

  return (
    <section className="rounded-2xl border border-[#e5dfd7] bg-white p-6 shadow-sm">
      <div className="flex items-start gap-3">
        <ShieldCheck
          aria-hidden="true"
          className="mt-1 h-6 w-6 shrink-0 text-[#8b7355]"
        />

        <div>
          <h2 className="text-lg font-semibold text-[#253471]">
            Session security
          </h2>

          <p className="mt-2 text-sm text-gray-600">
            Protect your account if you lose a device or
            suspect unauthorized access.
          </p>
        </div>
      </div>

      <div className="mt-5 rounded-xl bg-[#f8f6f3] p-4">
        <h3 className="font-semibold text-[#253471]">
          Sign out all devices
        </h3>

        <p className="mt-2 text-sm text-gray-600">
          Revoke refresh sessions across your devices,
          including this device. Existing access tokens
          may remain valid until they expire.
        </p>
      </div>

      <form action={formAction} className="mt-5 space-y-4">
        <label className="flex items-start gap-3 text-sm text-[#2d2f36]">
          <input
            type="checkbox"
            name="confirmation"
            required
            disabled={pending}
            className="mt-1 h-4 w-4 shrink-0 accent-[#253471]"
          />

          <span>
            I understand that I will need to sign in again.
          </span>
        </label>

        {state && (
          <p
            role="alert"
            className="rounded-xl bg-red-50 p-3 text-sm text-red-700"
          >
            {state.message}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 px-5 py-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
        >
          <LogOut aria-hidden="true" className="h-4 w-4" />

          {pending
            ? "Signing out..."
            : "Sign out all devices"}
        </button>
      </form>
    </section>
  );
}