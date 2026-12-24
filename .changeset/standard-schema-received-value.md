---
"hono-problem-details": patch
---

No breaking changes. `standardSchemaProblemHook` no longer sends the submitted value back when the schema is a Valibot one: `Invalid type: Expected number but received "hunter2"` is now `Invalid type: Expected number`, as `valibotProblemHook` has done since 0.14.0.
