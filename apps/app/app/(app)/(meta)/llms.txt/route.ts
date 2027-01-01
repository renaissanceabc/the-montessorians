import { NextResponse } from "next/server";

import { getAllProfiles, getAllTags } from "@/lib/content/profiles";

import { license } from "../license";

export const dynamic = "force-static";

export const GET = () => {
  const allProfiles = getAllProfiles();
  const allTags = getAllTags({ sortBy: "asc" }).data;

  const profileSection = allProfiles
    .map((p) => `- [${p.name}](https://www.themontessorians.xyz/${p.slug})`)
    .join("\n");

  const tagSection = allTags.map((t) => `- ${t.label}`).join("\n");

  const markdown = `# The Montessorians

The largest open source dataset of Montessori alumni. Daily spotlight and a growing directory of Montessorians who've gone on to do great things. The dataset goes beyond prominent famous individuals and historical figures to include everyday people.

> [!TIP]
> The full version can be found at https://www.themontessorians.xyz/llms-full.txt

## The Montessorians

- [About](https://www.themontessorians.xyz/about)
- [Discover](https://www.themontessorians.xyz/discover)
- [Archive](https://www.themontessorians.xyz/archive)

---

## Open Source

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
