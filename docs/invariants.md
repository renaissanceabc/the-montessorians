# Invariants

Rules the code relies on that nothing used to state or enforce. Tests live in `apps/app/lib/invariants.test.ts` (named I1–I12); dataset rules live in `scripts/validate.js`.

How each one holds:

- **Proven**: a short argument that covers every input, given below.
- **Enforced**: `bun run validate` or the JSON Schemas reject a violation, so no merged dataset breaks it.
- **Checked**: a test runs it over every record on every CI run. Exhaustive for the data as it stands, not for future data.
- **Property-tested**: fast-check over generated inputs. Evidence, not proof.
- **Refuted**: a concrete counterexample existed. **Fixed** means this change closes it; **Open** means it doesn't.

Nothing here is machine-proven (Lean, TLA+, SMT). The proofs are a few lines of arithmetic or a finite case split, and the rest is about data that changes with every pull request, which a check in CI covers better than a one-off proof.

## Dataset and authority

| # | Invariant | Status | Counterexample or argument |
| --- | --- | --- | --- |
| D1 | Ids are unique across people and organizations | Enforced | Already checked by the validator. |
| D2 | `changes.yaml` ids have a valid format | Refuted, fixed, enforced | `tm123456` (six digits) was accepted. Now `tm` + 7 digits or `tmo` + 6, as in the schemas. |
| D3 | `bun run id:next` never returns a used id | Proven | It returns max + 1 over every live and changed id of that prefix; the two patterns can't match each other's ids. Breaks only past `tm9999999`. |
| D4 | Slugs are unique within people and within organizations | Proven | Slug equals file name (enforced), and file names in one folder are unique. Slugs are lowercase, so case-insensitive file systems agree. |
| D5 | No profile slug is a site route | Refuted, enforced | A profile with slug `about` (or `tags`, `data`, `api`, `images`) passed and was unreachable: the static route wins over `[slug]`. Route names are read from `apps/app/app`. |
| D6 | Every record the site ships was validated | Refuted, fixed, enforced | `data/people/x.yml` was built but never validated (the validator read only `.yaml`). Both read `.yaml` now, and a `.yml` file is an error. |
| D7 | Merge chains are one step, so the depth limit of 5 never cuts one | Proven | `replaced_by` must be live (enforced), and a live id can't also be merged (enforced), so every merged id points straight at a live one. |
| D8 | A merge keeps the record's kind | Refuted, enforced | A person merged into `tmo000001` passed; `/id/<id>` then pointed at an organization page. |
| D9 | An id is merged or withdrawn at most once | Refuted, enforced | Two entries for one id passed; the site used whichever came first. |
| D10 | An old slug never redirects away a live page | Refuted, enforced, checked (I4) | Only renames were checked. Merging `alice-waters` away while a live profile kept that slug passed, and the redirect hid the live page. |
| D11 | An organization's old slug redirects from its old URL | Refuted, fixed | Renaming `whitman-college` made `/whitman-college` redirect; `/organizations/whitman-college` returned 404. |
| D12 | When both people record a relationship, the two sides agree | Refuted, enforced | Maria → Mario `parent` and Mario → Maria `parent` passed. The inverse map is an involution (I2, all 9 cases), and inferred relations are symmetric across the dataset (I2). |
| D13 | Organization parents have no cycle | Refuted, enforced | `a.parent: b`, `b.parent: a` passed. Nothing loops on parents today, so it was latent. |
| D14 | Duplicate detection handles names in other scripts | Refuted, fixed | Any new profile with a CJK-only variant was flagged a duplicate of Yo-Yo Ma: `李小龙` and `馬友友` both normalized to `""`. Normalization now keeps letters in every script. |
| D15 | A validation cache hit means the checks would pass | Refuted, fixed | Delete `alice-waters.jpg`, validate, add `alice-waters.png`: passed from the committed `.checksums.json`, failed on a cold cache. The key now covers the validator and the image names. |
| D16 | Every URL in the dataset is http or https | Refuted, enforced | `javascript:alert(1)` passed both `format: uri` and the contribute form, and would render as a link. The schemas and form now require `http(s)://`. |
| D17 | TypeScript enums match the schema enums | Refuted, fixed, checked (I1) | `EDUCATION_TYPES` listed `homeschool` and `other`; the schema allows only `montessori`. |
| D18 | A tag's label is the one in `tags.yaml` | Checked (I3), open | Holds by coincidence: pages show `toTitleCase(slug)`, which matches all 31 labels today. A label like "LGBTQ+" would fail I3. Using the vocabulary's label would make it hold. |
| D19 | Every retired-tag redirect lands on a tag page | Checked (I4) | Holds today. A vocabulary tag no profile uses has no page, so its aliases would 404. |

## Order and time

| # | Invariant | Status | Counterexample or argument |
| --- | --- | --- | --- |
| O1 | Sorting `addedAt` as strings sorts by time | Refuted, fixed, proven (I5) | git `%cI` keeps the committer's offset, and history mixes `-04:00` and `-05:00`: `2026-11-01T01:30-04:00` (05:30 UTC) sorts after `2026-11-01T01:10-05:00` (06:10 UTC). Dates are UTC now; fixed-width UTC ISO strings compare in time order. |
| O2 | Directory order doesn't depend on input order | Property-tested (I6) | Needs a total order. Names are distinct after normalization (enforced), and `localeCompare` returns 0 only for canonically equivalent strings, which normalize the same. |
| O3 | Within one dataset, n days in a row feature n different alumni | Proven, property-tested (I11) | Day d shows `ROTATION[d mod n]`, and d ↦ d mod n is a bijection on any n consecutive days. The rotation sort is total: hash, then unique slug. |
| O4 | The archive shows what was actually featured | Refuted, open | Adding or removing one alum changes n, which reshuffles every past day. Fixing it needs a stored or append-only schedule. |

## Contribute form and API

| # | Invariant | Status | Counterexample or argument |
| --- | --- | --- | --- |
| S1 | A submission's YAML, plus an id, is a valid profile | Refuted, fixed, property-tested (I12) | `/api/submit` takes any JSON: a school with a `role`, or a contribution of type `podcast`, passed and produced YAML the schema rejects. **Open:** a name with no Latin letter or digit (`李小龙`) gets an empty slug, for the maintainer to choose. |
| S2 | What someone types can't break out of the issue's YAML block | Refuted, fixed, proven (I12) | A bio line of ` ``` ` closed the fence (2-space indent still closes one), so a following `@karelvuong` pinged. The fence is now longer than any backtick run in the YAML, and CommonMark closes only on a run at least as long. New organization names render as code. |
| A1 | The rate limiter allows at most `limit` requests per window | Proven, property-tested (I8) | A request is allowed only when fewer than `limit` stamps lie within the window, and every allowed request is stamped. |
| A2 | `readBodyWithLimit` returns the whole body exactly when it fits | Proven, property-tested (I9) | It reads while the running total is at most the cap and returns only on end of stream, so a returned body is at most the cap; past the cap it throws. |
| A3 | `nameScore` is symmetric and within 0–100 | Proven, property-tested (I7) | Both inputs go through the same normalization; token overlap and Levenshtein ratio are symmetric and in [0, 1]. |
| A4 | Every name reconciles to itself | Refuted, fixed, property-tested (I7) | `馬友友` (Yo-Yo Ma's variant) scored 0 against itself. So did `,,0` and `:,:,A`, which un-inverted to nothing. Every name and variant in the dataset now scores 100 against itself (checked). |
| A5 | Each CSV cell is one RFC 4180 field | Refuted, fixed, property-tested (I10) | A value with `\r` wasn't quoted. **Open:** cells starting with `=`, `+`, `-`, or `@` aren't neutralized against spreadsheet formulas; the data is reviewed before it lands. |
