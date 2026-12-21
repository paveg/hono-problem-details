import type { Context, ErrorHandler, Next } from "hono";
import { HTTPException } from "hono/http-exception";

import { ProblemDetailsError } from "./error.js";
import { getOtelTraceId } from "./integrations/opentelemetry.js";
import { statusToPhrase, statusToSlug } from "./status.js";
import type { ProblemDetailsHandlerOptions, ProblemDetailsInput } from "./types.js";
import { buildProblemResponse, normalizeProblemDetails } from "./utils.js";

// Describe the original response body, which is replaced by the problem JSON.
const REPRESENTATION_HEADERS = new Set([
	"content-type",
	"content-encoding",
	"content-language",
	"content-length",
	"content-location",
	"content-range",
	"content-disposition",
	"content-md5",
	"content-digest",
	"content-signature",
	"repr-digest",
	"digest",
	"etag",
	"last-modified",
	"accept-ranges",
	"transfer-encoding",
]);

function buildType(status: number, options: ProblemDetailsHandlerOptions): string {
	if (options.typePrefix) {
		const slug = statusToSlug(status);
		if (slug) return `${options.typePrefix}/${slug}`;
	}
	return options.defaultType ?? "about:blank";
}

function copyResHeaders(error: Error, response: Response): Response {
	if (error instanceof HTTPException) {
		error.res?.headers.forEach((value, name) => {
			if (name === "set-cookie") {
				response.headers.append(name, value);
			} else if (!REPRESENTATION_HEADERS.has(name)) {
				// Replace a value set with c.header(): error.res wins, as in Hono's default handler.
				response.headers.set(name, value);
			}
		});
	}
	return response;
}

function toResponse(
	input: ProblemDetailsInput,
	c: Context,
	options: ProblemDetailsHandlerOptions,
): Response {
	let pd = normalizeProblemDetails({
		...input,
		type: input.type ?? buildType(input.status, options),
	});

	if (options.autoInstance && pd.instance === undefined) {
		// The raw path stays percent-encoded; collapsing leading slashes keeps "//host/x"
		// from resolving to another origin.
		pd = { ...pd, instance: new URL(c.req.url).pathname.replace(/^\/+/, "/") };
	}

	if (options.otelApi && pd.extensions?.traceId === undefined) {
		const traceId = getOtelTraceId(options.otelApi);
		if (traceId) {
			// Copy: the extensions object may belong to a reused error instance.
			pd = { ...pd, extensions: { ...pd.extensions, traceId } };
		}
	}

	if (options.localize) {
		try {
			pd = { ...pd, ...options.localize(pd, c) };
		} catch {
			// Fall through with the un-localized pd. A throwing localize must not escape
			// onError: Hono re-invokes onError with the new error, then rejects (ADR-0003).
		}
	}

	c.set("problemDetails", pd);

	// c.newResponse keeps headers that middleware set with c.header() before the error
	// (e.g. X-Request-Id); drop the ones describing another body.
	const problem = buildProblemResponse(pd);
	const res = c.newResponse(problem.body, problem);
	for (const name of REPRESENTATION_HEADERS) {
		if (name !== "content-type") {
			res.headers.delete(name);
		}
	}
	return res;
}

/**
 * Create an `app.onError` handler that returns RFC 9457 Problem Details responses.
 * Handles {@link ProblemDetailsError}, Hono `HTTPException`, and unhandled exceptions.
 *
 * @example
 * ```ts
 * import { Hono } from "hono";
 * import { problemDetailsHandler } from "hono-problem-details";
 *
 * const app = new Hono();
 * app.onError(problemDetailsHandler());
 * ```
 */
export function problemDetailsHandler(options: ProblemDetailsHandlerOptions = {}): ErrorHandler {
	const handle = (error: Error, c: Context): Response => {
		if (error instanceof ProblemDetailsError) {
			const pd = error.problemDetails;
			return toResponse(error.hasExplicitType ? pd : { ...pd, type: undefined }, c, options);
		}

		if (options.mapError) {
			try {
				const mapped = options.mapError(error);
				if (mapped) {
					return copyResHeaders(error, toResponse(mapped, c, options));
				}
			} catch {
				// Fall through as if mapError returned undefined. A throwing mapError must not
				// escape onError, or the request rejects instead of getting a response (ADR-0005).
			}
		}

		if (error instanceof HTTPException) {
			return copyResHeaders(
				error,
				toResponse(
					{
						status: error.status,
						title: statusToPhrase(error.status),
						detail: error.message || undefined,
					},
					c,
					options,
				),
			);
		}

		if (options.onUnhandledError) {
			try {
				options.onUnhandledError(error, c);
			} catch {
				// Same rationale as localize (ADR-0003): a throwing callback must not escape onError.
			}
		}

		return toResponse(
			{
				status: 500,
				title: "Internal Server Error",
				detail: "An unexpected error occurred",
				extensions: options.includeStack ? { stack: error.stack } : undefined,
			},
			c,
			options,
		);
	};

	// Hono 4 calls onError as (error, c); Hono 5 as (c, next) with the error on c.error (ADR-0006).
	const dispatch = (first: Error | Context, second: Context | Next) => {
		if (typeof second !== "function") return handle(first as Error, second);
		const c = first as Context;
		return c.error ? handle(c.error, c) : second();
	};
	return dispatch as unknown as ErrorHandler;
}
