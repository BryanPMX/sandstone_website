import Link from "next/link";
import { Workflow, ShieldCheck } from "lucide-react";
import { loadAgentEnrollments } from "@/lib/automation/lifecycle-data";

export const dynamic = "force-dynamic";

export default async function AgentAutomationPage() {
  const { contacts, enrollments } =
    await loadAgentEnrollments();

  const names = new Map(
    contacts.map((contact) => [
      contact.id,
      `${contact.first_name} ${contact.last_name}`,
    ]),
  );

  const active = enrollments.filter((item) =>
    ["pending", "running", "waiting", "paused"].includes(item.status),
  );

  return (
    <main className="space-y-6">
      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <Workflow size={30} className="text-[#d0ae8c]" />
        <h1 className="mt-4 text-3xl font-semibold">
          Contact automation
        </h1>
        <p className="mt-2 text-sm text-white/75">
          Monitor automation participation for your assigned CRM contacts.
        </p>
      </header>

      <div className="flex gap-3 rounded-xl border border-[#d0ae8c] bg-[#f8f6f3] p-4 text-sm">
        <ShieldCheck className="shrink-0 text-[#8b7355]" />
        This workspace is read-only. Workflow administration,
        marketing campaigns and execution controls are owner-only.
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {[
          ["Displayed enrollments", enrollments.length],
          ["In progress", active.length],
          ["Completed", enrollments.filter((e) => e.status === "completed").length],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border bg-white p-5">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-2 text-3xl font-semibold text-[#253471]">
              {value}
            </p>
          </div>
        ))}
      </div>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-[#253471]">
          Assigned contact enrollments
        </h2>

        {!enrollments.length && (
          <div className="rounded-xl border border-dashed bg-white p-10 text-center text-sm text-slate-500">
            No automation enrollments for your assigned contacts.
          </div>
        )}

        {enrollments.map((enrollment) => (
          <article
            key={enrollment.id}
            className="flex items-center justify-between gap-4 rounded-xl border bg-white p-5"
          >
            <div>
              <Link
                href={`/agent-portal/crm/contacts/${enrollment.contact_id}`}
                className="font-semibold text-[#253471]"
              >
                {names.get(enrollment.contact_id) ?? "Assigned contact"}
              </Link>

              <p className="mt-1 text-xs text-slate-500">
                Updated: {new Date(enrollment.updated_at).toISOString()}
              </p>
            </div>

            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs capitalize">
              {enrollment.status}
            </span>
          </article>
        ))}
      </section>
    </main>
  );
}