import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();

  const { data: { user }, error: authError } =
    await supabase.auth.getUser();

  const headers = {
    "Cache-Control": "private, no-store",
  };

  if (
    authError ||
    !user ||
    !user.email_confirmed_at ||
    user.is_anonymous
  ) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers }
    );
  }

  const { data, error } = await supabase.rpc(
    "agent_unread_counts"
  );

  if (error) {
    return NextResponse.json(
      { error: "Unable to load counts" },
      { status: 500, headers }
    );
  }

  if (!data?.length) {
    return NextResponse.json(
      { error: "Forbidden" },
      { status: 403, headers }
    );
  }

  return NextResponse.json(
    {
      messages: Number(data[0].unread_messages),
      notifications: Number(data[0].unread_notifications),
    },
    { headers }
  );
}