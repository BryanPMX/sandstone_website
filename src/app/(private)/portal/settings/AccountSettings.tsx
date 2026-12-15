"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  User,
  Bell,
  ShieldCheck,
  LockKeyhole,
} from "lucide-react";

import {
  updateProfileAction,
  savePreferencesAction,
} from "../actions";

import type {
  ClientPreferences,
} from "@/lib/supabase/communication";

type Profile = {
  firstName: string;
  lastName: string;
  interest: string;
};

type Props = {
  profile: Profile | null;
  email: string;
  preferences: ClientPreferences | null;
};

const preferenceOptions: {
  key: keyof ClientPreferences;
  title: string;
  description: string;
  future?: boolean;
}[] = [
  {
    key: "message_notifications",
    title: "Message notifications",
    description: "Updates when your agent sends a message.",
  },
  {
    key: "showing_notifications",
    title: "Showing notifications",
    description: "Updates about property showing requests.",
  },
  {
    key: "document_notifications",
    title: "Document notifications",
    description: "Updates about shared real estate documents.",
  },
  {
    key: "journey_notifications",
    title: "Journey notifications",
    description: "Updates about your real estate progress.",
  },
  {
    key: "email_updates",
    title: "Email updates",
    description: "Receive important portal updates at your account email address. Your notification preferences above determine which categories are included.",
  },
  {
    key: "marketing_emails",
    title: "Marketing emails",
    description: "Receive market news and promotional emails.",
    future: true,
  },
];

const inputClass =
  "mt-2 w-full rounded-xl border border-[#e5dfd7] bg-white px-4 py-3 text-sm text-[#2d2f36] outline-none focus:border-[#253471]";

const buttonClass =
  "rounded-xl bg-[#253471] px-6 py-3 text-sm font-semibold text-white hover:bg-[#1d2858] disabled:opacity-50";

export default function AccountSettings({
  profile,
  email,
  preferences,
}: Props) {
  const router = useRouter();

  const [firstName, setFirstName] =
    useState(profile?.firstName ?? "");

  const [lastName, setLastName] =
    useState(profile?.lastName ?? "");

  const [interest, setInterest] =
    useState(profile?.interest ?? "");

  const [options, setOptions] =
    useState(preferences);

  const [savedProfile, setSavedProfile] = useState(profile);
  const [savedPreferences, setSavedPreferences] = useState(preferences);

  const profileDirty = Boolean(
    savedProfile &&
      (
        firstName.trim() !== savedProfile.firstName.trim() ||
        lastName.trim() !== savedProfile.lastName.trim() ||
        interest !== savedProfile.interest
      )
  );

  const preferencesDirty = Boolean(
    options &&
      savedPreferences &&
      preferenceOptions.some(
        ({ key }) => options[key] !== savedPreferences[key]
      )
  );

  const profileValid =
    firstName.trim().length > 0 &&
    firstName.trim().length <= 100 &&
    lastName.trim().length > 0 &&
    lastName.trim().length <= 100 &&
    ["buying", "selling", "both", "browsing"].includes(interest);

  const [savingProfile, setSavingProfile] =
    useState(false);

  const [savingPreferences, setSavingPreferences] =
    useState(false);

  const [profileStatus, setProfileStatus] =
    useState<{ success: boolean; message: string } | null>(null);

  const [preferenceStatus, setPreferenceStatus] =
    useState<{ success: boolean; message: string } | null>(null);

  async function saveProfile() {
    if (savingProfile || !profileDirty || !profileValid) return;

    setSavingProfile(true);
    setProfileStatus(null);

    try {
      const result = await updateProfileAction({
        firstName,
        lastName,
        interest,
      });

      setProfileStatus({
        success: result.success,
        message: result.success
          ? result.message
          : result.error,
      });

      if (result.success) {
        const updated = {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          interest,
        };

        setFirstName(updated.firstName);
        setLastName(updated.lastName);
        setSavedProfile(updated);
        router.refresh();
      }
    } catch {
      setProfileStatus({
        success: false,
        message: "Unable to save your profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePreferences() {
    if (!options || savingPreferences || !preferencesDirty) return;

    setSavingPreferences(true);
    setPreferenceStatus(null);

    try {
      const result =
        await savePreferencesAction(options);

      setPreferenceStatus({
        success: result.success,
        message: result.success
          ? result.message
          : result.error,
      });

      if (result.success) {
        setSavedPreferences({ ...options });
        router.refresh();
      }
    } catch {
      setPreferenceStatus({
        success: false,
        message: "Unable to save your preferences.",
      });
    } finally {
      setSavingPreferences(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#e5dfd7] bg-white p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <User className="text-[#8b7355]" size={23} />

          <div>
            <h2 className="text-lg font-semibold text-[#253471]">
              Personal information
            </h2>

            <p className="text-sm text-gray-500">
              Manage your client profile.
            </p>
          </div>
        </div>

        {!profile ? (
          <p role="alert" className="text-sm text-red-700">
            Your profile is temporarily unavailable.
          </p>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void saveProfile();
            }}
            className="space-y-5"
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="text-sm font-medium text-[#253471]">
                First name

                <input
                  required
                  maxLength={100}
                  autoComplete="given-name"
                  value={firstName}
                  disabled={savingProfile}
                  onChange={(event) =>
                    setFirstName(event.target.value)
                  }
                  className={inputClass}
                />
              </label>

              <label className="text-sm font-medium text-[#253471]">
                Last name

                <input
                  required
                  maxLength={100}
                  autoComplete="family-name"
                  value={lastName}
                  disabled={savingProfile}
                  onChange={(event) =>
                    setLastName(event.target.value)
                  }
                  className={inputClass}
                />
              </label>
            </div>

            <label className="block text-sm font-medium text-[#253471]">
              Email address

              <input
                type="email"
                value={email}
                readOnly
                className={`${inputClass} bg-gray-50 text-gray-500`}
              />

              <span className="mt-2 block text-xs font-normal text-gray-500">
                Your verified account email.
              </span>
            </label>

            <label className="block text-sm font-medium text-[#253471]">
              Real estate interests

              <select
                required
                value={interest}
                disabled={savingProfile}
                onChange={(event) =>
                  setInterest(event.target.value)
                }
                className={inputClass}
              >
                <option value="" disabled>
                  Select your interest
                </option>
                <option value="buying">Buying a home</option>
                <option value="selling">Selling a home</option>
                <option value="both">Buying and selling</option>
                <option value="browsing">Just browsing</option>
              </select>
            </label>

            {profileStatus && (
              <p
                role="status"
                className={`rounded-xl p-3 text-sm ${
                  profileStatus.success
                    ? "bg-green-50 text-green-800"
                    : "bg-red-50 text-red-700"
                }`}
              >
                {profileStatus.message}
              </p>
            )}

            {profileDirty && (
              <p role="status" className="text-sm text-[#8b7355]">
                You have unsaved profile changes.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={savingProfile || !profileDirty || !profileValid}
                className={buttonClass}
              >
                {savingProfile ? "Saving..." : "Save profile"}
              </button>

              {profileDirty && (
                <button
                  type="button"
                  disabled={savingProfile}
                  onClick={() => {
                    if (!savedProfile) return;
                    setFirstName(savedProfile.firstName);
                    setLastName(savedProfile.lastName);
                    setInterest(savedProfile.interest);
                    setProfileStatus(null);
                  }}
                  className="rounded-xl border border-[#e5dfd7] px-5 py-3 text-sm font-semibold text-[#253471] disabled:opacity-50"
                >
                  Discard changes
                </button>
              )}
            </div>
          </form>
        )}
      </section>

      <section className="rounded-2xl border border-[#e5dfd7] bg-white p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <Bell className="text-[#8b7355]" size={23} />

          <div>
            <h2 className="text-lg font-semibold text-[#253471]">
              Notification preferences
            </h2>

            <p className="text-sm text-gray-500">
              Choose which portal updates you want to receive and whether important updates should also be sent to your account email.
            </p>
          </div>
        </div>

        {!options ? (
          <p role="alert" className="text-sm text-red-700">
            Preferences are temporarily unavailable.
          </p>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void savePreferences();
            }}
          >
            <div className="mb-4 rounded-xl border border-[#e5dfd7] bg-[#faf9f7] p-4">
              <p className="text-sm font-semibold text-[#253471]">
                Email notifications
              </p>
              <p className="mt-1 text-sm text-gray-600">
                Email updates use your account email address.
                You can change your preferences at any time.
                Saving your preferences does not immediately send an email.
                Delivery is subject to service availability.
              </p>
              <p className="mt-2 text-xs text-gray-500">
                Text message notifications are not currently available.
                Phone call preferences are managed separately.
              </p>
            </div>

            <div className="divide-y divide-[#e5dfd7]">
              {preferenceOptions.map((option) => (
                <label
                  key={option.key}
                  className="flex items-center justify-between gap-5 py-4"
                >
                  <span>
                    <span className="block text-sm font-semibold text-[#253471]">
                      {option.title}
                    </span>

                    <span className="mt-1 block text-sm text-gray-500">
                      {option.description}
                    </span>

                    {option.future && (
                      <span className="mt-1 block text-xs text-[#8b7355]">
                        Marketing emails are not currently available
                      </span>
                    )}
                  </span>

                  <input
                    type="checkbox"
                    checked={options[option.key]}
                    disabled={
                      savingPreferences || option.future
                    }
                    onChange={(event) =>
                      setOptions((previous) =>
                        previous
                          ? {
                              ...previous,
                              [option.key]:
                                event.target.checked,
                            }
                          : previous
                      )
                    }
                    className="h-5 w-5 shrink-0 accent-[#253471]"
                  />
                </label>
              ))}
            </div>

            {preferenceStatus && (
              <p
                role="status"
                className={`my-4 rounded-xl p-3 text-sm ${
                  preferenceStatus.success
                    ? "bg-green-50 text-green-800"
                    : "bg-red-50 text-red-700"
                }`}
              >
                {preferenceStatus.message}
              </p>
            )}

            {preferencesDirty && (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <p role="status" className="text-sm text-[#8b7355]">
                  You have unsaved preference changes.
                </p>

                <button
                  type="button"
                  disabled={savingPreferences}
                  onClick={() => {
                    setOptions(savedPreferences);
                    setPreferenceStatus(null);
                  }}
                  className="text-sm font-semibold text-[#253471] hover:underline disabled:opacity-50"
                >
                  Discard changes
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={savingPreferences || !preferencesDirty}
              className={`${buttonClass} mt-5`}
            >
              {savingPreferences
                ? "Saving..."
                : "Save preferences"}
            </button>
          </form>
        )}
      </section>

      <section className="rounded-2xl border border-[#e5dfd7] bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <ShieldCheck
            className="text-[#8b7355]"
            size={23}
          />

          <div>
            <h2 className="text-lg font-semibold text-[#253471]">
              Account security
            </h2>

            <p className="text-sm text-gray-500">
              Manage your account security.
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center gap-3 rounded-xl bg-[#f8f6f3] p-4">
          <ShieldCheck
            size={20}
            className="text-[#253471]"
          />

          <div>
            <p className="text-sm font-semibold text-[#253471]">
              Email verified
            </p>

            <p className="mt-1 break-all text-xs text-gray-500">
              {email}
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-start gap-3">
          <LockKeyhole
            size={20}
            className="mt-1 text-[#8b7355]"
          />

          <div>
            <p className="text-sm font-semibold text-[#253471]">
              Password management
            </p>

            <p className="mt-1 text-sm text-gray-500">
              If you forget your password, use the existing
              password recovery option on the sign-in page
              after signing out.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}