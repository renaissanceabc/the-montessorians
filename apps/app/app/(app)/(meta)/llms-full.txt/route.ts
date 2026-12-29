import { NextResponse } from "next/server";

import { getAllProfiles, getAllTags } from "@/lib/content/profiles";
import { toTitleCase } from "@/lib/utils";

import { license } from "../license";

export const dynamic = "force-static";

export const GET = () => {
  const allProfiles = getAllProfiles();
  const allTags = getAllTags({ sortBy: "asc" }).data;

  const profileSection = allProfiles
    .map((p) => {
      const tagLabels = p.tags.map((t) => t.label);

      const achievements = p.notableAchievements?.length
        ? `**Notable Achievements**:\n${p.notableAchievements.map((a) => `- ${a}`).join("\n")}`
        : "";

      const quotes = p.quotes?.length
        ? `**Quotes**:\n${p.quotes.map((q) => `- ${q}`).join("\n")}`
        : "";

      const linksSection = p.links.length
        ? `**Links**:\n${p.links.map((l) => `- [${toTitleCase(l.type)}](${l.url})`).join("\n")}`
        : "";

      const sourcesSection = p.sources.length
        ? `**Sources**:\n${p.sources.map((s) => `- ${s.note ?? s.type}${s.url ? ` (${s.url})` : ""}`).join("\n")}`
        : "";

      return `### ${p.name}

**URL**: https://www.themontessorians.xyz/${p.slug}

**Permanent ID**: https://www.themontessorians.xyz/id/${p.id}

**Kind**: ${p.kind === "contributor" ? `Contributor (${p.roles.map(toTitleCase).join(", ")})` : "Montessori alum"}

**Tagline**: ${p.tagline ?? "—"}

**Tags**: ${tagLabels.join(", ") || "—"}

**Biography**: ${p.bio ?? "—"}

**Education**: ${(p.education ?? []).map(toTitleCase).join(", ") || "—"}

**Education Notes**: ${p.educationNotes ?? "—"}

${achievements}

${quotes}

${sourcesSection}

${linksSection}
`;
    })
    .join("\n\n");

  const tagSection = allTags.map((t) => `- ${t.label}`).join("\n");

  const markdown = `# The Montessorians

The largest open source dataset of Montessori alumni, and an open name authority for the people who shaped the Montessori field. Daily spotlight and a growing directory of Montessorians who've gone on to do great things. The dataset goes beyond prominent famous individuals and historical figures to include everyday people.

> [!TIP]
> The abridged version can be found at https://www.themontessorians.xyz/llms.txt

## The Montessorians

- [About](https://www.themontessorians.xyz/about)
- [Discover](https://www.themontessorians.xyz/discover)
- [Contributors](https://www.themontessorians.xyz/contributors)
- [Organizations](https://www.themontessorians.xyz/organizations)
- [Archive](https://www.themontessorians.xyz/archive)
- [Data & API](https://www.themontessorians.xyz/data)

---

## Open Source

- [Add a Montessorian](https://www.themontessorians.xyz/contribute)
- [Contribute on GitHub](https://github.com/renaissanceabc/the-montessorians)

---

## Profiles

${profileSection}

---

## Tags

${tagSection}

---

## License

${license}
`;

  return new NextResponse(markdown, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
};
