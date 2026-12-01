import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { requireAgentSession } from "@/lib/supabase/agent-session";

export async function loadAutomationSettings() {
  const { supabase } = await requireOwnerSession();

  const result = await supabase
    .from("automation_settings")
    .select("execution_enabled,marketing_enabled,communication_release_enabled,development_mode,max_jobs_per_run,hourly_execution_limit,updated_at")
    .eq("id", 1)
    .single();

  if (result.error) {
    throw new Error("Unable to load automation settings.");
  }

  return result.data;
}

export async function loadOwnerEnrollments() {
  const { supabase } = await requireOwnerSession();

  const [enrollments, workflows, contacts, settings] =
    await Promise.all([
      supabase
        .from("automation_enrollments")
        .select("id,workflow_id,contact_id,status,enrolled_at,updated_at,completed_at")
        .order("enrolled_at", { ascending: false })
        .limit(200),

      supabase
        .from("automation_workflows")
        .select("id,name,status,category")
        .order("name")
        .limit(500),

      supabase
        .from("crm_contacts")
        .select("id,first_name,last_name,status")
        .is("archived_at", null)
        .order("first_name")
        .limit(500),

      supabase
        .from("automation_settings")
        .select("execution_enabled,development_mode")
        .eq("id", 1)
        .single(),
    ]);

  if (
    enrollments.error ||
    workflows.error ||
    contacts.error ||
    settings.error
  ) {
    throw new Error("Unable to load enrollments.");
  }

  return {
    enrollments: enrollments.data ?? [],
    workflows: workflows.data ?? [],
    contacts: contacts.data ?? [],
    settings: settings.data,
  };
}

export async function loadAutomationActivity() {
  const { supabase } = await requireOwnerSession();

  const [jobs, executions, events, audit] =
    await Promise.all([
      supabase
        .from("automation_jobs")
        .select("id,enrollment_id,step_id,status,attempt_count,max_attempts,scheduled_at,next_attempt_at,last_error_code,created_at")
        .order("created_at", { ascending: false })
        .limit(100),

      supabase
        .from("automation_executions")
        .select("id,job_id,attempt_number,status,error_code,started_at,completed_at")
        .order("started_at", { ascending: false })
        .limit(100),

      supabase
        .from("automation_events")
        .select("id,event_type,status,occurred_at,processed_at,error_code")
        .order("occurred_at", { ascending: false })
        .limit(100),

      supabase
        .from("automation_audit_logs")
        .select("id,action,entity_type,entity_id,created_at")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

  if (
    jobs.error ||
    executions.error ||
    events.error ||
    audit.error
  ) {
    throw new Error("Unable to load automation activity.");
  }

  return {
    jobs: jobs.data ?? [],
    executions: executions.data ?? [],
    events: events.data ?? [],
    audit: audit.data ?? [],
  };
}

export async function loadAgentEnrollments() {
  const { supabase, user } = await requireAgentSession();

  const contacts = await supabase
    .from("crm_contacts")
    .select("id,first_name,last_name")
    .eq("assigned_agent_id", user.id)
    .is("archived_at", null)
    .order("first_name")
    .limit(500);

  if (contacts.error) {
    throw new Error("Unable to load assigned contacts.");
  }

  const assigned = contacts.data ?? [];

  if (!assigned.length) {
    return {
      contacts: assigned,
      enrollments: [],
    };
  }

  const enrollments = await supabase
    .from("automation_enrollments")
    .select("id,contact_id,status,enrolled_at,updated_at")
    .in("contact_id", assigned.map((contact) => contact.id))
    .order("enrolled_at", { ascending: false })
    .limit(200);

  if (enrollments.error) {
    throw new Error("Unable to load assigned enrollments.");
  }

  return {
    contacts: assigned,
    enrollments: enrollments.data ?? [],
  };
}