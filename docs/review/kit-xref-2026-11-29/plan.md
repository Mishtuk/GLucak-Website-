# Kit cross-reference: boss plan (Desktop boss, 2026-11-29)

**Task:** close the review findings that matter for launch (week of Jan 11, 2027) without touching the Laptop's admin files.
**Done when:** every "act" row below is done or handed to the Laptop on board #1, `npm test` is green on CI, check-site shows no
200% overflow and no tap target under 48px on public pages, and the owner has the decision list.
Sources: frontend.md (F, designer), security.md (S, Opus advisor), kit-gap.md (K, advisor), verify.md (V, which wins where they differ).

## 1. Findings (triage)
| id | source | evidence | conf | decision |
|---|---|---|---|---|
| T1 | V | test/edit-history.test.js:134, `e.id.toUpperCase()` equals `e.id` when the suffix is all digits (~2% of CI runs; CI failed 11-29) | high | act (Laptop file, round 5) |
| T2 | F, V | test/edit-history.test.js:463-465 source-string check fails locally only, because edit.js is CRLF | high (V) | act: `.gitattributes` eol=lf for js (Laptop file, round 5) |
| A1 | F, V | Home 29px overflow at 200% text; culprit `.fit .ln, .sl` global.css:130-131 (max-content + nowrap), also :325 `.stub-when`, :450 `.row-date` | medium (headless confirm needed) | act (WCAG 1.4.4) |
| A2 | F | map links 44px, Pre-save 47px, Watch all videos (unverified), privacy TOC 35px | high (check-site) | act (WCAG 2.5.8 + our 48px rule) |
| A3 | F | /edit/ 152px overflow at 200%; backup link 26px; venue names cut off; edit bar covers last rows; no meta description | high | act (Laptop file, round 5) |
| A4 | F | /videos/ title "YOU'RE NOT ALONE" overlaps the player's bottom edge at 390 + 1280 | medium | act: look first, fix only if real |
| A5 | F | /about/ Photo album almost empty in full-page shot | low (likely capture artefact) | act: check on a real 390 viewport only |
| A6 | F | Tab at 1280 "never reached" 40 controls; Spotify iframe has no focus ring | low (headless) | act: one manual keyboard pass; ring itself is third-party, skip |
| A7 | F | two-column fill on / and /shows/ at 1280, `.shows-side` not sticky | medium | skip: kit layout heuristic, no effect on listen / shows; Home height cap D114 |
| A8 | F | "!" in record titles flagged by slop lint | high | skip silently (real titles) |
| A9 | F | repeated link text (addresses), Home h2 repeats page headings | high | skip: real data / slogan words from the brief |
| P1 | F, V | Spotify iframe loading=lazy, no facade: open.spotify.com contacted near the viewport before any click (RiseBand.astro:23; Home, Music) | high | skip the code change; see ruling below; owner gets a one-line Privacy wording fix |
| P2 | V | fonts self-hosted, images sized, flashing guard videos.js:14/41/50/79 + tests, nothing moves on its own | high | no action (pass) |
| S1 | S, V | server.js:163-166 client IP = rightmost X-Forwarded-For, never checked on Render: one wrong entry = one shared bucket, 5 bad passwords lock Gabe out | high | act on the real host (round 7); Gabe updating it himself is the goal |
| S2 | S, V | signup.js:10-46 honeypot + per-IP limit, no Turnstile; double opt-in is only the Kit form setting | medium | owner confirms double opt-in; Turnstile only if it is off (adds a third-party script, Privacy 5.5 would need a change) |
| S3 | S | rate-limit keys use the full IPv6 address; a /64 rotates freely | medium (security) | act: sign-up key in round 4; login key with the Laptop (round 5) |
| S4 | S, V | tools/preview.mjs:20,26,71 GITHUB_TOKEN reaches build + server env and clone args | medium (low impact, V) | act (round 4) |
| S5 | S, V | server.js:141-146 public sign-up keeps reading past 2 KB, no idle timer | high | act: reuse `readBody(req, 2048)` (round 4) |
| S6 | S | src/lib/upload.js:17-33 parallel 40 MP decodes can OOM 512 MB (signed-in only) | medium | act: `sharp.concurrency(1)` + one at a time (Laptop file, round 5) |
| S7 | S | server.js:87-117 uncached HTML fill + brotli per request | low | skip: measure first; Cloudflare rate rule at deploy (round 7) |
| S8 | S | server.js:192 DEV_EDITOR trusts Host + loopback behind a proxy | medium (misconfig only) | act: also require TRUST_PROXY !== '1' (Laptop, round 5) |
| L1 | S, K | launch gaps: HTTPS redirect + HSTS on live host, env vars, limits reset per deploy, off-site backups + one rehearsed restore, uptime, logging | high | act after the host decision (round 7) |
| K1 | K, V | `downloads/` not in .gitignore (nothing tracked yet); kit gitignore rules missing | high | act (round 1) |
| K2 | K | perf numbers never recorded (tools/perf.mjs exists) | high | act (round 6) |
| K3 | K | Gabe's guide "predates A1-A3" | low: HANDOFF says synced in a98fb61 | skip; re-sync once after admin loops 11-20 (round 8) |
| K4 | K | launch checklist + runbook Render-specific, written 11-06 | high | act after host decision (round 7) |
| K5 | K, V | repo PUBLIC, tracks unreleased IDENTITY art (assets/from-gabe/identity-cd/, 7 files) + 188 MB review shots | high | owner decision (see ruling) |
| K6 | K | content freeze, Gabe's written sign-off, maintenance plan, glucak.com DNS, booking email | high | owner (contacts Gabe / money) |
| K7 | K | GLucak row in kit context/projects.md | high | skip: kit repo, done at project end with the refinement-log lines |

**Ruling P1 (Spotify before a click).** The privacy page does not promise "nothing third-party before a click": 5.2 says the
playlist player "loads from Spotify as you scroll to it", only the per-release player waits for a press, and 5.5 says a loaded
player may set its own cookies. So the behaviour is disclosed, not a broken promise. Listening is action #1 and the player-first
layout (OV3) is the point, so a click facade (one more tap, plus a fake player to keep current) is not worth it. One gap: on Home
the player sits near the top, so it loads on arrival, not "as you scroll". Fix the words, not the code: 5.2 -> "loads from Spotify
when the page opens or as you scroll to it". Privacy is owner-approved legal text (J2 precedent), so the wording goes to the owner.

**Ruling K5 (IDENTITY art in a public repo): urgent this week, not tonight.** It has been public since 11-06, so a day changes
nothing, but every day adds risk of Gabe's tracklist and inside art leaking months before a mid-2027 release, and deleting the
files does not purge git history. The cover is already used on the site (products.json), so the back tracklist + inside live
shot are the sensitive ones. Only the owner can change visibility (and the gh-pages preview stops working on a free private repo).

## 2. Rounds (Desktop; one agent at a time; smallest first)
**Collision rule.** The Laptop claimed on 2026-11-23: src/pages/edit/, public/js/edit.js, server.js edit routes, src/lib/store.js,
backup.js, upload.js, test/edit*.test.js; admin-look loops 11-20 are still queued. Before each round, post a claim with the exact
files on board #1 (`node tools/board.mjs`), then `git pull`. Never touch a Laptop file. Laptop items go as one board brief (round 5).
In server.js, touch only the public sign-up route and the client-IP function, and say so in the claim.

| # | Task (one line) | Owner + partner | Model | May touch | Done when | Out of scope |
|---|---|---|---|---|---|---|
| 1 | Add `downloads/` + kit gitignore lines (keys, logs, .work) | helper, no partner (not coder/designer) | Haiku | .gitignore | `git check-ignore downloads/x` matches; `git status` clean; npm test green | removing tracked shots |
| 2 | Public a11y: 200% overflow on Home (global.css:130-131, :325, :450) + 48px map links, Pre-save, Watch all videos, privacy TOC | coder + advisor; mediator if the wordmark wrap changes the look | Sonnet | src/styles/global.css, the components holding those links, src/pages/privacy/index.astro (CSS/classes only, no text) | check-site: no overflow at 200% on all public pages 320-1600, no public target under 48px; shots 390 + 1280, both motion states | /edit/, layout fill (A7), copy |
| 3 | Check /videos/ title overlap (A4) and About album at a real 390 viewport (A5); fix only what is real | coder + advisor | Sonnet | src/pages/videos/, src/pages/about/, global.css | before/after shots; either fixed or "artefact" written in the round note | other pages |
| 4 | Public sign-up hardening: readBody(req, 2048) (S5), IPv6 /64 key (S3 sign-up), trimmed env in preview (S4) | coder + advisor | Opus (security) | server.js sign-up route only, src/lib/signup.js, tools/preview.mjs, test/signup*.test.js | a test for each: >2 KB body cut, two IPs in one /64 share a bucket, build env lacks GITHUB_TOKEN; npm test green | login limits, Turnstile, edit routes |
| 5 | Board brief to the Laptop, to fold into admin loops 11-20: T1 flaky id test, T2 `.gitattributes` eol=lf, A3 /edit/ items, S6 sharp.concurrency(1) + queue, S8 DEV_EDITOR + TRUST_PROXY, S3 login /64 key | boss writes; Laptop runs with its own advisor | brief: Opus boss; Laptop picks | board #1 only | brief posted; Laptop acks or hands the claim back | Desktop editing those files |
| 6 | Record perf numbers (tools/perf.mjs) + one manual keyboard pass at 1280 through the Spotify player (A6) | helper | Haiku | docs/review/kit-xref-2026-11-29/perf.md | numbers per page written; Tab reaches the footer past the iframe, or the trap is filed | fixing perf |
| 7 | After the owner picks the host: client IP from the right header (S1, logged from two devices), HTTPS redirect + HSTS live check, env-var list, R2 off-site backup + one rehearsed restore, uptime, Cloudflare rate rule; rewrite launch checklist + runbook for that host | coder + advisor | Opus | server.js client-IP function, docs/launch/*, tools/ backup script | each item ticked with evidence on the live preview host; restore rehearsal logged | Workers migration |
| 8 | After admin loops 11-20: re-sync docs/guide/gabe-guide.md + docs/copy/admin.md to the shipped edit screen | helper | Haiku | those two files | every guide step matches a 390 screenshot | new guide sections |

## 3. Owner decisions (only you can decide or do these)
1. **Repo visibility (K5).** Rec: make the repo private this week; move the preview to Cloudflare Pages (free, optional Access) or pay GitHub Pro for private Pages.
2. **Ask Gabe** (via you) whether the IDENTITY tracklist / inside art may be public before release. Rec: treat as private until he says yes.
3. **Hosting (K).** Rec: Node host for launch (Render, or Cloud Run with a volume, 1 instance); Cloudflare Registrar + DNS + Email Routing; Workers after launch if wanted.
4. **Kit double opt-in (S2).** Rec: confirm it is on in the Kit form; then no Turnstile, no extra third-party script.
5. **Privacy 5.2 wording (P1).** Rec: "loads from Spotify when the page opens or as you scroll to it"; keep the player, no facade.
6. **Privacy draft line (J2), still open.** Rec: your legal call; the team does not write it.
7. **Taste picks:** palette (?palettes), 30g entrance yes/no, About header frame, Home wordmark split. Rec: decide before the content freeze; the team ships whichever you pick.
8. **Gabe sign-off items (K6):** content freeze date, written sign-off, maintenance plan ($65/mo terms), glucak.com booking address, King's Corner town, "valleys". Rec: one email covering all of them, sent by Dec 14.
9. **Real-device test.** Rec: you or Gabe on one iPhone + one Android before Jan 4 (headless only so far).
