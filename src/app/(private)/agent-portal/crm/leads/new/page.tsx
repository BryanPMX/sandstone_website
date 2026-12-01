import Link from "next/link";
import { requireAgentSession } from "@/lib/supabase/agent-session";
import { LeadForm, ResultMessage, panelClass } from "../components";

export const dynamic = "force-dynamic";

export default async function NewAgentLeadPage({
    searchParams,
}: {
    searchParams: Promise<{
        contact?: string;
        result?: string;
    }>;
}) {
    const { supabase, user } = await requireAgentSession();
    const params = await searchParams;

    const response = await supabase
        .from("crm_contacts")
        .select("id, first_name, last_name, company")
        .eq("assigned_agent_id", user.id)
        .eq("status", "active")
        .order("last_name")
        .limit(1000);

    if (response.error) {
        throw new Error("Unable to load assigned contacts.");
    }

    const contacts = (response.data ?? []).map(contact => ({
        id: contact.id as string,
        name:
            `${contact.first_name} ${contact.last_name}`.trim()
            || contact.company
            || "Unnamed contact",
    }));

    const selected = params.contact;

    if (
        selected
        && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(selected)
        && !contacts.some(item => item.id === selected)
    ) {
        const extra = await supabase
            .from("crm_contacts")
            .select("id, first_name, last_name, company")
            .eq("id", selected)
            .eq("assigned_agent_id", user.id)
            .eq("status", "active")
            .maybeSingle();

        if (extra.error) {
            throw new Error("Unable to load selected contact.");
        }

        if (extra.data) {
            contacts.unshift({
                id: extra.data.id,
                name:
                    `${extra.data.first_name} ${extra.data.last_name}`.trim()
                    || extra.data.company
                    || "Unnamed contact",
            });
        }
    }

    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <Link href="/agent-portal/crm/leads" className="text-sm text-[#253471]">
                Back to my leads
            </Link>

            <h1 className="text-2xl font-semibold text-[#253471]">
                Create lead
            </h1>

            <ResultMessage result={params.result} />

            <section className={panelClass}>
                {contacts.length ? (
                    <LeadForm
                        contacts={contacts}
                        selectedContact={selected}
                    />
                ) : (
                    <p className="text-sm text-gray-500">
                        You need an active assigned contact before creating a lead.
                    </p>
                )}
            </section>
        </div>
    );
}