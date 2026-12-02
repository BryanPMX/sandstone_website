import SessionSecurity from "@/components/auth/SessionSecurity";
import { revokeAgentSessions } from "@/actions/session-security";

import Image from "next/image";
import { ShieldCheck } from "lucide-react";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import { saveAgentPreferences } from "../productivity-actions";

export const dynamic = "force-dynamic";

export default async function AgentSettingsPage() {
  const { supabase, user, agent } = await requireAgentSession();

  const { data, error } = await supabase
    .from("agent_preferences")
    .select(
      "message_notifications, showing_notifications, assignment_notifications, task_notifications"
    )
    .eq("agent_id", user.id)
    .maybeSingle();

  if (error) {
    throw new Error("Unable to load account settings.");
  }

  const preferences = [
    {
      key: "message_notifications",
      label: "Client messages",
      description: "Receive notifications for new private messages.",
      enabled: data?.message_notifications ?? true,
    },
    {
      key: "showing_notifications",
      label: "Showing activity",
      description: "Receive notifications for showing requests and cancellations.",
      enabled: data?.showing_notifications ?? true,
    },
    {
      key: "assignment_notifications",
      label: "Client assignments",
      description: "Receive notifications when the owner assigns a client.",
      enabled: data?.assignment_notifications ?? true,
    },
    {
      key: "task_notifications",
      label: "Task notifications",
      description: "Receive automatic in-app reminders for upcoming task deadlines.",
      enabled: data?.task_notifications ?? true,
    },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-[#253471] p-7 text-white">
        <h1 className="text-3xl font-bold">Account Settings</h1>
        <p className="mt-3 text-sm text-white/80">
          Manage your employee account preferences.
        </p>
      </section>

      <section className="rounded-xl border bg-white p-6">
        <div className="flex items-center gap-4">
          <Image
            src={agent.image}
            alt={agent.name}
            width={80}
            height={80}
            className="h-20 w-20 rounded-full object-cover"
          />

          <div>
            <h2 className="text-xl font-bold text-[#253471]">
              {agent.name}
            </h2>
            <p className="text-sm text-gray-500">{agent.role}</p>
            <p className="mt-1 break-all text-sm">{user.email}</p>
          </div>
        </div>

        <div className="mt-5 flex items-center gap-2 rounded-lg bg-[#f8f6f3] p-4 text-sm">
          <ShieldCheck className="h-5 w-5 text-[#253471]" />
          Employee account managed by the Sandstone owner.
        </div>
      </section>

      <a href="/agent-portal/settings/password" className="block underline text-[#253471]">Change password</a>
<SessionSecurity action={revokeAgentSessions} />

      <form
        action={saveAgentPreferences}
        className="space-y-5 rounded-xl border bg-white p-6"
      >
        <h2 className="text-lg font-bold text-[#253471]">
          Notification Preferences
        </h2>

        {preferences.map((preference) => (
          <label
            key={preference.key}
            className="flex items-center justify-between gap-4 border-b pb-4"
          >
            <div>
              <p className="font-medium">{preference.label}</p>
              <p className="mt-1 text-sm text-gray-500">
                {preference.description}
              </p>
            </div>

            <input
              type="checkbox"
              name={preference.key}
              defaultChecked={preference.enabled}
              className="h-5 w-5 accent-[#253471]"
            />
          </label>
        ))}

        <button className="rounded-lg bg-[#253471] px-5 py-3 text-sm font-semibold text-white">
          Save Preferences
        </button>
      </form>

      <section className="rounded-xl border bg-white p-6">
        <h2 className="font-bold text-[#253471]">
          Account Security
        </h2>

        <p className="mt-3 text-sm text-gray-600">
          Contact the Sandstone owner for employee account access,
          email changes or administrative password resets.
        </p>
      </section>
    </div>
  );
}