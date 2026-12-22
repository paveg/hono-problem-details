# hono-problem-details guide

The [README](../README.md) covers setup and the everyday API. This guide covers the details:
ready-made error patterns, the registry's `code` extension, validation hooks, OpenAPI, and
localization. Every TypeScript example here is type-checked in CI.

- [Common error patterns](#common-error-patterns)
- [Extension members](#extension-members)
- [The problem type registry](#the-problem-type-registry)
- [Unhandled errors](#unhandled-errors)
- [Validation hooks](#validation-hooks)
- [OpenAPI](#openapi)
- [Localization](#localization)
- [OpenTelemetry](#opentelemetry)
- [Handler options in full](#handler-options-in-full)
- [Throwing after `await next()`](#throwing-after-await-next)

## Common error patterns

Validation errors come from the [validation hooks](#validation-hooks). These are for errors you
throw yourself.

### Unauthorized (401)

```ts
import { problemDetails } from "hono-problem-details";

throw problemDetails({
	status: 401,
	title: "Unauthorized",
	detail: "Missing or invalid credentials",
	type: "https://api.example.com/problems/unauthorized",
});
```

Clients key off `type` to start a re-auth flow, with no need to parse `detail`.

### Forbidden (403)

```ts
import { problemDetails } from "hono-problem-details";

throw problemDetails({
	status: 403,
	title: "Forbidden",
	detail: `User ${userId} cannot access resource ${resourceId}`,
	type: "https://api.example.com/problems/forbidden",
	extensions: { requiredRole: "admin" },
});
```

### Not Found (404)

```ts
import { problemDetails } from "hono-problem-details";

throw problemDetails({
	status: 404,
	title: "Not Found",
	detail: `Order ${orderId} does not exist`,
	instance: `/orders/${orderId}`,
});
```

`instance` points at the specific occurrence, so clients can use it as a key for retries or
deduplication. `title` is optional: when you leave it out, the reason phrase for `status` is used
(`404` becomes `"Not Found"`). `problemDetailsHandler({ autoInstance: true })` fills `instance`
from the request path. Explicit values always win.

For routes that match nothing, Hono calls `app.notFound`, which returns a plain-text 404 by
default. Throw from it to send unmatched routes through `problemDetailsHandler`, so its options
apply to them too:

```ts
import { HTTPException } from "hono/http-exception";
import { problemDetailsHandler } from "hono-problem-details";

app.onError(problemDetailsHandler({ autoInstance: true }));
app.notFound(() => {
	throw new HTTPException(404);
});
```

### Conflict (409)

```ts
import { problemDetails } from "hono-problem-details";

throw problemDetails({
	status: 409,
	title: "Order Conflict",
	detail: `Order ${orderId} already exists`,
	type: "https://api.example.com/problems/order-conflict",
	instance: `/orders/${orderId}`,
});
```

Domain conflicts should carry a project-specific `type` URI. `about:blank` is fine for generic
errors, but it stops helping the moment a client needs to tell two conflicts apart.

### Too Many Requests (429)

```ts
import { problemDetails } from "hono-problem-details";

throw problemDetails({
	status: 429,
	title: "Too Many Requests",
	detail: "Request quota exceeded",
	type: "https://api.example.com/problems/rate-limited",
	extensions: { retryAfter: 60, quota: 1000, remaining: 0 },
});
```

Clients read the rate-limit numbers straight from the body.

## Extension members

Extension members are flattened to the top level, as RFC 9457 §3.1 requires:

```ts
import { problemDetails } from "hono-problem-details";

throw problemDetails({
	status: 422,
	title: "Validation Error",
	extensions: {
		errors: [{ field: "email", message: "must be a valid email" }],
	},
});
// {
//   "type": "about:blank",
//   "status": 422,
//   "title": "Validation Error",
//   "errors": [{ "field": "email", "message": "must be a valid email" }]
// }
```

When an extension has the same name as a standard field (`type`, `status`, `title`, `detail`,
`instance`), the standard field wins. See
[ADR-0002](adr/0002-extension-flatten-with-standard-field-precedence.md).

## The problem type registry

```ts
import { createProblemTypeRegistry } from "hono-problem-details";

const problems = createProblemTypeRegistry({
	ORDER_CONFLICT: {
		type: "https://api.example.com/problems/order-conflict",
		status: 409,
		title: "Order Conflict",
	},
	RATE_LIMITED: {
		type: "https://api.example.com/problems/rate-limited",
		status: 429,
		title: "Too Many Requests",
	},
});

app.post("/orders", () => {
	throw problems.create("ORDER_CONFLICT", {
		detail: `Order ${orderId} already exists`,
		instance: `/orders/${orderId}`,
	});
});

// With extensions
throw problems.create("RATE_LIMITED", { extensions: { retryAfter: 60 } });
```

### The `code` extension

Pass `{ autoCode: true }` to derive a `code` extension from each registry key, so clients can
`switch` on a short string instead of parsing the `type` URI:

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
	{ autoCode: true },
);

const error = problems.create("ORDER_CONFLICT");
error.problemDetails.extensions; // { code: "order-conflict" }
```

The key is lowercased, runs of underscores become one hyphen, and leading or trailing hyphens are
removed: `V2_AUTH` becomes `v2-auth`, `AUTH__TOKEN_EXPIRED` becomes `auth-token-expired`, and
`_AUTH_` becomes `auth`. Write keys in `SCREAMING_SNAKE_CASE`.

Two overrides take priority over the derived value, in this order:

1. `extensions.code` passed to `.create()` wins over everything.
2. An explicit `code` on the registry definition wins over the derived value. It is emitted even
   without `autoCode`:

   ```ts
   import { createProblemTypeRegistry } from "hono-problem-details";

   createProblemTypeRegistry(
   	{
   		ORDER_CONFLICT: {
   			type: "https://api.example.com/problems/order-conflict",
   			status: 409,
   			title: "Order Conflict",
   			code: "legacy/order_conflict",
   		},
   	},
   	{ autoCode: true },
   );
   ```

`get(key)` returns the same resolved `code` that `create(key)` emits, so docs or schemas built
from the registry stay in sync with the responses.

### Registry or `problemDetails()`?

Use the registry when your API has a fixed set of domain errors and you want one place for each
`type`, `status` and `title`. It pays off as soon as the same error is thrown from more than one
handler, because a rename happens in one place.

Use `problemDetails()` for one-off errors, prototypes, and generic errors where `about:blank` is
the right `type`. RFC 9457 allows `about:blank` when the status code alone is enough, so don't
invent a URI just to have one. [ADR-0001](adr/0001-provide-both-registry-and-inline-apis.md)
explains why both exist.

## Unhandled errors

Anything thrown that is not a `ProblemDetailsError` or `HTTPException`, and that `mapError` does
not match, becomes a generic 500. `detail` is always the constant `"An unexpected error occurred"`,
never `error.message` or the stack:

```ts
app.get("/boom", () => {
	throw new Error("DB connection lost: ECONNREFUSED");
});
// HTTP/1.1 500 Internal Server Error
// {
//   "type": "about:blank",
//   "status": 500,
//   "title": "Internal Server Error",
//   "detail": "An unexpected error occurred"
// }
```

In development, `includeStack: true` adds the stack trace as a top-level `stack` member. `detail`
stays the same. Keep it off in production.

```ts
import { problemDetailsHandler } from "hono-problem-details";

app.onError(problemDetailsHandler({ includeStack: process.env.NODE_ENV === "development" }));
// { ..., "detail": "An unexpected error occurred", "stack": "Error: DB connection lost: ..." }
```

Unlike Hono's default error handler, `problemDetailsHandler()` logs nothing. `onUnhandledError`
is called for errors that become the generic 500, and not for `ProblemDetailsError`,
`HTTPException`, or errors that `mapError` matched:

```ts
import { problemDetailsHandler } from "hono-problem-details";

app.onError(problemDetailsHandler({ onUnhandledError: (err) => console.error(err) }));
```

## Validation hooks

### Zod

```ts
import { zValidator } from "@hono/zod-validator";
import { zodProblemHook } from "hono-problem-details/zod";
import { z } from "zod";

const schema = z.object({ email: z.email(), age: z.number().positive() });

app.post("/users", zValidator("json", schema, zodProblemHook()), (c) => {
	const data = c.req.valid("json");
	return c.json(data, 201);
});
// HTTP/1.1 422 Unprocessable Content
// {
//   "type": "about:blank",
//   "status": 422,
//   "title": "Validation Error",
//   "detail": "Request validation failed",
//   "errors": [{ "field": "email", "message": "Invalid email address", "code": "invalid_format" }]
// }
```

`./zod` works with `zod@^3.25.0` and `zod@^4.0.0`.

### Valibot

```ts
import { vValidator } from "@hono/valibot-validator";
import { valibotProblemHook } from "hono-problem-details/valibot";
import * as v from "valibot";

const schema = v.object({
	email: v.pipe(v.string(), v.email()),
	age: v.pipe(v.number(), v.minValue(1)),
});

app.post("/users", vValidator("json", schema, valibotProblemHook()), (c) => {
	const data = c.req.valid("json");
	return c.json(data, 201);
});
```

### Standard Schema

Works with any [Standard Schema](https://standardschema.dev/) library, such as Zod, Valibot or
ArkType:

```ts
import { sValidator } from "@hono/standard-validator";
import { standardSchemaProblemHook } from "hono-problem-details/standard-schema";
import { z } from "zod";

const schema = z.object({ email: z.email() });

app.post("/users", sValidator("json", schema, standardSchemaProblemHook()), (c) => {
	const data = c.req.valid("json");
	return c.json(data, 201);
});
```

### Sending validation errors through the handler

By default the hooks build the response themselves, so the handler's options (`typePrefix`,
`defaultType`, `localize`, `autoInstance`, `otelApi`) do not apply to validation errors. Pass
`delegateToHandler: true` to any hook to throw a `ProblemDetailsError` instead. The handler
options then apply when `app.onError(problemDetailsHandler(...))` is set; without it, Hono's
default error handler returns the plain 422 body from `ProblemDetailsError.getResponse()`.

```ts
import { zValidator } from "@hono/zod-validator";
import { problemDetailsHandler } from "hono-problem-details";
import { zodProblemHook } from "hono-problem-details/zod";
import { z } from "zod";

const schema = z.object({ email: z.email() });

app.onError(
	problemDetailsHandler({ typePrefix: "https://example.com/problems", autoInstance: true }),
);

app.post(
	"/users",
	zValidator("json", schema, zodProblemHook({ delegateToHandler: true })),
	(c) => c.json(c.req.valid("json"), 201),
);
// type: "https://example.com/problems/unprocessable-content", instance: "/users"
```

## OpenAPI

### With `@hono/zod-openapi`

`./openapi` needs `@hono/zod-openapi@^1.0.0`, which needs `zod@^4.0.0`. The `./zod` validator
hook does not have this limit.

```ts
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { problemDetailsHandler } from "hono-problem-details";
import {
	createProblemDetailsSchema,
	getProblemDetailsSchema,
	problemDetailsResponse,
} from "hono-problem-details/openapi";

const app = new OpenAPIHono();
app.onError(problemDetailsHandler());

const route = createRoute({
	method: "get",
	path: "/users/{id}",
	request: { params: z.object({ id: z.string() }) },
	responses: {
		200: {
			description: "User found",
			content: {
				"application/json": { schema: z.object({ id: z.string(), name: z.string() }) },
			},
		},
		404: problemDetailsResponse(404),
		422: problemDetailsResponse(422, "Validation Error"),
	},
});

// The schema itself (memoized):
const ProblemDetailsSchema = getProblemDetailsSchema();

// With extension members:
const withErrors = createProblemDetailsSchema(
	z.object({ errors: z.array(z.object({ field: z.string(), message: z.string() })) }),
);
problemDetailsResponse(422, "Validation Error", withErrors);
```

> **Keep one copy of `@asteasolutions/zod-to-openapi`.** `@hono/zod-openapi` depends on it, and
> each installed copy keeps its own `.openapi()` metadata registry. If a schema is built against
> one copy (for example, in a pnpm monorepo package that pins a different `zod`) and the document
> is generated by an `OpenAPIHono` that uses another, the `.openapi()` metadata (`title`,
> `description`, `example`) is missing from the document, with no error. `.describe()` survives.
> Align the `zod` and `@hono/zod-openapi` versions across packages so one copy is installed;
> check with `pnpm why @asteasolutions/zod-to-openapi`.

> **Upgrading from v0.6.x:** the `ProblemDetailsSchema` constant was removed in v0.7.0. Import
> `getProblemDetailsSchema` and call it instead. See
> [ADR-0004](adr/0004-defer-openapi-schema-construction-via-factory.md) for why.

### Plain JSON Schema

`hono-problem-details/openapi-json-schema` emits the same schema as plain JSON Schema (draft
2020-12, the OpenAPI 3.1 dialect) with no dependencies. Use it with any documentation layer that
accepts raw JSON Schema, such as [`hono-openapi`](https://github.com/rhinobase/hono-openapi) on a
Valibot, ArkType or typia stack:

```ts
import { describeRoute } from "hono-openapi";
import {
	problemDetailsJsonSchema,
	problemDetailsResponseJsonSchema,
} from "hono-problem-details/openapi-json-schema";

app.post(
	"/reservations",
	describeRoute({
		responses: {
			409: problemDetailsResponseJsonSchema(409, "Slot already taken"),
			422: problemDetailsResponseJsonSchema(422),
		},
	}),
	(c) => c.json({ ok: true }),
);

// With typed extension members:
const schema = problemDetailsJsonSchema({
	extensions: { conflictingResources: { type: "array", items: { type: "string" } } },
});
problemDetailsResponseJsonSchema(409, "Slot already taken", schema);
```

Extension members merge at the top level and standard fields win on a clash, the same rule the Zod
helpers and the runtime follow. Keys the runtime strips as prototype-pollution guards
(`__proto__`, `constructor`, `prototype`) are left out too, so the schema never documents a member
that real responses omit. Each call returns a fresh object, so you can change the result without
affecting other call sites.

## Localization

`localize` receives the finished problem and the Hono `Context`. Return only the fields you want
to change; returning `undefined` leaves the response as it is.

```ts
import { problemDetailsHandler } from "hono-problem-details";

app.onError(
	problemDetailsHandler({
		localize: (pd, c) => {
			const lang = c.req.header("Accept-Language");
			if (lang?.startsWith("ja")) {
				return { title: translate("ja", pd.title) };
			}
			return undefined;
		},
	}),
);
```

- **Extensions:** the patch is merged shallowly, so returning `extensions` replaces all extension
  members (`code`, `traceId`, validation `errors`). Spread the original to keep them:
  `return { extensions: { ...pd.extensions, hint: translate(lang, "hint") } }`.
- **Caching:** if responses vary by `Accept-Language`, set `Vary: Accept-Language` in your own
  middleware so caches don't serve the wrong language. The handler does not set `Vary`, because
  that header also applies to successful responses.
- **Failures:** if `localize` throws, the handler sends the problem without localization. Hono
  hands an error thrown inside `app.onError` back to `onError`, and if it keeps throwing the
  request rejects, so the error is swallowed on purpose
  ([ADR-0003](adr/0003-swallow-exceptions-from-localize-callback.md)). Catch errors inside your
  callback if you need to see them.

`localize` can also add extension members from the request context, such as the ID from Hono's
`requestId()` middleware:

```ts
import { requestId } from "hono/request-id";
import { problemDetailsHandler } from "hono-problem-details";

app.use(requestId());
app.onError(
	problemDetailsHandler({
		localize: (pd, c) => {
			const id = c.get("requestId");
			return id ? { extensions: { ...pd.extensions, requestId: id } } : undefined;
		},
	}),
);
```

Register `requestId()` before your routes: errors thrown before it runs have no ID. The `id ?`
check keeps any `requestId` extension they already have.

A second `app.onError` call replaces the first, so when you combine recipes from this guide, pass
all options to one `problemDetailsHandler` call.

## OpenTelemetry

```ts
import * as otelApi from "@opentelemetry/api";
import { problemDetailsHandler } from "hono-problem-details";

app.onError(problemDetailsHandler({ otelApi }));
```

When a trace is active, the handler adds a `traceId` member to every response it builds: thrown
problems, `HTTPException`s and unhandled errors. Validation hook responses skip the handler, so
they carry `traceId` only with `delegateToHandler: true`.

## Handler options in full

```ts
import { problemDetailsHandler } from "hono-problem-details";

class MyCustomError extends Error {
	statusCode = 418;
}

app.onError(
	problemDetailsHandler({
		// Prefix for generated type URIs
		typePrefix: "https://api.example.com/problems",

		// type used when a problem does not set one (default: "about:blank")
		defaultType: "about:blank",

		// Add the stack trace as "stack" on 500 responses (development only)
		includeStack: process.env.NODE_ENV === "development",

		// Fill instance from c.req.path when the problem does not set one
		autoInstance: true,

		// Translate title and detail; return only the fields to change
		localize: (pd, c) => {
			const lang = c.req.header("Accept-Language") ?? "en";
			return { title: `[${lang}] ${pd.title}` };
		},

		// Called for errors that become the generic 500. Errors it throws are swallowed;
		// the return value is not awaited.
		onUnhandledError: (err, c) => console.error(c.req.path, err),

		// Turn your own errors into problems. If it throws, the error is handled as if it
		// returned undefined.
		mapError: (error) => {
			if (error instanceof MyCustomError) {
				return { status: error.statusCode, title: error.name, detail: error.message };
			}
			return undefined;
		},
	}),
);
```

## Throwing after `await next()`

When middleware throws after `await next()`, the route's response already exists, and Hono copies
its headers onto whatever `onError` returns, except `Content-Type`. Behind `compress()`, this can
send `Content-Encoding: gzip` on an uncompressed problem body, which clients cannot decode. This
affects any `onError` handler, not only this one. Throw before the response is produced, or
register `compress()` outside the middleware that throws.
