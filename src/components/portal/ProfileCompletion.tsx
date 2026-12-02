import Link from "next/link";
import {
  CheckCircle2,
  Circle,
  ArrowRight,
  UserRound,
} from "lucide-react";

import type { PortalProfile } from "@/lib/supabase/profile";

export default function ProfileCompletion({
  profile,
}: {
  profile: PortalProfile;
}) {
  const items = [
    {
      label: "First name",
      complete: Boolean(profile.firstName.trim()),
    },
    {
      label: "Last name",
      complete: Boolean(profile.lastName.trim()),
    },
    {
      label: "Account email",
      complete: Boolean(profile.email.trim()),
    },
    {
      label: "Real estate interests",
      complete: ["buying", "selling", "both", "browsing"].includes(
        profile.interest ?? ""
      ),
    },
  ];

  const completed = items.filter((item) => item.complete).length;
  const percentage = Math.round((completed / items.length) * 100);

  if (!profile.profileAvailable) {
    return (
      <section className="rounded-2xl border border-[#e5dfd7] bg-white p-5">
        <h2 className="font-semibold text-[#253471]">
          Profile information
        </h2>
        <p className="mt-2 text-sm text-gray-500">
          Your profile is temporarily unavailable.
        </p>
        <Link
          href="/portal/settings"
          className="mt-4 inline-flex text-sm font-semibold text-[#253471] hover:underline"
        >
          Open account settings
        </Link>
      </section>
    );
  }

  if (percentage === 100) return null;

  return (
    <section className="rounded-2xl border border-[#e5dfd7] bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#f8f6f3] text-[#8b7355]">
            <UserRound size={22} aria-hidden="true" />
          </div>

          <div>
            <h2 className="font-semibold text-[#253471]">
              Complete your profile
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              Help your Sandstone team understand your goals.
            </p>
          </div>
        </div>

        <span className="text-lg font-semibold text-[#253471]">
          {percentage}%
        </span>
      </div>

      <div
        role="progressbar"
        aria-label="Profile completion"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percentage}
        className="mt-5 h-2 overflow-hidden rounded-full bg-[#eee4d9]"
      >
        <div
          className="h-full rounded-full bg-[#253471]"
          style={{ width: `${percentage}%` }}
        />
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <div
            key={item.label}
            className="flex items-center gap-2 text-sm text-gray-600"
          >
            {item.complete ? (
              <CheckCircle2
                size={17}
                className="text-green-700"
                aria-label="Complete"
              />
            ) : (
              <Circle
                size={17}
                className="text-[#b79678]"
                aria-label="Incomplete"
              />
            )}

            {item.label}
          </div>
        ))}
      </div>

      <Link
        href="/portal/settings"
        className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#253471] px-4 py-3 text-sm font-semibold text-white hover:bg-[#1d2858]"
      >
        Complete profile
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </section>
  );
}