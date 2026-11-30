# Loop 2 verification (advisor, Sonnet, 2026-11-29)

Security S1-S6: S1 confirmed (no CF-Connecting-IP; checklist:56 + runbook:86 say stay grey-cloud), S2 partly (Kit API direct, double opt-in = form setting), S3 confirmed, S4 partly (build + server inherit the token; stdio ignored, low), S5 confirmed as a real small gap (loop 1 wording was off), S6 confirmed. Re-pinned lines are in security.md.

Front end:
- F1 Spotify iframe loads with loading=lazy, no facade: open.spotify.com is contacted when it nears the viewport, before any click (Home, Music). YouTube is a click facade (public/js/app.js:148-153).
- F2 fonts self-hosted (public/fonts, OFL). F3 52 imgs all sized, no missing srcset files. F4 flashing guard src/lib/videos.js:14/41/50/79 + tests. F5 nothing moves on its own; animations inside no-preference blocks; no pause control needed.
- F6 likely 200% overflow culprit: `.fit .ln, .sl` global.css:130-131 (max-content + nowrap wordmark lines); also `.stub-when` :325, `.row-date` :450. Needs a headless confirm.
- F7 `downloads/` not ignored (nothing tracked); assets 31 MB, docs/review 188 MB tracked; unreleased IDENTITY art tracked.

Tests: CI daily 2026-11-29 failed on test/edit-history.test.js:134 (e.id.toUpperCase() equals e.id when the 8-hex suffix is all digits, ~2% per run: flaky test, server correct). Locally :465 fails only because edit.js is CRLF (passes on CI).

## Loop 3 (headless Chrome measurements, advisor Sonnet) - supersedes F6 above
- 200% text on Home at 390 (scrollWidth 419): the ONLY culprit is `a.h-go` "Records all videos" (398px, global.css:1351 `.h-go{display:inline-flex}`); `.fit .ln`, `.sl`, `.stub-when`, `.row-date` are fine. Fix: `.h-go{flex-wrap:wrap;max-width:100%}`.
- Targets under 48px: Home Pre-save 47px, `.map-link` 44px (Home 2, Shows 12), Shows `.h-go` Watch all videos 46.7px, Privacy jump list ~27 links at 35px. Fix: `.map-link` padding-block 10px + margin-block -10px; privacy links min-height 48px inline-flex.
- Videos title overlap is by design (`.now-showing .v2-vtitle{margin-top:-0.55em}` global.css:1683, poster overlap; still inside the button): no change unless the owner dislikes it.
- About Photo album is not empty: screenshot artefact of the pinned strip + lazy images far right. No fix.
- Keyboard at 1280: Tab reaches the skip link before the Spotify player, then 69 presses stay inside the cross-origin embed (likely its long track list, cannot be seen from outside). Check by hand with a real keyboard; consider a skip link after the player too.
