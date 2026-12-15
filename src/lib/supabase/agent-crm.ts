import "server-only";

import { requireAgentSession } from "./agent-session";

export async function getAgentCrmDashboard() {
    const { supabase, user, agent } = await requireAgentSession();

    const now = new Date();
    const nextWeek = new Date(
        now.getTime() + 7 * 24 * 60 * 60 * 1000
    );

    const activeLeadStatuses = [
        "new",
        "contacted",
        "qualified",
    ];

    const [
        contacts,
        leads,
        opportunities,
        overdue,
        upcoming,
        transactions,
        followUps,
        recentActivities,
        recentOpportunities,
    ] = await Promise.all([
        supabase
            .from("crm_contacts")
            .select("id", { count: "exact", head: true })
            .eq("assigned_agent_id", user.id)
            .eq("status", "active"),

        supabase
            .from("crm_leads")
            .select("id", { count: "exact", head: true }).is("deleted_at", null)
            .in("status", activeLeadStatuses),

        supabase
            .from("crm_opportunities")
            .select("id", { count: "exact", head: true })
            .eq("status", "open"),

        supabase
            .from("crm_leads")
            .select("id", { count: "exact", head: true }).is("deleted_at", null)
            .in("status", activeLeadStatuses)
            .lt("next_follow_up_at", now.toISOString()),

        supabase
            .from("crm_leads")
            .select("id", { count: "exact", head: true }).is("deleted_at", null)
            .in("status", activeLeadStatuses)
            .gte("next_follow_up_at", now.toISOString())
            .lte("next_follow_up_at", nextWeek.toISOString()),

        supabase
            .from("crm_transactions")
            .select("id", { count: "exact", head: true })
            .in("status", ["pending", "under_contract"]),

        supabase
            .from("crm_leads")
            .select(
                "id, contact_id, title, priority, status, next_follow_up_at"
            ).is("deleted_at", null)
            .in("status", activeLeadStatuses)
            .not("next_follow_up_at", "is", null)
            .lte("next_follow_up_at", nextWeek.toISOString())
            .order("next_follow_up_at", { ascending: true })
            .limit(10),

        supabase
            .from("crm_activities")
            .select(
                "id, contact_id, activity_type, title, occurred_at"
            )
            .order("occurred_at", { ascending: false })
            .limit(10),

        supabase
            .from("crm_opportunities")
            .select(
                "id, contact_id, title, status, estimated_value, expected_close_date, updated_at"
            )
            .eq("status", "open")
            .order("updated_at", { ascending: false })
            .limit(6),
    ]);

    const results = [
        contacts,
        leads,
        opportunities,
        overdue,
        upcoming,
        transactions,
        followUps,
        recentActivities,
        recentOpportunities,
    ];

    if (results.some(result => result.error)) {
        throw new Error("Unable to load your CRM workspace.");
    }

    const contactIds = Array.from(
        new Set<string>([
            ...(followUps.data ?? []).map(
                row => row.contact_id
            ),
            ...(recentActivities.data ?? []).map(
                row => row.contact_id
            ),
            ...(recentOpportunities.data ?? []).map(
                row => row.contact_id
            ),
        ])
    );

    const contactNames = new Map<string, string>();

    if (contactIds.length > 0) {
        const result = await supabase
            .from("crm_contacts")
            .select("id, first_name, last_name, company")
            .in("id", contactIds);

        if (result.error) {
            throw new Error("Unable to load CRM contacts.");
        }

        for (const contact of result.data ?? []) {
            contactNames.set(
                contact.id,
                `${contact.first_name} ${contact.last_name}`.trim()
                    || contact.company
                    || "Unnamed contact"
            );
        }
    }

    return {
        agentName: agent.name,

        metrics: {
            contacts: contacts.count ?? 0,
            leads: leads.count ?? 0,
            opportunities: opportunities.count ?? 0,
            overdue: overdue.count ?? 0,
            upcoming: upcoming.count ?? 0,
            transactions: transactions.count ?? 0,
        },

        followUps: (followUps.data ?? []).map(row => ({
            ...row,
            contactName: contactNames.get(row.contact_id)
                ?? "Contact unavailable",
            overdue:
                new Date(row.next_follow_up_at).getTime()
                < now.getTime(),
        })),

        activities: (recentActivities.data ?? []).map(row => ({
            ...row,
            contactName: contactNames.get(row.contact_id)
                ?? "Contact unavailable",
        })),

        opportunities: (recentOpportunities.data ?? []).map(row => ({
            ...row,
            contactName: contactNames.get(row.contact_id)
                ?? "Contact unavailable",
        })),
    };
}