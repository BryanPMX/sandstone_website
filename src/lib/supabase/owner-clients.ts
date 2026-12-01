import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { requireOwnerAdmin } from "@/lib/supabase/owner-admin";

export async function getOwnerClients() {
    const { supabase } = await requireOwnerSession();

    const [roles, profiles, assignments] = await Promise.all([
        supabase.from("user_roles")
            .select("user_id")
            .eq("role", "client"),
        supabase.from("profiles")
            .select("id, first_name, last_name, interest, created_at")
            .order("created_at", { ascending: false }),
        supabase.from("client_agent_assignments")
            .select("user_id, agent_slug, assigned_at"),
    ]);

    for (const result of [roles, profiles, assignments]) {
        if (result.error) throw new Error(result.error.message);
    }

    const clientIds = new Set(
        (roles.data ?? []).map(row => row.user_id)
    );

    const assignmentMap = new Map(
        (assignments.data ?? []).map(row => [row.user_id, row])
    );

    return (profiles.data ?? [])
        .filter(profile => clientIds.has(profile.id))
        .map(profile => ({
            ...profile,
            assignment: assignmentMap.get(profile.id) ?? null,
        }));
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