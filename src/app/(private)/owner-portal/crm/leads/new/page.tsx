import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import {
    LeadForm,
    ResultMessage,
    panelClass,
} from "../components";

export const dynamic = "force-dynamic";

export default async function NewLeadPage({
    searchParams,
}: {
    searchParams: Promise<{
        result?: string;
        contact?: string;
    }>;
}) {
    const { supabase } = await requireOwnerSession();
    const { result, contact } = await searchParams;

    const records = await supabase
        .from("crm_contacts")
        .select("id, first_name, last_name, company, email")
        .neq("status", "archived")
        .order("last_name")
        .limit(1000);

    if (records.error) {
        throw new Error("Unable to load CRM contacts.");
    }

    const contacts = (records.data ?? []).map(row => ({
        id: row.id,
        name:
            `${row.first_name} ${row.last_name}`.trim()
            || row.company
            || row.email
            || row.id,
    }));

    if (
        contact &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(contact) &&
        !contacts.some(row => row.id === contact)
    ) {
        const selected = await supabase
            .from("crm_contacts")
            .select("id, first_name, last_name, company, email")
            .eq("id", contact)
            .neq("status", "archived")
            .maybeSingle();

        if (selected.error) {
            throw new Error("Unable to load selected contact.");
        }

        if (selected.data) {
            const row = selected.data;

            contacts.unshift({
                id: row.id,
                name:
                    `${row.first_name} ${row.last_name}`.trim()
                    || row.company
                    || row.email
                    || row.id,
            });
        }
    }

    return (
        <div className="mx-auto max-w-4xl space-y-6">
            <Link
                href="/owner-portal/crm/leads"
                className="text-sm text-[#253471]"
            >
                Back to leads
            </Link>

            <header>
                <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                    Sandstone CRM
                </p>

                <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
                    Create lead
                </h1>

                <p className="mt-2 text-sm text-gray-500">
                    Associate a new sales inquiry with an existing CRM contact.
                </p>
            </header>

            <ResultMessage result={result} />

            <div className="rounded-xl border bg-white p-4 text-sm text-gray-600">
                The contact selector displays up to 1,000 contacts.
                If your contact is not listed, locate their profile in the{" "}
                <Link
                    href="/owner-portal/crm/contacts"
                    className="font-medium text-[#253471] underline"
                >
                    CRM contact directory
                </Link>
                {" "}and create the lead directly from that profile.
            </div>

            {!contacts.length && (
                <div className="rounded-lg border bg-amber-50 p-4 text-sm">
                    Create a CRM contact before creating a lead.

                    <Link
                        href="/owner-portal/crm/contacts/new"
                        className="ml-2 font-medium text-[#253471] underline"
                    >
                        Create contact
                    </Link>
                </div>
            )}

            <section className={panelClass}>
                <LeadForm
                    contacts={contacts}
                    selectedContact={
                        contacts.some(row => row.id === contact)
                            ? contact
                            : ""
                    }
                />
            </section>

            <p className="text-xs text-gray-500">
                The contact selector loads up to 1,000 contacts.
                Additional contacts can be selected from their individual profiles.
            </p>
        </div>
    );
}