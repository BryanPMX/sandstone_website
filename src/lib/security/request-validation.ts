import "server-only";

export class RequestValidationError extends Error {
    constructor(
        message: string,
        public readonly status: number = 400,
    ) {
        super(message);
        this.name = "RequestValidationError";
    }
}

export function validateRequestUrl(
    request: Request,
    maxLength = 8192,
): URL {
    if (request.url.length > maxLength) {
        throw new RequestValidationError(
            "Request URL is too long.",
            414,
        );
    }

    const url = new URL(request.url);

    let count = 0;

    for (const [key, value] of url.searchParams) {
        count += 1;

        if (
            count > 50 ||
            key.length > 100 ||
            value.length > 2048
        ) {
            throw new RequestValidationError(
                "Invalid request parameters.",
            );
        }
    }

    return url;
}

export async function readBoundedBody(
    request: Request,
    maxBytes = 65536,
    timeoutMs = 10000,
): Promise<Uint8Array> {
    const length = request.headers.get("content-length");

    if (length !== null) {
        if (!/^\d+$/.test(length)) {
            throw new RequestValidationError(
                "Invalid content length.",
            );
        }

        const declared = Number(length);

        if (
            !Number.isSafeInteger(declared) ||
            declared > maxBytes
        ) {
            throw new RequestValidationError(
                "Request body is too large.",
                413,
            );
        }
    }

    const encoding = request.headers.get("content-encoding");

    if (
        encoding &&
        encoding.toLowerCase() !== "identity"
    ) {
        throw new RequestValidationError(
            "Unsupported content encoding.",
            415,
        );
    }

    const reader = request.body?.getReader();

    if (!reader) {
        throw new RequestValidationError(
            "Request body is required.",
        );
    }

    const chunks: Uint8Array[] = [];
    let size = 0;

    let timer: ReturnType<typeof setTimeout> | undefined;

    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
            reject(
                new RequestValidationError(
                    "Request body timed out.",
                    408,
                ),
            );
        }, timeoutMs);
    });

    try {
        while (true) {
            const { done, value } = await Promise.race([
                reader.read(),
                timeout,
            ]);

            if (done) break;

            size += value.byteLength;

            if (size > maxBytes) {
                throw new RequestValidationError(
                    "Request body is too large.",
                    413,
                );
            }

            chunks.push(value);
        }

        if (
            length !== null &&
            Number(length) !== size
        ) {
            throw new RequestValidationError(
                "Invalid request body length.",
            );
        }

        const result = new Uint8Array(size);
        let offset = 0;

        for (const chunk of chunks) {
            result.set(chunk, offset);
            offset += chunk.byteLength;
        }

        return result;
    } catch (error) {
        void reader.cancel().catch(() => undefined);
        throw error;
    } finally {
        if (timer !== undefined) {
            clearTimeout(timer);
        }

        try {
            reader.releaseLock();
        } catch {
            // Preserve the original validation failure
            // if the stream is already closed or cancelled.
        }
    }
}

export async function readBoundedJson(
    request: Request,
    maxBytes = 65536,
): Promise<unknown> {
    const type = request.headers
        .get("content-type")
        ?.split(";")[0]
        .trim()
        .toLowerCase();

    if (type !== "application/json") {
        throw new RequestValidationError(
            "Unsupported content type.",
            415,
        );
    }

    const bytes = await readBoundedBody(
        request,
        maxBytes,
    );

    try {
        const text = new TextDecoder("utf-8", {
            fatal: true,
        }).decode(bytes);

        return JSON.parse(text) as unknown;
    } catch {
        throw new RequestValidationError(
            "Invalid JSON payload.",
        );
    }
}

export function validationFailure(
    error: unknown,
): Response {
    const known =
        error instanceof RequestValidationError;

    return Response.json(
        {
            error: known
                ? error.message
                : "Request could not be processed.",
        },
        {
            status: known ? error.status : 500,
            headers: {
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
            },
        },
    );
}