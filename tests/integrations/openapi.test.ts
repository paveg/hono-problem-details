import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import { problemDetailsHandler } from "../../src/handler.js";
import {
	createProblemDetailsSchema,
	getProblemDetailsSchema,
	problemDetailsResponse,
} from "../../src/integrations/openapi.js";

describe("getProblemDetailsSchema", () => {
	it("O1: has RFC 9457 standard fields", () => {
		const shape = getProblemDetailsSchema().shape;
		expect(shape.type).toBeDefined();
		expect(shape.status).toBeDefined();
		expect(shape.title).toBeDefined();
		expect(shape.detail).toBeDefined();
		expect(shape.instance).toBeDefined();
	});

	it("O2: validates a valid Problem Details object", () => {
		const result = getProblemDetailsSchema().safeParse({
			type: "about:blank",
			status: 404,
			title: "Not Found",
		});
		expect(result.success).toBe(true);
	});

	it("O3: status is required", () => {
		const result = getProblemDetailsSchema().safeParse({
			type: "about:blank",
			title: "Error",
		});
		expect(result.success).toBe(false);
	});

	it("O4: detail and instance are optional", () => {
		const result = getProblemDetailsSchema().safeParse({
			type: "about:blank",
			status: 400,
			title: "Bad Request",
		});
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.detail).toBeUndefined();
			expect(result.data.instance).toBeUndefined();
		}
	});

	it("O5: emits 'ProblemDetails' title in generated OpenAPI schema", () => {
		const app = new OpenAPIHono();
		app.openapi(
			createRoute({
				method: "get",
				path: "/err",
				responses: { 400: problemDetailsResponse(400) },
			}),
			// oxlint-disable-next-line typescript/no-explicit-any -- required by OpenAPIHono typing
			(c) => c.json({} as any, 400),
		);
		const doc = app.getOpenAPI31Document({
			openapi: "3.1.0",
			info: { title: "Test", version: "1.0.0" },
		});
		const schema = (
			(doc.paths?.["/err"]?.get?.responses?.["400"] as Record<string, unknown>)
				?.content as Record<string, { schema: Record<string, unknown> }>
		)?.["application/problem+json"]?.schema;
		expect(schema?.title).toBe("ProblemDetails");
	});
});

describe("createProblemDetailsSchema", () => {
	it("O6: creates schema with extension members", () => {
		const schema = createProblemDetailsSchema(
			z.object({
				errors: z.array(
					z.object({
						field: z.string(),
						message: z.string(),
					}),
				),
			}),
		);

		const result = schema.safeParse({
			type: "about:blank",
			status: 422,
			title: "Validation Error",
			errors: [{ field: "email", message: "invalid" }],
		});
		expect(result.success).toBe(true);
	});

	it("O7: extension members are at top level (not nested)", () => {
		const schema = createProblemDetailsSchema(
			z.object({
				traceId: z.string(),
			}),
		);

		const result = schema.safeParse({
			type: "about:blank",
			status: 500,
			title: "Internal Server Error",
			traceId: "abc-123",
		});
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.traceId).toBe("abc-123");
		}
	});

	it("O16: extension keys conflicting with RFC 9457 standard fields are ignored (standard wins)", () => {
		// CLAUDE.md: "Extensions spread order: { ...extensions, ...standard } —
		// standard fields always win over extensions (RFC 9457 Section 3.1)".
		// The runtime factory (problemDetails()) enforces this via spread order;
		// the OpenAPI schema must enforce the same invariant at schema build time.
		const schema = createProblemDetailsSchema(
			z.object({
				// Conflicting key: would otherwise replace `status: z.number().int()`.
				status: z.string(),
				// Non-conflicting extension key remains.
				traceId: z.string(),
			}),
		);

		// Standard `status` is still a number — extension's z.string() did not win.
		const numericOk = schema.safeParse({
			type: "about:blank",
			status: 500,
			title: "Server Error",
			traceId: "abc",
		});
		expect(numericOk.success).toBe(true);

		// Strings fail because the standard z.number().int() is preserved.
		const stringFails = schema.safeParse({
			type: "about:blank",
			status: "not-a-number",
			title: "Server Error",
			traceId: "abc",
		});
		expect(stringFails.success).toBe(false);
	});

	it("O8: extension schema preserves 'ProblemDetails' title in generated doc", () => {
		const customSchema = createProblemDetailsSchema(
			z.object({
				retryAfter: z.number(),
			}),
		);
		const app = new OpenAPIHono();
		app.openapi(
			createRoute({
				method: "get",
				path: "/retry",
				responses: { 429: problemDetailsResponse(429, undefined, customSchema) },
			}),
			// oxlint-disable-next-line typescript/no-explicit-any -- required by OpenAPIHono typing
			(c) => c.json({} as any, 429),
		);
		const doc = app.getOpenAPI31Document({
			openapi: "3.1.0",
			info: { title: "Test", version: "1.0.0" },
		});
		const schema = (
			(doc.paths?.["/retry"]?.get?.responses?.["429"] as Record<string, unknown>)
				?.content as Record<string, { schema: Record<string, unknown> }>
		)?.["application/problem+json"]?.schema;
		expect(schema?.title).toBe("ProblemDetails");
	});
});

describe("problemDetailsResponse", () => {
	it("O9: creates OpenAPI response object for given status", () => {
		const response = problemDetailsResponse(422, "Validation failed");
		expect(response).toEqual({
			content: {
				"application/problem+json": {
					schema: expect.any(Object),
				},
			},
			description: "Validation failed",
		});
	});

	it("O10: uses default description if not provided", () => {
		const response = problemDetailsResponse(404);
		expect(response.description).toBe("Not Found");
	});

	it("O11: accepts custom schema with extensions", () => {
		const customSchema = createProblemDetailsSchema(
			z.object({
				errors: z.array(z.object({ field: z.string(), message: z.string() })),
			}),
		);
		const response = problemDetailsResponse(422, "Validation Error", customSchema);
		expect(response.content["application/problem+json"].schema).toBe(customSchema);
	});

	it("O12: default schema is the memoized factory result", () => {
		const response = problemDetailsResponse(500);
		expect(response.content["application/problem+json"].schema).toBe(getProblemDetailsSchema());
	});

	it("O15: falls back to 'Error' for unknown status code", () => {
		const response = problemDetailsResponse(599);
		expect(response.description).toBe("Error");
	});
});

describe("OpenAPI integration E2E", () => {
	it("O13: getProblemDetailsSchema() works in createRoute response", async () => {
		const app = new OpenAPIHono();
		app.onError(problemDetailsHandler());

		const route = createRoute({
			method: "get",
			path: "/items/{id}",
			request: {
				params: z.object({ id: z.string() }),
			},
			responses: {
				200: {
					content: {
						"application/json": {
							schema: z.object({ id: z.string(), name: z.string() }),
						},
					},
					description: "Item found",
				},
				404: problemDetailsResponse(404),
			},
		});

		app.openapi(route, (c) => {
			return c.json({ id: c.req.valid("param").id, name: "Test" }, 200);
		});

		const res = await app.request("/items/1");
		expect(res.status).toBe(200);
	});

	it("O14: generated OpenAPI doc includes Problem Details schema", () => {
		const app = new OpenAPIHono();

		const route = createRoute({
			method: "get",
			path: "/test",
			responses: {
				200: {
					content: {
						"application/json": {
							schema: z.object({ ok: z.boolean() }),
						},
					},
					description: "Success",
				},
				400: problemDetailsResponse(400),
			},
		});

		app.openapi(route, (c) => c.json({ ok: true }, 200));

		const doc = app.getOpenAPI31Document({
			openapi: "3.1.0",
			info: { title: "Test", version: "1.0.0" },
		});

		const response400 = doc.paths?.["/test"]?.get?.responses?.["400"];
		expect(response400).toBeDefined();
		const content = (response400 as Record<string, unknown>)?.content as Record<
			string,
			unknown
		>;
		expect(content?.["application/problem+json"]).toBeDefined();
	});
});

describe("OpenAPI metadata (mutation testing)", () => {
	// The base schema is memoized, so each test loads a fresh module and builds it itself.
	const fresh = async () => {
		vi.resetModules();
		return import("../../src/integrations/openapi.js");
	};
	const docSchema = (
		schema: z.ZodType,
		response: typeof problemDetailsResponse = problemDetailsResponse,
	) => {
		const app = new OpenAPIHono();
		app.openapi(
			createRoute({
				method: "get",
				path: "/err",
				responses: { 400: response(400, undefined, schema) },
			}),
			// oxlint-disable-next-line typescript/no-explicit-any -- required by OpenAPIHono typing
			(c) => c.json({} as any, 400),
		);
		const doc = app.getOpenAPI31Document({
			openapi: "3.1.0",
			info: { title: "Test", version: "1.0.0" },
		});
		return (
			(doc.paths?.["/err"]?.get?.responses?.["400"] as Record<string, unknown>)
				?.content as Record<string, { schema: Record<string, unknown> }>
		)?.["application/problem+json"]?.schema;
	};

	it("O17: documents each standard field with its description and example", async () => {
		const m = await fresh();
		expect(docSchema(m.getProblemDetailsSchema(), m.problemDetailsResponse)).toMatchObject({
			title: "ProblemDetails",
			properties: {
				type: { type: "string", description: "Problem type URI", example: "about:blank" },
				status: { type: "integer", description: "HTTP status code", example: 400 },
				title: {
					type: "string",
					description: "Short summary of the problem type",
					example: "Bad Request",
				},
				detail: { type: "string", description: "Human-readable explanation" },
				instance: { type: "string", description: "URI identifying the occurrence" },
			},
		});
	});

	it("O18: keeps every standard field when extensions collide with it", async () => {
		const m = await fresh();
		const schema = m.createProblemDetailsSchema(
			z.object({
				type: z.number(),
				title: z.number(),
				detail: z.number(),
				instance: z.number(),
			}),
		);
		expect(docSchema(schema, m.problemDetailsResponse)?.title).toBe("ProblemDetails");
		const base = { type: "about:blank", status: 400, title: "Bad Request" };
		expect(schema.safeParse({ ...base, detail: "d", instance: "/i" }).success).toBe(true);
		for (const key of ["type", "title", "detail", "instance"]) {
			expect(schema.safeParse({ ...base, [key]: 1 }).success, key).toBe(false);
		}
	});
});
