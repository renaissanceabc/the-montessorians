# Data and reconciliation API

The data pages let catalogs and researchers reuse the dataset: bulk downloads, one JSON-LD document per record, permanent `/id` URLs, and an OpenRefine reconciliation endpoint.

## Sub-features

- `data-downloads` serves `people.json`, `people.csv`, `people.jsonld`, `organizations.json`, and `changes.json`.
- `data-record` serves `/data/<id>` as JSON-LD.
- `data-id` redirects `/id/<id>` to the record page with a 308.
- `data-reconcile-manifest` answers `GET /api/reconcile` with the service manifest.
- `data-reconcile-query` answers a `queries` batch with scored candidates.

## How to get to it (user POV)

- `Data & API`, `Permanent IDs`, and `Reconciliation API` in the footer.
- `/data` lists the downloads.
- OpenRefine, pointed at `http://localhost:3010/api/reconcile`.

## Driving it with agent-browser

Preconditions: doctor passes.

- **Downloads page.** Run `agent-browser open http://localhost:3010/data` and `agent-browser snapshot -i`. Each download is a link, and each link returns 200: `curl -s -o /dev/null -w "%{http_code}" http://localhost:3010/data/people.csv`.
- **CSV.** Run `curl -s http://localhost:3010/data/people.csv | head -2`. The first line is the header and the second is a quoted-where-needed record.
- **Record JSON-LD.** Run `curl -s http://localhost:3010/data/tm0000067`. It parses as JSON and names Maria Montessori.
- **Permanent id.** Run `curl -s -o /dev/null -w "%{http_code} %{redirect_url}" http://localhost:3010/id/tmo000001`. It prints `308` and a URL ending in `/organizations/association-montessori-internationale`.
- **Manifest.** Run `curl -s http://localhost:3010/api/reconcile`. The JSON has `"name"` and `identifierSpace`.
- **Query.** Run `curl -s --get --data-urlencode 'queries={"q0":{"query":"Lillard, Angeline Stoll"}}' http://localhost:3010/api/reconcile`. `q0.result[0].name` is `Angeline Stoll Lillard` with `match: true`.
- **Proof.** Save each command with its status and body excerpt to `<step>.txt`.

## Gotchas

- The CSV and JSON exports are built at launch. After a data change, stop and launch again, as doctor says.
- The reconciliation endpoint caps a batch at 50 queries and a query at 200 characters; larger batches answer 400 by design.
- A merged id in `data/authority/changes.yaml` redirects to the surviving record, and a withdrawn one renders a notice instead of redirecting.
