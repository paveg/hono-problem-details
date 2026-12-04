import type { OtelApiLike } from "../types.js";

/**
 * Safely retrieve the current trace ID from OpenTelemetry, if available.
 */
export function getOtelTraceId(api: OtelApiLike): string | undefined {
	let traceId: string | undefined;
	try {
		traceId = api.trace.getSpan(api.context.active())?.spanContext().traceId;
	} catch {
		// A broken tracer must never break error handling: report no trace ID.
	}
	return traceId;
}
