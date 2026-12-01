import Link from "next/link";
import { ArrowLeft, ShieldCheck, Search } from "lucide-react";

import { loadConsentManagement } from "@/lib/communications/consent-data";
import { ConsentManagementForms } from "@/components/communications/ConsentManagementForms";

export const dynamic = "force-dynamic";

const base = "/owner-portal/communications/consent";

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-US", {
    timeZone: "America/Denver",
  });
}

function PreferenceStatus({ allowed }: { allowed: boolean }) {
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-medium ${
      allowed
        ? "bg-emerald-50 text-emerald-800"
        : "bg-gray-100 text-gray-600"
    }`}>
      {allowed ? "Allowed" : "Not allowed"}
    </span>
  );
}

export default async function ConsentManagementPage({
  searchParams,
}: {
  searchParams: Promise<{
    contact?: string;
    q?: string;
    notice?: string;
  }>;
}) {
  const params = await searchParams;

  const data = await loadConsentManagement(
    params.contact,
    params.q
  );

  const notices: Record<string, string> = {
    consent_saved: "Recipient consent record saved.",
    consent_rejected: "Consent could not be recorded.",
    invalid_consent: "Complete all required consent information.",
    opt_out_saved: "Recipient opt-out recorded.",
    opt_out_rejected: "Opt-out could not be recorded.",
    invalid_opt_out: "Complete all required opt-out information.",
  };

  const notice =
    typeof params.notice === "string" &&
    Object.hasOwn(notices, params.notice)
      ? notices[params.notice]
      : "";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Link
        href="/owner-portal/communications"
        className="inline-flex items-center gap-2 text-sm font-medium text-[#253471]"
      >
        <ArrowLeft className="h-4 w-4" />
        Communication Center
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <ShieldCheck className="h-8 w-8 text-[#d0ae8c]" />

        <h1 className="mt-4 text-3xl font-semibold">
          Consent and preferences
        </h1>

        <p className="mt-2 text-sm text-white/75">
          Manage documented recipient permissions,
          revocations and communication opt-outs.
        </p>
      </header>

      {notice && (
        <div role="status" className="rounded-xl border bg-white p-4 text-sm">
          {notice}
        </div>
      )}

      <section className="space-y-4 rounded-xl border bg-white p-6">
        <h2 className="font-semibold text-[#253471]">
          Select CRM contact
        </h2>

        <form action={base} method="get" className="flex gap-2">
          <input
            name="q"
            defaultValue={typeof params.q === "string" ? params.q : ""}
            maxLength={80}
            placeholder="Search contacts"
            className="min-w-0 flex-1 rounded-lg border px-3 py-3 text-sm"
          />

          <button className="rounded-lg bg-[#253471] px-4 text-white">
            <Search className="h-5 w-5" aria-label="Search" />
          </button>
        </form>

        <form action={base} method="get" className="flex flex-wrap gap-2">
          <select
            name="contact"
            required
            defaultValue={data.contact?.id ?? ""}
            className="min-w-0 flex-1 rounded-lg border px-3 py-3 text-sm"
          >
            <option value="">Choose a contact</option>

            {data.contact &&
              !data.contacts.some(item => item.id === data.contact?.id) && (
                <option value={data.contact.id}>
                  {data.contact.first_name} {data.contact.last_name}
                </option>
              )}

            {data.contacts.map(contact => (
              <option key={contact.id} value={contact.id}>
                {contact.first_name} {contact.last_name}
                {contact.email ? ` - ${contact.email}` : ""}
              </option>
            ))}
          </select>

          <button className="rounded-lg bg-[#253471] px-5 py-3 text-sm font-medium text-white">
            Manage contact
          </button>
        </form>

        <p className="text-xs text-gray-500">
          Up to 100 matching active contacts are displayed.
        </p>
      </section>

      {!data.contact ? (
        <section className="rounded-xl border bg-white p-8 text-center text-sm text-gray-500">
          Select an active CRM contact to review communication permissions.
        </section>
      ) : (
        <>
          <section className="rounded-xl border bg-white p-6">
            <h2 className="text-xl font-semibold text-[#253471]">
              {data.contact.first_name} {data.contact.last_name}
            </h2>

            <div className="mt-3 space-y-1 text-sm text-gray-600">
              <p>Email: {data.contact.email ?? "Not provided"}</p>
              <p>Phone: {data.contact.phone ?? "Not provided"}</p>
            </div>

            <Link
              href={`/owner-portal/crm/contacts/${data.contact.id}`}
              className="mt-4 inline-block text-sm font-medium text-[#253471] underline"
            >
              View CRM contact
            </Link>
          </section>

          <section className="rounded-xl border bg-white p-6">
            <h2 className="font-semibold text-[#253471]">
              Stored communication preferences
            </h2>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {(["email", "sms"] as const).map(channel => {
                const preference = data.preferences.find(
                  item => item.channel === channel
                );

                return (
                  <div key={channel} className="rounded-lg border p-4">
                    <h3 className="font-medium uppercase text-[#253471]">
                      {channel}
                    </h3>

                    <div className="mt-4 flex justify-between gap-2 text-sm">
                      Transactional
                      <PreferenceStatus allowed={preference?.transactional_allowed === true} />
                    </div>

                    <div className="mt-3 flex justify-between gap-2 text-sm">
                      Marketing
                      <PreferenceStatus allowed={preference?.marketing_allowed === true} />
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="mt-4 text-xs leading-relaxed text-gray-500">
              Stored preferences alone do not establish delivery
              eligibility. Destination-specific consent, global
              suppressions, opt-outs and system controls are
              checked separately before delivery.
            </p>
          </section>

          <ConsentManagementForms
            key={data.contact.id}
            contactId={data.contact.id}
            email={data.contact.email}
            phone={data.contact.phone}
          />

          <section className="rounded-xl border bg-white p-6">
            <h2 className="font-semibold text-[#253471]">
              Consent history
            </h2>

            {data.consents.length === 0 ? (
              <p className="mt-4 text-sm text-gray-500">
                No consent records found.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b text-xs text-gray-500">
                    <tr>
                      {["Channel", "Destination", "Purpose", "Action", "Source", "Recorded"].map(label => (
                        <th key={label} className="p-3">{label}</th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y">
                    {data.consents.map(record => (
                      <tr key={record.id}>
                        <td className="p-3 uppercase">{record.channel}</td>
                        <td className="p-3">{record.destination}</td>
                        <td className="p-3 capitalize">{record.purpose}</td>
                        <td className="p-3 capitalize">{record.action}</td>
                        <td className="p-3">{record.source.replaceAll("_", " ")}</td>
                        <td className="whitespace-nowrap p-3 text-xs">{formatDate(record.recorded_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="mt-4 text-xs text-gray-500">
              Showing up to 100 recent consent records.
            </p>
          </section>

          <section className="rounded-xl border bg-white p-6">
            <h2 className="font-semibold text-[#253471]">
              Contact-linked opt-out history
            </h2>

            {data.optOuts.length === 0 ? (
              <p className="mt-4 text-sm text-gray-500">
                No contact-linked opt-out records found.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {data.optOuts.map(record => (
                  <div key={record.id} className="rounded-lg border p-4">
                    <div className="flex flex-wrap justify-between gap-2">
                      <p className="text-sm font-semibold text-[#253471]">
                        {record.channel.toUpperCase()} / {record.scope}
                      </p>

                      <span className={`text-xs font-semibold ${
                        record.active ? "text-red-700" : "text-gray-500"
                      }`}>
                        {record.active ? "Active opt-out" : "Inactive"}
                      </span>
                    </div>

                    <p className="mt-2 text-sm text-gray-600">
                      {record.destination}
                    </p>

                    <p className="mt-1 text-xs text-gray-500">
                      {record.reason ?? record.source}
                    </p>

                    <p className="mt-2 text-xs text-gray-500">
                      {formatDate(record.opted_out_at)}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <p className="mt-4 text-xs leading-relaxed text-gray-500">
              Showing up to 100 contact-linked records.
              Destination-wide restrictions may also apply.
            </p>
          </section>
        </>
      )}
    </div>
  );
}