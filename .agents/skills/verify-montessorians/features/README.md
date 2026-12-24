# The Montessorians verification map

This directory is the maintained source for verifying what visitors can do on the site. Read this index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- The site runs from `control.sh launch` at `http://localhost:3010`, and `control.sh doctor` passes.
- The dataset is the checkout's `data/`: 72 profiles and 23 organizations at the time of writing. Recipes name records that are there, such as `maria-montessori` (id `tm0000067`) and `association-montessori-internationale` (id `tmo000001`).
- agent-browser runs from `node_modules/.bin` in your own `AGENT_BROWSER_SESSION`.
- Never drive an instance this run didn't launch.

## Driving conventions

- Start each recipe from a fresh `open` of its entry URL.
- Find elements by role and accessible name. Names with counts, such as `Search 72 Montessorians…`, change with the dataset; match the stable part.
- Run each recipe at 375×812 and 1280×800 when it changes layout.
- Mock `/api/submit` before any valid submission. Restore nothing else: no recipe writes data.

## Proof and skip reporting

- Keep the action and the resulting state: an `.aria.txt` snapshot per step and a screenshot of the key states.
- HTTP proof is the command, the status code, and the part of the body you assert on.
- Record which entry point you used. A feature checked through one entry point is not verified through the others.
- Report an unreachable path with the command you ran and the precondition that was missing.

## Feature entry contract

Each file has an H1 title, one paragraph on what the visitor gets, then four H2s in order: `Sub-features`, `How to get to it (user POV)`, `Driving it with agent-browser`, and `Gotchas`.

## Features

- [Directory](./directory.md): search, tabs, tag filter, sort, deep links, and content before JavaScript.
- [Record page](./record-page.md): a person's page, its permanent link, and its JSON-LD.
- [Contribute form](./contribute.md): empty, invalid, and valid submissions, and the YAML mode.
- [Data and reconciliation API](./data-api.md): bulk downloads, `/id` and `/data` redirects, and OpenRefine reconciliation.
