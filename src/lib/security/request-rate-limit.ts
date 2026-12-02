import "server-only";

type WindowState = {
    count: number;
    expiresAt: number;
};

const windows = new Map<string, WindowState>();

const MAX_KEYS = 5000;

let nextCleanup = 0;

export function consumeRequestLimit(
    key: string,
    limit: number,
    windowMs: number,
): {
    allowed: boolean;
    retryAfter: number;
} {
    if (
        key.length < 1 ||
        key.length > 200 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100000 ||
        !Number.isSafeInteger(windowMs) ||
        windowMs < 1000 ||
        windowMs > 3600000
    ) {
        throw new Error("Invalid rate limit configuration.");
    }

    const now = Date.now();

    if (now >= nextCleanup) {
        for (const [entry, state] of windows) {
            if (state.expiresAt <= now) {
                windows.delete(entry);
            }
        }

        nextCleanup = now + 30000;
    }

    let state = windows.get(key);

    if (state && state.expiresAt <= now) {
        windows.delete(key);
        state = undefined;
    }

    if (!state) {
        if (windows.size >= MAX_KEYS) {
            return {
                allowed: false,
                retryAfter: 30,
            };
        }

        state = {
            count: 0,
            expiresAt: now + windowMs,
        };

        windows.set(key, state);
    }

    if (state.count >= limit) {
        return {
            allowed: false,
            retryAfter: Math.max(
                1,
                Math.ceil(
                    (state.expiresAt - now) / 1000,
                ),
            ),
        };
    }

    state.count += 1;

    return {
        allowed: true,
        retryAfter: 0,
    };
}

export function rateLimitResponse(
    retryAfter: number,
): Response {
    return Response.json(
        {
            error: "Too many requests. Please try again shortly.",
        },
        {
            status: 429,
            headers: {
                "Retry-After": String(retryAfter),
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
            },
        },
    );
}