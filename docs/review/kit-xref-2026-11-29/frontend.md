# Front-end review vs Base kit, 2026-11-29 (designer, review only)

## Results
- `npm test`: 418 tests, 417 pass, 1 FAIL (twice): test/edit-history.test.js:463 "go back and Save never overlap; a second browser tab's newer draft is not overwritten":
  `assert.ok(js.includes('if (saving[kind]) return; // no second save while one is on its way\n    if (H[kind]?.busy) return;'))` -> false. It is a source-string assertion; edit.js wording drifted (code vs test), needs a check that the behaviour still holds.
- check-site (8 pages, `MSYS_NO_PATHCONV=1` needed in Git Bash, ~4 min): FAIL, 74 problems. Full output: check-site.txt. Real ones listed below; the rest are repeated-text lint on /edit/ and /shows/ lists.
- Score /40: 34 (unchanged). Audit /20: 18 (unchanged). Visibility 3, match 3, control 3, consistency 4, error prevention 3, recognition 4, flexibility 3, minimalist 4, errors 3, help 4. No new regressions seen; the open items are the known a11y ones plus the new kit checks (which are stricter than loop 5).

## Issues (ranked)
| Pri | Page / width | Problem | Smallest fix |
|---|---|---|---|
| P1 | / at 390, 200% text | Page 29px wider than window (known, still true) | find the widest element at 200% (likely hero wordmark or show card) and add min-width:0 / overflow-wrap |
| P1 | /edit/ 390, 200% | 152px overflow (private page, new) | let `.ed-row` wrap at 200% |
| P2 | / and /shows/ 390 | Map links 44px, Pre-save 47px, "Skip the Spotify player" 1x1 (visually hidden until focus, fine) | min-height:48px on `.map-link`, pre-save link |
| P2 | / 390 and /videos/ | "Watch all videos" under 48px (HANDOFF; not in this run's list, unverified) | min-height 48px |
| P2 | /videos/ 390+1280 | Video title "YOU'RE NOT ALONE" overlaps the bottom edge of the player frame | check intended; else add margin-top |
| P2 | /about/ 390 reduce shot | "Photo album" section is mostly empty with a 01 sliver of the pinned strip in a full-page capture; probably a capture artefact of the horizontal strip, confirm on a phone | verify manually |
| P2 | /edit/ 390 | Venue names truncated ("Mike's Yor...", "Crooked E...") in the list Gabe edits; fixed bar covers last rows; "Download a backup" link 26px tall; no meta description | give venue its own full line; pad bottom of list by bar height; 48px link; add description (noindex page) |
| P2 | / 1280 | Two-column fill: .v2-side 268px beside .v2-main 384px (70% rule) ; /shows/ side 599 vs 2687 (22%, side not sticky) | make `.shows-side` position:sticky |
| P3 | all | Playlist iframe has no visible focus ring (third-party, unfixable); Tab at 1280 on / "never reached" 40 controls (likely the iframe swallowing Tab in the headless run, verify by hand) | none / manual keyboard pass |
| P3 | / /shows/ /videos/ | Slop lint: "!" inside button text for record titles "Duck, Dodge, Jump, Fight!" and "Thank you Riverside!" (real titles) | allow-list or aria-label without "!" |
| P3 | /privacy/ 390 | TOC links 35px tall | 48px min-height |
| P3 | /shows/ | Repeated link text lint (addresses) | ignore, real data |
| P3 | / | Home h2 "Music Rise"/"Shows Live It Loud" repeat /music/ and /shows/ headings (kit "duplicate heading") | accept (brief's slogan words) |

## Goal fit
Listen and shows one tap: header nav, phone bar, hero LISTEN/SHOWS on Home, footer LISTEN SHOWS JOIN on every page seen. Spotify player at the top of Home and Music. Feels cool (huge condensed type, halftone photos, vinyl row) and intuitive; Shows page has Today stub, Next full show jump, calendar and share per row. Epilepsy: nothing animates under reduced motion in check-site (getAnimations 0, no motion failures), footer Motion switch present ("Motion: off (device setting)"). Pause for >5 s auto motion not triggered in check (no failures); a hero pinned h-scroll is scroll-coupled, not autonomous.

## Working well
One-tap Listen/Shows everywhere, real empty/Played states, no overflow 320-1600, 0 animations under reduce, contrast passes, labels/alt/lang/h1 pass, motion switch, strong identity.

## Definition of done cross-reference
- PASS: build; no overflow 320-1600 (check-site) ; reduced motion 0 animations; ids unique; no console/CSP errors; contrast; lang/h1/title/description (public pages); alt; labels; viewport/canonical/JSON-LD; no "The" headings; links resolve; screenshots taken and looked at (Home, Shows, Music, Videos, About, Edit 390; Home, Shows, Videos 1280).
- FAIL: npm test 1 failure; check-site exit 1 (74); 200% text overflow on / and /edit/; 48px targets (map links, Pre-save, privacy TOC, backup link); two-column fill on / and /shows/ at 1280; "!" in record button names (slop lint); /edit/ no meta description; edit-bar covers content at 390.
- UNCHECKED: axe not run; accessible name of every icon button (by hand); keyboard Tab through Spotify iframe; video flashing check of YouTube clips (embeds third party); image srcset/sizes/AVIF and LCP not lazy; fonts self-hosted woff2 weights and no third-party request before consent (Spotify/YouTube iframes load on Home: check they are behind a click or accepted); `--live`; git status downloads/; Home screenshot at 390 motion-on vs reduce compared only in measurement.
