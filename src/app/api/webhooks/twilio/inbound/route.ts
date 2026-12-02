import {
  handleTwilioWebhook,
} from "@/lib/communications/twilio-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const signature = request.headers.get(
    "x-twilio-signature",
  );

  if (!signature || signature.length > 512) {
    return Response.json(
      { error: "Unauthorized" },
      {
        status: 401,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();

  if (contentType !== "application/x-www-form-urlencoded") {
    return Response.json(
      { error: "Unsupported content type" },
      {
        status: 415,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  return handleTwilioWebhook(
    request,
    "inbound"
  );
}