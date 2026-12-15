import SessionSecurity from "@/components/auth/SessionSecurity";
import { revokeClientSessions } from "@/actions/session-security";

import Link from "next/link";
import AccountSettings from "./AccountSettings";
import PhoneCallPreferences from "./PhoneCallPreferences";

import {
  getClientPreferences,
  requireCommunicationSession,
} from "@/lib/supabase/communication";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const { supabase, user } =
    await requireCommunicationSession();

  const [profileResult, preferences] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("first_name, last_name, interest")
        .eq("id", user.id)
        .maybeSingle(),
      getClientPreferences().catch(() => null),
    ]);

  const profile =
    !profileResult.error && profileResult.data
      ? {
          firstName:
            profileResult.data.first_name ?? "",
          lastName:
            profileResult.data.last_name ?? "",
          interest:
            profileResult.data.interest ?? "",
        }
      : null;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#8b7355]">
          Client Portal
        </p>

        <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
          Account Settings
        </h1>

        <p className="mt-2 text-sm text-gray-500">
          Manage your personal information, preferences,
          and account security.
        </p>
      </header>

      <section className="rounded-2xl border border-[#e5dfd7] bg-white p-6">
        <h2 className="font-semibold text-[#253471]">
          Password management
        </h2>
        <p className="mt-2 text-sm text-gray-500">
          Update your password without leaving your account.
        </p>
        <Link
          href="/portal/settings/password"
          className="mt-4 inline-block rounded-xl bg-[#253471] px-5 py-3 text-sm font-semibold text-white"
        >
          Change password
        </Link>
      </section>

      <SessionSecurity action={revokeClientSessions} />

      <PhoneCallPreferences
        notice={typeof params.phone_notice === "string"
          ? params.phone_notice
          : undefined}
      />

      <AccountSettings
        profile={profile}
        email={user.email ?? ""}
        preferences={preferences}
      />

      <Link
        href="/portal"
        className="inline-block text-sm font-medium text-[#253471] hover:underline"
      >
        Back to dashboard
      </Link>
    </div>
  );
}