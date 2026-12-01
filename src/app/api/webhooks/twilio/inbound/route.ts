import {
  handleTwilioWebhook,
} from "@/lib/communications/twilio-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleTwilioWebhook(
    request,
    "inbound"
  );
}