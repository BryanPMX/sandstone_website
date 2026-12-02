import "server-only";

import {
    readBoundedBody,
    validateRequestUrl,
    RequestValidationError,
    validationFailure,
} from "./request-validation";

import {
    consumeRequestLimit,
    rateLimitResponse,
} from "./request-rate-limit";

const runningWorkers = new Set<string>();

export async function guardWorkerRequest(
    request: Request,
    worker: string,
): Promise<Response | null> {
    try {
        const url = validateRequestUrl(request);

        if (url.searchParams.size !== 0) {
            throw new RequestValidationError(
                "Worker query parameters are not supported.",
            );
        }

        // Internal worker requests do not require payloads.
        // Validate the actual stream, not only Content-Length.

        if (request.body) {
            const bytes = await readBoundedBody(
                request,
                1024,
                3000,
            );

            if (bytes.byteLength !== 0) {
                throw new RequestValidationError(
                    "Worker request body must be empty.",
                );
            }
        } else {
            const length = request.headers.get(
                "content-length",
            );

            if (length !== null && length !== "0") {
                throw new RequestValidationError(
                    "Invalid worker request body.",
                );
            }
        }

        const limit = consumeRequestLimit(
            `internal-worker:${worker}`,
            12,
            60000,
        );

        if (!limit.allowed) {
            return rateLimitResponse(
                limit.retryAfter,
            );
        }

        return null;
    } catch (error) {
        return validationFailure(error);
    }
}

export function acquireWorker(
    worker: string,
): (() => void) | null {
    if (runningWorkers.has(worker)) {
        return null;
    }

    runningWorkers.add(worker);

    let released = false;

    return () => {
        if (!released) {
            released = true;
            runningWorkers.delete(worker);
        }
    };
}

export function workerBusyResponse(): Response {
    return Response.json(
        {
            error: "Worker is already processing.",
        },
        {
            status: 409,
            headers: {
                "Cache-Control": "no-store",
                "Retry-After": "5",
            },
        },
    );
}