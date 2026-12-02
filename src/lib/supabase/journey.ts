import "server-only";

import { cache } from "react";
import { hasAccountAccess } from "@/lib/supabase/account-access";
import { createClient } from "@/lib/supabase/server";

export type JourneyType = "buying" | "selling";

export type ClientJourney = {
  journey_type: JourneyType;
  completed_milestones: number;
  created_at: string;
  updated_at: string;
};

export const getClientJourney = cache(
  async (): Promise<ClientJourney | null> => {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (
      authError ||
      !user ||
      user.is_anonymous ||
      !user.email_confirmed_at
    ) {
      throw new Error("Authentication required.");
    }

    if (!(await hasAccountAccess(supabase))) {
      throw new Error("Account access unavailable.");
    }

    const { data: role, error: roleError } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();

    if (roleError || role?.role !== "client") {
      throw new Error("Client authorization required.");
    }

    const { data, error } = await supabase
      .from("client_journeys")
      .select(
        "journey_type, completed_milestones, created_at, updated_at"
      )
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      throw new Error("Unable to load your journey.");
    }

    if (!data) return null;

    return data as ClientJourney;
  }
);