# Principles

How to choose when a change to hono-problem-details could go two ways. Read it before you add an
option, an export or a dependency, or answer a feature request. The code and the [ADRs](adr/) decide
the details, and win where they disagree with this page.

## Who it is for

**An app developer who wants every error to look the same.** They add one `app.onError` line on
Workers, Deno, Bun or Node.js and upgrade without reading much. What they did not read must not hurt
them.

The next reader is the client that has to act on the error.

## What we choose first

When two of these pull apart, the earlier one wins.

1. **Every `Error` gets a response, and an unhandled one leaks nothing.** It says only "An
   unexpected error occurred". A stack trace appears only when the app turns it on.
2. **RFC 9457, not our taste.** Standard fields win over extension members (ADR 0002), and
   `about:blank` is fine when the status says enough. Name the section when you cite it.
3. **An upgrade is boring.** New behavior is opt-in and the default response stays the same. When
   that is not possible, it is a breaking change, and its changeset says what to change.
4. **Small.** Every option and export is something to keep working for years.
5. **Runs anywhere Hono runs.** `hono` is the only required peer. Validators and OpenAPI are
   optional peers behind their own subpaths.

## Before you add an option or an export

Stop at the first answer that works.

1. **A recipe.** If today's API does it in a few lines, write it in `docs/guide.md`. Request IDs and
   unmatched routes were settled this way (#267, #268).
2. **A callback we already have:** `mapError`, `localize` or `onUnhandledError`. `delegateToHandler`
   sends validation errors through the handler, so `localize` applies to them too.
3. **An option,** when no recipe can do it. Check a new one when the handler is created and throw
   there, not on a request.
4. **A new export,** when several people ask for the same thing. A new validator library first tries
   the Standard Schema hook.

When a recipe answers someone else's request, show it in the issue and invite a docs pull request.

## What we do not build

| Not this                              | Because                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------ |
| Runtime dependencies                  | One `app.onError` line should not bring a tree of packages                     |
| Workarounds for what Hono itself does | Report it to Hono and document it (ADR 0007)                                   |
| Logging                               | The app has a logger. `onUnhandledError` hands it the error                    |
| A third way to build a problem        | `problemDetails()` and the registry cover one-off and shared errors (ADR 0001) |

## Callbacks

**A callback that throws must not cost the client its response.** Ignore the failure and answer as
if the callback were not set (ADR 0003, ADR 0005).

## When something is wrong

- **Look for the same mistake in every integration and both Hono majors,** not only the one it was
  reported in.
- A security problem goes through the private report in `SECURITY.md`. Say nothing in a public
  issue, pull request or commit before the fix is released.

## Words

- The README is for someone who has not decided yet: the problem, a quick start that runs, the
  options. Everything longer goes in the guide.
- Issues, reviews and pull requests are in English, and short.
