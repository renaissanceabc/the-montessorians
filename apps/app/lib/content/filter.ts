import type { getProfilesOptions } from "@/lib/types";

import type { ProfileSummary } from "./types";

// Pure, isomorphic filtering/sorting over an in-memory profile list. Shared by
// the server content layer (getProfiles) and the client discover page.

/**
 * Order two ISO 8601 timestamps by the instant they name. `addedAt` comes from
 * git with each committer's UTC offset, so comparing the strings misorders
 * "2026-01-01T09:00:00+02:00" (07:00Z) after "2026-01-01T08:00:00Z".
 */
export const compareInstants = (a: string, b: string): number => Date.parse(a) - Date.parse(b);

const splitList = (value: string | undefined) => (value ?? "").split(",").filter(Boolean);

const sortProfiles = <T extends ProfileSummary>(
  list: T[],
  orderBy: NonNullable<getProfilesOptions["orderBy"]>,
  sortBy: NonNullable<getProfilesOptions["sortBy"]>
): T[] => {
  const dir = sortBy === "asc" ? 1 : -1;

  return list.toSorted((a, b) => {
    if (orderBy === "alphabetical") {
      return a.name.localeCompare(b.name) * dir;
    }

    if (orderBy === "contributions") {
      const diff = a.contributionCount - b.contributionCount;

      return diff === 0 ? a.name.localeCompare(b.name) : diff * dir;
    }

    // "latest" / "trending" → by when the profile was added, ties A–Z either way.
    // The default "Recently added" order puts pinned people first.
    if (sortBy === "desc" && a.pinned !== b.pinned) {
      return a.pinned ? -1 : 1;
    }

    return compareInstants(a.addedAt, b.addedAt) * dir || a.name.localeCompare(b.name);
  });
};

const COMBINING_MARKS = /[̀-ͯ]/gu;

/** Lowercase and strip accents, so "jose" finds "José". */
export const normalizeSearch = (s: string): string =>
  s.normalize("NFKD").replaceAll(COMBINING_MARKS, "").toLowerCase().trim();

/** How well a profile matches a search: by name first, then by anything else. */
type SearchRank = "name" | "other" | null;

const nameFields = (p: ProfileSummary): (string | null)[] => [
  p.name,
  p.nameAuthorized,
  ...p.nameVariants,
];

const otherFields = (p: ProfileSummary): (string | null | undefined)[] => [
  p.tagline,
  ...p.tags.map((t) => t.label),
  ...[...p.schools, ...p.affiliations].flatMap((ref) => [
    ref.organizationName,
    ref.organizationShortName,
    ...(ref.organizationNameVariants ?? []),
  ]),
];

const includesQuery = (q: string) => (field: string | null | undefined) =>
  Boolean(field && normalizeSearch(field).includes(q));

const WHITESPACE = /\s+/u;

export const searchRank = (profile: ProfileSummary, query: string): SearchRank => {
  const q = normalizeSearch(query);

  if (!q) {
    return "name";
  }

  const names = nameFields(profile);
  const others = otherFields(profile);

  if (names.some(includesQuery(q))) {
    return "name";
  }

  if (others.some(includesQuery(q))) {
    return "other";
  }

  // "montessori physician" or "ma cellist": every word has to match, but each
  // may match a different field.
  const words = q.split(WHITESPACE);

  if (words.length < 2) {
    return null;
  }

  if (words.every((word) => names.some(includesQuery(word)))) {
    return "name";
  }

  if (words.every((word) => [...names, ...others].some(includesQuery(word)))) {
    return "other";
  }

  return null;
};

export const filterAndSortProfiles = <T extends ProfileSummary>(
  list: T[],
  options: getProfilesOptions = {}
): T[] => {
  const {
    orderBy = "latest",
    sortBy = "desc",
    search,
    tags,
    kind,
    roles,
    organizations,
    minContributions,
    limit,
  } = options;

  let out = list;

  if (kind) {
    out = out.filter((p) => p.kinds.includes(kind));
  }

  // Search matches names (including authorized names and variants), taglines,
  // tag labels, and organization names. Name matches rank first.
  const ranks = new Map<string, SearchRank>();

  if (search) {
    for (const p of out) {
      ranks.set(p.slug, searchRank(p, search));
    }

    out = out.filter((p) => ranks.get(p.slug) !== null);
  }

  const wantedTags = splitList(tags);

  if (wantedTags.length > 0) {
    out = out.filter((p) => p.tags.some((t) => wantedTags.includes(t.slug)));
  }

  const wantedRoles = splitList(roles);

  if (wantedRoles.length > 0) {
    out = out.filter((p) => p.roles.some((r) => wantedRoles.includes(r)));
  }

  const wantedOrgs = splitList(organizations);

  if (wantedOrgs.length > 0) {
    out = out.filter((p) =>
      [...p.affiliations, ...p.schools].some((a) => wantedOrgs.includes(a.organization))
    );
  }

  if (minContributions && minContributions > 0) {
    out = out.filter((p) => p.contributionCount >= minContributions);
  }

  out = sortProfiles(out, orderBy, sortBy);

  if (search) {
    // Stable: the chosen sort order holds within each group.
    out = [
      ...out.filter((p) => ranks.get(p.slug) === "name"),
      ...out.filter((p) => ranks.get(p.slug) === "other"),
    ];
  }

  if (limit && limit > 0) {
    out = out.slice(0, limit);
  }

  return out;
};
