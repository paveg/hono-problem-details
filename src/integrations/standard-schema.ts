import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { Context } from "hono";

import {
	buildValidationResponse,
	messageWithoutInput,
	type ValidationError,
	type ValidationHookOptions,
} from "./validation.js";

export type { ValidationHookOptions as StandardSchemaProblemHookOptions };

function formatPath(path: ReadonlyArray<PropertyKey | StandardSchemaV1.PathSegment>): string {
	return path
		.map((segment) => (typeof segment === "object" ? String(segment.key) : String(segment)))
		.join(".");
}

function formatIssues(issues: readonly StandardSchemaV1.Issue[]): ValidationError[] {
	return issues.map((issue) => ({
		field: issue.path ? formatPath(issue.path) : "",
		message: messageWithoutInput(issue),
	}));
}

/**
 * Create a `@hono/standard-validator` hook that returns RFC 9457 Problem Details
 * on validation failure (422 Unprocessable Content with `errors` extension).
 * Works with any Standard Schema-compatible library (Zod, Valibot, ArkType, etc.).
 */
export function standardSchemaProblemHook(
	options?: ValidationHookOptions,
): (
	result:
		| { success: true; data: unknown }
		| { success: false; error: readonly StandardSchemaV1.Issue[] },
	c: Context,
) => Response | undefined {
	return (result, _c) => {
		if (result.success) return;
		return buildValidationResponse(formatIssues(result.error), options);
	};
}
