# Working in this repo

The Montessorians is an open name authority for Montessori alumni and contributors: a Next.js app in `apps/app`, a YAML dataset in `data/`, and shared packages in `packages/` (`@montessorians/*`). Use bun.

## Verify your work before calling it done

Every change that affects what the site renders gets checked in a real browser with agent-browser, not just by tests.

1. **Static checks**: `bun run check` (Ultracite), `bunx turbo run typecheck test`, and `bun run validate` when `data/` changed.
2. **Run the app** if it isn't already: `cd apps/app && bun run dev:port` (http://localhost:3010).
3. **Smoke test**: `bun run verify:ui` opens the key pages at desktop (1280px) and phone (375px) widths and fails on 404s, page or console errors, and sideways scrolling. Focus it with `bun run verify:ui -- http://localhost:3010 /contribute /maria-montessori`. Screenshots land in `.verify/`; look at the ones for pages you changed.
4. **Exercise the change itself** with agent-browser. Run `agent-browser skills get core` first, use your own session (`export AGENT_BROWSER_SESSION=...`), then `open`, `snapshot -i`, interact, check `errors` and `console`, and screenshot at both widths. For forms, try the empty, invalid, and valid paths.
5. **Report** what you verified and how, and anything you couldn't check.

## Useful skills here

- `verify-montessorians`: launch, check, and drive one feature end to end (directory, record page, contribute form, data API), with a feature map of recipes.
- `git-flow`, `open-pr`, `verify-before-pr`: branches, pull requests, and the checks before one.
- `tune-up`: performance habits while writing handlers, regexes, URL handling, or CI.

## Pull requests and CI

- Branch from `develop` and target it. PR titles are Conventional Commits with a lowercase subject; they become the changelog (see `docs/RELEASING.md`). Use the PR template: What changed, Why, How checked, Visual evidence, Risk, How to revert.
- Don't merge, and don't push tags. Karel merges; the release PR and the promotion PR are his gate.
- Review rounds: at most 3 per pull request. After the first, review only the new diff, never re-raise a finding already reported, and fix the whole bug class. After round 3, stop and flag Karel. `REVIEW.md` is the reviewer's brief.
- CI names: a workflow `name:` is a short noun in sentence case and its file is the kebab-case form; a job id is kebab-case and its `name:` is the id in Title Case. Required checks are `Check`, `Format Data`, `Validate`, `PR Title`, and `Vercel`, so tell Karel before renaming one: the ruleset has to change in the same step, and only Karel changes rulesets.
- Pin third-party actions to a commit SHA with the version in a comment. Dependabot keeps them current.

## Ground rules

- Never put a personal email address (the user's or anyone's) in requests to external services, in User-Agent strings or `mailto` parameters, or in scripts.
- Data changes follow `docs/editorial-policy.md`: real, verifiable sources only; never guess identifiers, dates, DOIs, or ISBNs.
- Tags come from `data/authority/tags.yaml`; add a tag there before using it.
- Env vars live in `apps/app/.env.schema` (Varlock): add a new one there first, with its type and `@public` only if it may reach the browser. Read it as `process.env.NAME`. Never put a value in the schema, and never print or read `.env.local`.

## Rules and what enforces them

When Karel corrects a mistake, fix it, add its rule here, and enforce it at the highest level that works: architecture, then types, then a lint or test, and docs last.

| Rule | Enforced by |
| --- | --- |
| The app imports a workspace package only when `apps/app/package.json` declares it, so turbo and Vercel's ignore step see the dependency | No `@montessorians/*` tsconfig path: an undeclared import fails `typecheck` |
| Free text from the contribute form never adds lines outside the YAML block | `schoolRef` turns line breaks into spaces; `lib/submission-injection.property.test.ts` |
| Dates are compared as instants, never as strings | `generate-content.mjs` writes UTC; `compareInstants`; `filter.property.test.ts` |
| Tags come from `data/authority/tags.yaml` | `bun run validate` |
| Commit and PR titles are Conventional Commits with lowercase subjects | commitlint (lefthook) and the `PR Title` check |
| Never guess identifiers, dates, DOIs, or ISBNs | Judgment: `docs/editorial-policy.md` |
