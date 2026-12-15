import "server-only";

import { createClient } from "@supabase/supabase-js";

type WorkerStatus =
  | "disabled"
  | "busy"
  | "completed"
  | "rate_limited";

type DispatchResult = {
  status: WorkerStatus;
  processed: number;
  ignored: number;
  failed: number;
  matched: number;
};

type ExecutionResult = {
  status: WorkerStatus;
  completed: number;
  failed: number;
  skipped: number;
};

type ReleaseResult = {
  status: WorkerStatus;
  released: number;
  skipped: number;
  failed: number;
};

export type AutomationWorkerResult =
  | {
      status: "disabled";
    }
  | {
      status: "completed";
      dispatch: DispatchResult;
      execution: ExecutionResult;
      release: ReleaseResult;
    };

function createAutomationDatabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey =
    (process.env.SUPABASE_SECRET_KEY?.trim() ||
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());

  if (!url || !serviceKey) {
    throw new Error(
      "Automation database configuration unavailable.",
    );
  }

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

function validateResult<T>(
  input: unknown,
  counters: string[],
): T {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input)
  ) {
    throw new Error("Invalid automation worker response.");
  }

  const result = input as Record<string, unknown>;

  if (
    typeof result.status !== "string" ||
    ![
      "disabled",
      "busy",
      "completed",
      "rate_limited",
    ].includes(result.status)
  ) {
    throw new Error("Invalid automation worker status.");
  }

  for (const counter of counters) {
    const value = result[counter];

    if (
      typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < 0
    ) {
      throw new Error("Invalid automation worker counter.");
    }
  }

  return input as T;
}

export async function runAutomationWorker(
  requestedBatchSize = 25,
): Promise<AutomationWorkerResult> {
  if (
    process.env.AUTOMATION_WORKER_ENABLED !== "true" ||
    process.env.AUTOMATION_DEVELOPMENT_MODE !== "false"
  ) {
    return { status: "disabled" };
  }

  const batchSize = Number.isFinite(requestedBatchSize)
    ? Math.min(
        100,
        Math.max(1, Math.trunc(requestedBatchSize)),
      )
    : 25;

  const database = createAutomationDatabase();

  const dispatch = await database.rpc(
    "automation_worker_dispatch_events",
    { p_batch_size: batchSize },
  );

  if (dispatch.error || !dispatch.data) {
    throw new Error("Automation event dispatch failed.");
  }

  const dispatchResult = validateResult<DispatchResult>(
    dispatch.data,
    ["processed", "ignored", "failed", "matched"],
  );

  const execution = await database.rpc(
    "automation_worker_process_jobs",
    { p_batch_size: batchSize },
  );

  if (execution.error || !execution.data) {
    throw new Error("Automation job processing failed.");
  }

  const executionResult = validateResult<ExecutionResult>(
    execution.data,
    ["completed", "failed", "skipped"],
  );

  let releaseResult: ReleaseResult = {
    status: "disabled",
    released: 0,
    skipped: 0,
    failed: 0,
  };

  if (
    process.env.AUTOMATION_COMMUNICATION_RELEASE_ENABLED
      === "true"
  ) {
    const release = await database.rpc(
      "automation_worker_release_communications",
      { p_batch_size: batchSize },
    );

    if (release.error || !release.data) {
      throw new Error(
        "Automation communication release failed.",
      );
    }

    releaseResult = validateResult<ReleaseResult>(
      release.data,
      ["released", "skipped", "failed"],
    );
  }

  return {
    status: "completed",
    dispatch: dispatchResult,
    execution: executionResult,
    release: releaseResult,
  };
}