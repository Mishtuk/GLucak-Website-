# Loop 2 verification (advisor, Sonnet, 2026-11-29)

Security S1-S6: S1 confirmed (no CF-Connecting-IP; checklist:56 + runbook:86 say stay grey-cloud), S2 partly (Kit API direct, double opt-in = form setting), S3 confirmed, S4 partly (build + server inherit the token; stdio ignored, low), S5 confirmed as a real small gap (loop 1 wording was off), S6 confirmed. Re-pinned lines are in security.md.

Front end:
- F1 Spotify iframe loads with loading=lazy, no facade: open.spotify.com is contacted when it nears the viewport, before any click (Home, Music). YouTube is a click facade (public/js/app.js:148-153).
- F2 fonts self-hosted (public/fonts, OFL). F3 52 imgs all sized, no missing srcset files. F4 flashing guard src/lib/videos.js:14/41/50/79 + tests. F5 nothing moves on its own; animations inside no-preference blocks; no pause control needed.
- F6 likely 200% overflow culprit: `.fit .ln, .sl` global.css:130-131 (max-content + nowrap wordmark lines); also `.stub-when` :325, `.row-date` :450. Needs a headless confirm.
- F7 `downloads/` not ignored (nothing tracked); assets 31 MB, docs/review 188 MB tracked; unreleased IDENTITY art tracked.

Tests: CI daily 2026-11-29 failed on test/edit-history.test.js:134 (e.id.toUpperCase() equals e.id when the 8-hex suffix is all digits, ~2% per run: flaky test, server correct). Locally :465 fails only because edit.js is CRLF (passes on CI).
