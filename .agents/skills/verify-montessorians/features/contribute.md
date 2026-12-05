# Contribute form

The contribute form lets anyone suggest a Montessorian without a GitHub account. A valid submission becomes a GitHub issue for maintainers, through `/api/submit`.

## Sub-features

- `con-kinds` asks whether the person attended Montessori, contributed to the field, or both, and shows the matching fields.
- `con-empty` lists every missing required field.
- `con-invalid` rejects a link that isn't `http(s)://`.
- `con-valid` submits and shows `Thank you!` with a link to the request.
- `con-yaml` switches to YAML and back without losing or inventing values.
- `con-api` answers bad bodies with 400 before anything reaches GitHub.

## How to get to it (user POV)

- `Add a Montessorian` in the footer, on every page.
- `/contribute` directly.

## Driving it with agent-browser

Preconditions: doctor passes, and `/api/submit` is mocked with `agent-browser network route "**/api/submit" --body '{"number":0,"url":"https://example.invalid/verification-mock"}'` before the first submit.

- **Kinds.** Open `/contribute`, then run `agent-browser find label "Attended Montessori" check`. The fields `Full name`, `Tagline`, `Add a tag`, and `Link to the source` appear.
- **Empty.** Run `agent-browser find role button click --name "Submit for review"`. Alerts read `Add their full name`, `Add a short tagline`, `Add at least one tag`, `Add a link to the source`, and the summary `4 things to fix`.
- **Invalid.** Fill `Full name` and `Tagline` with `agent-browser find label "<name>" fill "<text>"`. Add a tag: click the `Add a tag` combobox, `agent-browser keyboard type "Educa"`, `agent-browser press Enter`. Choose `agent-browser find role button click --name "Article or interview"`, fill `Link to the source` with `ftp://example.com/x`, and submit. The only alert is `Enter a full link, starting with https://` with `One thing to fix`.
- **Valid.** Fill `Link to the source` with `https://example.com/verification` and submit. A heading `Thank you!` appears with a link `View the request` to `https://example.invalid/verification-mock`.
- **Mock held.** Run `grep -c "POST /api/submit" "${TMPDIR:-/tmp}/verify-montessorians-3010.log"`. It prints `0`.
- **API.** Run `curl -s -o /dev/null -w "%{http_code}" -X POST -H 'content-type: application/json' --data '{}' http://localhost:3010/api/submit`. It prints `400`.
- **Proof.** A snapshot and a full-page screenshot after each submit, the grep output, and the curl output.

## Gotchas

- Without the mock, a valid submit reaches `/api/submit`. In a session with GitHub App credentials in `.env.local`, that opens a real issue. In one without, it answers 503 and the form shows an error, which proves nothing about the success state.
- `/api/submit` allows 20 requests an hour per IP, in memory. Restart the server if repeated runs hit 429.
- BotID can't run locally, so its block path is untested here. Check it on a preview.
- The tag combobox completes from the vocabulary in `data/authority/tags.yaml`. Type a prefix of a real tag.
