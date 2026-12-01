import "server-only";

import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { getCommunicationConfig } from "./config";

export async function loadCommunicationSettings() {
  const { supabase } = await requireOwnerSession();

  const [settingsResult, channelsResult, auditResult] =
    await Promise.all([
      supabase
        .from("communication_settings")
        .select(
          "outbound_enabled,email_enabled,sms_enabled,marketing_enabled,development_mode,hourly_limit,updated_at"
        )
        .eq("id", 1)
        .single(),

      supabase
        .from("communication_channels")
        .select("channel,provider,display_name,enabled")
        .order("channel"),

      supabase
        .from("communication_audit_logs")
        .select("id,action,created_at")
        .eq("entity_type", "communication_settings")
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

  if (
    settingsResult.error ||
    channelsResult.error ||
    auditResult.error ||
    !settingsResult.data
  ) {
    throw new Error("Unable to load communication settings.");
  }

  const config = getCommunicationConfig();

  return {
    settings: settingsResult.data,
    channels: channelsResult.data ?? [],
    audit: auditResult.data ?? [],
    environment: {
      outboundEnabled: config.outboundEnabled,
      emailEnabled: config.emailEnabled,
      smsEnabled: config.smsEnabled,
      marketingEnabled: config.marketingEnabled,
      developmentMode: config.developmentMode,
    },
  };
}