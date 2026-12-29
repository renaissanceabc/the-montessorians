import { dump, load, YAMLException } from "js-yaml";
import { z } from "zod";

import {
  CONTRIBUTION_TYPES,
  CONTRIBUTOR_ROLES,
  LINK_TYPES,
  SOURCE_TYPES,
} from "@/lib/content/types";
import { githubIssueUrl } from "@/lib/url";
import { toTitleCase } from "@/lib/utils";

const COMBINING_MARKS_REGEX = /[̀-ͯ]/gu;
const NON_ALPHANUMERIC_RUN_REGEX = /[^a-z0-9]+/gu;
const EDGE_HYPHENS_REGEX = /^-|-$/gu;
const EMPTY_STRING_KEY_REGEX = /^(?<key>\w+): ''$/gmu;
const BACKTICK_RUN_REGEX = /`+/gu;

// A letter from a script other than Latin, which slugify drops.
const NON_LATIN_LETTER_REGEX = /(?!\p{Script=Latin})\p{L}/u;
const HTTP_URL_REGEX = /^https?:\/\//iu;

// Line breaks in every form CommonMark and YAML recognize.
const LINE_BREAKS_REGEX = /[\n\v\f\r\u0085\u2028\u2029]+/gu;

// A "suggest a Montessorian" submission. Shared by the contribute form (client)
// and /api/submit (server), and mirrors profile.schema.json — minus `id`, which
// maintainers assign when they accept the submission.

// Optional free text: trimmed, and a blank answer counts as not given.
const optionalText = (max?: number) =>
  (max ? z.string().trim().max(max) : z.string().trim())
    .optional()
    .transform((t) => (t === "" ? undefined : t));

const URL_MESSAGE = "Enter a full link, starting with https://";

// The schemas' url pattern is `^https?://`, so an uppercase scheme ("HTTPS://") is lowercased here.
const url = z
  .string()
  .trim()
  .url(URL_MESSAGE)
  .regex(HTTP_URL_REGEX, URL_MESSAGE)
  .transform((link) => link.replace(HTTP_URL_REGEX, (scheme) => scheme.toLowerCase()));

const schoolRef = z.object({
  // A new organization's name is written outside the YAML block, in a comment and in
  // the issue's Markdown, so it has to stay on one line.
  name: z
    .string()
    .transform((name) => name.replaceAll(LINE_BREAKS_REGEX, " "))
    .pipe(z.string().trim().min(2)),
  /** Existing organization slug; omitted for a new organization */
  organization: z.string().optional(),
});

// Only affiliations have a role: profile.schema.json's schools entries don't.
const affiliationRef = schoolRef.extend({ role: optionalText(120) });

interface CrossFieldInput {
  kinds?: string[];
  roles?: string[];
  sources?: { type?: string; url?: string; note?: string }[];
}

/**
 * Checks that span fields. Exported because zod skips object refinements while
 * any field is invalid; the form runs these itself so every problem shows at once.
 */
export const crossFieldIssues = (value: CrossFieldInput) => {
  const issues: { path: (string | number)[]; message: string }[] = [];

  if (value.kinds?.includes("contributor") && !value.roles?.length) {
    issues.push({ message: "Pick at least one role", path: ["roles"] });
  }

  for (const [i, source] of (value.sources ?? []).entries()) {
    const personal = source.type === "personal-knowledge";

    if (personal ? !source.note?.trim() : !source.url?.trim()) {
      issues.push({
        message: personal ? "Tell us how you know them" : "Add a link to the source",
        path: ["sources", i],
      });
    }
  }

  return issues;
};

export const submissionSchema = z
  .object({
    affiliations: z.array(affiliationRef).optional(),
    bio: optionalText(1000),
    contributions: z
      .array(
        z.object({
          title: z.string().trim().min(1),
          type: z.enum(CONTRIBUTION_TYPES).default("other"),
        })
      )
      .optional(),
    education_notes: optionalText(1000),
    kinds: z
      .array(z.enum(["alum", "contributor"]))
      .min(1, "Pick at least one")
      .max(2),
    links: z.array(z.object({ type: z.enum(LINK_TYPES), url })).optional(),
    montessori_notes: optionalText(1000),
    name: z.string().trim().min(2, "Add their full name").max(120),
    notable_achievements: z.array(z.string().trim().min(1)).optional(),
    quotes: z.array(z.string().trim().min(1)).optional(),
    roles: z.array(z.enum(CONTRIBUTOR_ROLES)).optional(),
    schools: z.array(schoolRef).optional(),
    sources: z
      .array(
        z.object({
          note: optionalText(300),
          type: z.enum(SOURCE_TYPES),
          url: url.optional(),
        })
      )
      .min(1, "Tell us how you know"),
    tagline: z
      .string()
      .trim()
      .min(3, "Add a short tagline")
      .max(100, "Keep the tagline under 100 characters")
      .refine((t) => !t.endsWith("."), "Taglines don't end with a period"),
    tags: z.array(z.string().trim().min(1)).min(1, "Add at least one tag").max(8),
  })
  .superRefine((value, ctx) => {
    for (const issue of crossFieldIssues(value)) {
      ctx.addIssue({ code: "custom", ...issue });
    }
  });

export type Submission = z.infer<typeof submissionSchema>;

export const slugify = (name: string) =>
  name
    .normalize("NFKD")
    .replaceAll(COMBINING_MARKS_REGEX, "")
    .toLowerCase()
    .replaceAll(NON_ALPHANUMERIC_RUN_REGEX, "-")
    .replaceAll(EDGE_HYPHENS_REGEX, "");

/** New organizations named in a submission, which maintainers add to data/organizations. */
export const newOrganizations = (s: Submission): string[] =>
  [...(s.schools ?? []), ...(s.affiliations ?? [])].flatMap((o) =>
    o.organization ? [] : [o.name]
  );

/** A school or affiliation as written in profile YAML. */
interface OrganizationYamlRef {
  organization: string;
  role?: string;
}

const toRefs = (refs: Submission["schools"] | Submission["affiliations"]) =>
  refs?.map((r) => {
    const ref: OrganizationYamlRef = { organization: r.organization ?? slugify(r.name) };

    if ("role" in r && r.role) {
      ref.role = r.role;
    }

    return ref;
  });

type Source = Submission["sources"][number];

/** A source with its keys in profile YAML order (type, url, note); unset keys are left out. */
const toYamlSource = (src: Source) =>
  Object.fromEntries(
    [
      ["type", src.type],
      ["url", src.url],
      ["note", src.note],
    ].filter(([, v]) => v !== undefined)
  );

/** A value in the profile YAML document. */
type ProfileYamlValue =
  | Submission[keyof Submission]
  | OrganizationYamlRef[]
  | ReturnType<typeof toYamlSource>[]
  | string
  | string[];

/** The profile YAML a maintainer would commit, minus the id. */
// Shown even when empty in a draft, so the YAML editor lists what's required.
const DRAFT_REQUIRED_KEYS = new Set(["name", "tagline", "tags"]);

/**
 * The profile YAML for a submission. With `draft`, it accepts an incomplete
 * submission: required fields stay as blank keys instead of being dropped.
 */
export const submissionToYaml = (s: Submission, { draft = false } = {}): string => {
  const isAlum = s.kinds.includes("alum");
  const isContributor = s.kinds.includes("contributor");

  // Entries, not an object literal: the YAML keeps the profile files' field order.
  const entries: [string, ProfileYamlValue][] = [
    ["name", s.name],
    ["slug", slugify(s.name)],
  ];

  if (isContributor) {
    entries.push(["kind", isAlum ? ["alum", "contributor"] : "contributor"], ["roles", s.roles]);
  }

  entries.push(["tagline", s.tagline], ["bio", s.bio], ["tags", s.tags.map(slugify)]);

  if (isAlum) {
    entries.push(
      ["education", ["montessori"]],
      ["education_notes", s.education_notes],
      ["schools", toRefs(s.schools)]
    );
  }

  entries.push(
    ["montessori_notes", isContributor ? s.montessori_notes : undefined],
    ["affiliations", toRefs(s.affiliations)],
    ["contributions", isContributor ? s.contributions : undefined],
    ["notable_achievements", isAlum ? s.notable_achievements : undefined],
    ["quotes", s.quotes],
    ["sources", s.sources.map(toYamlSource)],
    [
      "verification",
      s.sources.some((src) => src.type === "personal-knowledge") ? "reported" : undefined,
    ],
    ["status", "provisional"],
    ["links", s.links]
  );

  const clean = Object.fromEntries(
    entries.filter(
      ([key, v]) =>
        (draft && DRAFT_REQUIRED_KEYS.has(key)) ||
        (v !== undefined && !(Array.isArray(v) && v.length === 0))
    )
  );

  const added = newOrganizations(s);

  const note = added.length
    ? `# New organizations for maintainers to add: ${added.join(", ")}\n`
    : "";

  // Blank strings read better as empty keys (`name:`) than as `name: ''`.
  const body = dump(clean, { lineWidth: 120 }).replaceAll(EMPTY_STRING_KEY_REGEX, "$<key>:");

  return `id: # assigned by maintainers (bun run id:next)\n${body}${note}`;
};

/** A node of a parsed YAML document (js-yaml's default schema). */
export type YamlNode = string | number | boolean | null | Date | Uint8Array | YamlNode[] | YamlMap;

/** A YAML mapping. */
export interface YamlMap {
  [key: string]: YamlNode;
}

const isYamlMap = (node: YamlNode | undefined): node is YamlMap =>
  node instanceof Object &&
  !Array.isArray(node) &&
  !(node instanceof Date) &&
  !(node instanceof Uint8Array);

/** A field of a mapping; other nodes (scalars, lists) have no fields. */
const fieldOf = (node: YamlNode | undefined, key: string): YamlNode | undefined =>
  isYamlMap(node) ? node[key] : undefined;

/**
 * Parse YAML typed into the form's YAML mode back into a submission. Slugs not
 * in `knownOrganizations` are treated as new organizations.
 */
export const yamlToSubmission = (text: string, knownOrganizations = new Map<string, string>()) => {
  // SAFETY: with js-yaml's default schema, load() only produces strings, numbers,
  // booleans, null, Dates, Uint8Arrays (!!binary), arrays, and plain objects.
  const loaded = load(text) as YamlNode | undefined;
  const doc: YamlMap = isYamlMap(loaded) ? loaded : {};
  const kind = doc.kind === undefined ? "alum" : doc.kind;

  const fromRefs = (refs: YamlNode | undefined) =>
    Array.isArray(refs)
      ? refs.map((ref) => {
          const organization = fieldOf(ref, "organization");
          const slug = z.string().safeParse(organization).data ?? "";
          const known = knownOrganizations.get(slug);

          return {
            name: known ?? toTitleCase(slug.replaceAll("-", " ")),
            organization: known ? slug : undefined,
            role: fieldOf(ref, "role"),
          };
        })
      : undefined;

  return {
    ...doc,
    affiliations: fromRefs(doc.affiliations),
    kinds: Array.isArray(kind) ? kind : [kind],
    schools: fromRefs(doc.schools),
    sources: Array.isArray(doc.sources) ? doc.sources : [],
    tags: Array.isArray(doc.tags) ? doc.tags : [],
  };
};

/** Validate before any draft reaches the form controls or GitHub prefill. */
export const parseSubmissionYaml = (text: string, knownOrganizations?: Map<string, string>) => {
  try {
    const parsed = submissionSchema.safeParse(yamlToSubmission(text, knownOrganizations));

    if (parsed.success) {
      return { errors: [], submission: parsed.data };
    }

    // Only the form runs crossFieldIssues on drafts. YAML rows may be null or scalars.
    const errors = parsed.error.issues.map(
      (issue) => `${issue.path.length ? `${issue.path.join(".")}: ` : ""}${issue.message}`
    );

    return { errors: [...new Set(errors)] };
  } catch (error) {
    const message =
      error instanceof YAMLException && error.mark
        ? `Line ${error.mark.line + 1}: ${error.reason}`
        : "Invalid YAML";

    return { errors: [message] };
  }
};

export const issueTitle = (s: Pick<Submission, "kinds" | "name">) =>
  `${s.kinds.includes("contributor") ? "New contributor" : "New profile"}: ${s.name}`;

/** The longest run of backticks in a text (0 when there is none). */
const longestBacktickRun = (text: string) =>
  Math.max(0, ...(text.match(BACKTICK_RUN_REGEX) ?? []).map((run) => run.length));

/**
 * A code fence that the text can't close: CommonMark ends a fence only at a
 * run of backticks at least as long as the one that opened it.
 */
export const fenceFor = (text: string) => "`".repeat(Math.max(3, longestBacktickRun(text) + 1));

/** Inline code that the text can't break out of (so @mentions and Markdown stay inert). */
const codeSpan = (text: string) => {
  const fence = "`".repeat(longestBacktickRun(text) + 1);

  return `${fence} ${text.replaceAll("\n", " ")} ${fence}`;
};

/**
 * The person's name and new organizations' names that have letters slugify drops. Slugs
 * are permanent URLs, so a maintainer picks them rather than a transliteration guess.
 */
export const namesNeedingSlugs = (s: Submission): string[] =>
  [s.name, ...newOrganizations(s)].filter((name) => NON_LATIN_LETTER_REGEX.test(name));

export const issueBody = (s: Submission): string => {
  const yaml = submissionToYaml(s).trimEnd();
  const fence = fenceFor(yaml);

  return [
    `Submitted through the contribute form on themontessorians.xyz.`,
    "",
    `${fence}yaml`,
    yaml,
    fence,
    "",
    ...(newOrganizations(s).length
      ? [`**New organizations to add:** ${newOrganizations(s).map(codeSpan).join(", ")}`, ""]
      : []),
    ...(namesNeedingSlugs(s).length
      ? [
          `**Pick a slug:** these names have letters outside the Latin alphabet, so the slug above is empty or partial: ${namesNeedingSlugs(s).map(codeSpan).join(", ")}`,
          "",
        ]
      : []),
    "**Maintainer checklist**",
    "- [ ] Not a duplicate (search the directory and `bun run validate`)",
    "- [ ] Sources support the Montessori connection",
    "- [ ] Assign an id with `bun run id:next`",
    "- [ ] Add a photo to `images/` with an `image_credit`, if available",
  ].join("\n");
};

/** The issue form's "They…" dropdown option for the chosen kinds. */
const kindOption = (kinds: Submission["kinds"]): string => {
  if (kinds.length > 1) {
    return "Both";
  }

  return kinds[0] === "contributor" ? "Contributed to the field" : "Attended Montessori";
};

const TEMPLATE = "01_profile_request.yml";
const MAX_ISSUE_URL_LENGTH = 2000;

/** Never truncate the profile or put an invalid draft into a query string. */
export const githubSubmission = (profile: string, submission?: Submission) => {
  if (submission) {
    const [first] = submission.sources;

    const issueUrl = githubIssueUrl(TEMPLATE, {
      kind: kindOption(submission.kinds),
      name: submission.name,
      profile,
      roles: submission.roles?.join(", "),
      source: first.note && first.type === "personal-knowledge" ? first.note : first.url,
      source_type: first.type,
      tagline: submission.tagline,
      tags: submission.tags.join(", "),
      title: issueTitle(submission),
    });

    if (issueUrl.length <= MAX_ISSUE_URL_LENGTH) {
      return { prefilled: true, profile, url: issueUrl };
    }
  }

  return { prefilled: false, profile, url: githubIssueUrl(TEMPLATE, {}) };
};

/** Compare the actual YAML fields, including ones stripped by schema validation. */
export const fitsForm = (text: string, form: Submission) => {
  // SAFETY: these are the same js-yaml nodes read by yamlToSubmission.
  const original = load(text) as YamlNode;
  // SAFETY: submissionToYaml always writes a mapping.
  const regenerated = load(submissionToYaml(form)) as YamlMap;

  return (
    isYamlMap(original) &&
    Object.entries(original).every(
      ([key, value]) =>
        Object.hasOwn(regenerated, key) &&
        dump(value, { sortKeys: true }) === dump(regenerated[key], { sortKeys: true })
    )
  );
};
