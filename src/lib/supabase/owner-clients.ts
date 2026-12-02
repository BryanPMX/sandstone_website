import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { requireOwnerAdmin } from "@/lib/supabase/owner-admin";

export async function getOwnerClients() {
    const { supabase } = await requireOwnerSession();

    const pageSize = 200;
    const maximumClients = 10000;

    const countResult = await supabase
        .from("user_roles")
        .select("user_id", { count: "exact", head: true })
        .eq("role", "client");

    if (countResult.error || countResult.count === null) {
        throw new Error("Unable to count registered clients.");
    }

    if (countResult.count > maximumClients) {
        throw new Error("Client directory exceeds the supported retrieval limit.");
    }

    const clientIds = new Set<string>();

    for (let offset = 0; offset < countResult.count; offset += pageSize) {
        const result = await supabase
            .from("user_roles")
            .select("user_id")
            .eq("role", "client")
            .order("user_id")
            .range(offset, offset + pageSize - 1);

        if (result.error) {
            throw new Error("Unable to retrieve client directory.");
        }

        for (const row of result.data ?? []) {
            clientIds.add(row.user_id);
        }
    }

    if (clientIds.size !== countResult.count) {
        throw new Error("Client directory changed during retrieval.");
    }

    const ids = Array.from(clientIds);

    const clients: Array<{
        id: string;
        first_name: string | null;
        last_name: string | null;
        interest: string | null;
        created_at: string;
        assignment: {
            user_id: string;
            agent_slug: string;
            assigned_at: string;
        } | null;
    }> = [];

    for (let offset = 0; offset < ids.length; offset += 100) {
        const batch = ids.slice(offset, offset + 100);

        const [profiles, assignments] = await Promise.all([
            supabase.from("profiles")
                .select("id, first_name, last_name, interest, created_at")
                .in("id", batch),

            supabase.from("client_agent_assignments")
                .select("user_id, agent_slug, assigned_at")
                .in("user_id", batch),
        ]);

        if (profiles.error || assignments.error) {
            throw new Error("Unable to retrieve client records.");
        }

        const assignmentMap = new Map(
            (assignments.data ?? []).map(row => [row.user_id, row])
        );

        for (const profile of profiles.data ?? []) {
            clients.push({
                ...profile,
                assignment: assignmentMap.get(profile.id) ?? null,
            });
        }
    }

    if (clients.length !== clientIds.size) {
        throw new Error("Some registered client profiles are unavailable.");
    }

    return clients.sort(
        (a, b) =>
            Date.parse(b.created_at) - Date.parse(a.created_at) ||
            a.id.localeCompare(b.id)
    );
}

export async function getOwnerClient(id: string) {
    const { supabase } = await requireOwnerSession();

    const role = await supabase.from("user_roles")
        .select("user_id")
        .eq("user_id", id)
        .eq("role", "client")
        .maybeSingle();

    if (role.error) throw new Error(role.error.message);
    if (!role.data) return null;

    const profile = await supabase.from("profiles")
        .select("id, first_name, last_name, interest, created_at")
        .eq("id", id)
        .maybeSingle();

    if (profile.error) throw new Error(profile.error.message);
    if (!profile.data) return null;

    const { admin } = await requireOwnerAdmin();

    const [
        account,
        assignment,
        agents,
        saved,
        properties,
        showings,
        journeys,
        documents,
        notes,
        tasks,
        history,
        conversations,
    ] = await Promise.all([
        admin.auth.admin.getUserById(id),

        supabase.from("client_agent_assignments")
            .select("agent_slug, assigned_at")
            .eq("user_id", id).maybeSingle(),

        admin.from("agent_accounts")
            .select("agent_slug, user_id")
            .eq("active", true)
            .eq("must_change_password", false)
            .is("removed_at", null),

        supabase.from("saved_properties")
            .select("listing_id, listing_source, created_at")
            .eq("user_id", id),

        supabase.from("client_properties")
            .select("id, street_address, city, state, purpose, postal_code, source, property_type, estimated_value, notes")
            .eq("client_id", id),

        supabase.from("showing_requests")
            .select("id, listing_id, status, requested_at, confirmed_at")
            .eq("user_id", id),

        supabase.from("client_journeys")
            .select("journey_type, completed_milestones")
            .eq("user_id", id),

        supabase.from("client_documents")
            .select("id, title, category, status, created_at")
            .eq("user_id", id),

        supabase.from("client_private_notes")
            .select("id, title, body, category, created_at")
            .eq("client_id", id)
            .order("created_at", { ascending: false }),

        supabase.from("agent_tasks")
            .select("id, title, status, priority, due_at")
            .eq("client_id", id),

        supabase.from("owner_audit_log")
            .select("id, action, details, created_at")
            .eq("target_user_id", id)
            .in("action", [
                "client_assigned",
                "client_reassigned",
                "client_unassigned",
            ])
            .order("created_at", { ascending: false }),

        supabase.from("conversations")
            .select("id, agent_slug, status, created_at")
            .eq("client_id", id),
    ]);

    for (const result of [
        account, assignment, agents, saved, properties,
        showings, journeys, documents, notes, tasks,
        history, conversations,
    ]) {
        if (result.error) throw new Error(result.error.message);
    }

    return {
        profile: profile.data,
        email: account.data.user?.email ?? null,
        accessManagementAvailable: true,
        account: {
            emailConfirmed: Boolean(
                account.data.user?.email_confirmed_at
            ),
            createdAt: account.data.user?.created_at ?? null,
            lastSignInAt: account.data.user?.last_sign_in_at ?? null,
            bannedUntil: account.data.user?.banned_until ?? null,
        },
        assignment: assignment.data,
        agents: agents.data ?? [],
        saved: saved.data ?? [],
        properties: properties.data ?? [],
        showings: showings.data ?? [],
        journeys: journeys.data ?? [],
        documents: documents.data ?? [],
        notes: notes.data ?? [],
        tasks: tasks.data ?? [],
        history: history.data ?? [],
        conversations: conversations.data ?? [],
    };
}