import { statusToPhrase } from "./status.js";
import type { ProblemDetails, ProblemDetailsInput } from "./types.js";

/** RFC 9457 media type: `application/problem+json; charset=utf-8`. */
export const PROBLEM_JSON_CONTENT_TYPE = "application/problem+json; charset=utf-8";

export const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** Strip keys that could cause prototype pollution in downstream consumers */
export function sanitizeExtensions(
	extensions: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
	if (!extensions) return extensions;
	let filtered: Record<string, unknown> | undefined;
	for (const key of Object.keys(extensions)) {
		if (DANGEROUS_KEYS.has(key)) {
			if (!filtered) filtered = { ...extensions };
			delete filtered[key];
		}
	}
	return filtered ?? extensions;
}

// A Response with one of these statuses cannot carry a body.
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

/** Clamp HTTP status to a 200-599 integer that allows a body; returns 500 otherwise */
export function clampHttpStatus(status: number): number {
	return Number.isInteger(status) &&
		status >= 200 &&
		status <= 599 &&
		!NULL_BODY_STATUSES.has(status)
		? status
		: 500;
}

const FALLBACK_BODY = JSON.stringify({
	type: "about:blank",
	status: 500,
	title: "Internal Server Error",
});

/** Normalize ProblemDetailsInput to ProblemDetails with defaults for type and title */
export function normalizeProblemDetails<T extends Record<string, unknown>>(
	input: ProblemDetailsInput<T>,
): ProblemDetails<T> {
	return {
		type: input.type ?? "about:blank",
		status: input.status,
		title: input.title ?? statusToPhrase(input.status) ?? "Unknown Error",
		detail: input.detail,
		instance: input.instance,
		extensions: input.extensions,
	};
}

/** Build a RFC 9457 Problem Details Response from a ProblemDetails object */
export function buildProblemResponse(pd: ProblemDetails): Response {
	const { extensions, ...standard } = pd;
	const status = clampHttpStatus(pd.status);
	const { json, fallback } = safeStringify(() => ({
		...sanitizeExtensions(extensions),
		...standard,
		status,
	}));
	return new Response(json, {
		status: fallback ? 500 : status,
		headers: { "Content-Type": PROBLEM_JSON_CONTENT_TYPE },
	});
}

/**
 * Build and JSON.stringify a body, falling back when building or serializing throws
 * (throwing getters, circular refs, BigInt)
 */
export function safeStringify(build: () => unknown): { json: string; fallback: boolean } {
	try {
		return { json: JSON.stringify(build()), fallback: false };
	} catch {
		return { json: FALLBACK_BODY, fallback: true };
	}
}
