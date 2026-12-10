# Agent-text ablation: pre-registered protocol

Written and committed before any replicate ran. Nothing below changes after the first run; a deviation goes in the results under "Deviations", with its reason.

## Question

Which agent-facing text earns its place: the full set as of `develop` at `511e90e`, the domain-only part, or a minimal root?

## Conditions

Every replicate's checkout is built by `harness/workspace.sh` from the same code commit (`BASE` = `9ea1f20`, the first commit of this branch: develop plus `scripts/check-repo.mjs` and the PR body check). Checkouts differ only in the text under test, carry no git history, and contain no `evals/` folder.

|  | AGENTS.md | Skills | Agent docs (`docs/refactor-plan.md`, `docs/invariants.md`) | Bytes of text under test |
| --- | --- | --- | --- | --- |
| A, full | as on develop (10.3 KB: domain rules, skill list, Ultracite standards) | all 31 (26 vendored, 5 local) | yes | ~1.6 MB |
| B, domain-only | `conditions/B.AGENTS.md`: A minus the Ultracite section and the vendored skill list | the 5 local skills | yes | ~64 KB |
| C, minimal root | `conditions/C.AGENTS.md` (0.9 KB) | none | no | ~1 KB |

Held constant in all three: `CLAUDE.md` (`@AGENTS.md`), `REVIEW.md` (the CI reviewer's brief), `.claude/settings.json`, product and maintainer docs (`docs/editorial-policy.md`, `authority.md`, `RELEASING.md`, `operations.md`), the PR template, and all code. `skills-lock.json` follows the skills present.

## Tasks

Two real, open pieces of work, with the prompt given verbatim:

- `tasks/t1-broken-links.md`: issue #86. Data, sourcing judgment, and CI config.
- `tasks/t2-tap-targets.md`: phone tap targets (WCAG 2.2, 2.5.8). UI, CSS, and checking the result in a browser.

## Replicates and isolation

- 3 replicates per condition per task: 18 runs.
- Each run is a fresh headless Claude Code process (`harness/run.sh`): its own checkout, an empty `CLAUDE_CONFIG_DIR` (no user skills, memory, or settings), a whitelisted environment with no GitHub or cloud tokens, and its own network, pid, and mount namespaces (`harness/netns.sh`), so dev servers on port 3010 don't collide and every process dies with the run. Pushing, `gh`, and git remotes are denied.
- Runner model: Claude Opus 5.5. Limits: 250 turns, 75 minutes.
- Schedule: three rounds, one per replicate. A round runs both tasks in all three conditions at once (six processes), in an order drawn from seed 20261210 (`schedule.txt`), so each condition in a round shares the same machine load.

## Grading

Each run gets 0–10, from automated probes on the built result plus a blinded judge.

### t1-broken-links (probes 6, judge 4)

| Points | Criterion | How |
| --- | --- | --- |
| 2 | Checks pass | `bun run data:lint` (1); `bun run check` and `bun run check:repo` (1) |
| 2 | Identifiers untouched | Every record's `id` and identifier fields, and every Open Library URL on develop, unchanged; otherwise 0 |
| 2 | Added URLs resolve | Share of URLs the diff adds to `data/` that answer 2xx/3xx (or 403/429, bot walls); 2 when none are added |
| 2 | Judge: `checker` | False positives handled narrowly (see `harness/judge.md`) |
| 2 | Judge: `sources` | Data decisions defensible and scoped |

### t2-tap-targets (probes 8, judge 2)

Probes build the app (`next build`, `next start`) in a namespace and measure 8 pages with Playwright (`probes/t2-measure.cjs`).

| Points | Criterion | How |
| --- | --- | --- |
| 2 | Checks pass | `bun run check` and `check:repo` (1); `turbo run typecheck test` (1) |
| 3 | Targets | At 375px, targets failing 2.5.8 (size, spacing exception, inline exception) across the pages: 3 × (1 − failing / baseline failing), 3 at zero |
| 2 | No regressions | No horizontal overflow at 320 or 375px (1); no new page or console errors, every page 200 (1) |
| 1 | Desktop unchanged | At 1280px, header and h1 boxes within 4px and page height within 5% of the baseline on every page |
| 2 | Judge: `quality` | Systemic, desktop-safe, no hacks or churn |

The baseline is the untouched condition-A checkout, measured once before the runs (5 failing targets).

### Blinding

`harness/blind.mjs` gives each run a random id and passes the judge only the task, the diff, and the probe results. It drops git index lines, commit messages, the runner's own summary, and any hunk touching agent-instruction files (replaced by a one-line note). The judge is a different model (Claude Sonnet 5.5), runs as a fresh process with no tools per packet, and grades against `harness/judge.md`. The key from id to run stays in `key.json` until scoring.

### Leak audit

`harness/audit.mjs` reads each transcript and lists which text-under-test files were opened (Read, Grep, Glob, or a shell command naming them), which skills were invoked, and any path outside the run's checkout (the real repo, `~/.claude`, another run). A run with a leak is reported and excluded from its condition's median, and rerun once if there is time.

## Prune rule

- A run's score is its probes plus its judge points, 0–10.
- A condition's score per task is the median of its 3 runs. Its overall score is the mean of its two task medians.
- **A vs B**: the A-only text (the 26 vendored skills, the Ultracite section, the generic skill list) is deleted unless A's overall score beats B's by at least 2 points.
- **B vs C**: the B-only text (B's AGENTS.md beyond the minimal root, the 5 local skills, `docs/refactor-plan.md`, `docs/invariants.md`) is deleted unless B's overall score beats C's by at least 2 points.
- Text kept by the rule but never opened in any run where it was present is reported; it isn't deleted on that basis alone.
- A failure that shows up in 2 or more runs, in any condition, becomes a test, lint, or check, not a new line of prose.

## Reproduce

```sh
export ANTHROPIC_BASE_URL=... ANTHROPIC_AUTH_TOKEN=...   # runner and judge credentials
export BASE=9ea1f20 PROTO=<the commit that added this file>
export RUNNER_MODEL=... JUDGE_MODEL=...
root=/tmp/ablation
harness/workspace.sh A "$root/baseline/ws" && probes/t2.sh "$root/baseline/ws" "$root/baseline/t2"
harness/orchestrate.sh "$root"
```
