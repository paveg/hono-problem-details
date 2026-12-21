import { Hono, type MiddlewareHandler } from "hono";
import { basicAuth } from "hono/basic-auth";
import { bearerAuth } from "hono/bearer-auth";
import { HTTPException } from "hono/http-exception";
import { describe, expect, it, vi } from "vitest";

import { problemDetails } from "../src/factory.js";
import { problemDetailsHandler } from "../src/handler.js";
import { createProblemTypeRegistry } from "../src/registry.js";
import type { OtelApiLike } from "../src/types.js";
import { PROBLEM_JSON_CONTENT_TYPE } from "../src/utils.js";

function createApp(options?: Parameters<typeof problemDetailsHandler>[0]) {
	const app = new Hono();
	app.onError(problemDetailsHandler(options));
	return app;
}

// The dev dependency is Hono 4, whose ErrorHandler type does not admit Hono 5's (c, next) call.
function asErrorMiddleware(options?: Parameters<typeof problemDetailsHandler>[0]) {
	return problemDetailsHandler(options) as unknown as MiddlewareHandler;
}

describe("problemDetailsHandler", () => {
	it("H1: returns ProblemDetailsError response as-is", async () => {
		const app = createApp();
		app.get("/", () => {
			throw problemDetails({
				status: 409,
				type: "https://example.com/conflict",
				title: "Conflict",
				detail: "Resource already exists",
			});
		});
		const res = await app.request("/");
		expect(res.status).toBe(409);
		const body = await res.json();
		expect(body.type).toBe("https://example.com/conflict");
		expect(body.title).toBe("Conflict");
		expect(body.detail).toBe("Resource already exists");
	});

	it("H2: converts HTTPException to Problem Details", async () => {
		const app = createApp();
		app.get("/", () => {
			throw new HTTPException(403, { message: "Forbidden" });
		});
		const res = await app.request("/");
		expect(res.status).toBe(403);
		const body = await res.json();
		expect(body.type).toBe("about:blank");
		expect(body.status).toBe(403);
		expect(body.title).toBe("Forbidden");
		expect(body.detail).toBe("Forbidden");
	});

	it("H3: converts generic Error to 500 Problem Details with safe detail", async () => {
		const app = createApp();
		app.get("/", () => {
			throw new Error("Something broke");
		});
		const res = await app.request("/");
		expect(res.status).toBe(500);
		const body = await res.json();
		expect(body.type).toBe("about:blank");
		expect(body.status).toBe(500);
		expect(body.title).toBe("Internal Server Error");
		expect(body.detail).toBe("An unexpected error occurred");
		expect(body.detail).not.toContain("Something broke");
	});

	it("H4: uses typePrefix to build type URI", async () => {
		const app = createApp({ typePrefix: "https://api.example.com/problems" });
		app.get("/", () => {
			throw new HTTPException(422);
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.type).toBe("https://api.example.com/problems/unprocessable-content");
	});

	it("H5: uses about:blank when typePrefix is not set", async () => {
		const app = createApp();
		app.get("/", () => {
			throw new HTTPException(404);
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.type).toBe("about:blank");
	});

	it("H6: exposes stack in extensions.stack (not detail) when includeStack is true", async () => {
		const app = createApp({ includeStack: true });
		app.get("/", () => {
			throw new Error("Debug error");
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.stack).toContain("Debug error");
		expect(body.stack).toContain("at");
		expect(body.detail).toBe("An unexpected error occurred");
		expect(body.detail).not.toContain("Debug error");
	});

	it("H7: excludes stack trace by default; detail stays user-safe", async () => {
		const app = createApp();
		app.get("/", () => {
			throw new Error("Secret error");
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.detail).toBe("An unexpected error occurred");
		expect(body.detail).not.toContain("Secret error");
		expect(body.stack).toBeUndefined();
	});

	it("H8: uses mapError custom mapping", async () => {
		class CustomError extends Error {
			statusCode = 418;
		}
		const app = createApp({
			mapError: (error) => {
				if (error instanceof CustomError) {
					return {
						status: error.statusCode,
						title: "I'm a Teapot",
						detail: error.message,
					};
				}
				return undefined;
			},
		});
		app.get("/", () => {
			throw new CustomError("Custom error");
		});
		const res = await app.request("/");
		expect(res.status).toBe(418);
		const body = await res.json();
		expect(body.title).toBe("I'm a Teapot");
		expect(body.detail).toBe("Custom error");
	});

	it("H9: falls back to default when mapError returns undefined", async () => {
		const app = createApp({
			mapError: () => undefined,
		});
		app.get("/", () => {
			throw new Error("Unmapped error");
		});
		const res = await app.request("/");
		expect(res.status).toBe(500);
		const body = await res.json();
		expect(body.title).toBe("Internal Server Error");
	});

	it("uses 'Unknown Error' title when mapError returns unmapped status", async () => {
		const app = createApp({
			mapError: () => ({ status: 599 }),
		});
		app.get("/", () => {
			throw new Error("test");
		});
		const res = await app.request("/");
		expect(res.status).toBe(599);
		const body = await res.json();
		expect(body.title).toBe("Unknown Error");
	});

	it("H10: sets Content-Type with charset=utf-8", async () => {
		const app = createApp();
		app.get("/", () => {
			throw new HTTPException(400);
		});
		const res = await app.request("/");
		expect(res.headers.get("Content-Type")).toBe("application/problem+json; charset=utf-8");
	});

	it("H23: extensions with dangerous keys are stripped", async () => {
		const app = createApp({
			mapError: () => ({
				status: 400,
				extensions: { constructor: "bad", prototype: "bad", safe: "ok" },
			}),
		});
		app.get("/", () => {
			throw new Error("test");
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.safe).toBe("ok");
		expect(Object.hasOwn(body, "constructor")).toBe(false);
		expect(Object.hasOwn(body, "prototype")).toBe(false);
	});

	it("uses defaultType option when set", async () => {
		const app = createApp({ defaultType: "https://example.com/default" });
		app.get("/", () => {
			throw new HTTPException(400);
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.type).toBe("https://example.com/default");
	});

	it("H12: localize callback transforms ProblemDetails before response", async () => {
		const app = createApp({
			localize: (pd, _c) => ({
				...pd,
				title: `[ja] ${pd.title}`,
				detail: pd.detail ? `[ja] ${pd.detail}` : undefined,
			}),
		});
		app.get("/", () => {
			throw new HTTPException(404, { message: "Resource not found" });
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.title).toBe("[ja] Not Found");
		expect(body.detail).toBe("[ja] Resource not found");
	});

	it("H13: localize receives Hono context for Accept-Language access", async () => {
		const app = createApp({
			localize: (pd, c) => {
				const lang = c.req.header("Accept-Language");
				if (lang?.startsWith("ja")) {
					return { ...pd, title: "見つかりません" };
				}
				return pd;
			},
		});
		app.get("/", () => {
			throw new HTTPException(404);
		});
		const res = await app.request("/", {
			headers: { "Accept-Language": "ja-JP" },
		});
		const body = await res.json();
		expect(body.title).toBe("見つかりません");
	});

	it("H14: localize applies to generic Error responses", async () => {
		const app = createApp({
			localize: (pd) => ({ ...pd, title: "Erreur Interne" }),
		});
		app.get("/", () => {
			throw new Error("crash");
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.title).toBe("Erreur Interne");
		expect(body.status).toBe(500);
	});

	it("H15: localize applies to mapError responses", async () => {
		const app = createApp({
			mapError: () => ({ status: 409, title: "Conflict", detail: "Already exists" }),
			localize: (pd) => ({ ...pd, title: "Conflit" }),
		});
		app.get("/", () => {
			throw new Error("test");
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.title).toBe("Conflit");
	});

	it("H11: sets problemDetails on context", async () => {
		let captured: unknown;
		const app = new Hono();
		app.use(async (c, next) => {
			await next();
			captured = c.get("problemDetails");
		});
		app.onError(problemDetailsHandler());
		app.get("/", () => {
			throw new HTTPException(404);
		});
		await app.request("/");
		expect(captured).toBeDefined();
		expect((captured as { status: number }).status).toBe(404);
	});

	it("H16: sets problemDetails on context for ProblemDetailsError", async () => {
		let captured: unknown;
		const app = new Hono();
		app.use(async (c, next) => {
			await next();
			captured = c.get("problemDetails");
		});
		app.onError(problemDetailsHandler());
		app.get("/", () => {
			throw problemDetails({ status: 409, title: "Conflict" });
		});
		await app.request("/");
		expect(captured).toBeDefined();
		expect((captured as { status: number }).status).toBe(409);
	});

	it("H17: localize applies to ProblemDetailsError", async () => {
		const app = createApp({
			localize: (pd) => ({ ...pd, title: "Localized" }),
		});
		app.get("/", () => {
			throw problemDetails({ status: 404, title: "Not Found" });
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.title).toBe("Localized");
	});

	it("H18: falls back to about:blank when typePrefix is set but status is unknown", async () => {
		const app = createApp({ typePrefix: "https://api.example.com/problems" });
		app.get("/", () => {
			// oxlint-disable-next-line typescript/no-explicit-any -- testing with non-standard status code
			throw new HTTPException(599 as any);
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.type).toBe("about:blank");
	});

	it("H19: uses defaultType when typePrefix is set but slug is unknown", async () => {
		const app = createApp({
			typePrefix: "https://api.example.com/problems",
			defaultType: "https://api.example.com/problems/unknown",
		});
		app.get("/", () => {
			// oxlint-disable-next-line typescript/no-explicit-any -- testing with non-standard status code
			throw new HTTPException(599 as any);
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.type).toBe("https://api.example.com/problems/unknown");
	});

	it("H20: defaults type to about:blank when mapError omits type", async () => {
		const app = createApp({
			mapError: () => ({ status: 409, title: "Conflict" }),
		});
		app.get("/", () => {
			throw new Error("test");
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.type).toBe("about:blank");
	});

	it("H21: standard fields not overwritten by extensions in handler path", async () => {
		const app = createApp({
			mapError: () => ({
				status: 422,
				title: "Validation Error",
				extensions: { status: 200, title: "Fake" },
			}),
		});
		app.get("/", () => {
			throw new Error("test");
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.status).toBe(422);
		expect(body.title).toBe("Validation Error");
		expect(res.status).toBe(422);
	});

	it("H22: HTTP response status matches body status (RFC 9457)", async () => {
		const app = createApp();
		app.get("/", () => {
			throw new HTTPException(422);
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(res.status).toBe(body.status);
	});

	it("H24: clamps invalid status code to 500 in HTTP response", async () => {
		const app = createApp({
			mapError: () => ({ status: 9999, title: "Invalid" }),
		});
		app.get("/", () => {
			throw new Error("test");
		});
		const res = await app.request("/");
		expect(res.status).toBe(500);
		const body = await res.json();
		expect(body.status).toBe(500);
	});

	it("H25: clamps negative status code to 500", async () => {
		const app = createApp({
			mapError: () => ({ status: -1, title: "Negative" }),
		});
		app.get("/", () => {
			throw new Error("test");
		});
		const res = await app.request("/");
		expect(res.status).toBe(500);
	});

	it("H26: accepts valid error status codes (400-599)", async () => {
		for (const status of [400, 404, 500, 599]) {
			const app = createApp({
				mapError: () => ({ status, title: "Test" }),
			});
			app.get("/", () => {
				throw new Error("test");
			});
			const res = await app.request("/");
			expect(res.status).toBe(status);
		}
	});

	it("H27: clamps 1xx status codes to 500 in HTTP response", async () => {
		for (const status of [100, 101, 150, 199]) {
			const app = createApp({
				mapError: () => ({ status, title: "Informational" }),
			});
			app.get("/", () => {
				throw new Error("test");
			});
			const res = await app.request("/");
			expect(res.status).toBe(500);
			const body = await res.json();
			expect(body.status).toBe(500);
		}
	});

	it("H28: returns fallback response when extensions contain circular reference", async () => {
		const circular: Record<string, unknown> = {};
		circular.self = circular;
		const app = createApp({
			mapError: () => ({ status: 422, extensions: circular }),
		});
		app.get("/", () => {
			throw new Error("test");
		});
		const res = await app.request("/");
		expect(res.status).toBe(500);
		const body = await res.json();
		expect(body.type).toBe("about:blank");
		expect(body.status).toBe(500);
		expect(body.title).toBe("Internal Server Error");
	});

	it("H29: returns fallback response when extensions contain BigInt", async () => {
		const app = createApp({
			mapError: () => ({ status: 422, extensions: { big: BigInt(99) } }),
		});
		app.get("/", () => {
			throw new Error("test");
		});
		const res = await app.request("/");
		expect(res.status).toBe(500);
		const body = await res.json();
		expect(body.type).toBe("about:blank");
		expect(body.status).toBe(500);
	});

	it("H30: mapError handles HTTPException — mapError takes precedence", async () => {
		const app = createApp({
			mapError: (error) => {
				if (error instanceof HTTPException) {
					return { status: 409, title: "Mapped HTTPException" };
				}
				return undefined;
			},
		});
		app.get("/", () => {
			throw new HTTPException(403, { message: "Forbidden" });
		});
		const res = await app.request("/");
		expect(res.status).toBe(409);
		const body = await res.json();
		expect(body.title).toBe("Mapped HTTPException");
	});

	it("H31: typePrefix does not override ProblemDetailsError's pre-set type", async () => {
		const app = createApp({ typePrefix: "https://api.example.com/problems" });
		app.get("/", () => {
			throw problemDetails({
				status: 409,
				type: "https://custom.example.com/conflict",
			});
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.type).toBe("https://custom.example.com/conflict");
	});

	it("H32: localize returning partial fields preserves other fields", async () => {
		const app = createApp({
			localize: () => ({ title: "Localized Title" }),
		});
		app.get("/", () => {
			throw new HTTPException(404, { message: "Not found" });
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.title).toBe("Localized Title");
		expect(body.status).toBe(404);
		expect(body.type).toBe("about:blank");
		expect(body.detail).toBe("Not found");
	});

	it("H33: 2xx status codes are accepted without clamping", async () => {
		for (const status of [200, 201, 299]) {
			const app = createApp({
				mapError: () => ({ status, title: "OK Error" }),
			});
			app.get("/", () => {
				throw new Error("test");
			});
			const res = await app.request("/");
			expect(res.status).toBe(status);
			const body = await res.json();
			expect(body.status).toBe(status);
		}
	});

	it("H34: 3xx status codes are accepted without clamping", async () => {
		for (const status of [300, 301, 399]) {
			const app = createApp({
				mapError: () => ({ status, title: "Redirect Error" }),
			});
			app.get("/", () => {
				throw new Error("test");
			});
			const res = await app.request("/");
			expect(res.status).toBe(status);
		}
	});

	it("H35: localize throwing Error falls back to un-localized response", async () => {
		const app = createApp({
			localize: () => {
				throw new Error("boom");
			},
		});
		app.get("/", () => {
			throw problemDetails({
				status: 400,
				title: "Bad Request",
				detail: "original detail",
			});
		});
		const res = await app.request("/");
		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.title).toBe("Bad Request");
		expect(body.detail).toBe("original detail");
		expect(JSON.stringify(body)).not.toContain("boom");
	});

	it("H36: localize throwing non-Error value falls back to un-localized response", async () => {
		const app = createApp({
			localize: () => {
				throw "string thrown";
			},
		});
		app.get("/", () => {
			throw problemDetails({
				status: 400,
				title: "Bad Request",
				detail: "original detail",
			});
		});
		const res = await app.request("/");
		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.title).toBe("Bad Request");
		expect(body.detail).toBe("original detail");
	});

	it("H37: localize returning normally still applies (regression guard)", async () => {
		const app = createApp({
			localize: (pd) => ({ ...pd, title: "Localized" }),
		});
		app.get("/", () => {
			throw problemDetails({
				status: 400,
				title: "Bad Request",
				detail: "original detail",
			});
		});
		const res = await app.request("/");
		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.title).toBe("Localized");
	});

	it("H38: autoInstance populates instance from request path for ProblemDetailsError", async () => {
		const app = createApp({ autoInstance: true });
		app.get("/orders/:id", (_c) => {
			throw problemDetails({ status: 404, title: "Not Found" });
		});
		const res = await app.request("/orders/123");
		const body = await res.json();
		expect(body.instance).toBe("/orders/123");
	});

	it("H39: autoInstance populates instance for HTTPException", async () => {
		const app = createApp({ autoInstance: true });
		app.get("/users/:id", () => {
			throw new HTTPException(403, { message: "Forbidden" });
		});
		const res = await app.request("/users/42");
		const body = await res.json();
		expect(body.instance).toBe("/users/42");
	});

	it("H40: autoInstance populates instance for unhandled Error", async () => {
		const app = createApp({ autoInstance: true });
		app.get("/crash", () => {
			throw new Error("boom");
		});
		const res = await app.request("/crash");
		const body = await res.json();
		expect(body.instance).toBe("/crash");
	});

	it("H41: autoInstance does not overwrite explicit instance", async () => {
		const app = createApp({ autoInstance: true });
		app.get("/orders/:id", () => {
			throw problemDetails({
				status: 404,
				title: "Not Found",
				instance: "urn:order:123",
			});
		});
		const res = await app.request("/orders/123");
		const body = await res.json();
		expect(body.instance).toBe("urn:order:123");
	});

	it("H73: autoInstance keeps the path percent-encoded and same-origin", async () => {
		const app = createApp({ autoInstance: true });
		app.use("*", () => {
			throw new HTTPException(401);
		});
		const res = await app.request("https://api.example.com//evil.example/%22%3E%3Cimg%3E");
		const body = await res.json();
		expect(body.instance).toBe("/evil.example/%22%3E%3Cimg%3E");
		expect(new URL(body.instance, "https://api.example.com").host).toBe("api.example.com");
	});

	it("H42: autoInstance default is off (no instance populated)", async () => {
		const app = createApp();
		app.get("/orders/:id", () => {
			throw problemDetails({ status: 404, title: "Not Found" });
		});
		const res = await app.request("/orders/123");
		const body = await res.json();
		expect(body.instance).toBeUndefined();
	});

	it("H43: autoInstance populated value is visible to localize callback", async () => {
		const app = createApp({
			autoInstance: true,
			localize: (pd) => ({ detail: `at ${pd.instance}` }),
		});
		app.get("/orders/:id", () => {
			throw problemDetails({ status: 404, title: "Not Found" });
		});
		const res = await app.request("/orders/7");
		const body = await res.json();
		expect(body.detail).toBe("at /orders/7");
		expect(body.instance).toBe("/orders/7");
	});

	it("H44: automatically populates traceId from OpenTelemetry", async () => {
		const mockOtelApi: OtelApiLike = {
			trace: {
				getSpan: vi.fn().mockReturnValue({
					spanContext: vi.fn().mockReturnValue({ traceId: "test-trace-id" }),
				}),
			},
			context: {
				active: vi.fn(),
			},
		};

		const app = createApp({ otelApi: mockOtelApi });
		app.get("/", () => {
			throw new HTTPException(400);
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.traceId).toBe("test-trace-id");
	});

	it("H44b: adds no traceId extension when there is no active span", async () => {
		const seen: unknown[] = [];
		const app = createApp({
			otelApi: { trace: { getSpan: () => undefined }, context: { active: () => ({}) } },
			localize: (pd) => {
				seen.push(pd.extensions);
				return pd;
			},
		});
		app.get("/", () => {
			throw new HTTPException(400);
		});
		await app.request("/");
		expect(seen).toEqual([undefined]);
	});

	it("H45: does not populate traceId when OTelApi is not provided", async () => {
		const app = createApp();
		app.get("/", () => {
			throw new HTTPException(400);
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.traceId).toBeUndefined();
	});

	it("H74: traceId is per request and does not mutate a reused error's extensions", async () => {
		let traceId = "";
		const otelApi: OtelApiLike = {
			trace: { getSpan: () => ({ spanContext: () => ({ traceId }) }) },
			context: { active: () => ({}) },
		};
		const extensions = { code: "not-found" };
		const notFound = problemDetails({ status: 404, extensions });
		const app = createApp({ otelApi });
		app.get("/", () => {
			throw notFound;
		});
		traceId = "trace-1";
		expect((await (await app.request("/")).json()).traceId).toBe("trace-1");
		traceId = "trace-2";
		expect((await (await app.request("/")).json()).traceId).toBe("trace-2");
		expect(extensions).toEqual({ code: "not-found" });
	});

	it("H46: does not populate traceId when it is set manually", async () => {
		const mockOtelApi: OtelApiLike = {
			trace: {
				getSpan: vi.fn().mockReturnValue({
					spanContext: vi.fn().mockReturnValue({ traceId: "test-trace-id" }),
				}),
			},
			context: {
				active: vi.fn(),
			},
		};

		const app = createApp({
			otelApi: mockOtelApi,
			mapError: () => ({ status: 400, extensions: { traceId: "manual-trace-id" } }),
		});
		app.get("/", () => {
			throw new HTTPException(400);
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.traceId).toBe("manual-trace-id");
	});

	it("H47: does not populate traceId when no span is active", async () => {
		const mockOtelApi: OtelApiLike = {
			trace: {
				getSpan: vi.fn().mockReturnValue(undefined),
			},
			context: {
				active: vi.fn(),
			},
		};

		const app = createApp({ otelApi: mockOtelApi });
		app.get("/", () => {
			throw new HTTPException(400);
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.traceId).toBeUndefined();
	});

	it("H48: Handles invalid otelApi gracefully without crashing", async () => {
		// @ts-expect-error -- passing invalid otelApi
		const app = createApp({ otelApi: {} });
		app.get("/", () => {
			throw new HTTPException(400);
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.traceId).toBeUndefined();
	});

	it("H49: adds traceId to existing extensions without clobbering them", async () => {
		const mockOtelApi: OtelApiLike = {
			trace: {
				getSpan: vi.fn().mockReturnValue({
					spanContext: vi.fn().mockReturnValue({ traceId: "test-trace-id" }),
				}),
			},
			context: {
				active: vi.fn(),
			},
		};

		const app = createApp({
			otelApi: mockOtelApi,
			mapError: () => ({ status: 400, extensions: { requestId: "req-1" } }),
		});
		app.get("/", () => {
			throw new HTTPException(400);
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.requestId).toBe("req-1");
		expect(body.traceId).toBe("test-trace-id");
	});

	it("H50: defaultType applies to problemDetails() thrown without a type", async () => {
		const app = createApp({ defaultType: "https://api.example.com/errors/unknown" });
		app.get("/", () => {
			throw problemDetails({ status: 404 });
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.type).toBe("https://api.example.com/errors/unknown");
	});

	it("H51: typePrefix applies to problemDetails() thrown without a type", async () => {
		const app = createApp({ typePrefix: "https://api.example.com/problems" });
		app.get("/", () => {
			throw problemDetails({ status: 404 });
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.type).toBe("https://api.example.com/problems/not-found");
	});

	it("H52: explicit about:blank is not overridden by defaultType", async () => {
		const app = createApp({ defaultType: "https://api.example.com/errors/unknown" });
		app.get("/", () => {
			throw problemDetails({ status: 404, type: "about:blank" });
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.type).toBe("about:blank");
	});

	it("H53: defaultType applies to mapError results without a type", async () => {
		const app = createApp({
			defaultType: "https://api.example.com/errors/unknown",
			mapError: () => ({ status: 422, title: "Mapped" }),
		});
		app.get("/", () => {
			throw new RangeError("boom");
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.status).toBe(422);
		expect(body.type).toBe("https://api.example.com/errors/unknown");
	});

	it("H54: typePrefix applies to registry-created errors without a type", async () => {
		const problems = createProblemTypeRegistry({
			outOfStock: { status: 409, title: "Out of Stock" },
		});
		const app = createApp({ typePrefix: "https://api.example.com/problems" });
		app.get("/", () => {
			throw problems.create("outOfStock");
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.type).toBe("https://api.example.com/problems/conflict");
	});

	it("H55: onUnhandledError is called once with the thrown error and context on the generic 500 path", async () => {
		const onUnhandledError = vi.fn();
		const app = createApp({ onUnhandledError });
		const error = new Error("x");
		app.get("/", () => {
			throw error;
		});
		const res = await app.request("/");
		expect(onUnhandledError).toHaveBeenCalledTimes(1);
		const [receivedError, context] = onUnhandledError.mock.calls[0];
		expect(receivedError).toBe(error);
		expect(context.req.path).toBe("/");
		expect(res.status).toBe(500);
		const body = await res.json();
		expect(body.title).toBe("Internal Server Error");
		expect(body.detail).toBe("An unexpected error occurred");
	});

	it("H56: onUnhandledError is not called for ProblemDetailsError, HTTPException, or mapError results", async () => {
		const onUnhandledError = vi.fn();
		const app = createApp({
			onUnhandledError,
			mapError: (error) =>
				error instanceof RangeError ? { status: 422, title: "Unprocessable" } : undefined,
		});
		app.get("/problem", () => {
			throw problemDetails({ status: 409, title: "Conflict" });
		});
		app.get("/http", () => {
			throw new HTTPException(403, { message: "Forbidden" });
		});
		app.get("/mapped", () => {
			throw new RangeError("boom");
		});
		expect((await app.request("/problem")).status).toBe(409);
		expect((await app.request("/http")).status).toBe(403);
		expect((await app.request("/mapped")).status).toBe(422);
		expect(onUnhandledError).not.toHaveBeenCalled();
	});

	it("H57: a throwing onUnhandledError still yields the normal 500 problem response", async () => {
		const app = createApp({
			onUnhandledError: () => {
				throw new Error("logger down");
			},
		});
		app.get("/", () => {
			throw new Error("x");
		});
		const res = await app.request("/");
		expect(res.status).toBe(500);
		const body = await res.json();
		expect(body.title).toBe("Internal Server Error");
		expect(body.detail).toBe("An unexpected error occurred");
	});

	it("H58: preserves WWW-Authenticate from basicAuth on 401", async () => {
		const app = createApp();
		app.use(basicAuth({ username: "u", password: "p" }));
		app.get("/", (c) => c.text("ok"));
		const res = await app.request("/");
		expect(res.status).toBe(401);
		expect(res.headers.get("WWW-Authenticate")).toBe('Basic realm="Secure Area"');
		expect(res.headers.get("Content-Type")).toBe(PROBLEM_JSON_CONTENT_TYPE);
	});

	it("H59: preserves WWW-Authenticate from bearerAuth on 401", async () => {
		const app = createApp();
		app.use(bearerAuth({ token: "secret" }));
		app.get("/", (c) => c.text("ok"));
		const res = await app.request("/");
		expect(res.status).toBe(401);
		expect(res.headers.get("WWW-Authenticate")).toContain("Bearer");
		expect(res.headers.get("Content-Type")).toBe(PROBLEM_JSON_CONTENT_TYPE);
	});

	it("H60: copies res headers but keeps problem+json content type and body", async () => {
		const app = createApp();
		app.get("/", () => {
			throw new HTTPException(429, {
				message: "Slow down",
				res: new Response("ignored", {
					status: 200,
					headers: {
						"Retry-After": "30",
						"Content-Type": "text/plain",
						"Content-Length": "7",
					},
				}),
			});
		});
		const res = await app.request("/");
		expect(res.status).toBe(429);
		expect(res.headers.get("Retry-After")).toBe("30");
		expect(res.headers.get("Content-Type")).toBe(PROBLEM_JSON_CONTENT_TYPE);
		const body = await res.json();
		expect(body.detail).toBe("Slow down");
		expect(res.headers.get("Content-Length")).not.toBe("7");
	});

	it("H61: preserves multiple Set-Cookie headers from res", async () => {
		const app = createApp();
		app.get("/", () => {
			const headers = new Headers();
			headers.append("Set-Cookie", "a=1");
			headers.append("Set-Cookie", "b=2");
			throw new HTTPException(401, { res: new Response(null, { headers }) });
		});
		const res = await app.request("/");
		expect(res.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
	});

	it("H62: omits detail when HTTPException has no message", async () => {
		const app = createApp();
		app.get("/", () => {
			throw new HTTPException(403);
		});
		const res = await app.request("/");
		const body = await res.json();
		expect(body.status).toBe(403);
		expect("detail" in body).toBe(false);
	});

	it("H63: does not copy headers that describe the original representation", async () => {
		const app = createApp();
		app.get("/", () => {
			throw new HTTPException(500, {
				res: new Response("x", {
					headers: {
						"Content-Encoding": "gzip",
						"Content-Range": "bytes 0-0/1",
						"Content-Disposition": "attachment",
						"Transfer-Encoding": "chunked",
						ETag: '"abc"',
						"Last-Modified": "Wed, 21 Oct 2015 07:28:00 GMT",
						Digest: "sha-256=abc",
						"Accept-Ranges": "bytes",
						"X-Request-Id": "req-1",
					},
				}),
			});
		});
		const res = await app.request("/");
		for (const name of [
			"Content-Encoding",
			"Content-Range",
			"Content-Disposition",
			"Transfer-Encoding",
			"ETag",
			"Last-Modified",
			"Digest",
			"Accept-Ranges",
		]) {
			expect(res.headers.has(name), name).toBe(false);
		}
		expect(res.headers.get("X-Request-Id")).toBe("req-1");
		expect(res.headers.get("Content-Type")).toBe(PROBLEM_JSON_CONTENT_TYPE);
	});

	it("H64: copies res headers when mapError maps an HTTPException", async () => {
		const app = createApp({
			mapError: (e) =>
				e instanceof HTTPException ? { status: e.status, title: "Mapped" } : undefined,
		});
		app.use(basicAuth({ username: "u", password: "p" }));
		app.get("/", (c) => c.text("ok"));
		const res = await app.request("/");
		expect(res.status).toBe(401);
		expect(res.headers.get("WWW-Authenticate")).toBe('Basic realm="Secure Area"');
		const body = await res.json();
		expect(body.title).toBe("Mapped");
	});

	it("H65: mapError throwing Error falls back to un-mapped 500 response", async () => {
		const app = createApp({
			mapError: () => {
				throw new Error("mapError failed");
			},
		});
		app.get("/", () => {
			throw new Error("original error");
		});
		const res = await app.request("/");
		expect(res.status).toBe(500);
		const body = await res.json();
		expect(body.type).toBe("about:blank");
		expect(body.status).toBe(500);
		expect(body.title).toBe("Internal Server Error");
		expect(body.detail).toBe("An unexpected error occurred");
		expect(body.detail).not.toContain("mapError failed");
		expect(body.detail).not.toContain("original error");
	});

	it("H66: mapError throwing, route throws HTTPException → responds with HTTPException", async () => {
		const app = createApp({
			mapError: () => {
				throw new Error("mapError failed");
			},
		});
		app.get("/", () => {
			throw new HTTPException(404, { message: "Not Found" });
		});
		const res = await app.request("/");
		expect(res.status).toBe(404);
		const body = await res.json();
		expect(body.type).toBe("about:blank");
		expect(body.status).toBe(404);
		expect(body.title).toBe("Not Found");
		expect(body.detail).toBe("Not Found");
	});

	it("H67: called as (c, next), responds from c.error (Hono 5 error middleware)", async () => {
		const handler = asErrorMiddleware();
		const app = new Hono();
		app.get("/", (c, next) => {
			c.error = new HTTPException(503, { message: "Down" });
			return handler(c, next);
		});
		const res = await app.request("/");
		expect(res.status).toBe(503);
		expect(res.headers.get("Content-Type")).toBe(PROBLEM_JSON_CONTENT_TYPE);
		const body = await res.json();
		expect(body.title).toBe("Service Unavailable");
		expect(body.detail).toBe("Down");
	});

	it("H68: called as (c, next), onUnhandledError receives c.error, not the context", async () => {
		const onUnhandledError = vi.fn();
		const handler = asErrorMiddleware({ onUnhandledError });
		const thrown = new Error("boom");
		const app = new Hono();
		app.get("/", (c, next) => {
			c.error = thrown;
			return handler(c, next);
		});
		const res = await app.request("/");
		expect(res.status).toBe(500);
		expect(onUnhandledError).toHaveBeenCalledOnce();
		expect(onUnhandledError.mock.calls[0]?.[0]).toBe(thrown);
	});

	it("H69: called as (c, next) without c.error, defers to next and reports nothing", async () => {
		const onUnhandledError = vi.fn();
		const app = new Hono();
		app.use(asErrorMiddleware({ onUnhandledError, includeStack: true }));
		app.get("/", (c) => c.text("ok"));
		const res = await app.request("/");
		expect(res.status).toBe(200);
		expect(await res.text()).toBe("ok");
		expect(onUnhandledError).not.toHaveBeenCalled();
	});

	describe("headers copied from HTTPException.res", () => {
		function requestWithResHeaders(headers: Record<string, string>) {
			const app = createApp();
			app.get("/", () => {
				throw new HTTPException(403, { res: new Response(null, { headers }) });
			});
			return app.request("/");
		}

		it("H70: keeps Content-Security-Policy despite its content- prefix", async () => {
			const policy = "default-src 'none'";
			const res = await requestWithResHeaders({
				"Content-Security-Policy": policy,
				"Content-Security-Policy-Report-Only": policy,
			});
			expect(res.status).toBe(403);
			expect(res.headers.get("Content-Security-Policy")).toBe(policy);
			expect(res.headers.get("Content-Security-Policy-Report-Only")).toBe(policy);
		});

		it("H71: drops representation headers beyond the ones in H63", async () => {
			const names = [
				"Content-Language",
				"Content-Location",
				"Content-MD5",
				"Content-Digest",
				"Content-Signature",
				"Repr-Digest",
			];
			const res = await requestWithResHeaders(
				Object.fromEntries(names.map((name) => [name, "v"])),
			);
			for (const name of names) {
				expect(res.headers.get(name), name).toBeNull();
			}
		});

		it("H72: keeps caching and authentication headers", async () => {
			const res = await requestWithResHeaders({
				"Cache-Control": "no-store",
				"WWW-Authenticate": "Basic",
			});
			expect(res.headers.get("Cache-Control")).toBe("no-store");
			expect(res.headers.get("WWW-Authenticate")).toBe("Basic");
		});
	});

	it("H73: keeps headers set with c.header() before the error", async () => {
		const app = createApp();
		app.use(async (c, next) => {
			c.header("X-Request-Id", "req-1");
			c.header("Content-Type", "text/plain");
			await next();
		});
		app.get("/err", () => {
			throw problemDetails({ status: 400 });
		});
		const res = await app.request("/err");
		expect(res.status).toBe(400);
		expect(res.headers.get("X-Request-Id")).toBe("req-1");
		expect(res.headers.get("Content-Type")).toBe(PROBLEM_JSON_CONTENT_TYPE);
		expect(await res.json()).toMatchObject({ status: 400, title: "Bad Request" });
	});

	it("H74: drops representation headers set with c.header() before the error", async () => {
		const app = createApp();
		app.use(async (c, next) => {
			c.header("X-Request-Id", "req-1");
			c.header("Content-Encoding", "gzip");
			c.header("Content-Length", "1");
			c.header("ETag", '"v1"');
			await next();
		});
		app.get("/err", () => {
			throw problemDetails({ status: 400 });
		});
		const res = await app.request("/err");
		expect(res.headers.get("X-Request-Id")).toBe("req-1");
		expect(res.headers.get("Content-Encoding")).toBeNull();
		expect(res.headers.get("Content-Length")).toBeNull();
		expect(res.headers.get("ETag")).toBeNull();
		expect(await res.json()).toMatchObject({ status: 400 });
	});

	describe("header set by both c.header() and HTTPException.res", () => {
		function createRetryApp(options?: Parameters<typeof problemDetailsHandler>[0]) {
			const app = createApp(options);
			app.use(async (c, next) => {
				c.header("Retry-After", "60");
				await next();
			});
			app.get("/", () => {
				throw new HTTPException(503, {
					res: new Response(null, { headers: { "Retry-After": "30" } }),
				});
			});
			return app;
		}

		it("H75: keeps the HTTPException.res value only", async () => {
			const res = await createRetryApp().request("/");
			expect(res.headers.get("Retry-After")).toBe("30");
		});

		it("H76: keeps the HTTPException.res value only when mapError maps it", async () => {
			const res = await createRetryApp({
				mapError: (e) => (e instanceof HTTPException ? { status: e.status } : undefined),
			}).request("/");
			expect(res.headers.get("Retry-After")).toBe("30");
		});
	});
});
