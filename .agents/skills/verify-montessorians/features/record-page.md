# Record page

A record page shows one person: who they are, their schools and affiliations, their works, their sources, and the permanent identifiers other catalogs can link to.

## Sub-features

- `rec-header` shows the name, years, tagline, verification badge, and tags.
- `rec-works` lists contributions, collapsed past a few, with `Show all`.
- `rec-sources` lists the sources behind the record.
- `rec-permalink` shows `/id/<id>` and copies it.
- `rec-jsonld` embeds schema.org JSON-LD that parses, and a `Link` header to `/data/<id>`.
- `rec-share` opens the share control.

## How to get to it (user POV)

- A card in the directory.
- `/<slug>`, such as `/maria-montessori`.
- `/id/<id>`, which redirects to the current slug.

## Driving it with agent-browser

Preconditions: doctor passes.

- **Open.** Run `agent-browser open http://localhost:3010/maria-montessori`. The `heading` level 1 is `Maria Montessori` and `agent-browser errors` is empty.
- **Works.** Run `agent-browser find role button click --name "Show all 39"`. The contributions list grows to 39 items.
- **Permanent link.** The page shows a link ending in `/id/tm0000067`. Run `agent-browser find role button click --name "Copy permanent link"`. A toast confirms the copy.
- **Redirect.** Run `curl -s -o /dev/null -w "%{http_code} %{redirect_url}" http://localhost:3010/id/tm0000067`. It prints `308` and a URL ending in `/maria-montessori`.
- **JSON-LD.** Run `curl -s http://localhost:3010/maria-montessori` and extract the `application/ld+json` scripts. Each parses as JSON, and one has `"name":"Maria Montessori"`. No script body holds a raw `<`.
- **Link header.** Run `curl -sI http://localhost:3010/maria-montessori`. A `link` header points to `/data/tm0000067`.
- **Proof.** Snapshot and full-page screenshot at 375 and 1280, plus the curl output saved as text.

## Gotchas

- The permanent link shows `SITE_URL`, which is `localhost:3000` in a local run whatever port you use. Check the path, not the host.
- The `Show all` button carries the count, so its name changes with the dataset.
- On phones the Share button is fixed to the bottom of the screen and can cover content in a screenshot.
