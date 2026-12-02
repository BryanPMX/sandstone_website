import OwnerBusinessMetrics from "./OwnerBusinessMetrics";
import Link from "next/link";
import { agents } from "@/data/agents";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export default async function OwnerDashboard() {
  const { supabase } = await requireOwnerSession();

  const { data, error } = await supabase
    .from("agent_accounts")
    .select("agent_slug, active, must_change_password, removed_at");

  if (error) {
    throw new Error("Unable to load agent accounts.");
  }

  const accounts = data ?? [];

  const metrics = [
    ["Agent Profiles", agents.length],
    ["Provisioned Accounts", accounts.length],
    ["Active Accounts", accounts.filter(
      (a) => a.active && !a.removed_at && !a.must_change_password
    ).length],
    ["Password Change Required", accounts.filter(
      (a) => a.active && !a.removed_at && a.must_change_password
    ).length],
    ["Inactive Accounts", accounts.filter(
      (a) => !a.active && !a.removed_at
    ).length],
    ["Removed Accounts", accounts.filter(
      (a) => Boolean(a.removed_at)
    ).length],
  ] as const;

  return (
        <>
    <div className="space-y-6">
      <section className="rounded-2xl bg-[#253471] p-8 text-white">
        <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
          Executive Administration
        </p>
        <h2 className="mt-3 text-3xl font-bold">
          Owner Dashboard
        </h2>
        <p className="mt-3 max-w-xl text-sm text-white/80">
          Manage Sandstone employee access and oversee
          your real estate operations.
        </p>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(([label, value]) => (
          <section key={label} className="rounded-xl border bg-white p-5">
            <p className="text-sm text-gray-500">{label}</p>
            <p className="mt-3 text-3xl font-bold text-[#253471]">
              {value}
            </p>
          </section>
        ))}
      </div>

      <section className="rounded-xl border bg-white p-6">
        <h2 className="text-lg font-bold text-[#253471]">
          Agent Account Management
        </h2>
        <p className="mt-2 text-sm text-gray-500">
          Review employee accounts and access status.
        </p>
        <Link
          href="/owner-portal/agents"
          className="mt-5 inline-block rounded-lg bg-[#253471] px-5 py-3 text-sm font-semibold text-white"
        >
          Manage Agent Accounts
        </Link>
      </section>
    </div>
      <section className="my-6 rounded-xl border bg-white p-6">
        <h2 className="text-xl font-semibold text-[#253471]">
          Executive workspace
        </h2>

        <p className="mt-2 text-sm text-gray-500">
          Access business administration and operational tools.
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[
            ["Client management", "/owner-portal/clients"],
            ["Agent oversight", "/owner-portal/team"],
            ["Operations", "/owner-portal/operations"],
            ["CRM contacts", "/owner-portal/crm/contacts"],
            ["CRM operations", "/owner-portal/crm/workspace"],
            ["Sales pipeline", "/owner-portal/crm/board"],
            ["Transactions", "/owner-portal/crm/transactions"],
            ["Deadlines", "/owner-portal/crm/transactions/deadlines"],
            ["Revenue and analytics", "/owner-portal/analytics"],
            ["Communications", "/owner-portal/communications"],
            ["Marketing campaigns", "/owner-portal/automation/campaigns"],
            ["Automation", "/owner-portal/automation"],
            ["Data migration", "/owner-portal/migration"],
            ["Account invitations", "/owner-portal/settings/invitations"],
            ["Administrative audit", "/owner-portal/audit"],
            ["Account settings", "/owner-portal/settings"],
          ].map(([label, href]) => (
            <Link
              key={href}
              href={href}
              className="rounded-lg border px-4 py-4 text-sm font-semibold text-[#253471] hover:bg-[#f8f6f3] focus-visible:outline focus-visible:outline-2"
            >
              {label}
            </Link>
          ))}
        </div>
      </section>

      <OwnerBusinessMetrics />
        </>
    );
}