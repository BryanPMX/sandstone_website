import { LockKeyhole, ShieldCheck } from "lucide-react";
import { requireAgentPasswordSession } from "@/lib/supabase/agent-password-session";
import { logoutAction } from "@/actions/auth";
import { changeAgentPassword } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Change Employee Password | Sandstone",
  robots: { index: false, follow: false },
};

const inputClass =
  "mt-2 w-full rounded-lg border border-gray-300 px-4 py-3 text-sm";

export default async function AgentPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;

  const messages: Record<string, string> = {
    "invalid-password": "Check the password requirements and confirmation.",
    "incorrect-password": "Your current password is incorrect.",
    "account-changed": "Your account status changed. Please sign in again.",
    "update-failed": "Unable to update your password.",
    "session-revocation-failed": "Password changed, but access remains locked. Contact the owner.",
  };
  const { user } = await requireAgentPasswordSession();

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f8f6f3] p-5">
      <section className="w-full max-w-lg overflow-hidden rounded-2xl border bg-white shadow-sm">

        <div className="bg-[#253471] p-8 text-white">
          <LockKeyhole className="mb-5 h-10 w-10 text-[#d0ae8c]" />

          <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
            Sandstone Real Estate Group
          </p>

          <h1 className="mt-3 text-3xl font-bold">
            Secure Your Account
          </h1>

          <p className="mt-3 text-sm text-white/80">
            You must change your temporary password before
            accessing the Agent Portal.
          </p>
        </div>

        <div className="space-y-5 p-8">

          <div className="rounded-lg bg-gray-50 p-4">
            <p className="text-xs text-gray-500">
              Employee account
            </p>

            <p className="mt-1 break-all text-sm font-medium">
              {user.email}
            </p>
          </div>

          {typeof status === "string" && messages[status] && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {messages[status]}
            </div>
          )}

          <form action={changeAgentPassword} className="space-y-5">
          <label className="block text-sm font-medium">
            Current password
            <input
              type="password"
              name="currentPassword" autoComplete="current-password" required maxLength={128}
              className={inputClass}
            />
          </label>

          <label className="block text-sm font-medium">
            New password
            <input
              type="password"
              name="password" autoComplete="new-password" required minLength={12} maxLength={128}
              className={inputClass}
            />
          </label>

          <label className="block text-sm font-medium">
            Confirm new password
            <input
              type="password"
              name="confirmation" autoComplete="new-password" required minLength={12} maxLength={128}
              className={inputClass}
            />
          </label>

          <div className="rounded-lg border bg-gray-50 p-4 text-sm">
            <p className="font-semibold">
              Password requirements
            </p>

            <ul className="mt-2 list-disc space-y-1 pl-5 text-gray-600">
              <li>At least 12 characters</li>
              <li>One uppercase letter</li>
              <li>One lowercase letter</li>
              <li>One number</li>
              <li>Different from your temporary password</li>
            </ul>
          </div>

          <button
            className="w-full rounded-lg bg-[#253471] hover:bg-[#1d2858] px-4 py-3 font-semibold text-white"
          >
            Change Password
          </button>

          <p className="text-xs text-gray-500">
            After changing your password, sign in again using your new password.
          </p>

          </form>
<div className="flex items-center gap-2 text-xs text-gray-500">
            <ShieldCheck className="h-5 w-5 text-[#253471]" />
            Your password is never displayed to other users.
          </div>

          <form action={logoutAction}>
            <button className="w-full border-t pt-4 text-sm text-[#253471]">
              Sign Out
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}