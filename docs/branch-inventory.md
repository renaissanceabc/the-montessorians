# Branch inventory

From a trusted checkout of this repository, use Node 22 or later, current Git and an authenticated GitHub CLI with read access. The command accepts no arguments. It checks the GitHub origin, reads GitHub metadata and local Git state, and prints JSON to standard output. It never fetches Git objects, refreshes tracking refs, prunes, deletes or changes settings.

```sh
node scripts/branch-inventory.mjs
```

Keep the report local. It includes branch names, upstream refs and full commit IDs. Worktrees have temporary numbers in Git listing order. Paths, changed filenames, lock reasons and account names are omitted. A PR author or merger, including a bot, does not establish current ownership.

**Every entry is on hold.** Confirm the current owner, ongoing work, branch protections, dependent PRs and exact tips again immediately before considering a change. Obtain separate authorization for any action. The report has no action mode.

## Reading the report

- `remote` lists current GitHub branches. The command reads all pages of branches before and after reading all PR pages. A changed branch snapshot, duplicate records or a failed request makes the remote inventory unknown. These reads are not atomic and can go stale immediately.
- `local` lists local heads and counts commits ahead of and behind the locally recorded upstream. Counts stay unknown in shallow clones or when Git cannot verify the history. Warnings from every linked checkout of the branch are combined. Check stale upstream warnings before interpreting counts. A branch can have a different upstream name or no live counterpart.
- `worktrees` lists linked checkouts including the primary checkout. A dirty status includes tracked edits, untracked files and ignored files such as build products. Locked, detached and unreadable checkouts remain on hold.

A null inventory or nonzero exit means collection failed in whole or part. Check the origin, tools and read access. Missing local history, including shallow or partial clones, can prevent ancestry verification even when GitHub reports a merge.

| Remote state | Evidence |
| --- | --- |
| `merged` | A single same-repository PR matches the entire head SHA, has a merge timestamp and its recorded merge commit is reachable from the current target branch tip. If the head cannot be traced into that commit, squash or rebase equivalence remains unverified. |
| `closed-unmerged` | The matching PR closed without a merge. |
| `open` | The matching PR remains open. |
| `absent` | No PR has this head branch name. |
| `moved/reused` | At least one same-repository PR records a different full head SHA for the name. |
| `unknown` | Evidence is missing or ambiguous, including fork-only matches and multiple PRs at the same tip. |

Run the synthetic fixtures offline from the repository root.

```sh
node --test --test-concurrency=1 scripts/branch-inventory.test.mjs
```
