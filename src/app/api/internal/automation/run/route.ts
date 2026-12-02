import { guardWorkerRequest, acquireWorker, workerBusyResponse } from "@/lib/security/worker-request-guard";
import "server-only";

import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runAutomationWorker } from "@/lib/automation/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request): boolean {
  const secret = process.env.AUTOMATION_WORKER_SECRET;

  if (!secret || secret.length < 32) {
    return false;
  }

  const supplied = request.headers.get("authorization");

  if (!supplied || supplied.length > 1024) {
    return false;
  }

  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const actual = Buffer.from(supplied, "utf8");

  return (
    actual.length === expected.length &&
    timingSafeEqual(actual, expected)
  );
}

export async function POST(request: Request) {
  const headers = {
    "Cache-Control": "no-store",
  };

  if (
    process.env.AUTOMATION_WORKER_ENDPOINT_ENABLED !== "true"
  ) {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers },
    );
  }

  if (!authorized(request)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  }

  // Feature flag and bearer authorization must succeed
  // before processing the request body or worker quota.

  const rejected = await guardWorkerRequest(
    request,
    "automation",
  );

  if (rejected) {
    return rejected;
  }

  const release = acquireWorker("automation");

  if (!release) {
    return workerBusyResponse();
  }

  try {
    const result = await runAutomationWorker(25);

    return NextResponse.json(result, { headers });
  } catch {
    return NextResponse.json(
      { error: "Automation processing failed." },
      { status: 500, headers },
    );
  } finally {
    release();
  }
}