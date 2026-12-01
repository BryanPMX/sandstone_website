import Link from "next/link";
import AccountSettings from "./AccountSettings";

import {
  getClientPreferences,
  requireCommunicationSession,
} from "@/lib/supabase/communication";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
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