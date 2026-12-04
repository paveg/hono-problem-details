// Type-checks the TypeScript examples in README.md and docs/guide.md against src/,
// and checks that the README states the Hono and Node.js ranges from package.json.
// A ```ts block whose info string contains "no-check" is skipped.
// scripts/readme-env.d.ts declares the few globals that fragments use (app, env, ...).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const out = join(root, "node_modules/.cache/readme-check");
const failures = [];

const readme = readFileSync(join(root, "README.md"), "utf8");
for (const [what, range] of [
	["Hono", pkg.peerDependencies.hono],
	["Node.js", pkg.engines.node],
]) {
	if (!readme.includes(`\`${range}\``)) {
		failures.push(`README.md must state the ${what} range from package.json: \`${range}\``);
	}
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const snippets = [];
for (const file of ["README.md", "docs/guide.md"].filter((f) => existsSync(join(root, f)))) {
	const text = readFileSync(join(root, file), "utf8");
	for (const m of text.matchAll(/^```(?:ts|typescript)\b([^\n]*)\n([\s\S]*?)^```$/gm)) {
		if (m[1].includes("no-check")) continue;
		const line = text.slice(0, m.index).split("\n").length + 1;
		const name = `${file.replaceAll("/", "_")}_L${line}.ts`;
		writeFileSync(join(out, name), `${m[2]}\nexport {};\n`);
		snippets.push(name);
	}
}

const paths = {};
for (const [sub, target] of Object.entries(pkg.exports)) {
	const dist = typeof target === "string" ? target : target.import?.default;
	if (!dist?.endsWith(".js")) continue;
	const src = join(root, dist.replace(/^\.\/dist\//, "src/").replace(/\.js$/, ".ts"));
	paths[sub === "." ? pkg.name : `${pkg.name}/${sub.slice(2)}`] = [src];
}

writeFileSync(
	join(out, "tsconfig.json"),
	JSON.stringify({
		compilerOptions: {
			target: "ES2022",
			module: "ESNext",
			moduleResolution: "bundler",
			lib: ["ES2022", "DOM"],
			strict: true,
			skipLibCheck: true,
			noEmit: true,
			types: [],
			paths,
		},
		files: [...snippets, join(root, "scripts/readme-env.d.ts")],
	}),
);

try {
	execFileSync(join(root, "node_modules/.bin/tsc"), ["-p", join(out, "tsconfig.json")], {
		cwd: out,
		stdio: "inherit",
	});
} catch {
	failures.push(
		"A README example does not type-check. File names above are <doc>_L<line of the code block>.",
	);
}

if (failures.length > 0) {
	for (const f of failures) console.error(f);
	process.exit(1);
}
console.log(`README check passed: ${snippets.length} examples type-check.`);
