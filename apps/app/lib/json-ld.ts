/** A value in a JSON-LD document. */
type JsonLdValue = string | number | boolean | null | undefined | JsonLdNode | JsonLdValue[];

/** A JSON-LD node: a JSON object, as the schema.org builders return. */
export interface JsonLdNode {
  [key: string]: JsonLdValue;
}

/**
 * JSON for a `<script type="application/ld+json">` body. `<` is escaped so a
 * value holding `</script>` or `<!--` can't end the script element early; JSON
 * parsers read `\u003c` back as `<`.
 */
export const jsonLdHtml = (value: JsonLdNode): string =>
  JSON.stringify(value).replaceAll("<", String.raw`\u003c`);
