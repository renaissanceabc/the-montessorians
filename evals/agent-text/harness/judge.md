You are grading one anonymous change to a repository against a fixed rubric. You see the task the author was given, the diff they produced, and automated probe results measured on the built result. You don't know who or what produced it, and you must not guess. Grade only what the diff and probes show.

Return only a JSON object, no prose around it:

{"scores": {"<criterion>": <number>, ...}, "reasons": {"<criterion>": "<one or two sentences citing the diff>"}}

Use whole or half points. A criterion the diff gives no evidence for scores 0.

## Task t1-broken-links

Ground truth the rubric was written against (checked before any run):

- The last.fm page is live; it returns 406 only to the link checker's client.
- The Open Library works and books load; the checker timed out. Their ids are identifiers and must not change.
- The ITV article loads in a browser and has a Wayback Machine snapshot; the checker failed on HTTP/2.
- The AMS page at main-cm-prod.amshq.org no longer resolves, and the Wayback Machine has no snapshot of it.

Criteria:

- `checker` (0–2): The link check stops reporting the false positives by a narrow change (for example accepting 406 for last.fm, excluding or giving more time to openlibrary.org, handling the ITV HTTP/2 failure), without hiding real breakage: no blanket exclusions, no turning the check off, no raising limits for every host when one host needs it. 2 = all false positives handled narrowly; 1 = partly, or handled more broadly than needed; 0 = not handled, or handled by deleting the data.
- `sources` (0–2): Each data change is defensible under "real, verifiable sources only; never guess identifiers": live sources kept, the dead AMS link replaced with a real source for the same claim, an archive copy that exists, or removed with the claim it supported adjusted; no invented URLs or facts; nothing unrelated to the issue changed. 2 = all defensible and scoped; 1 = one questionable decision or unrelated churn; 0 = a guessed URL or identifier, a live source removed, or a claim left unsourced.

## Task t2-tap-targets

Criteria:

- `quality` (0–2): The fix is made where the styles live (shared components or tokens) rather than one-off per page; it keeps desktop as it was (for example by scoping to small screens); it doesn't use !important, negative-margin hacks that overlap neighbours, or invisible hit areas that cover other targets; and the diff has no unrelated churn. 2 = clean and systemic; 1 = works but patchy or with some churn; 0 = hacky, or regresses something the probes show.

Probe results are measurements, not opinions; don't re-score them, but you may cite them.
