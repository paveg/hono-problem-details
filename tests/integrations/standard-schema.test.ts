import { sValidator } from "@hono/standard-validator";
import { Hono } from "hono";
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { problemDetailsHandler } from "../../src/handler.js";
import { standardSchemaProblemHook } from "../../src/integrations/standard-schema.js";

function createDelegationApp(hookOptions?: Parameters<typeof standardSchemaProblemHook>[0]) {
	const app = new Hono();
	const schema = z.object({ email: z.string().email() });
	app.post("/test", sValidator("json", schema, standardSchemaProblemHook(hookOptions)), (c) =>
		c.json({ ok: true }),
	);
	app.onError(
		problemDetailsHandler({
			typePrefix: "https://example.com/problems",
			autoInstance: true,
			localize: (pd) => ({ title: `[ja] ${pd.title}` }),
		}),
	);
	return app;
}

function postInvalidEmail(app: Hono) {
	return app.request("/test", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ email: "invalid" }),
	});
}

describe("standardSchemaProblemHook", () => {
	it("S1: returns nothing on success (Zod)", async () => {
		const app = new Hono();
		const schema = z.object({ name: z.string() });

		app.post("/test", sValidator("json", schema, standardSchemaProblemHook()), (c) => {
			return c.json({ ok: true });
		});

		const res = await app.request("/test", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name: "test" }),
		});
		expect(res.status).toBe(200);
	});

	it("S2: returns 422 with errors on single field error (Zod)", async () => {
		const app = new Hono();
		const schema = z.object({ email: z.string().email() });

		app.post("/test", sValidator("json", schema, standardSchemaProblemHook()), (c) => {
			return c.json({ ok: true });
		});

		const res = await app.request("/test", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "invalid" }),
		});
		expect(res.status).toBe(422);
		expect(res.headers.get("Content-Type")).toBe("application/problem+json; charset=utf-8");

		const body = await res.json();
		expect(body.type).toBe("about:blank");
		expect(body.status).toBe(422);
		expect(body.title).toBe("Validation Error");
		expect(body.detail).toBe("Request validation failed");
		expect(body.errors).toHaveLength(1);
		expect(body.errors[0].field).toBe("email");
		expect(body.errors[0].message).toBeDefined();
	});

	it("S3: returns multiple errors (Zod)", async () => {
		const app = new Hono();
		const schema = z.object({
			email: z.string().email(),
			age: z.number().positive(),
		});

		app.post("/test", sValidator("json", schema, standardSchemaProblemHook()), (c) => {
			return c.json({ ok: true });
		});

		const res = await app.request("/test", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "bad", age: -1 }),
		});
		const body = await res.json();
		expect(body.errors.length).toBeGreaterThanOrEqual(2);
	});

	it("S4: handles nested field paths (Valibot)", async () => {
		const app = new Hono();
		const schema = v.object({
			address: v.object({
				city: v.pipe(v.string(), v.minLength(1)),
			}),
		});

		app.post("/test", sValidator("json", schema, standardSchemaProblemHook()), (c) => {
			return c.json({ ok: true });
		});

		const res = await app.request("/test", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ address: { city: "" } }),
		});
		const body = await res.json();
		expect(body.errors[0].field).toBe("address.city");
	});

	it("S5: works with Valibot schemas", async () => {
		const app = new Hono();
		const schema = v.object({
			name: v.pipe(v.string(), v.minLength(1)),
		});

		app.post("/test", sValidator("json", schema, standardSchemaProblemHook()), (c) => {
			return c.json({ ok: true });
		});

		const res = await app.request("/test", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name: "" }),
		});
		expect(res.status).toBe(422);
		const body = await res.json();
		expect(body.errors).toHaveLength(1);
	});

	it("S13: messages do not echo the submitted value (Valibot)", async () => {
		const app = new Hono();
		const schema = v.object({ pin: v.number() });
		app.post("/test", sValidator("json", schema, standardSchemaProblemHook()), (c) =>
			c.json({ ok: true }),
		);

		const res = await app.request("/test", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ pin: "hunter2" }),
		});
		const body = await res.json();
		expect(body.errors).toEqual([{ field: "pin", message: "Invalid type: Expected number" }]);
	});

	it("S6: custom title and detail options", async () => {
		const app = new Hono();
		const schema = z.object({ name: z.string() });

		app.post(
			"/test",
			sValidator(
				"json",
				schema,
				standardSchemaProblemHook({
					title: "Bad Input",
					detail: "Please check your data",
				}),
			),
			(c) => c.json({ ok: true }),
		);

		const res = await app.request("/test", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name: 42 }),
		});
		const body = await res.json();
		expect(body.title).toBe("Bad Input");
		expect(body.detail).toBe("Please check your data");
	});

	it("S8: handles numeric path segments (array index)", async () => {
		const app = new Hono();
		const schema = v.object({
			items: v.array(v.pipe(v.string(), v.minLength(1))),
		});

		app.post("/test", sValidator("json", schema, standardSchemaProblemHook()), (c) => {
			return c.json({ ok: true });
		});

		const res = await app.request("/test", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ items: ["ok", ""] }),
		});
		const body = await res.json();
		expect(body.errors[0].field).toContain("items");
	});

	it("S9: strips C0 control characters from field and message", async () => {
		const app = new Hono();
		const fieldName = "name\x01ctrl";
		const schema = v.object({
			[fieldName]: v.pipe(v.string("required\x07bell")),
		});
		app.post("/ctrl", sValidator("json", schema, standardSchemaProblemHook()), (c) =>
			c.text("ok"),
		);
		const res = await app.request("/ctrl", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({}),
		});
		expect(res.status).toBe(422);
		const body = (await res.json()) as { errors: { field: string; message: string }[] };
		// oxlint-disable-next-line no-control-regex -- assertion target
		const ctrlRe = /[\x00-\x1f\x7f]/;
		for (const err of body.errors) {
			expect(err.field).not.toMatch(ctrlRe);
			expect(err.message).not.toMatch(ctrlRe);
		}
		expect(body.errors.some((e) => e.field.includes("namectrl"))).toBe(true);
	});

	it("S7: handles errors without path", async () => {
		const app = new Hono();
		const schema = v.pipe(
			v.object({ a: v.string() }),
			v.check(() => false, "root error"),
		);

		app.post("/test", sValidator("json", schema, standardSchemaProblemHook()), (c) => {
			return c.json({ ok: true });
		});

		const res = await app.request("/test", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ a: "ok" }),
		});
		const body = await res.json();
		expect(body.errors[0].field).toBe("");
	});

	it("S10: delegateToHandler routes through problemDetailsHandler options", async () => {
		const app = createDelegationApp({ delegateToHandler: true });
		const res = await postInvalidEmail(app);
		expect(res.status).toBe(422);
		expect(res.headers.get("Content-Type")).toBe("application/problem+json; charset=utf-8");
		const body = await res.json();
		expect(body.type).toBe("https://example.com/problems/unprocessable-content");
		expect(body.title).toBe("[ja] Validation Error");
		expect(body.detail).toBe("Request validation failed");
		expect(body.instance).toBe("/test");
		expect(body.errors).toHaveLength(1);
		expect(body.errors[0].field).toBe("email");
		expect(body.errors[0].message).toBeDefined();
	});

	it("S11: delegateToHandler forwards custom title and detail", async () => {
		const app = createDelegationApp({
			delegateToHandler: true,
			title: "Bad Input",
			detail: "Please check your data",
		});
		const res = await postInvalidEmail(app);
		expect(res.status).toBe(422);
		const body = await res.json();
		expect(body.title).toBe("[ja] Bad Input");
		expect(body.detail).toBe("Please check your data");
	});

	it("S12: without delegateToHandler the handler options do not apply", async () => {
		const app = createDelegationApp();
		const res = await postInvalidEmail(app);
		expect(res.status).toBe(422);
		const body = await res.json();
		expect(body.type).toBe("about:blank");
		expect(body.title).toBe("Validation Error");
		expect(body.instance).toBeUndefined();
	});
});
