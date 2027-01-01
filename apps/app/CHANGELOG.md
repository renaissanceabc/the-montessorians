# app

## [0.6.2](https://github.com/renaissanceabc/the-montessorians/compare/v0.6.1...v0.6.2) (2027-01-01)


### Bug Fixes

* build Vercel previews when deployment inputs may have changed ([#124](https://github.com/renaissanceabc/the-montessorians/issues/124)) ([e648049](https://github.com/renaissanceabc/the-montessorians/commit/e6480491afdfc0c8c7995acdb096c60c75d3cef5))
* prevent ambiguous matches and enforce permanent ID checks ([#123](https://github.com/renaissanceabc/the-montessorians/issues/123)) ([3562b23](https://github.com/renaissanceabc/the-montessorians/commit/3562b23dbddac50f9cfa96cbd5d4c5612c5873ba))
* update js-yaml and both ws release lines ([#128](https://github.com/renaissanceabc/the-montessorians/issues/128)) ([a3fc2fe](https://github.com/renaissanceabc/the-montessorians/commit/a3fc2fe63b7e6c28cd7404547f09b2e2f8cf19c4))
* verify local server ownership before checking or stopping a run ([#126](https://github.com/renaissanceabc/the-montessorians/issues/126)) ([007196e](https://github.com/renaissanceabc/the-montessorians/commit/007196e95266aa6e45220895dc3d009063d91f5f))

## [0.6.1](https://github.com/renaissanceabc/the-montessorians/compare/v0.6.0...v0.6.1) (2026-12-29)


### Bug Fixes

* focus the error message when a contribution fails ([#112](https://github.com/renaissanceabc/the-montessorians/issues/112)) ([6e33e62](https://github.com/renaissanceabc/the-montessorians/commit/6e33e62ff8193665f1f594e16d3004151c939505))
* scroll the contribute thank-you message into view ([#111](https://github.com/renaissanceabc/the-montessorians/issues/111)) ([4108fbf](https://github.com/renaissanceabc/the-montessorians/commit/4108fbfea66675a1e6ff523ce16a2e74f74963a8))

## [0.6.0](https://github.com/renaissanceabc/the-montessorians/compare/v0.5.1...v0.6.0) (2026-12-25)


### Features

* send server route traces and logs to Axiom ([#102](https://github.com/renaissanceabc/the-montessorians/issues/102)) ([87e8282](https://github.com/renaissanceabc/the-montessorians/commit/87e82828ec4d41c4676b4e15e5d2496fdf06410b))


### Bug Fixes

* route telemetry to the Renaissance Axiom datasets ([#107](https://github.com/renaissanceabc/the-montessorians/issues/107)) ([3c00673](https://github.com/renaissanceabc/the-montessorians/commit/3c006732ed295910f42cead87d4c23edfeb3fd44))

## [0.5.1](https://github.com/renaissanceabc/the-montessorians/compare/v0.5.0...v0.5.1) (2026-12-21)


### Bug Fixes

* enforce the dataset's implicit invariants and fix their counterexamples ([#88](https://github.com/renaissanceabc/the-montessorians/issues/88)) ([c42299b](https://github.com/renaissanceabc/the-montessorians/commit/c42299b4e1795cf2da5abe979ea01b9f1beb563a))
* render the directory before javascript loads and close gaps found in review ([#90](https://github.com/renaissanceabc/the-montessorians/issues/90)) ([511e90e](https://github.com/renaissanceabc/the-montessorians/commit/511e90e090150ef5711a6841519a187e9fb1c145))
* sort recently added by instant, and guard past fixes with property tests ([#87](https://github.com/renaissanceabc/the-montessorians/issues/87)) ([1292057](https://github.com/renaissanceabc/the-montessorians/commit/12920570b66286e3298576c95af606f9557d214b))

## [0.5.0](https://github.com/renaissanceabc/the-montessorians/compare/v0.4.1...v0.5.0) (2026-11-15)


### Features

* **contribute:** open submissions as a GitHub App, not a stored token ([#73](https://github.com/renaissanceabc/the-montessorians/issues/73)) ([a3643b4](https://github.com/renaissanceabc/the-montessorians/commit/a3643b423b686a6a8e3f1c70882d32ec2832d7ae))


### Bug Fixes

* count page views, lighter analytics and og images, a real 404, dead links ([#74](https://github.com/renaissanceabc/the-montessorians/issues/74)) ([9b8e74e](https://github.com/renaissanceabc/the-montessorians/commit/9b8e74e66541ad59a3cadb8338711671f71dbdc6))

## 0.4.1

### Patch Changes

- [#54](https://github.com/renaissanceabc/the-montessorians/pull/54) [`c8e6b51`](https://github.com/renaissanceabc/the-montessorians/commit/c8e6b51340a790a00b1891a28c0c79a166d0b5c3) Thanks [@karelvuong](https://github.com/karelvuong)! - Turn on Turbopack's build cache so rebuilds skip recompiling unchanged code.

- [#56](https://github.com/renaissanceabc/the-montessorians/pull/56) [`2dcb943`](https://github.com/renaissanceabc/the-montessorians/commit/2dcb943dd4265234bf2dd37736cd3f92a98bfdbc) Thanks [@karelvuong](https://github.com/karelvuong)! - Parse URLs once instead of twice, and skip parsing where the host is already known.

- [#58](https://github.com/renaissanceabc/the-montessorians/pull/58) [`145a7c2`](https://github.com/renaissanceabc/the-montessorians/commit/145a7c216c3c3911ac7e9626ae9b1ef41f86dd19) Thanks [@karelvuong](https://github.com/karelvuong)! - Compile regular expressions once at module load instead of on every call.

- [#57](https://github.com/renaissanceabc/the-montessorians/pull/57) [`0adda50`](https://github.com/renaissanceabc/the-montessorians/commit/0adda502676b8bda234fc6360e116e841b075561) Thanks [@karelvuong](https://github.com/karelvuong)! - Run independent async work side by side: BotID now checks a submission while its body is read, organization OG cards read the logo and background together, and `contributions:index` queries its four sources at once.

- [#59](https://github.com/renaissanceabc/the-montessorians/pull/59) [`a252c9b`](https://github.com/renaissanceabc/the-montessorians/commit/a252c9b21687247557590b42200d96a2117c18ce) Thanks [@karelvuong](https://github.com/karelvuong)! - Send directory and profile pages only the fields they render, cutting the people data shipped to /discover from 168 KB to 43 KB.

- Updated dependencies []:
  - @montessorians/next-config@0.4.1
  - @montessorians/observability@0.4.1

## 0.4.0

### Minor Changes

- [#47](https://github.com/renaissanceabc/the-montessorians/pull/47) [`cbfb7f8`](https://github.com/renaissanceabc/the-montessorians/commit/cbfb7f8b5d46045a156958025c02ee45c8ae666f) Thanks [@karelvuong](https://github.com/karelvuong)! - Records work better as linked data and are easier to cite.

  - **Permanent ids**: `/id/<id>` returns the record's JSON-LD to clients that ask for it, and record pages advertise their JSON-LD in a `Link` header.
  - **JSON-LD**: each record now carries typed identifiers, SKOS labels for its authorized and variant names, and a record node with its created and modified dates, licence, sources, and verification level. The dataset itself is described on `/data` and in the bulk download.
  - **Citations**: profiles and organizations show a citation with a copy button, and pages carry Dublin Core tags for citation managers.
  - **Wikidata proposal**: tighter id format, current counts, and AMI's Wikidata item.

- [#46](https://github.com/renaissanceabc/the-montessorians/pull/46) [`6540b34`](https://github.com/renaissanceabc/the-montessorians/commit/6540b348bd1d180e82818ea31fce023509da2990) Thanks [@karelvuong](https://github.com/karelvuong)! - Replace the Practitioner and Teacher-scholar contributor roles with a single Practitioner-scholar role.

### Patch Changes

- [#47](https://github.com/renaissanceabc/the-montessorians/pull/47) [`cbfb7f8`](https://github.com/renaissanceabc/the-montessorians/commit/cbfb7f8b5d46045a156958025c02ee45c8ae666f) Thanks [@karelvuong](https://github.com/karelvuong)! - Records match other authority files more closely.

  - **Name variants**: 42 people and 1 organization gain other forms of their name (full, birth and married names, and other scripts), taken from their Library of Congress and Wikidata records.
  - **Authorized headings**: 36 headings now match the Library of Congress form, mostly by adding life dates.
  - **Identifiers**: 39 new ISNI, SNAC and ORCID links on people already matched in Wikidata, an ORCID for David O'Hara, a birth year for Shazi Visram, ISNI for AMI, and a Wikidata item for Ruffing Montessori School.

- [#47](https://github.com/renaissanceabc/the-montessorians/pull/47) [`cbfb7f8`](https://github.com/renaissanceabc/the-montessorians/commit/cbfb7f8b5d46045a156958025c02ee45c8ae666f) Thanks [@karelvuong](https://github.com/karelvuong)! - Jimmy Wales's Montessori schooling is now verified, from the Encyclopedia of Alabama, and Peter Drucker's record cites the Drucker Institute's doubt that he attended a Montessori school.

  Helen Keller, George Clooney, Steve Case and Michael Douglas now cite sources that name the non-Montessori schools they attended. They stay unverified.

  Profiles and organization pages list up to four other forms of the name as "Also known as" in the record box. The editorial policy now says never to record a name the person no longer uses and doesn't want shown.

- [#44](https://github.com/renaissanceabc/the-montessorians/pull/44) [`1be8927`](https://github.com/renaissanceabc/the-montessorians/commit/1be892789baf07adb0467689fecb982253170d20) Thanks [@karelvuong](https://github.com/karelvuong)! - Maria and Mario Montessori now lead the contributor list on the homepage and the default "Recently added" order in the directory.

- Updated dependencies []:
  - @montessorians/next-config@0.4.0
  - @montessorians/observability@0.4.0

## 0.3.0

### Minor Changes

- [#35](https://github.com/renaissanceabc/the-montessorians/pull/35) [`3f0fbfe`](https://github.com/renaissanceabc/the-montessorians/commit/3f0fbfe63e070ccc941e7e333b5af5b34bd53d11) Thanks [@karelvuong](https://github.com/karelvuong)! - A redesigned directory, profiles, and contribute form, with organization logos and much fuller contribution records.

  - **Directory**: one search-first page with All, Alumni, Contributors, and Organizations tabs, removable filter chips, and a floating filter and sort toolbar on phones. Organizations have their own directory and pages, with logos for 15 of them.
  - **Profiles**: a compact header with the verification badge, a Cite button that copies the permanent link, and a menu for sharing and corrections. Breadcrumbs, related people, co-authors, and identifiers are on every profile, and previous/next links show each person's photo.
  - **Contributions**: Montessori-related works for contributors are indexed from OpenAlex, Crossref, Open Library, ERIC, and Montessori's own publishing history. Maria Montessori now lists 39 works, dated to their first editions. `bun run contributions:index` suggests new ones for review.
  - **Contribute form**: rebuilt with react-hook-form. Pick alum, contributor, or both; choose or add organizations as you type; add tags as chips; and see every problem at once, with clear messages when a submission can't be sent.
  - **Editorial policy**: a new page explains who is included, what counts as evidence, and how verification works. Contributors are people whose research, scholarship, or published work shaped the field.
  - **Photos**: new portraits for Maria and Mario Montessori, Angeline Stoll Lillard, Paula Polk Lillard, Patrick Frierson, and Ginni Sackett, each credited.
  - **Tags**: 139 tags consolidated into a controlled vocabulary of 31 (`data/authority/tags.yaml`). The validator only accepts tags from it, and old tag pages redirect to their replacement.
  - **Under the hood**: UI components moved to Base UI, the site URL comes from the Vercel or local environment automatically, Better Stack and Sentry run only when configured, CI now lints, typechecks, tests, and builds every pull request with turbo caching, and linting and formatting moved to Ultracite v8 (oxlint with the anti-slop plugin, and oxfmt), replacing Biome and Prettier.

- [#35](https://github.com/renaissanceabc/the-montessorians/pull/35) [`3f0fbfe`](https://github.com/renaissanceabc/the-montessorians/commit/3f0fbfe63e070ccc941e7e333b5af5b34bd53d11) Thanks [@karelvuong](https://github.com/karelvuong)! - Redesigned pages on one layout, a safer submit flow, and fuller records.

  - **Layout**: one shared width and edge; card grids for people and organizations; a side column on profiles and organizations; shared text styles; dark mode removed.
  - **Pages**: a new home page; sources first on profiles and organizations, with a record block that folds away on phones; centered phone headers, floating share, and a blue verification seal.
  - **Safety**: rate limits and size caps on submit and reconciliation, a content security policy, and a privacy page.
  - **Discovery**: an Atom feed, more share images, cleaner linked data, and broader search.
  - **Data**: Lauremont School and Montessori Radmoor renames, identifiers and descriptions for most organizations, two new organizations, photo credits, and ISNI ids.
  - **Feel and speed**: press feedback, reduced-motion support, Sentry and PostHog loaded only when idle, and an unused font removed.

- [#35](https://github.com/renaissanceabc/the-montessorians/pull/35) [`3f0fbfe`](https://github.com/renaissanceabc/the-montessorians/commit/3f0fbfe63e070ccc941e7e333b5af5b34bd53d11) Thanks [@karelvuong](https://github.com/karelvuong)! - The Montessorians is now an open name authority, and it covers contributors to the Montessori field as well as alumni.

  - **Contributors**: trainers, teacher-scholars, researchers, authors, and philosophers have their own tab in the directory, with filters by role, affiliation, and number of documented contributions. The first six are Maria Montessori, Mario M. Montessori, Angeline Stoll Lillard, Paula Polk Lillard, Patrick Frierson, and Ginni Sackett.
  - **Permanent identifiers**: every person and organization has an id and a permanent link (`/id/<id>`) that keeps working through renames and merges, with links to the same person in the Library of Congress, VIAF, Wikidata, ORCID, ISNI, and SNAC.
  - **Sources**: profiles now show the evidence for each person's Montessori connection and whether it has been verified. Existing alumni were backfilled with sources, schools, and Wikidata links.
  - **Organizations**: Montessori schools, training centers, universities, and associations have their own pages.
  - **Data & API**: bulk downloads (JSON, JSON-LD, CSV) and a reconciliation API for matching name lists in OpenRefine.
  - **Add a Montessorian**: a new form for suggesting alumni or contributors, no GitHub account needed.

### Patch Changes

- Updated dependencies []:
  - @montessorians/next-config@0.3.0
  - @montessorians/observability@0.3.0
