---
"hono-problem-details": minor
---

Harden problem responses:

- `autoInstance` fills `instance` from the percent-encoded request path and collapses leading slashes, so `//host/x` no longer resolves to another origin.
- The OpenTelemetry `traceId` is added to a copy of `extensions`, so a reused error no longer carries the first request's trace ID.
- Statuses 204, 205 and 304, which cannot carry a body, are clamped to 500 instead of making the handler throw.
- A throwing getter in `extensions` produces the fallback 500 instead of escaping the handler.
- `valibotProblemHook` drops the submitted value that valibot's default messages end with (`... but received "..."`).
- The README and guide `includeStack` examples use `NODE_ENV === "development"`, so a missing `NODE_ENV` does not expose stack traces.
