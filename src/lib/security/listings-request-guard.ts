import "server-only";

import {
    validateRequestUrl,
    validationFailure,
} from "./request-validation";

import {
    consumeRequestLimit,
    rateLimitResponse,
} from "./request-rate-limit";

export function guardListingsRequest(
    request: Request,
): Response | null {
    try {
        validateRequestUrl(request);

        // Shared per-instance protection.
        // Do not trust arbitrary forwarded IP headers.

        const result = consumeRequestLimit(
            "public-listings",
            300,
            60000,
        );

        if (!result.allowed) {
            return rateLimitResponse(
                result.retryAfter,
            );
        }

        return null;
    } catch (error) {
        return validationFailure(error);
    }
}