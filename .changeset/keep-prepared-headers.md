---
"hono-problem-details": patch
---

`problemDetailsHandler` keeps headers that middleware set with `c.header()` before the error, such as `X-Request-Id` from `requestId()`.
