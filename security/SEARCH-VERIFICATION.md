# Search identity repair, 2026-12-19

The previous resolver stopped when a result shared title stems with the card,
kept only that query's response, and trusted any single result. Consequently,
a related film could prevent discovery of the requested film. Available TMDB
alternative titles were ignored. Only the first KinoPub result page was read.

The repair separates candidate retrieval from identity selection:

- Combine and deduplicate results across full titles, translated/romanized aliases,
  whole-word fallbacks and pages. Prefer RU/US/GB/JP aliases for bounded retrieval.
- Only exact IMDb identity can end retrieval before full-title aliases finish.
- Without an identifier, automatic selection requires an exact nonempty title alias,
  compatible content type and release year within one year. Conflicting known IMDb
  identifiers cannot auto-match. Ambiguous releases remain explicit choices.
- Preserve non-Latin title characters and Japanese voicing marks; fold Latin accents.
- Ignore stale search, season-part and item responses after replacement or destruction.
- Bound search to 24 query variants and five pages per query. Stop repeated pages.
  This is bounded retrieval, not an exhaustive proof that an absent title is unavailable.

Verification:

```
node smoke-test.js
KP_FUZZ_SEED=1947 node smoke-test.js
```

58 checks pass, including 2,000 seeded scenarios per run. The original plugin fails
four added test groups (two reported-title scenarios, lifecycle and fuzz). The tests
exercise the actual source entry point with synthetic search responses, including
noise, ordering, aliases, sequels, duplicate releases, repeated/paginated responses,
identifier conflicts and API errors. Two public TMDB fixtures were fetched live.

Live KinoPub identity and Samsung playback have **not** been verified in this run:
anonymous API access returns 401 and the TV was not reachable during discovery.
The shipped build has not been changed. No claim about overall live catalogue
availability or playback follows from the offline suite.

Read-only integration runner:

```
# Provide an existing access token through the environment, not command history.
node search-live.cjs
```

Requires `KP_ACCESS_TOKEN`; optional `KP_FUZZ_SEED` and `KP_LIVE_SAMPLE_SIZE` (default
12, maximum 40). It checks both TMDB fixtures against actual search responses, then
samples real serial catalogue entries for retrieval round trips. The latter are
self-retrieval checks, not independent cross-provider mappings. It prints only
candidate metadata and verdicts; it does not save credentials, fetch streams, start
playback, or modify watched state. A selected item must have the expected identifier;
uncertain offered candidates count separately. Missing/wrong identities fail the run.

## Live capture, 2026-12-20

The Samsung completed the metadata-only capture: 266 reports, both requested
works and 12 seeded random serials mapped independently through TMDB IMDb IDs.
The minimized checked-in corpus retains 38 actual response/case records.

```
node search-replay.cjs
```

Both the shipped baseline and the proposed resolver select the correct work in
14/14 cases on these captured responses. This does **not** reproduce the user's
failure, so the proposed retrieval changes are not yet established as its cause
or remedy. Current evidence supersedes any earlier implication to that effect.

Observed API behavior:

- Frieren's full TMDB Russian title returns zero hits. KinoPub uses the reordered
  Russian title, and both that alias and the single word `Фрирен` find item 94216.
- `Брат` produces four typed movie pages and five untyped pages. The requested 1997
  movie, item 1106, is currently present on the first typed page.
- All twelve sampled serials are retrievable by their correct identity.

Actual card rendering, saved season/voice state, playback, and the TV's previously
cached build are separate evidence gaps. Expiring in-app tracing has been prepared
for card rendering; no playback is started by the diagnostic. The proposed source
repair remains unpublished pending this check. Temporary diagnostic deployments
use the old resolver and must be removed when the run ends.


## Rendering and cleanup, 2026-12-20

The expiring Samsung runtime check finished: 14/14 correct selected IDs, nonempty
rendered file/episode lists, and zero captured source errors. Frieren rendered 28
first-season episode cards; Brat rendered its film entry. Playback was not started.
This establishes that the previously reported failure was not reproduced on the
current baseline and metadata. It does not identify a historical or cache cause.

Temporary startup hooks and automatic MSX actions were removed. Build
2026.12.20.13 ships the original resolver with normal two-button startup and fresh
cache versions. Collectors/tunnel were stopped. Former diagnostic addresses now
contain only compatibility redirects to the normal app, avoiding cached-menu 404s.
The proposed resolver changes remain local and unpublished.

Apothecary metadata check: TMDB TV 220542, IMDb tt26743760. Current RU canonical name
is `Монолог фармацевта`; searches for `Записки аптекаря` and `аптекаря` return it.
The exact query `Дневники аптекаря` currently returns no TV results. This check was
against TMDB; live KinoPub retrieval/rendering for this extra title was not checked.


## Apothecary: actual Samsung check completed

A separate one-shot page used the real public KinoPub manifest callback and the
normal app assets, with no changes to the shipped resolver. On the TV:

- `Монолог фармацевта`, serial query: HTTP 200, correct KinoPub item 95137.
- Item IMDb 26743760 matches TMDB TV 220542 / tt26743760.
- Item response: three seasons, 60 episode records; first season rendered 24 cards.
- Captured JavaScript errors: zero. Playback was not started.

The lookup and item response observations were sanitized before leaving the TV.
The additional case is retained in the real-response replay corpus (now 15 cases).
The one-shot page was replaced by a harmless redirect, both current and legacy
startup menus restored, and the temporary collector and tunnel stopped automatically.
