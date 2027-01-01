import { spawnSync } from "node:child_process";

// With no Git creation date, the generator uses the profile's mtime. Turbo
// hashes bytes only. A staged addition or ignored file can also lack history.
export const hasCleanData = (cwd) => {
  const result = spawnSync(
    "git",
    [
      "--no-optional-locks",
      "status",
      "--porcelain",
      "--untracked-files=all",
      "--ignored",
      "--",
      "data",
    ],
    { cwd }
  );

  return result.status === 0 && result.stdout.length === 0;
};

// Only prose at byte zero, before any token. Keep line breaks, directives,
// examples, triple slashes, block comments and all subsequent bytes intact.
const HEADER = /^(?:\/\/ [A-Za-z][A-Za-z ,.'()/-]*\n)+/u;

const DIRECTIVE =
  /disable|enable|ignore|doctest|example|region|pragma|format|lint|coverage|prettier|istanbul|biome|bun build/iu;

export const normalizeHeader = (bytes) => {
  const source = bytes.toString("utf-8");
  const header = HEADER.exec(source)?.[0];

  if (!header || DIRECTIVE.test(header) || !bytes.equals(Buffer.from(source))) {
    return null;
  }

  return header.replaceAll(/[^\n]/gu, "") + source.slice(header.length);
};
