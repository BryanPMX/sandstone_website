import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

export async function loadSegments() {
  const { supabase } = await requireOwnerSession();

  const result = await supabase
    .from("automation_segments")
    .select("id,name,description,configuration,status,revision,updated_at")
    .order("updated_at", { ascending: false })
    .limit(200);

  if (result.error) {
    throw new Error("Unable to load segments.");
  }

  return result.data ?? [];
}

export async function loadCampaigns() {
  const { supabase } = await requireOwnerSession();

  const [campaigns, segments, templates, snapshots] =
    await Promise.all([
      supabase
        .from("automation_campaigns")
        .select("id,name,description,segment_id,channel,template_id,template_version,status,revision,scheduled_at,updated_at")
        .order("updated_at", { ascending: false })
        .limit(200),

      supabase
        .from("automation_segments")
        .select("id,name,status")
        .order("name")
        .limit(500),

      supabase
        .from("communication_templates")
        .select("id,name,channel,version")
        .eq("purpose", "marketing")
        .eq("active", true)
        .order("name")
        .limit(500),

      supabase
        .from("automation_campaign_snapshots")
        .select("id,campaign_id,matched_count,eligible_count,segment_revision,template_version,created_at")
        .order("created_at", { ascending: false })
        .limit(500),
    ]);

  if (
    campaigns.error ||
    segments.error ||
    templates.error ||
    snapshots.error
  ) {
    throw new Error("Unable to load campaign dashboard.");
  }

  return {
    campaigns: campaigns.data ?? [],
    segments: segments.data ?? [],
    templates: templates.data ?? [],
    snapshots: snapshots.data ?? [],
  };
}

export async function loadCampaignRecipients(snapshotId: string) {
  const { supabase } = await requireOwnerSession();

  const result = await supabase
    .from("automation_campaign_recipients")
    .select("id,contact_id,status,exclusion_reason")
    .eq("snapshot_id", snapshotId)
    .order("id")
    .limit(100);

  if (result.error) {
    throw new Error("Unable to load campaign recipients.");
  }

  return result.data ?? [];
}