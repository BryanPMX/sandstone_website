import { Phone } from "lucide-react";
import { requireClientCommunicationSession } from "@/lib/supabase/communication";
import { savePhonePreference } from "./phone-actions";

export default async function PhoneCallPreferences({
  notice,
}: {
  notice?: string;
}) {
  const { supabase, user } = await requireClientCommunicationSession();

  const { data, error } = await supabase
    .from("phone_call_preferences")
    .select("phone_normalized,preference")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    return (
      <section className="rounded-2xl border bg-white p-6">
        <h2 className="font-semibold text-[#253471]">
          Phone call preferences
        </h2>
        <p className="mt-2 text-sm text-red-700">
          Unable to load your calling preferences.
        </p>
      </section>
    );
  }

  const messages: Record<string, string> = {
    saved: "Your calling preference has been saved.",
    invalid: "Enter a valid phone number and select a preference.",
    failed: "Unable to save your calling preference.",
  };

  return (
    <section className="rounded-2xl border border-[#e5dfd7] bg-white p-6">
      <div className="flex items-center gap-3">
        <Phone className="h-5 w-5 text-[#8b7355]" />
        <h2 className="font-semibold text-[#253471]">
          Phone call preferences
        </h2>
      </div>

      <p className="mt-2 text-sm text-gray-600">
        Choose whether Sandstone agents may contact you by phone.
        This does not change your email or text message preferences.
      </p>

      {notice && messages[notice] && (
        <p role="status" className="mt-4 rounded-lg bg-gray-50 p-3 text-sm">
          {messages[notice]}
        </p>
      )}

      <form action={savePhonePreference} className="mt-5 space-y-4">
        <label className="block space-y-2 text-sm font-medium">
          <span>Your phone number</span>
          <input
            type="tel"
            name="phone"
            required
            maxLength={40}
            autoComplete="tel"
            defaultValue={data?.phone_normalized ?? ""}
            className="w-full rounded-xl border px-4 py-3"
          />
        </label>

        <fieldset className="space-y-3">
          <legend className="mb-3 text-sm font-medium">
            Calling preference
          </legend>

          <label className="flex items-start gap-3 rounded-xl border p-4">
            <input
              type="radio"
              name="preference"
              value="allow"
              required
              defaultChecked={data?.preference === "allow"}
            />
            <span>
              <span className="block text-sm font-semibold">
                Allow phone calls
              </span>
              <span className="text-sm text-gray-500">
                I am willing to receive calls from Sandstone,
                subject to applicable calling restrictions.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 rounded-xl border p-4">
            <input
              type="radio"
              name="preference"
              value="deny"
              required
              defaultChecked={data?.preference === "deny"}
            />
            <span>
              <span className="block text-sm font-semibold">
                Do not call me
              </span>
              <span className="text-sm text-gray-500">
                Add my number to Sandstone's Do Not Call List.
              </span>
            </span>
          </label>
        </fieldset>

        <p className="text-xs text-gray-500">
          Selecting Allow phone calls does not automatically remove
          an existing restriction. Contact Sandstone for assistance
          reviewing a previous restriction.
        </p>

        <button className="rounded-xl bg-[#253471] px-5 py-3 text-sm font-semibold text-white">
          Save calling preference
        </button>
      </form>
    </section>
  );
}