<div align="center">

# hono-problem-details

**[RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html) Problem Details for [Hono](https://hono.dev).**<br>
Add one `app.onError` line and every error becomes a consistent `application/problem+json` response.

[![npm](https://img.shields.io/npm/v/hono-problem-details)](https://www.npmjs.com/package/hono-problem-details)
[![npm downloads](https://img.shields.io/npm/dw/hono-problem-details)](https://www.npmjs.com/package/hono-problem-details)
[![CI](https://github.com/paveg/hono-problem-details/actions/workflows/ci.yml/badge.svg)](https://github.com/paveg/hono-problem-details/actions/workflows/ci.yml)
[![bundle size](https://img.shields.io/bundlephobia/minzip/hono-problem-details)](https://bundlephobia.com/package/hono-problem-details)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Install](#install) · [Quick start](#quick-start) · [Throwing errors](#throwing-errors) ·
[Validation](#validation-errors) · [OpenAPI](#openapi) · [Options](#handler-options) ·
[Guide](docs/guide.md)

</div>

## Why hono-problem-details

Without a contract, error bodies drift: `{ message }` on one route, `{ error }` on the next, raw
text on a third, and every client special-cases each one. RFC 9457 defines one shape,
`{ type, status, title, detail, instance }` plus your own fields, and this library makes it the
default for every error in your app.

|  |  |
| --- | --- |
| 🧩 **One line to adopt** | `app.onError(problemDetailsHandler())` covers thrown problems, `HTTPException` and unhandled errors. |
| ✅ **Validation errors too** | Hooks for Zod, Valibot and any Standard Schema library return the same shape. |
| 📘 **Docs match responses** | OpenAPI helpers for `@hono/zod-openapi`, plus plain JSON Schema for other stacks. |
| 🔒 **Safe by default** | Unhandled errors never leak `error.message` or stack traces. |
| 🌍 **Localization and tracing** | Translate `title` and `detail` per request; add the OpenTelemetry `traceId`. |
| 🪶 **Zero runtime dependencies** | `hono` is the only required peer. Runs on Cloudflare Workers, Deno, Bun and Node.js. |

## Install

```sh
npm install hono-problem-details   # or: pnpm add / bun add / deno add npm:hono-problem-details
```

| Requirement | Version |
| --- | --- |
| Hono | `>=4.13.7` (Hono 4 and Hono 5 are tested in CI) |
| Node.js | `>=22` (CI runs 22, 24 and 26) |
| TypeScript | 5.0 or later. The published types are checked against 5.0 through 7.0 in CI. |

## Quick start

```ts
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { problemDetails, problemDetailsHandler } from "hono-problem-details";

const app = new Hono();

app.onError(problemDetailsHandler());

app.get("/orders/:id", (c) => {
	throw problemDetails({ status: 404, detail: `Order ${c.req.param("id")} does not exist` });
});

app.get("/admin", () => {
	throw new HTTPException(403, { message: "Admins only" });
});
```

```http
HTTP/1.1 404 Not Found
Content-Type: application/problem+json; charset=utf-8

{
  "type": "about:blank",
  "status": 404,
  "title": "Not Found",
  "detail": "Order 42 does not exist"
}
```

`title` defaults to the reason phrase for `status`. Pass `autoInstance: true` to the handler to
fill `instance` from the request path.

## Throwing errors

`problemDetails()` builds an error you can throw from any handler or middleware. Put your own
fields in `extensions`; they are flattened to the top level of the body, and the standard fields
always win on a name clash.

```ts
import { problemDetails } from "hono-problem-details";

throw problemDetails({
	status: 429,
	type: "https://api.example.com/problems/rate-limited",
	detail: "Request quota exceeded",
	extensions: { retryAfter: 60, remaining: 0 },
});
// { "type": "https://api.example.com/problems/rate-limited", "status": 429,
//   "title": "Too Many Requests", "detail": "Request quota exceeded",
//   "retryAfter": 60, "remaining": 0 }
```

Give domain errors their own `type` URI so clients can tell them apart without parsing `detail`.
`about:blank` is fine for generic errors where the status code says enough. The
[guide](docs/guide.md#common-error-patterns) has ready-made examples for 401, 403, 404, 409 and 429.

### A registry for your API's errors

When the same error is thrown from more than one place, define it once:

```ts
import { createProblemTypeRegistry } from "hono-problem-details";

const problems = createProblemTypeRegistry(
	{
		ORDER_CONFLICT: {
			type: "https://api.example.com/problems/order-conflict",
			status: 409,
			title: "Order Conflict",
		},
	},
	{ autoCode: true }, // adds "code": "order-conflict" to every response
);

app.post("/orders", () => {
	throw problems.create("ORDER_CONFLICT", { detail: "Order 42 already exists" });
});
```

Keys are type-checked, so a typo fails at compile time. See the guide for
[how `code` is derived](docs/guide.md#the-code-extension) and when to prefer `problemDetails()`.

### Unhandled errors

Anything else that is thrown becomes a 500 whose `detail` is always `"An unexpected error
occurred"`, so a UI that shows `detail` cannot leak internals. The handler does not log, so pass
`onUnhandledError` to keep a record:

```ts
import { problemDetailsHandler } from "hono-problem-details";

app.onError(
	problemDetailsHandler({
		onUnhandledError: (err) => console.error(err),
		includeStack: process.env.NODE_ENV === "development", // adds "stack" in development only
	}),
);
```

To turn your own error classes into problems, use [`mapError`](#handler-options).

## Validation errors

Each validator hook returns a 422 problem with an `errors` array:

```ts
import { zValidator } from "@hono/zod-validator";
import { zodProblemHook } from "hono-problem-details/zod";
import { z } from "zod";

const schema = z.object({ email: z.email(), age: z.number().positive() });

app.post("/users", zValidator("json", schema, zodProblemHook()), (c) => {
	const user = c.req.valid("json");
	return c.json(user, 201);
});
```

```json
{
  "type": "about:blank",
  "status": 422,
  "title": "Validation Error",
  "detail": "Request validation failed",
  "errors": [{ "field": "email", "message": "Invalid email address", "code": "invalid_format" }]
}
```

| Library | Validator | Hook |
| --- | --- | --- |
| Zod 3.25+ or 4 | `@hono/zod-validator` | `zodProblemHook` from `hono-problem-details/zod` |
| Valibot 1 | `@hono/valibot-validator` | `valibotProblemHook` from `hono-problem-details/valibot` |
| Any [Standard Schema](https://standardschema.dev/) library (ArkType and others) | `@hono/standard-validator` | `standardSchemaProblemHook` from `hono-problem-details/standard-schema` |

The hooks build the response themselves, so handler options such as `typePrefix`, `localize` and
`otelApi` do not apply. Pass `{ delegateToHandler: true }` to a hook to send validation errors
through `problemDetailsHandler` instead.

## OpenAPI

With `@hono/zod-openapi`, document error responses with the same schema the runtime uses:

```ts
import { createRoute, z } from "@hono/zod-openapi";
import { problemDetailsResponse } from "hono-problem-details/openapi";

const route = createRoute({
	method: "get",
	path: "/users/{id}",
	request: { params: z.object({ id: z.string() }) },
	responses: {
		200: {
			description: "User found",
			content: { "application/json": { schema: z.object({ id: z.string() }) } },
		},
		404: problemDetailsResponse(404),
		422: problemDetailsResponse(422, "Validation Error"),
	},
});
```

Not on Zod? `hono-problem-details/openapi-json-schema` emits the same schema as plain JSON Schema
(draft 2020-12) with no dependencies, for tools such as
[`hono-openapi`](https://github.com/rhinobase/hono-openapi). The guide covers
[extension schemas, both flavors and version notes](docs/guide.md#openapi).

## Localization and tracing

```ts
import * as otelApi from "@opentelemetry/api";
import { problemDetailsHandler } from "hono-problem-details";

app.onError(
	problemDetailsHandler({
		// Return only the fields to change; the rest is kept.
		localize: (pd, c) =>
			c.req.header("Accept-Language")?.startsWith("ja") ? { title: "見つかりません" } : undefined,
		// Adds "traceId" when a span is active.
		otelApi,
	}),
);
```

`localize` can also add extension members from the request context, not only translate `title` and
`detail` — for example, the ID from Hono's `requestId()` middleware:

```ts
import { requestId } from "hono/request-id";
import { problemDetailsHandler } from "hono-problem-details";

app.use(requestId());
app.onError(
	problemDetailsHandler({
		localize: (pd, c) => ({
			extensions: { ...pd.extensions, requestId: c.get("requestId") },
		}),
	}),
);
```

The merge is shallow, so spread `...pd.extensions` to keep existing members such as `code`,
`traceId`, or validation `errors`. Errors thrown before `requestId()` runs have no ID.

Read the [guide](docs/guide.md#localization) before you ship `localize`: it covers caching with
`Vary`, extension members and what happens when the callback throws.

## Handler options

| Option | Default | What it does |
| --- | --- | --- |
| `typePrefix` | none | Prefix for generated `type` URIs, for example `https://api.example.com/problems`. |
| `defaultType` | `"about:blank"` | `type` used when a problem does not set one. |
| `autoInstance` | `false` | Fill `instance` from the request path (percent-encoded, leading slashes collapsed) when it is not set. |
| `includeStack` | `false` | Add the stack trace as a `stack` member on 500 responses. Development only. |
| `mapError` | none | `(error) => ProblemDetailsInput \| undefined`. Turn your own errors into problems. |
| `onUnhandledError` | none | `(error, c) => void`. Called for errors that become the generic 500. |
| `localize` | none | `(pd, c) => Partial<ProblemDetails> \| undefined`. Translate `title`/`detail` or add extension members. |
| `otelApi` | none | The `@opentelemetry/api` module. Adds `traceId` to responses. |

A callback that throws (`mapError`, `localize`, `onUnhandledError`) is ignored and the response is
built as if it were not set.

## The Hono family

These libraries share conventions and work together. hono-idempotency and hono-webhook-verify
build their error responses with hono-problem-details when it is installed.

| Package | What it does |
| --- | --- |
| **hono-problem-details** | RFC 9457 error responses (this package) |
| [hono-idempotency](https://github.com/paveg/hono-idempotency) | Stripe-style `Idempotency-Key` handling with pluggable stores |
| [hono-webhook-verify](https://github.com/paveg/hono-webhook-verify) | Webhook signature checks for Stripe, GitHub, Slack and more |
| [hono-cf-access](https://github.com/paveg/hono-cf-access) | Country and ASN blocking and maintenance mode on Cloudflare Workers |

## Documentation

- [Guide](docs/guide.md): error patterns, the registry `code`, OpenAPI details, localization notes
- [Architecture decision records](docs/adr/): why the library behaves as it does
- [llms.txt](llms.txt): a short reference for AI coding assistants
- [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security policy](SECURITY.md)

If this saved you from hand-rolling RFC 9457 again, a ⭐ helps others find it.

## License

[MIT](LICENSE)
