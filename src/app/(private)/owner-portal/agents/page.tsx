import Image from "next/image";
import { agents } from "@/data/agents";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import {
  createAgentAccount,
  suspendAgentAccount,
  reactivateAgentAccount,
  resetAgentPassword,
  removeAgentAccount,
} from "./actions";

const messages: Record<string, string> = {
  created: "Agent account created. Access is locked pending activation.",
  suspended: "Agent access suspended.",
  reactivated: "Agent reactivated. Password change is required.",
  "password-reset": "Password reset. Account locked pending reactivation.",
  removed: "Agent access permanently removed. Historical records retained.",
  "invalid-input": "Check the email and password requirements.",
  "invalid-agent": "Invalid agent profile.",
  "account-exists": "An account already exists for this agent.",
  "creation-failed": "Unable to create account. Check the email and configuration.",
  "confirmation-required": "Confirm permanent account removal.",
  "suspension-confirmation-required": "Confirm employee suspension.",
};

const successStatuses = [
  "created",
  "suspended",
  "reactivated",
  "password-reset",
  "removed",
];

const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-3 text-sm";

function PasswordFields() {
  return (
    <>
      <label className="block text-sm font-medium">
        Password
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          required
          className={inputClass}
        />
      </label>

      <label className="block text-sm font-medium">
        Confirm password
        <input
          name="confirmation"
          type="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          required
          className={inputClass}
        />
      </label>

      <p className="text-xs text-gray-500">
        At least 12 characters, including uppercase,
        lowercase and a number.
      </p>
    </>
  );
}

export default async function AgentManagementPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; account?: string }>;
}) {
  const { supabase } = await requireOwnerSession();
  const params = await searchParams;

  const { data, error } = await supabase
    .from("agent_accounts")
    .select(
      "agent_slug, user_id, active, must_change_password, removed_at, created_at"
    );

  if (error) {
    throw new Error("Unable to load agent accounts.");
  }

  const accounts = data ?? [];

  const query =
    typeof params.q === "string"
      ? params.q.trim().toLowerCase().slice(0, 100)
      : "";

  const accountFilter =
    typeof params.account === "string"
      ? params.account
      : "";

  function getStatus(slug: string) {
    const account = accounts.find(
      (item) => item.agent_slug === slug
    );

    if (!account) return "unprovisioned";
    if (account.removed_at) return "removed";
    if (!account.active) return "inactive";
    if (account.must_change_password) return "password-required";
    return "active";
  }

  const filteredAgents = agents.filter((agent) => {
    const searchable =
      `${agent.name} ${agent.role} ${agent.slug}`.toLowerCase();

    return (
      searchable.includes(query) &&
      (!accountFilter || getStatus(agent.slug) === accountFilter)
    );
  });

  const statistics = [
    {
      label: "Team members",
      value: agents.length,
    },
    {
      label: "Active accounts",
      value: agents.filter(
        (agent) => getStatus(agent.slug) === "active"
      ).length,
    },
    {
      label: "Inactive accounts",
      value: agents.filter(
        (agent) => getStatus(agent.slug) === "inactive"
      ).length,
    },
    {
      label: "Password change required",
      value: agents.filter(
        (agent) => getStatus(agent.slug) === "password-required"
      ).length,
    },
    {
      label: "Not provisioned",
      value: agents.filter(
        (agent) => getStatus(agent.slug) === "unprovisioned"
      ).length,
    },
    {
      label: "Removed accounts",
      value: agents.filter(
        (agent) => getStatus(agent.slug) === "removed"
      ).length,
    },
  ];
  const status = typeof params.status === "string"
    ? params.status
    : "";

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-[#253471] p-7 text-white">
        <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
          Authorized Staff Access
        </p>
        <h2 className="mt-2 text-3xl font-bold">
          Agent Account Management
        </h2>
        <p className="mt-3 text-sm text-white/80">
          Create employee credentials and manage access
          to the Sandstone Agent Portal.
        </p>
      </section>

      {messages[status] && (
        <div
          role="status"
          className={`rounded-xl border p-4 text-sm ${
            successStatuses.includes(status)
              ? "border-green-200 bg-green-50 text-green-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {messages[status]}
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {statistics.map((item) => (
          <article
            key={item.label}
            className="rounded-xl border bg-white p-4"
          >
            <p className="text-xs text-gray-500">
              {item.label}
            </p>
            <p className="mt-2 text-2xl font-semibold text-[#253471]">
              {item.value}
            </p>
          </article>
        ))}
      </section>

      <details className="rounded-xl border bg-[#f8f6f3] p-5">
        <summary className="cursor-pointer font-semibold text-[#253471]">
          Employee account lifecycle
        </summary>

        <div className="mt-4 space-y-3 text-sm text-gray-600">
          <p>
            <strong>Provision:</strong> Create an employee
            account with temporary credentials.
          </p>
          <p>
            <strong>Activate:</strong> Enable employee access
            and require a password change.
          </p>
          <p>
            <strong>Suspend:</strong> Disable employee access
            without deleting historical records.
          </p>
          <p>
            <strong>Reset:</strong> Replace the employee
            password and lock access pending reactivation.
          </p>
          <p>
            <strong>Remove:</strong> Permanently disable
            employee access while retaining business history.
          </p>
          <p>
            Temporary credentials must be shared through
            an approved secure channel. This page does not
            send invitation emails or text messages.
          </p>
        </div>
      </details>

      <form
        method="get"
        className="flex flex-wrap gap-3 rounded-xl border bg-white p-4"
      >
        <input
          name="q"
          aria-label="Search employees"
          defaultValue={query}
          maxLength={100}
          placeholder="Search employees..."
          className="min-w-0 flex-1 rounded-lg border px-4 py-3 text-sm"
        />

        <select
          name="account"
          aria-label="Filter account status"
          defaultValue={accountFilter}
          className="rounded-lg border px-4 py-3 text-sm"
        >
          <option value="">All accounts</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="password-required">
            Password change required
          </option>
          <option value="unprovisioned">Not provisioned</option>
          <option value="removed">Removed</option>
        </select>

        <button className="rounded-lg bg-[#253471] px-5 py-3 text-sm text-white">
          Search
        </button>

        <a
          href="/owner-portal/agents"
          className="px-3 py-3 text-sm text-[#253471]"
        >
          Clear
        </a>
      </form>

      <p className="text-sm text-gray-500">
        Showing {filteredAgents.length} of {agents.length} team members
      </p>

      {filteredAgents.length === 0 && (
        <section className="rounded-xl border bg-white p-10 text-center">
          <h3 className="font-semibold text-[#253471]">
            No matching employees
          </h3>
          <p className="mt-2 text-sm text-gray-500">
            Try a different search or account status.
          </p>
        </section>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        {filteredAgents.map((agent) => {
          const account = accounts.find(
            (item) => item.agent_slug === agent.slug
          );

          const accountStatus = !account
            ? "Not provisioned"
            : account.removed_at
              ? "Removed"
              : !account.active
                ? "Inactive"
                : account.must_change_password
                  ? "Password change required"
                  : "Active";

          return (
            <section
              key={agent.slug}
              className="rounded-xl border bg-white p-5"
            >
              <div className="flex flex-wrap items-center gap-4">
                <Image
                  src={agent.image}
                  alt={agent.name}
                  width={64}
                  height={64}
                  className="h-16 w-16 rounded-full object-cover"
                />

                <div className="min-w-0 flex-1">
                  <h3 className="font-bold text-[#253471]">
                    {agent.name}
                  </h3>
                  <p className="text-xs text-gray-500">
                    {agent.role}
                  </p>
                </div>

                <span className="rounded-full bg-gray-100 px-3 py-2 text-xs">
                  {accountStatus}
                </span>
              </div>

              {!account ? (
                <details className="mt-5 rounded-lg border p-4">
                  <summary className="cursor-pointer font-semibold text-[#253471]">
                    Create Agent Account
                  </summary>

                  <form action={createAgentAccount} className="mt-4 space-y-4">
                    <input
                      type="hidden"
                      name="slug"
                      value={agent.slug}
                    />

                    <label className="block text-sm font-medium">
                      Employee email
                      <input
                        name="email"
                        type="email"
                        maxLength={254}
                        autoComplete="off"
                        required
                        className={inputClass}
                      />
                    </label>

                    <PasswordFields />

                    <p className="text-xs text-gray-500">
                      First-login password change is mandatory.
                    </p>

                    <button className="w-full rounded-lg bg-[#253471] px-4 py-3 text-sm font-semibold text-white">
                      Create Account
                    </button>
                  </form>
                </details>
              ) : account.removed_at ? (
                <p className="mt-5 text-sm text-gray-500">
                  Employee access removed. Historical records retained.
                </p>
              ) : (
                <div className="mt-5 space-y-4">
                  {account.active ? (
                    <form
                      action={suspendAgentAccount.bind(null, agent.slug)}
                      className="space-y-3"
                    >
                      <label className="flex items-start gap-2 text-xs text-gray-600">
                        <input
                          type="checkbox"
                          name="confirm"
                          required
                          className="mt-0.5 accent-[#253471]"
                        />
                        Confirm suspension of employee access.
                      </label>
                      <button className="w-full rounded-lg border border-amber-300 px-4 py-3 text-sm text-amber-800">
                        Suspend Account
                      </button>
                    </form>
                  ) : (
                    <form action={reactivateAgentAccount.bind(null, agent.slug)}>
                      <button className="w-full rounded-lg bg-[#253471] px-4 py-3 text-sm text-white">
                        Activate Account
                      </button>
                    </form>
                  )}

                  <details className="rounded-lg border p-4">
                    <summary className="cursor-pointer text-sm font-semibold">
                      Reset Password
                    </summary>

                    <form
                      action={resetAgentPassword.bind(null, agent.slug)}
                      className="mt-4 space-y-4"
                    >
                      <PasswordFields />

                      <button className="w-full rounded-lg bg-[#253471] px-4 py-3 text-sm text-white">
                        Set New Password
                      </button>
                    </form>
                  </details>

                  <details className="rounded-lg border border-red-200 p-4">
                    <summary className="cursor-pointer text-sm font-semibold text-red-700">
                      Remove Account
                    </summary>

                    <form
                      action={removeAgentAccount.bind(null, agent.slug)}
                      className="mt-4 space-y-4"
                    >
                      <p className="text-sm text-gray-600">
                        Permanently remove employee access while
                        retaining historical records.
                      </p>

                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="confirm"
                          required
                        />
                        Confirm permanent access removal
                      </label>

                      <button className="w-full rounded-lg bg-red-700 px-4 py-3 text-sm text-white">
                        Remove Employee Access
                      </button>
                    </form>
                  </details>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}