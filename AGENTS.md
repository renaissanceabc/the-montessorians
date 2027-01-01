# Working in this repo

An open name authority for Montessori alumni: a Next.js app in `apps/app`, a YAML dataset in `data/`, and shared packages in `packages/`. Use bun.

Checks, all run in CI: `bun run check`, `bun run check:repo`, `bunx turbo run typecheck test`, and `bun run validate` when `data/` changed.

For local edits, use `bun run test` to reuse passing suites. Only plain `// ` prose starting at byte zero in `apps/app/lib` or its `content` directory qualifies for comment reuse. File names must match `^[a-z][a-z-]*\.ts$`. Keep the same line count. Start each comment with an ASCII letter after `// ` and use only ASCII letters, spaces, commas, periods, apostrophes, parentheses, slashes or hyphens. Directives and examples stay significant.

Uncommitted data changes or shallow history force fresh local suites. Use `bun run test --affected` for files changed since the merge base with `origin/develop`. This mode uses exact source bytes. Add `--dry` to inspect the graph. Use the full checks above before handoff and whenever history or inputs are uncertain.

Test observable behavior. For a fix, show the failure before the change and the pass after it. Extend existing coverage when possible. Avoid duplicate assertions and tests that repeat the implementation. Reproduce flakes and fix their cause.

What the checks can't catch:

- A change to what the site renders is done when you've seen it work. Run `cd apps/app && bun run dev:port` (port 3010), then `bun run verify:ui -- http://localhost:3010 <paths you changed>`, and drive the change itself at 1280px and 375px. For forms, try empty, invalid, and valid input.
- Data follows `docs/editorial-policy.md`: real, verifiable sources only. Never guess an identifier, date, DOI, or ISBN.
- Pull requests target `develop` and fill in the template. Don't merge; Karel does.
- When a mistake recurs, add a check (type, lint, test, or `scripts/check-repo.mjs`) instead of a line here.
