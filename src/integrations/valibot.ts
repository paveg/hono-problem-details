import type { Context } from "hono";
import type { BaseIssue, GenericSchema, GenericSchemaAsync, SafeParseResult } from "valibot";

import {
	buildValidationResponse,
	type ValidationError,
	type ValidationHookOptions,
} from "./validation.js";

export type { ValidationHookOptions as ValibotProblemHookOptions };

// Valibot's default message ends with the submitted value ("... but received "hunter2"").
// Drop that suffix so rejected passwords and tokens are not sent back and logged.
function messageWithoutInput(issue: BaseIssue<unknown>): string {
	const suffix =
		issue.expected === null
			? `: Received ${issue.received}`
			: ` but received ${issue.received}`;
	return issue.message.endsWith(suffix) ? issue.message.slice(0, -suffix.length) : issue.message;
}

function formatIssues(issues: BaseIssue<unknown>[]): ValidationError[] {
	return issues.map((issue) => ({
		field: issue.path?.map((p) => p.key).join(".") ?? "",
		message: messageWithoutInput(issue),
		code: issue.type,
	}));
}

/**
 * Create a `@hono/valibot-validator` hook that returns RFC 9457 Problem Details
 * on validation failure (422 Unprocessable Content with `errors` extension).
 */
export function valibotProblemHook<T extends GenericSchema | GenericSchemaAsync = GenericSchema>(
	options?: ValidationHookOptions,
): (result: SafeParseResult<T> & { target: string }, c: Context) => Response | undefined {
	return (result, _c) => {
		if (result.success) return;
		return buildValidationResponse(formatIssues(result.issues), options);
	};
}
