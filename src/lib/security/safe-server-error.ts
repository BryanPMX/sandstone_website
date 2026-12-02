import "server-only";

import { randomUUID } from "node:crypto";

type ErrorOperation =
    | "listings.active"
    | "listings.all"
    | "documents.download"
    | "documents.upload"
    | "communications.worker"
    | "automation.worker"
    | "webhook.resend"
    | "webhook.twilio"
    | "migration.execution"
    | "migration.rollback"
    | "account.management"
    | "analytics.export";

export function logServerFailure(
    operation: ErrorOperation,
): string {
    const incidentId = randomUUID();

    // Never serialize arbitrary exception objects,
    // provider responses, request bodies or credentials.

    console.error(
        JSON.stringify({
            level: "error",
            event: "server_operation_failed",
            operation,
            incidentId,
            timestamp: new Date().toISOString(),
        }),
    );

    return incidentId;
}