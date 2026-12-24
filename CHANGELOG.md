# hono-problem-details

## 0.14.2

### Patch Changes

- [#279](https://github.com/paveg/hono-problem-details/pull/279) [`f3f16af`](https://github.com/paveg/hono-problem-details/commit/f3f16af08e03f5941b3da7393f744d5bebe5d3ef) Thanks [@paveg](https://github.com/paveg)! - No breaking changes. `standardSchemaProblemHook` no longer sends the submitted value back when the schema is a Valibot one: `Invalid type: Expected number but received "hunter2"` is now `Invalid type: Expected number`, as `valibotProblemHook` has done since 0.14.0.

## 0.14.1

### Patch Changes

- [#273](https://github.com/paveg/hono-problem-details/pull/273) [`d2a6e8d`](https://github.com/paveg/hono-problem-details/commit/d2a6e8df390b6db17b3cd2ef6e5a21230378e6b0) Thanks [@paveg](https://github.com/paveg)! - `problemDetailsHandler` keeps headers that middleware set with `c.header()` before the error, such as `X-Request-Id` from `requestId()`.

## 0.14.0

### Minor Changes

- [#265](https://github.com/paveg/hono-problem-details/pull/265) [`a38613b`](https://github.com/paveg/hono-problem-details/commit/a38613b3c9499c224ab569f50741fa6d3ad5f575) Thanks [@paveg](https://github.com/paveg)! - Harden problem responses:
  
  - `autoInstance` fills `instance` from the percent-encoded request path and collapses leading slashes, so `//host/x` no longer resolves to another origin.
  - The OpenTelemetry `traceId` is added to a copy of `extensions`, so a reused error no longer carries the first request's trace ID.
  - Statuses 204, 205 and 304, which cannot carry a body, are clamped to 500 instead of making the handler throw.
  - A throwing getter in `extensions` produces the fallback 500 instead of escaping the handler.
  - `valibotProblemHook` drops the submitted value that valibot's default messages end with (`... but received "..."`).
  - The README and guide `includeStack` examples use `NODE_ENV === "development"`, so a missing `NODE_ENV` does not expose stack traces.

## 0.13.1

### Patch Changes

- [#257](https://github.com/paveg/hono-problem-details/pull/257) [`f4396ea`](https://github.com/paveg/hono-problem-details/commit/f4396ea160054bd037c35f07e98ff640a8446333) Thanks [@paveg](https://github.com/paveg)! - No breaking changes. Hono 5.0.0 is supported: the existing peer range `hono >=4.13.7` already admits it, and CI now tests against `hono@^5` instead of the 5.0.0 release candidate.

## 0.13.0

### Minor Changes

- [#247](https://github.com/paveg/hono-problem-details/pull/247) [`8df3bc9`](https://github.com/paveg/hono-problem-details/commit/8df3bc904630c99ff34f9560f00f80e21ca6ec88) Thanks [@paveg](https://github.com/paveg)! - Fix the type of `zodProblemHook()` so it can be passed to `zValidator` with zod 4 under a strict type check ([#245](https://github.com/paveg/hono-problem-details/issues/245)). With zod 4, `@hono/zod-validator` passes the core `$ZodError`, which was not assignable to the hook's `ZodError` parameter (`TS2769`). The hook now types the error by the fields it reads (`issues` with `path`, `message`, and an optional `code`), so zod 3.25 and zod 4 both type-check, including the `zod/v4` entry on early 3.25.x releases. Runtime behavior is unchanged.
  
  Type-level note: code that extracts the hook's parameter type (for example, `Parameters<ReturnType<typeof zodProblemHook>>[0]`) and treats its `error` as zod's `ZodError` no longer compiles. Annotate such code with zod's own types instead. Passing the hook to `zValidator`, calling it directly, and assigning it to a variable typed with the old signature still compile.

## 0.12.4

### Patch Changes

- [#243](https://github.com/paveg/hono-problem-details/pull/243) [`d8724c5`](https://github.com/paveg/hono-problem-details/commit/d8724c537cf6c29ba6e0c90c651babf49814cd12) Thanks [@paveg](https://github.com/paveg)! - Widen the optional peer ranges for `@hono/zod-validator` (`^0.7.5 || ^0.8.0 || ^0.9.0`) and `@hono/standard-validator` (`^0.2.0 || ^0.3.0 || ^0.4.0`). With the old ranges, a plain `npm install` failed with `ERESOLVE` next to the current `@hono/zod-openapi` (which depends on `@hono/zod-validator@^0.9.1`) or the current `@hono/standard-validator@0.4.1`, so npm users needed `--legacy-peer-deps`. The test suite already runs against `@hono/zod-validator@0.9` and `@hono/standard-validator@0.4.1`.

## 0.12.3

### Patch Changes

- [#236](https://github.com/paveg/hono-problem-details/pull/236) [`64f3132`](https://github.com/paveg/hono-problem-details/commit/64f3132b0e09dbb181532acbc07f0561b56df5fd) Thanks [@paveg](https://github.com/paveg)! - Fix the CommonJS build so a validator hook with `delegateToHandler: true` answers `422` instead of `500`. The CJS entry points for `.`, `/zod`, `/valibot`, and `/standard-schema` each carried their own copy of `ProblemDetailsError`, so `problemDetailsHandler` did not recognize errors thrown by the hooks. The CJS entry points now share one copy, as the ESM build already did.

## 0.12.2

### Patch Changes

- [#230](https://github.com/paveg/hono-problem-details/pull/230) [`5078393`](https://github.com/paveg/hono-problem-details/commit/5078393689a2e2f7eb356c9c3538e0844d49922f) Thanks [@paveg](https://github.com/paveg)! - `problemDetailsHandler` now filters `HTTPException.res` headers with an explicit list instead of the `content-` prefix. `Content-Security-Policy` and `Content-Security-Policy-Report-Only` are no longer dropped, and other `Content-*` headers outside the list are now kept. `Repr-Digest` is now removed along with the other representation headers.

## 0.12.1

### Patch Changes

- [#227](https://github.com/paveg/hono-problem-details/pull/227) [`88acaeb`](https://github.com/paveg/hono-problem-details/commit/88acaeb8ddf25b66470614415216c903cfa4bff6) Thanks [@paveg](https://github.com/paveg)! - `problemDetailsHandler` now works under Hono 5, which calls `onError` as `(c, next)` with the error on `c.error`. Previously every failing request answered `500 text/plain`, and `onUnhandledError` received the context instead of the error. Responses from `app.onError(problemDetailsHandler())` under Hono 4 are unchanged.

## 0.12.0

### Minor Changes

- [#210](https://github.com/paveg/hono-problem-details/pull/210) [`cc3064e`](https://github.com/paveg/hono-problem-details/commit/cc3064e372d14f7a79e3f01fee8d5af9e1e29d11) Thanks [@paveg](https://github.com/paveg)! - Add `onUnhandledError` handler option so errors that fall through to the generic 500 response can be logged or reported ([#207](https://github.com/paveg/hono-problem-details/issues/207)).

  `problemDetailsHandler()` replaces Hono's default error handler, which `console.error`s, and previously logged nothing. The callback `(error, c) => void` runs only for the generic 500 path (not for `ProblemDetailsError`, `HTTPException`, or errors matched by `mapError`), before the response is built. A throwing callback is swallowed (ADR-0003), and its return value is not awaited. Default behavior is unchanged when the option is absent.

- [#214](https://github.com/paveg/hono-problem-details/pull/214) [`3b9da26`](https://github.com/paveg/hono-problem-details/commit/3b9da262ba4ce020fb75050297e592cd6aff651e) Thanks [@paveg](https://github.com/paveg)! - Add opt-in `delegateToHandler` to `zodProblemHook`, `valibotProblemHook`, and `standardSchemaProblemHook` ([#209](https://github.com/paveg/hono-problem-details/issues/209)).

  With `delegateToHandler: true` the hook throws a `ProblemDetailsError` (status 422, same `title`/`detail` defaults and sanitized `errors` extension) instead of returning a Response, so `problemDetailsHandler` produces the response and its `typePrefix`, `defaultType`, `localize`, `autoInstance`, and `otelApi` options apply to validation errors. Requires `app.onError(problemDetailsHandler())`. The default output is unchanged.

### Patch Changes

- [#213](https://github.com/paveg/hono-problem-details/pull/213) [`ed16acf`](https://github.com/paveg/hono-problem-details/commit/ed16acf9315c0b8bf964e4a499136ff1f5d76d3f) Thanks [@paveg](https://github.com/paveg)! - A throwing `mapError` no longer escapes the error handler. Previously the error propagated out of `app.onError` and the request rejected instead of returning a Problem Details response. The callback is now wrapped in try/catch like `localize` (ADR-0003, ADR-0005): a throwing `mapError` is ignored and the original error falls through to the standard `HTTPException` or generic-500 handling ([#208](https://github.com/paveg/hono-problem-details/issues/208)).

- [#212](https://github.com/paveg/hono-problem-details/pull/212) [`64ec6c5`](https://github.com/paveg/hono-problem-details/commit/64ec6c57551028e5444616db7b27257f6dce2351) Thanks [@paveg](https://github.com/paveg)! - The handler now copies headers from `HTTPException.res` onto the problem response (including when `mapError` maps the exception), so headers such as `WWW-Authenticate` (set by `basicAuth` and `bearerAuth`) and `Retry-After` are no longer dropped. Headers that describe the original body (`Content-*`, `Transfer-Encoding`, `ETag`, `Last-Modified`, `Digest`, `Accept-Ranges`) are not copied, so the response stays `application/problem+json`, and multiple `Set-Cookie` values are preserved. An `HTTPException` without a message no longer produces an empty `detail`; the member is omitted instead.

## 0.11.0

### Minor Changes

- [#189](https://github.com/paveg/hono-problem-details/pull/189) [`471e84d`](https://github.com/paveg/hono-problem-details/commit/471e84d82a1ecfef1cc7fa564bf04d2defa12b2b) Thanks [@paveg](https://github.com/paveg)! - Add `hono-problem-details/openapi-json-schema`: schema-library-agnostic OpenAPI helpers for non-Zod stacks ([#185](https://github.com/paveg/hono-problem-details/issues/185)).

  `problemDetailsJsonSchema()` emits the RFC 9457 Problem Details schema as plain JSON Schema (draft 2020-12, the OpenAPI 3.1 base dialect) with zero dependencies, and `problemDetailsResponseJsonSchema()` wraps it as a ready-to-use OpenAPI response object for `hono-openapi`'s `describeRoute()` and similar documentation layers. Extension members merge at the top level with standard fields winning on collision, mirroring the existing Zod helpers and the runtime (ADR-0002).

## 0.10.1

### Patch Changes

- [#178](https://github.com/paveg/hono-problem-details/pull/178) [`cb6f938`](https://github.com/paveg/hono-problem-details/commit/cb6f938ff6c25d8299d581c6cd69942e53ca2d55) Thanks [@paveg](https://github.com/paveg)! - Verify published type definitions against TypeScript 7.0 (native compiler). The type-compat CI matrix now covers TS 5.0, 5.4, 5.7, 5.9, 6.0, and 7.0, widening the documented consumer support guarantee. No runtime changes.

## 0.10.0

### Minor Changes

- [#173](https://github.com/paveg/hono-problem-details/pull/173) [`6e27624`](https://github.com/paveg/hono-problem-details/commit/6e27624b9ba758c483daeb42b151e27368209cf5) Thanks [@paveg](https://github.com/paveg)! - Add opt-in `autoCode` option to `createProblemTypeRegistry` that derives a `code` extension from each registry key (SCREAMING_SNAKE -> kebab-case). An explicit `code` on the registry definition, or `extensions.code` passed to `.create()`, overrides the derived value. `get(key)` returns the same resolved `code` that `create(key)` emits.

## 0.9.0

### Minor Changes

- [#170](https://github.com/paveg/hono-problem-details/pull/170) [`6df8dba`](https://github.com/paveg/hono-problem-details/commit/6df8dba9629605d1e0f89735319ee3d1046fb293) Thanks [@paveg](https://github.com/paveg)! - `typePrefix` and `defaultType` now apply to errors thrown via `problemDetails()` / registry `create()` and to `mapError` results when no explicit `type` was set. Previously these handler options only affected `HTTPException` and unhandled errors, silently leaving `about:blank` on the library's primary API. An explicitly set `type` (including an explicit `"about:blank"`) is never overridden.

### Patch Changes

- [#169](https://github.com/paveg/hono-problem-details/pull/169) [`0d5d8e4`](https://github.com/paveg/hono-problem-details/commit/0d5d8e4dcd1fe098820bac954746cf5d87723803) Thanks [@paveg](https://github.com/paveg)! - The JSON body's `status` field is now clamped to the same 200-599 range as the HTTP response status. Previously `problemDetails({ status: 9999 })` produced an HTTP 500 response whose body still said `"status": 9999`, contradicting RFC 9457's expectation that the body `status` mirrors the response status.

## 0.8.2

### Patch Changes

- [#162](https://github.com/paveg/hono-problem-details/pull/162) [`976bcf5`](https://github.com/paveg/hono-problem-details/commit/976bcf5dfb07d3cba4cbb1fd9a94759ee69381a9) Thanks [@paveg](https://github.com/paveg)! - Drop source maps from the published package. The build previously set `sourcemap: true` while excluding `.map` files via `files`, which left dangling `//# sourceMappingURL` comments pointing at maps that were never shipped. `sourcemap` is now `false`, so no source-map comments or files are emitted. Aligns with the minimal-footprint peers (hono, zod, valibot). No runtime behavior change.

## 0.8.1

### Patch Changes

- [#144](https://github.com/paveg/hono-problem-details/pull/144) [`e665882`](https://github.com/paveg/hono-problem-details/commit/e665882eb3b9d07e36be414d386b5cdfa39eb5cc) Thanks [@skornel02](https://github.com/skornel02)! - Add OpenTelemetry type compatibility test

## 0.8.0

### Minor Changes

- [#139](https://github.com/paveg/hono-problem-details/pull/139) [`a2c8a24`](https://github.com/paveg/hono-problem-details/commit/a2c8a249c72a5b9e112c82165b206860984751dc) Thanks [@skornel02](https://github.com/skornel02)! - OpenTelemetry integration — Automatic traceId injection into problem details response when OTel api is configured.

## 0.7.0

### Minor Changes

- [#135](https://github.com/paveg/hono-problem-details/pull/135) [`a48bfdb`](https://github.com/paveg/hono-problem-details/commit/a48bfdbdd861f7af6864de6c501682468e9ba7dc) Thanks [@paveg](https://github.com/paveg)! - **Breaking** (pre-1.0 minor): `./openapi` integration — `ProblemDetailsSchema` const export is removed and replaced with `getProblemDetailsSchema()`, a memoized factory.

  This fixes [#133](https://github.com/paveg/hono-problem-details/issues/133): `TypeError: e.string(...).openapi is not a function` thrown at module load time under bundlers that resolve duplicate `zod` instances (Cloudflare Workers via `wrangler deploy`/esbuild, pnpm strict hoisting, npm peer-mismatch). The previous implementation built the schema at module top level, executing `.openapi(...)` before the consumer's bundle had finished resolving and patching `zod`. The factory defers construction past module load, so `.openapi(...)` only runs after the patch is reachable. See [ADR-0004](./docs/adr/0004-defer-openapi-schema-construction-via-factory.md) for the design rationale, including why Proxy- and Hybrid-based repairs were rejected.

  Migration:

  ```ts
  // before (v0.6.x)
  import { ProblemDetailsSchema } from "hono-problem-details/openapi";

  // after (v0.7.0)
  import { getProblemDetailsSchema } from "hono-problem-details/openapi";
  const ProblemDetailsSchema = getProblemDetailsSchema();
  ```

  `createProblemDetailsSchema` and `problemDetailsResponse` keep their public signatures — no migration needed for those.

## 0.6.1

### Patch Changes

- [#126](https://github.com/paveg/hono-problem-details/pull/126) [`86e4a74`](https://github.com/paveg/hono-problem-details/commit/86e4a74e0248e69eb6245ce1084b09ce6ffa56ad) Thanks [@paveg](https://github.com/paveg)! - Verify TypeScript 6.0 consumer compatibility in CI

  The CI `type-compat` matrix now also runs against TypeScript 6.0.3, in addition to 5.0.4 / 5.4.5 / 5.7.3 / 5.9.3. Dev TypeScript was also bumped to 6.0.3, paired with `"ignoreDeprecations": "6.0"` in `tsconfig.json` to silence the `TS5101` triggered by `tsup`'s injected `baseUrl` in DTS bundling (see [tsup#1388](https://github.com/egoist/tsup/issues/1388)). The published `.d.ts` shape is unchanged; this PR only widens the verified consumer matrix.

  The compat consumer (`tests/type-compat/core-consumer.ts`) was extended to import every published subpath (`./zod`, `./valibot`, `./openapi`, `./standard-schema`) so future TS bumps are guarded across the whole public surface, not just the core entry point.

## 0.6.0

### Minor Changes

- [#122](https://github.com/paveg/hono-problem-details/pull/122) [`d3a3f38`](https://github.com/paveg/hono-problem-details/commit/d3a3f383ba640075bc4b0ca0d6809a68714e63df) Thanks [@paveg](https://github.com/paveg)! - Drop Node.js 20 support; minimum is now Node 22.

  Node 20 reached end-of-life in April 2026 (https://nodejs.org/en/about/previous-releases). The `engines.node` floor has been raised to `>=22`, and the CI matrix now tests against Node 22 and 24 only.

  If you are still on Node 20, pin `hono-problem-details` to `<0.6.0` until you can upgrade. The runtime API is unchanged.

## 0.5.0

### Minor Changes

- [#113](https://github.com/paveg/hono-problem-details/pull/113) [`9b69052`](https://github.com/paveg/hono-problem-details/commit/9b69052038a42acfce167faac85e92bfca9e9c51) Thanks [@paveg](https://github.com/paveg)! - Support Zod v4 and bump `@hono/zod-openapi` to v1

  - `zod` peer dependency range widened from `^3.25.0` to `^3.25.0 || ^4.0.0`. The `./zod` integration works unchanged because it only touches `ZodError.issues` and `issue.path/message/code`, which are compatible across v3 and v4.
  - `@hono/zod-openapi` peer dependency bumped from `^0.19.0` to `^1.0.0`. Consumers using `./openapi` must upgrade to `@hono/zod-openapi@^1` (which requires `zod@^4`).
  - `./openapi` internal rewrite: `.merge()` → `.extend()` and `z.AnyZodObject` → `z.ZodObject` to match Zod v4 API. `createProblemDetailsSchema` now returns `z.ZodObject` (previously `z.AnyZodObject`). `problemDetailsResponse` now accepts `z.ZodType` (previously `z.ZodTypeAny`).

  CI is now exercised against Zod v4 and `@hono/zod-openapi` v1 at dev-dependency level, so v4 compatibility is verified end-to-end rather than only declared.

## 0.4.0

### Minor Changes

- [`d3d62a3`](https://github.com/paveg/hono-problem-details/commit/d3d62a39a816782b9ef38d83d7f98ecedbce196c) Thanks [@paveg](https://github.com/paveg)! - Move `includeStack` output to `extensions.stack`; always set a user-safe `detail` on 500 responses.

  **Behaviour change** on unhandled `Error` → 500 responses from `problemDetailsHandler`:

  - `detail` is now **always** `"An unexpected error occurred"` (a generic, UI-safe string).
    Previously, the raw `error.stack` was written into `detail` when `includeStack: true`.
  - When `includeStack: true`, the stack trace is emitted as a top-level `stack` extension
    member per RFC 9457 §3.1 flattening. Consumers that want it read `body.stack`; clients
    that only render `detail` now receive a safe, constant message.
  - When `includeStack: false` (default), the 500 body contains `detail` and nothing else
    — no stack, no leaked error message.

  **Why**: RFC 9457 calls `detail` a "human-readable explanation specific to this
  occurrence". Many clients (dashboards, error pages, toast UIs, log sinks) render it
  verbatim, so leaking a server stack trace via `detail` turns a dev-only flag into a
  production foot-gun. `extensions` fields are, by convention, inspected only by consumers
  that opt in, so the stack is gated behind explicit client intent.

  **Migration**:

  - Consumers of 500 bodies should read `body.stack` instead of `body.detail` when
    `includeStack` is on.
  - `includeStack` should remain disabled in production. A common safe pattern:

    ```ts
    problemDetailsHandler({
      includeStack: process.env.NODE_ENV !== "production",
    });
    ```

## 0.3.0

### Minor Changes

- [`d7f2dda`](https://github.com/paveg/hono-problem-details/commit/d7f2dda059e1911d5c2fc000d233f7bcbc0b567a) Thanks [@paveg](https://github.com/paveg)! - Add `autoInstance` handler option and widen `localize` return type to accept partial patches.

  - **`problemDetailsHandler({ autoInstance: true })`** populates `instance` from `c.req.path`
    when the thrown problem did not specify one. Opt-in to avoid silently changing response
    shape for existing consumers; explicit `instance` values always win.
  - **`localize` callback** may now return `Partial<ProblemDetails> | undefined` instead of
    the full object. This aligns the TypeScript type with the existing runtime behaviour
    (`{ ...pd, ...localize(pd, c) }`). Returning the full object still works; existing
    callbacks compile unchanged.
  - README: documents the `title`-from-status auto-fill (unchanged runtime behaviour) and the
    new `autoInstance` shortcut so callers stop hand-writing `title`/`instance` for stock
    HTTP semantics.

## 0.2.1

### Patch Changes

- [#100](https://github.com/paveg/hono-problem-details/pull/100) [`4ff3d92`](https://github.com/paveg/hono-problem-details/commit/4ff3d92a6d5d2214da7d30d1613300bb1f0548ed) Thanks [@paveg](https://github.com/paveg)! - Raise `hono` peer-dependency floor from `>=4.0.0` to `>=4.12.14`.

  `hono@<4.12.14` is affected by an HTML-injection advisory in `hono/jsx` SSR (Dependabot alert [#23](https://github.com/paveg/hono-problem-details/issues/23), [GHSA](https://github.com/honojs/hono/security/advisories)). This library does not use `hono/jsx` and is not itself vulnerable, but the floor bump nudges consumers onto a patched `hono` so downstream apps that do use JSX SSR are not left on an unsafe version via transitive install resolution.

  Consumers pinned to `hono@<4.12.14` will see a peer-dep warning (pnpm/yarn) or resolution error (npm `--strict-peer-deps`). Upgrade `hono` to `^4.12.14` or later.

## 0.2.0

### Minor Changes

- [#87](https://github.com/paveg/hono-problem-details/pull/87) [`f250fb8`](https://github.com/paveg/hono-problem-details/commit/f250fb869be12c026507043626d0a4e8aeab12ec) Thanks [@paveg](https://github.com/paveg)! - Properly declare optional peer dependencies for all schema validator integrations.

  The previous `package.json` listed schema validators in `peerDependenciesMeta`
  only, with no corresponding entries in `peerDependencies`. Per npm/pnpm/yarn
  semantics, `peerDependenciesMeta` provides metadata for entries in
  `peerDependencies` — without that anchor, the meta entries were dangling no-ops
  and users got no peer warnings for missing or incompatible installs of the
  schema validators they actually use.

  This release adds proper peer constraints (kept optional via the existing
  `peerDependenciesMeta`) for all seven schema validator integrations:

  - `zod` `^3.25.0` (matches `@hono/zod-validator@0.7.0+` peer requirement)
  - `valibot` `^1.0.0`
  - `@hono/zod-validator` `^0.7.5` (the version where hook return values are
    correctly propagated to `zValidator`'s response)
  - `@hono/valibot-validator` `^0.6.0` (the version where the `Response` type
    returned by hooks is properly respected)
  - `@hono/zod-openapi` `^0.19.0`
  - `@hono/standard-validator` `^0.2.0`
  - `@standard-schema/spec` `^1.0.0`

  Each peer remains optional, so consumers only see warnings for the integrations
  they actually install. Users on incompatible versions (e.g. `zod@3.20`,
  `@hono/zod-validator@0.5.x`) will now see peer dependency warnings from their
  package manager — update the relevant package to satisfy the constraint above.

## 0.1.8

### Patch Changes

- [#77](https://github.com/paveg/hono-problem-details/pull/77) [`7d985ca`](https://github.com/paveg/hono-problem-details/commit/7d985ca9f354eef5266cd98504ada4e11c636fda) Thanks [@paveg](https://github.com/paveg)! - Guard `problemDetailsHandler`'s `localize` callback against throws. A localize
  function that threw would previously bubble out of the error handler and
  re-enter Hono's `onError`, risking recursion. The handler now catches throws
  and falls back to the un-localized problem details.

- [#78](https://github.com/paveg/hono-problem-details/pull/78) [`8ec3f44`](https://github.com/paveg/hono-problem-details/commit/8ec3f44b0602d01d089b253a63cfe08d757543cc) Thanks [@paveg](https://github.com/paveg)! - `clampHttpStatus` now requires an integer via `Number.isInteger`. Previously
  strings, floats, and BigInts could slip through the 200–599 range check via
  JavaScript type coercion, producing undefined behavior in stricter fetch
  runtimes. Non-integer or out-of-range values now fall back to 500.

- [#79](https://github.com/paveg/hono-problem-details/pull/79) [`81300f5`](https://github.com/paveg/hono-problem-details/commit/81300f5007987d9d335f10218ef39f6b28a9fa4f) Thanks [@paveg](https://github.com/paveg)! - Validator hooks (`zod`, `valibot`, `standard-schema`) now strip C0 control
  characters (`\x00`–`\x1f`) and DEL (`\x7f`) from `field` and `message` in the
  `errors[]` array before serialization. This prevents log-line spoofing via
  BEL / backspace / similar controls embedded in user-supplied field names.
  Bidi/format controls (`U+202E` etc.) are intentionally left intact to avoid
  breaking legitimate i18n content.

## 0.1.7

### Patch Changes

- [#73](https://github.com/paveg/hono-problem-details/pull/73) [`5635dc1`](https://github.com/paveg/hono-problem-details/commit/5635dc1834083c12e80b8c4a8d7b60291a32d73a) Thanks [@paveg](https://github.com/paveg)! - Make `valibotProblemHook()` generic to match `@hono/valibot-validator` Hook type, removing the need for `as never` cast

## 0.1.6

### Patch Changes

- [`2daa7c6`](https://github.com/paveg/hono-problem-details/commit/2daa7c641ddd233a06c8b276d8e6699a3199a8a1) Thanks [@paveg](https://github.com/paveg)! - Add `typesVersions` field to support subpath imports with `moduleResolution: "node"`

## 0.1.5

### Patch Changes

- [`10bd8cc`](https://github.com/paveg/hono-problem-details/commit/10bd8cc0ad16007ccd0cc2ef2182ebce214b44dd) Thanks [@paveg](https://github.com/paveg)! - refactor: extract shared utilities and simplify integrations

  - Extract `normalizeProblemDetails` and `buildProblemResponse` to `utils.ts` eliminating duplication
  - Create shared `validation.ts` with `buildValidationResponse` for integration hooks
  - Simplify registry `create` with spread operator
  - Add 46 new boundary value and edge case tests (131 → 177)

## 0.1.4

### Patch Changes

- [#61](https://github.com/paveg/hono-problem-details/pull/61) [`41d1e21`](https://github.com/paveg/hono-problem-details/commit/41d1e21007e8c89681087383b2214170c9106bf7) Thanks [@paveg](https://github.com/paveg)! - ### Bug Fixes

  - Fix `getResponse()` throwing `RangeError` for out-of-range HTTP status codes — now clamps to 500
  - Fix handler allowing 1xx status codes (100-199) through to `Response` constructor — tightened range to 200-599
  - Wrap `JSON.stringify` with safe fallback for non-serializable extensions (circular references, BigInt)
  - Fix status 418 slug containing apostrophe (`i'm-a-teapot` → `im-a-teapot`)

  ### Internal

  - Extract `sanitizeExtensions`, `PROBLEM_JSON_CONTENT_TYPE`, `clampHttpStatus`, and `safeStringify` to `src/utils.ts`, resolving circular dependency between `error.ts` and `handler.ts`

## 0.1.3

### Patch Changes

- [#51](https://github.com/paveg/hono-problem-details/pull/51) [`327f984`](https://github.com/paveg/hono-problem-details/commit/327f984e7f7a7c1634df2234e32326d481f6b046) Thanks [@paveg](https://github.com/paveg)! - Fix Content-Type consistency in validation hooks, expand STATUS_PHRASES to all RFC 9110 codes, export PROBLEM_JSON_CONTENT_TYPE

## 0.1.2

### Patch Changes

- [`6210996`](https://github.com/paveg/hono-problem-details/commit/6210996225347c81384d10485ee0d2df85c21e7f) Thanks [@paveg](https://github.com/paveg)! - Security hardening: strip dangerous keys from extensions, add charset=utf-8 to Content-Type, validate HTTP status code range

## 0.1.1

### Patch Changes

- [`a905bdf`](https://github.com/paveg/hono-problem-details/commit/a905bdfba70d8ba0cd679d424c3355c91c1af5a6) Thanks [@paveg](https://github.com/paveg)! - Fix extension members overwriting standard RFC 9457 fields

  - Standard fields (type, status, title, detail, instance) now always take precedence over extension keys with the same name
  - Add 12 boundary tests for edge cases

## 0.1.0

### Minor Changes

- [#21](https://github.com/paveg/hono-problem-details/pull/21) [`6ff87ee`](https://github.com/paveg/hono-problem-details/commit/6ff87eeb97e9eac092c727b20984807adc56726d) Thanks [@paveg](https://github.com/paveg)! - Initial release of hono-problem-details

  - RFC 9457 Problem Details middleware for Hono
  - `problemDetailsHandler()` for `app.onError` with `localize` callback for i18n
  - `problemDetails()` factory and `ProblemDetailsError` class
  - `createProblemTypeRegistry()` for type-safe error creation
  - Zod validator integration (`hono-problem-details/zod`)
  - Valibot validator integration (`hono-problem-details/valibot`)
  - OpenAPI integration (`hono-problem-details/openapi`)
  - Standard Schema integration (`hono-problem-details/standard-schema`)
  - 100% test coverage (105 tests)
