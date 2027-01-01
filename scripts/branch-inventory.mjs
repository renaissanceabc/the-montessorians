import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const host = "github.com";
const repo = "renaissanceabc/the-montessorians";
const sha = /^[0-9a-f]{40}$/u;
const owner = "Activity and ownership unverified";
const valid = (value) => value === String(value) && sha.test(value);

const run = (command, args) => {
  try {
    return execFileSync(command, args, {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
      env: {
        ...process.env,
        GIT_NO_LAZY_FETCH: "1",
        GIT_OPTIONAL_LOCKS: "0",
        GIT_NO_REPLACE_OBJECTS: "1",
      },
    });
  } catch {
    return null;
  }
};

const git = (...args) => run("git", ["-c", "core.fsmonitor=false", ...args]);

const api = (endpoint, paginate = false) => {
  const result = run("gh", [
    "api",
    "--hostname",
    host,
    "--method",
    "GET",
    ...(paginate ? ["--paginate", "--slurp"] : []),
    `repos/${repo}${endpoint}`,
  ]);

  if (!result) {
    throw new Error("Incomplete inventory");
  }

  const data = JSON.parse(result);

  if (!paginate) {
    return data;
  }

  if (!Array.isArray(data) || !data.length || !data.every(Array.isArray)) {
    throw new Error("Incomplete inventory");
  }

  return data.flat();
};

const heads = () => {
  const rows = api("/branches?per_page=100", true);

  const refs = new Map(
    rows.map(({ name, commit, protected: guarded }) => [name, { tip: commit.sha, guarded }])
  );

  if (refs.size !== rows.length || rows.some((row) => !row.name || !valid(row.commit.sha))) {
    throw new Error("Incomplete inventory");
  }

  return refs;
};

const ancestor = (a, b) => git("merge-base", "--is-ancestor", a, b) === "";

const evidence = (pr, refs, holds, contains) => {
  if (pr.state === "open" && pr.merged_at === null) {
    return "open";
  }

  if (pr.state !== "closed" || !Date.parse(pr.closed_at)) {
    return "unknown";
  }

  if (pr.merged_at === null) {
    return "closed-unmerged";
  }

  const merge = pr.merge_commit_sha;
  const base = refs.get(pr.base.ref)?.tip;

  if (!Date.parse(pr.merged_at) || !valid(merge) || !valid(base) || !contains(merge, base)) {
    holds.push("Merge unreachable or base evidence unavailable");

    return "unknown";
  }

  if (!contains(pr.head.sha, merge)) {
    holds.push("Possible squash or rebase, head ancestry unverified");
  }

  return "merged";
};

export const classify = (name, refs, pulls, defaultBranch, contains = ancestor) => {
  const { tip, guarded } = refs.get(name);
  const holds = [owner];

  if (name === defaultBranch) {
    holds.push("Default branch");
  }

  if (
    ["main", "develop"].includes(name) ||
    /^(?:shared|release|production|staging)(?:\/|$)/u.test(name)
  ) {
    holds.push("Shared branch");
  }

  if (guarded !== false) {
    holds.push(guarded ? "Protected" : "Protection unknown");
  }

  const matches = pulls.filter((pr) => pr.head.ref === name);
  const local = matches.filter((pr) => pr.head.repo?.full_name === repo);

  if (matches.length !== local.length) {
    holds.push("Fork or missing source repository");
  }

  if (pulls.some((pr) => pr.state === "open" && pr.base.ref === name)) {
    holds.push("Open PR targets branch");
  }

  if (local.some((pr) => ![defaultBranch, "develop", "main"].includes(pr.base.ref))) {
    holds.push("Possible stacked PR");
  }

  const exact = local.filter((pr) => pr.head.sha === tip);
  let state = "unknown";

  if (!matches.length) {
    state = "absent";
  } else if (local.length && local.every((pr) => valid(pr.head.sha))) {
    if (exact.length !== local.length) {
      state = "moved/reused";
    } else if (exact.length === 1) {
      state = evidence(exact[0], refs, holds, contains);
    } else {
      holds.push("Multiple PRs at this head");
    }
  }

  if (local.some((pr) => pr.state === "open")) {
    holds.push("Open PR");
  }

  if (state === "unknown") {
    holds.push("Incomplete or ambiguous PR evidence");
  }

  if (state !== "merged") {
    holds.push("No unique verified merge");
  }

  return {
    name,
    tip,
    state,
    holds,
    prs: local.map((pr) => ({
      number: pr.number,
      head: pr.head.sha,
      base: pr.base.ref,
      baseTip: refs.get(pr.base.ref)?.tip ?? null,
      merge: pr.merged_at ? pr.merge_commit_sha : null,
    })),
  };
};

export const snapshot = (info, before, pulls, refs) => {
  if (
    info.full_name !== repo ||
    !refs.has(info.default_branch) ||
    before.size !== refs.size ||
    [...refs].some(
      ([name, row]) =>
        before.get(name)?.tip !== row.tip || before.get(name)?.guarded !== row.guarded
    ) ||
    new Set(pulls.map((pr) => pr.number)).size !== pulls.length ||
    pulls.some(
      (pr) =>
        !Number.isInteger(pr.number) ||
        !pr.head?.ref ||
        !pr.base?.ref ||
        pr.base.repo?.full_name !== repo
    )
  ) {
    throw new Error("Incomplete inventory");
  }

  return [...refs.keys()].map((name) => classify(name, refs, pulls, info.default_branch));
};

export const worktrees = (raw, read = git) => {
  if (!raw?.endsWith("\0\0")) {
    return null;
  }

  return raw
    .slice(0, -2)
    .split("\0\0")
    .map((record, index) => {
      const [location, ...fields] = record.split("\0");
      const field = (key) => fields.find((item) => item.startsWith(key))?.slice(key.length);
      const branch = field("branch refs/heads/") ?? null;
      const holds = [owner, "Linked checkout"];

      if (!branch) {
        holds.push("Detached or bare");
      }

      if (fields.some((item) => item === "locked" || item.startsWith("locked "))) {
        holds.push("Locked");
      }

      if (fields.some((item) => item.startsWith("prunable"))) {
        holds.push("Missing checkout");
      }

      const status = read(
        "-C",
        location.slice(9),
        "status",
        "--porcelain=v1",
        "-z",
        "--ignored",
        "--untracked-files=normal",
        "--ignore-submodules=none"
      );

      if (status === null) {
        holds.push("Status unavailable");
      } else if (status) {
        holds.push("Tracked, untracked or ignored changes");
      }

      return { id: index + 1, branch, tip: field("HEAD ") ?? null, holds };
    });
};

export const branches = (raw, trees, rows, read = git) => {
  if (raw === null) {
    return null;
  }

  const complete = read("rev-parse", "--is-shallow-repository")?.trim() === "false";

  return raw
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [name, tip, upstream, source, ref] = line.split("\t");
      const holds = [owner];

      if (!trees) {
        holds.push("Checkout inventory unavailable");
      }

      holds.push(
        ...(trees ?? []).filter((tree) => tree.branch === name).flatMap((tree) => tree.holds)
      );

      const tracked = upstream && read("rev-parse", "--verify", upstream)?.trim();
      let ahead = null;
      let behind = null;

      if (valid(tracked)) {
        const counts =
          complete && read("rev-list", "--left-right", "--count", `${tip}...${tracked}`);

        if (!complete) {
          holds.push("Shallow or unverified history");
        }

        if (counts) {
          [ahead, behind] = counts.trim().split("\t").map(Number);
        }

        if (
          source !== "origin" ||
          !rows?.some((row) => `refs/heads/${row.name}` === ref && row.tip === tracked)
        ) {
          holds.push("Stale or unverified upstream");
        }
      }

      if (ahead === null) {
        holds.push("Missing upstream or unknown divergence");
      }

      if (ahead > 0) {
        holds.push("Ahead of locally recorded upstream");
      }

      const remoteRow = rows?.find((row) => row.name === name);

      if (remoteRow) {
        holds.push(...remoteRow.holds.slice(1));
      }

      if (remoteRow?.tip !== tip) {
        holds.push("No matching live remote tip");
      }

      return { name, tip, upstream: upstream || null, ahead, behind, holds: [...new Set(holds)] };
    });
};

const main = () => {
  if (process.argv.length !== 2) {
    throw new Error("Incomplete inventory");
  }

  const origin = git("remote", "get-url", "origin")
    ?.trim()
    .replace(/\.git$/u, "");

  if (![`https://${host}/${repo}`, `git@${host}:${repo}`].includes(origin)) {
    throw new Error("Incomplete inventory");
  }

  let rows = null;

  try {
    rows = snapshot(api(""), heads(), api("/pulls?state=all&per_page=100", true), heads());
  } catch {
    process.exitCode = 1;
  }

  const trees = worktrees(git("worktree", "list", "--porcelain", "-z"));

  const local = branches(
    git(
      "for-each-ref",
      "--format=%(refname:strip=2)%09%(objectname)%09%(upstream)%09%(upstream:remotename)%09%(upstream:remoteref)",
      "refs/heads"
    ),
    trees,
    rows
  );

  if (!local || !trees) {
    process.exitCode = 1;
  }

  console.log(
    JSON.stringify(
      {
        observedAt: new Date().toISOString(),
        policy:
          "Hold every entry. Null inventories are unknown. Verify fresh evidence and ownership and obtain separate authorization before any action.",
        remote: rows,
        local,
        worktrees: trees,
      },
      null,
      2
    )
  );
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch {
    console.error(
      "Inventory unavailable. Run without arguments in the repository with a verified origin."
    );
    process.exitCode = 1;
  }
}
