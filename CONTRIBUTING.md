# Contributing to hono-problem-details

Thank you for your interest in contributing!

## Development Setup

```bash
git clone https://github.com/paveg/hono-problem-details.git
cd hono-problem-details
pnpm install
```

## Available Commands

| Command | Description |
|---------|-------------|
| `pnpm test` | Run tests |
| `pnpm test:watch` | Run tests in watch mode |
| `pnpm lint` | Run oxlint and check formatting with oxfmt |
| `pnpm lint:fix` | Auto-fix lint issues |
| `pnpm typecheck` | Run TypeScript type check |
| `pnpm mutation` | Run mutation testing with mutator (Node 24+; CI breaks below 95%) |
| `pnpm build` | Build with tsup |

## Workflow

1. Fork the repository
2. Create a branch from `main`
3. **Write tests first** (TDD: Red → Green → Refactor)
4. Implement the feature
5. Ensure all checks pass: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
6. Add a changeset — either run `pnpm changeset` locally, or open the PR first and follow the link in the [changeset-bot](https://github.com/apps/changeset-bot) comment to add one from the web UI
7. Submit a pull request

## Code Style

- **oxlint** lints and **oxfmt** formats (no ESLint or Prettier)
- Tabs for indentation, double quotes, semicolons always, 100-char line width
- Comments: write "why", not "what"

## Test Coverage

We maintain **100% test coverage** on all metrics (statements, branches, functions, lines). All new code must include comprehensive tests.

## Release Flow

```
push to main
└─ release.yml triggered
   └─ changesets/action decides
      │
      ├─ .changeset/*.md exists
      │  → Creates/updates a "Version Packages" PR
      │    └─ ci-pass status auto-applied → ready to merge
      │
      └─ No .changeset/*.md (right after merging Version Packages PR)
         → npm publish + GitHub Release created automatically
```

Contributors only need to **add a changeset and submit a PR**.
Versioning and publishing are fully automated after merge.

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
