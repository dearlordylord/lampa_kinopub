# Search metadata fixtures

`frieren-tmdb.json` and `brat-tmdb.json` contain reduced public TMDB detail
responses captured on 2026-12-19, in Russian, with `external_ids` and
`alternative_titles`. Authentication parameters are omitted.

- Frieren: TMDB TV 209867, IMDb tt22248376.
- Brat (1997): TMDB movie 20992, IMDb tt0118767.

These are actual metadata inputs, not captured KinoPub search responses.
KinoPub candidates in the offline suite are synthetic adversarial responses.

`tv-search-20261220.jsonl` is a minimized real Samsung capture: two reported titles
and twelve sampled serials, independently mapped through IMDb to TMDB. It contains
only public title/identity metadata and search pagination, with no tokens, playback
URLs, account details or viewing state. These responses currently pass both old
and new resolvers; they establish a working floor rather than reproduce the report.
