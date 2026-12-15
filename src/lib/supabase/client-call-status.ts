import "server-only";

import { requireAgentSession } from "@/lib/supabase/agent-session";

export type ClientCallStatus =
    | "blocked"
    | "not_listed"
    | "unavailable";

export async function getClientCallStatuses(
    clientIds: string[]
): Promise<Map<string, ClientCallStatus>> {
    const ids = [...new Set(clientIds)];
    const statuses = new Map<string, ClientCallStatus>();

    for (const id of ids) {
        statuses.set(id, "unavailable");
    }

    if (!ids.length) return statuses;

    try {
        const { supabase, agent } = await requireAgentSession();

        const assignments = await supabase
            .from("client_agent_assignments")
            .select("user_id")
            .eq("agent_slug", agent.slug)
            .in("user_id", ids);

        if (assignments.error) return statuses;

        const authorizedIds = [
            ...new Set(
                (assignments.data ?? []).map(row => row.user_id)
            ),
        ];

        await Promise.all(
            authorizedIds.map(async id => {
                try {
                    const [preference, restriction, contact] =
                        await Promise.all([
                            supabase
                                .from("phone_call_preferences")
                                .select("preference, phone_normalized")
                                .eq("user_id", id)
                                .maybeSingle(),

                            supabase
                                .from("do_not_call_entries")
                                .select("id")
                                .eq("client_user_id", id)
                                .is("released_at", null)
                                .limit(1),

                            supabase
                                .from("crm_contacts")
                                .select("id")
                                .eq("client_user_id", id)
                                .maybeSingle(),
                        ]);

                    if (
                        preference.data?.preference === "deny" ||
                        (restriction.data?.length ?? 0) > 0
                    ) {
                        statuses.set(id, "blocked");
                        return;
                    }

                    if (
                        preference.error ||
                        restriction.error ||
                        contact.error
                    ) {
                        return;
                    }

                    const checks = [];

                    if (preference.data?.phone_normalized) {
                        checks.push(
                            supabase.rpc("dnc_check_phone", {
                                p_phone: preference.data.phone_normalized,
                            })
                        );
                    }

                    if (contact.data?.id) {
                        checks.push(
                            supabase.rpc("dnc_check_contact", {
                                p_contact_id: contact.data.id,
                            })
                        );
                    }

                    const results = await Promise.all(checks);

                    if (results.some(
                        result => !result.error && result.data === true
                    )) {
                        statuses.set(id, "blocked");
                        return;
                    }

                    if (results.some(
                        result =>
                            result.error ||
                            typeof result.data !== "boolean"
                    )) {
                        return;
                    }

                    if (!checks.length) return;

                    statuses.set(id, "not_listed");
                } catch {
                    statuses.set(id, "unavailable");
                }
            })
        );

        return statuses;
    } catch {
        return statuses;
    }
}