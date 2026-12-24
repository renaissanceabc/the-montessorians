# Site design

## Copy

Avoid dashes in prose. Split the sentence or use a comma. Keep hyphens in compound words and preserve names and source text. Date ranges, alphabetical sort labels and quotation credits are separate from prose.

`bun run check:repo` checks the site's TypeScript for em dashes, spaced en dashes and spaced hyphens. It allows:

- quotations and their credits inside `blockquote`, `q` or `cite`
- code inside `code` or `pre`
- a string or element that is only a dash, such as `—` for an empty field, when no text or space sits beside it
- an unspaced en dash, such as `A–Z`
- a spaced en dash in a range of numbers, months or values, such as `{from} – {to}`, `March 2020 – June 2024` or `1907 – present`

It can't tell what a value holds, so don't use the last form to join two names or titles. It doesn't read `data/`.

## Portraits

Replace a photo only when it is wrong. Show the proposed replacement and its source for approval before changing the file. Review one person at a time.
