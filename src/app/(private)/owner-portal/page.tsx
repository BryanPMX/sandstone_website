import OwnerBusinessMetrics from "./OwnerBusinessMetrics";
import Link from "next/link";
import { agents } from "@/data/agents";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export default async function OwnerDashboard() {
  const { supabase } = await requireOwnerSession();

  const { data, error } = await supabase
    .from("agent_accounts")
    .select("agent_slug, active, must_change_password");

  if (error) {
    throw new Error("Unable to load agent accounts.");
  }

  const accounts = data ?? [];

  const metrics = [
    ["Agent Profiles", agents.length],
    ["Provisioned Accounts", accounts.length],
    ["Active Accounts", accounts.filter((a) => a.active).length],
    ["Password Change Required", accounts.filter(
      (a) => a.must_change_password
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
      <OwnerBusinessMetrics />
        </>
    );
}