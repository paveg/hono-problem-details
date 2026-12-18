import type { Hook } from "@hono/valibot-validator";
import { vValidator } from "@hono/valibot-validator";
import type { Env } from "hono";
import { Hono } from "hono";
import * as v from "valibot";
import { describe, expect, it } from "vitest";

import { problemDetailsHandler } from "../../src/handler.js";
import { valibotProblemHook } from "../../src/integrations/valibot.js";

function delegatingHandler() {
	return problemDetailsHandler({
		typePrefix: "https://example.com/problems",
		autoInstance: true,
		localize: (pd) => ({ title: `[ja] ${pd.title}` }),
	});
}

function createApp(hookOptions?: Parameters<typeof valibotProblemHook>[0]) {
	const app = new Hono();
	const schema = v.object({
		email: v.pipe(v.string(), v.email()),
		age: v.pipe(v.number(), v.minValue(1)),
		address: v.optional(
			v.object({
				city: v.pipe(v.string(), v.minLength(1)),
			}),
		),
	});
	app.post("/users", vValidator("json", schema, valibotProblemHook(hookOptions)), (c) => {
		return c.json({ ok: true });
	});
	return app;
}

describe("valibotProblemHook", () => {
	it("V8: return type is assignable to @hono/valibot-validator Hook type", () => {
		const schema = v.object({ name: v.string() });
		type Schema = typeof schema;
		// This assignment must compile without `as never` cast
		const hook: Hook<Schema, Env, string> = valibotProblemHook();
		expect(typeof hook).toBe("function");
	});

	it("V1: passes through on validation success", async () => {
		const app = createApp();
		const res = await app.request("/users", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "test@example.com", age: 25 }),
		});
		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.ok).toBe(true);
	});

	it("V2: returns 422 with single field error", async () => {
		const app = createApp();
		const res = await app.request("/users", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "invalid", age: 25 }),
		});
		expect(res.status).toBe(422);
		const body = await res.json();
		expect(body.status).toBe(422);
		expect(body.errors).toHaveLength(1);
		expect(body.errors[0].field).toBe("email");
	});

	it("V3: returns 422 with multiple field errors", async () => {
		const app = createApp();
		const res = await app.request("/users", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "invalid", age: -1 }),
		});
		expect(res.status).toBe(422);
		const body = await res.json();
		expect(body.errors.length).toBeGreaterThanOrEqual(2);
	});

	it("V4: uses dot-separated path for nested field errors", async () => {
		const app = createApp();
		const res = await app.request("/users", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "test@example.com", age: 25, address: { city: "" } }),
		});
		expect(res.status).toBe(422);
		const body = await res.json();
		const cityError = body.errors.find((e: { field: string }) => e.field === "address.city");
		expect(cityError).toBeDefined();
	});

	it("V5: sets Content-Type to application/problem+json with charset", async () => {
		const app = createApp();
		const res = await app.request("/users", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "invalid", age: 25 }),
		});
		expect(res.headers.get("Content-Type")).toBe("application/problem+json; charset=utf-8");
	});

	it("V6: errors have { field, message, code } structure", async () => {
		const app = createApp();
		const res = await app.request("/users", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "invalid", age: 25 }),
		});
		const body = await res.json();
		const error = body.errors[0];
		expect(error).toHaveProperty("field");
		expect(error).toHaveProperty("message");
		expect(error).toHaveProperty("code");
	});

	it("handles errors without path (root-level validation)", async () => {
		const app = new Hono();
		// pipe on object-level produces issues without path
		const schema = v.pipe(
			v.object({ a: v.string() }),
			v.check(() => false, "root error"),
		);
		app.post("/test", vValidator("json", schema, valibotProblemHook()), (c) => {
			return c.json({ ok: true });
		});
		const res = await app.request("/test", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ a: "valid" }),
		});
		expect(res.status).toBe(422);
		const body = await res.json();
		expect(body.errors[0].field).toBe("");
	});

	it("V9: strips C0 control characters from field and message", async () => {
		const app = new Hono();
		const fieldName = "name\x01ctrl";
		const schema = v.object({
			[fieldName]: v.pipe(v.string("required\x07bell")),
		});
		app.post("/ctrl", vValidator("json", schema, valibotProblemHook()), (c) => c.text("ok"));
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

	it("V7: allows custom title and detail via options", async () => {
		const app = createApp({
			title: "Custom Validation Error",
			detail: "Please check your input",
		});
		const res = await app.request("/users", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "invalid", age: 25 }),
		});
		const body = await res.json();
		expect(body.title).toBe("Custom Validation Error");
		expect(body.detail).toBe("Please check your input");
	});

	it("V10: delegateToHandler routes through problemDetailsHandler options", async () => {
		const app = createApp({ delegateToHandler: true });
		app.onError(delegatingHandler());
		const res = await app.request("/users", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "invalid", age: 25 }),
		});
		expect(res.status).toBe(422);
		expect(res.headers.get("Content-Type")).toBe("application/problem+json; charset=utf-8");
		const body = await res.json();
		expect(body.type).toBe("https://example.com/problems/unprocessable-content");
		expect(body.title).toBe("[ja] Validation Error");
		expect(body.detail).toBe("Request validation failed");
		expect(body.instance).toBe("/users");
		expect(body.errors).toHaveLength(1);
		expect(body.errors[0].field).toBe("email");
		expect(body.errors[0].code).toBe("email");
	});

	it("V11: delegateToHandler forwards custom title and detail", async () => {
		const app = createApp({
			delegateToHandler: true,
			title: "Bad Input",
			detail: "Please check your data",
		});
		app.onError(delegatingHandler());
		const res = await app.request("/users", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "invalid", age: 25 }),
		});
		expect(res.status).toBe(422);
		const body = await res.json();
		expect(body.title).toBe("[ja] Bad Input");
		expect(body.detail).toBe("Please check your data");
	});

	it("V12: without delegateToHandler the handler options do not apply", async () => {
		const app = createApp();
		app.onError(delegatingHandler());
		const res = await app.request("/users", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "invalid", age: 25 }),
		});
		expect(res.status).toBe(422);
		const body = await res.json();
		expect(body.type).toBe("about:blank");
		expect(body.title).toBe("Validation Error");
		expect(body.instance).toBeUndefined();
	});

	it("V13: messages do not echo the submitted value", async () => {
		const app = new Hono();
		const schema = v.object({
			password: v.pipe(v.string(), v.minLength(12)),
			pin: v.number(),
		});
		app.post("/login", vValidator("json", schema, valibotProblemHook()), (c) => c.json({}));
		const res = await app.request("/login", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ password: "hunter-two", pin: "s3cr3t-pin" }),
		});
		const text = await res.text();
		expect(text).not.toContain("hunter-two");
		expect(text).not.toContain("s3cr3t-pin");
		expect(JSON.parse(text).errors).toEqual([
			{ field: "password", message: "Invalid length: Expected >=12", code: "min_length" },
			{ field: "pin", message: "Invalid type: Expected number", code: "number" },
		]);
	});
});
