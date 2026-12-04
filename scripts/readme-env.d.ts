// Globals that README and docs/guide.md examples use without declaring them.
// scripts/check-readme.mjs type-checks every example against src/ with these in scope.
declare const app: import("hono").Hono;
declare const orderId: string;
declare const userId: string;
declare const resourceId: string;
declare const process: { env: Record<string, string | undefined> };
declare function translate(lang: string, text: string): string;

// Not installed here; the example only shows where the helpers plug in.
declare module "hono-openapi" {
	export const describeRoute: (spec: unknown) => import("hono").MiddlewareHandler;
}
