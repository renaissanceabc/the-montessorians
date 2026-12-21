# Working in this repo

An open name authority for Montessori alumni: a Next.js app in `apps/app`, a YAML dataset in `data/`, and shared packages in `packages/`. Use bun.

Checks, all run in CI: `bun run check`, `bun run check:repo`, `bunx turbo run typecheck test`, and `bun run validate` when `data/` changed.

What the checks can't catch:

- A change to what the site renders is done when you've seen it work. Run `cd apps/app && bun run dev:port` (port 3010), then `bun run verify:ui -- http://localhost:3010 <paths you changed>`, and drive the change itself at 1280px and 375px. For forms, try empty, invalid, and valid input.
- Data follows `docs/editorial-policy.md`: real, verifiable sources only. Never guess an identifier, date, DOI, or ISBN.
- Pull requests target `develop` and fill in the template. Don't merge; Karel does.
- When a mistake recurs, add a check (type, lint, test, or `scripts/check-repo.mjs`) instead of a line here.
