# Directory

The directory lets a visitor browse every Montessorian, narrow the list by search, kind, and tag, change the order, and share the filtered view as a link.

## Sub-features

- `dir-first-paint` shows the header, search box, and cards in the HTML, before JavaScript runs.
- `dir-search` narrows the list as the visitor types and writes `?q=` to the URL.
- `dir-tabs` switches between All, Alumni, Contributors, and Orgs.
- `dir-tags` filters by one or more tags and shows a removable chip for each.
- `dir-sort` orders by Recently added, Oldest first, A–Z, and Z–A.
- `dir-deep-link` opens a URL with filters already applied, and keeps them in the URL.
- `dir-empty` shows a no-results state.

## How to get to it (user POV)

- `Discover` in the header, on every page.
- `/discover`, `/alumni`, `/contributors`, and `/tags/<slug>` directly, with or without query parameters.
- A tag chip on a record page opens `/tags/<slug>`.

## Driving it with agent-browser

Preconditions: doctor passes, and the viewport is set.

- **First paint.** Fetch the HTML only. Run `curl -s http://localhost:3010/discover > discover.html` and check it holds `Explore the directory` and `Maria Montessori`. A page that holds only `BAILOUT_TO_CLIENT_SIDE_RENDERING` and no cards fails.
- **Search.** Open `/discover`, then run `agent-browser find role searchbox fill "lillard"`. After about 300 ms the cards are only the two Lillards, and `agent-browser get url` ends in `?q=lillard`.
- **Empty state.** Fill the searchbox with `zzzz`. The list is replaced by `No Montessorians found. Try a different search.`
- **Clear.** Run `agent-browser find role button click --name "Clear search"`. All cards return and the URL has no `?q=`.
- **Tabs.** Run `agent-browser find role link click --name "Contributors"` inside the `Directory` navigation. The URL is `/contributors` and the searchbox reads `Search 7 contributors…`.
- **Tags.** On `/discover`, run `agent-browser find role button click --name "Filter"`, pick a tag in the popover, and apply. A chip named `Remove <tag>` appears and the URL gains `?tags=`.
- **Sort.** Run `agent-browser find role combobox click --name "Sort"`, then pick `A–Z`. The first card's name sorts first alphabetically and the URL gains `orderBy=alphabetical&sortBy=asc`.
- **Deep link.** Open `/discover?q=maria&sortBy=asc`. The searchbox reads `maria`, the list is filtered, and `agent-browser get url` still ends in `?q=maria&sortBy=asc` two seconds later.
- **Proof.** For each step, `agent-browser snapshot > <step>.aria.txt` and `agent-browser screenshot --full "$PWD/<step>.png"` (absolute path).

## Gotchas

- Search is debounced by 300 ms. Wait for the list to change, not a fixed sleep shorter than that.
- `Maria Montessori` and `Mario M. Montessori` are pinned first under Recently added. Don't read their position as a sort bug.
- `/organizations` is a different page with its own sort (`A–Z` by name) and no tag filter.
- Before JavaScript, the page shows the unfiltered list even for a URL with filters. The filters apply once JavaScript runs. Check deep links after load.
