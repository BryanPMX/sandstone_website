import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

export const dynamic = "force-dynamic";

const groups = [
  {
    title: "Contact management",
    links: [
      ["Contact directory", "/owner-portal/crm/contacts"],
      ["Duplicate contact review", "/owner-portal/crm/duplicates"],
      ["Custom fields", "/owner-portal/crm/custom-fields"],
      ["Bulk CRM management", "/owner-portal/crm/bulk"],
      ["Create contact", "/owner-portal/crm/contacts/new"],
      ["Unassigned contacts", "/owner-portal/crm/contacts?assignment=unassigned"],
      ["Archived contacts", "/owner-portal/crm/contacts?status=archived"],
      ["Lead management", "/owner-portal/crm/leads"],
    ],
  },
  {
    title: "Sales operations",
    links: [
      ["Pipeline board", "/owner-portal/crm/board"],
      ["Pipeline settings", "/owner-portal/crm/pipelines"],
      ["Transactions", "/owner-portal/crm/transactions"],
      ["Deadlines", "/owner-portal/crm/transactions/deadlines"],
      ["Follow-ups", "/owner-portal/crm/follow-ups"],
      ["Business analytics", "/owner-portal/analytics"],
    ],
  },
  {
    title: "Communication administration",
    links: [
      ["Communication history", "/owner-portal/communications"],
      ["Compose draft", "/owner-portal/communications/compose"],
      ["Message templates", "/owner-portal/communications/templates"],
      ["Suppression register", "/owner-portal/communications/suppressions"],
      ["Communication settings", "/owner-portal/communications/settings"],
      ["Communication readiness", "/owner-portal/communications/readiness"],
    ],
  },
];

export default async function CrmWorkspacePage() {
  await requireOwnerSession();

  return (
    <div className="space-y-6">
      <Link
        href="/owner-portal/crm"
        className="text-sm text-[#253471] underline"
      >
        Back to CRM
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <h1 className="text-3xl font-semibold">
          CRM operations
        </h1>

        <p className="mt-2 text-sm text-white/80">
          Manage relationships, sales operations and communication records.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-3">
        {groups.map(group => (
          <section
            key={group.title}
            className="rounded-xl border bg-white p-5"
          >
            <h2 className="font-semibold text-[#253471]">
              {group.title}
            </h2>

            <div className="mt-4 grid gap-2">
              {group.links.map(([label, href]) => (
                <Link
                  key={href}
                  href={href}
                  className="rounded-lg border px-4 py-3 text-sm text-[#253471] hover:bg-[#f8f6f3] focus-visible:outline focus-visible:outline-2"
                >
                  {label}
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}