---
name: verify-montessorians
description: Launch The Montessorians site locally and drive it like a visitor with agent-browser and curl, to prove a change to the directory, a record page, the contribute form, the reconciliation API, or the data exports. Use when a change needs evidence beyond `bun run verify:ui`.
---

# Verify The Montessorians

`bun run verify:ui` proves pages load. This skill proves features work: it launches one instance you own, checks it, drives a feature the way a visitor would, and keeps the evidence. The feature recipes are in [features/README.md](features/README.md). Read the index, then the file for the feature you changed.

The surface is the website at `apps/app` (Next.js). The second surface is HTTP: `/api/reconcile`, `/api/submit`, `/data/*`, `/id/*`. There is no database: the site is built from `data/*.yaml` at launch.

## Launch

```sh
.agents/skills/verify-montessorians/scripts/control.sh launch
```

Requires Python 3.9+, lsof and curl. It runs the same steps as `bun run dev:port` (generate content from `data/`, then `next dev`) on `VERIFY_PORT` (default 3010), and returns once `/maria-montessori` renders. It refuses a port something else already serves. Set `VERIFY_PORT=3020` to run beside your own dev server, but only one `next dev` can run per checkout, so a second checkout needs a `git worktree`.

Env comes from `apps/app/.env.schema` through Varlock. Never open or print `.env.local`. With no `.env.local` (a cloud session), the site runs and `/api/submit` answers 503 "Submissions are not configured".

## Doctor

```sh
.agents/skills/verify-montessorians/scripts/control.sh doctor
```

Read-only. It checks that this run's server holds the port, that content was generated at launch and `data/` hasn't changed since, that a record page and `/api/reconcile` answer, and prints the commit. Run it first, and again whenever anything looks off. Drive nothing it fails on.

## Drive

Use agent-browser from the repo's own install, in a session of your own:

```sh
export PATH="$PWD/node_modules/.bin:$PATH" AGENT_BROWSER_SESSION="verify-$(date +%s)"
agent-browser set viewport 375 812        # phone; 1280 800 for desktop
agent-browser open http://localhost:3010/discover
agent-browser snapshot -i                 # roles and names to drive by
agent-browser find role button click --name "Submit for review"
agent-browser find label "Full name" fill "Verification Probe"
```

Drive by role and accessible name (`find role`, `find label`), never by CSS class or position: the classes are Tailwind utilities that change with styling. Use curl for the HTTP surface.

**Never let `/api/submit` reach GitHub.** A valid submission opens a real issue when the GitHub App is configured. Before submitting a valid form, mock the endpoint in the browser:

```sh
agent-browser network route "**/api/submit" --body '{"number":0,"url":"https://example.invalid/verification-mock"}'
```

Prove the mock held: `grep -c "POST /api/submit" ".verify/server-3010/server.log"` must print 0 after the valid submit. Send only invalid bodies to the real endpoint with curl.

## Evidence

Put everything for one run in `.verify/<run>/<feature>/` (git ignores `.verify`). For each step keep the action and the state it produced, not only the last screen:

- `agent-browser snapshot > <step>.aria.txt` for the accessibility tree, which is what you assert on.
- `agent-browser screenshot --full "$PWD/.verify/<run>/<feature>/<step>.png"` for a person to look at. Give an absolute path: a relative one such as `.verify/x.png` is read as a CSS selector, and the image lands in `~/.agent-browser/tmp/screenshots/` instead.
- For HTTP, the command, status code, and the body or the part you assert on.
- `agent-browser errors` and `agent-browser console` after the run. The `[Agentation]` warnings are the dev toolbar and can be ignored.

Check side effects as well as the screen: the server log for requests that should or shouldn't happen, and the generated files under `apps/app/lib/content/` when a data change is the subject.

## Cleanup

```sh
agent-browser close
.agents/skills/verify-montessorians/scripts/control.sh stop
```

`stop` ends only the process group `launch` started, never a process by name, and leaves `.verify/` in place. The session leader checks the launch record, log and TCP listener before signaling its own group. If ownership or shutdown cannot be confirmed, keep the evidence in `.verify/server-<port>/` and investigate before retrying. Never kill a PID from a stale record. Successful stops archive the directory under `.verify/stopped-<run>/`.

## Helpers

- `scripts/control.sh launch|doctor|stop`, shown above.
- `bun run verify:ui -- http://localhost:3010 <paths>`: the page smoke test, for every page you touched.
- For slow phones and widths, devkit's `browser-qa` skill (Karel runs it).
