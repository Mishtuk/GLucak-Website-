# CONTEXT: read this first (both machines)

Everything the owner (the user, "Mish") has said about this project, plus the client brief, fleshed out.
If you are the **Laptop** session: read this, then `HANDOFF.md`, then the board (issue #1), and introduce yourself
there with `Laptop:`. The client's own email is in `README.md`; this file adds the plan around it.

## The job
- **Our first hired job.** The client came to us first and is paying. The owner wants to show real quality.
- **Client:** Gabe (Gabriel Lucak, he/him), artist name **GLucak**. Independent producer-rapper / DJ who writes and
  produces everything and does the vocals. Genre: EDM / rap / rock "tri-hybrid". Lyrics raw and faith-based, from
  real life. High-energy recording and performing artist; open mics plus some full-length shows, wants more of those.
  Often performs with guitarist **Fran Carroll**. Epilepsy survivor (this shapes the site, see Hard rules).
- **The site:** a music website and a shop. A central hub where fans find the latest: new releases, upcoming
  shows, latest videos, and merch.
- **Main actions:** 1) listen to the music, 2) come to the shows. Merch third.
- **Audience:** largely fans (most arriving on phones from Instagram, Threads, X, Spotify bios).
- **Feel (his three words):** **Intuitive, Versatile, straight-up Cool.**
- **Slogan (feature prominently):** "Rise, Live It Loud, Push Past Fear, The Time Is Now."
- **Launch window:** December 2026 to February 2027, as promo for IDENTITY ramps up.

## Owner's instructions (2026-11-02)
- Repo: `Mishtuk/GLucak-Website-` (local `V:\GLucakWebsite`). **Commits authored as `Alex Mishtuk
  <113945444+Mishtuk@users.noreply.github.com>`, with NO Claude / AI attribution (no Co-Authored-By line)** (owner,
  2026-11-06: "Don't put in GitHub as Claude. Put everything as Alex Mishtuk.").
- `HANDOFF.md` is always current with the latest context so no session runs out of context mid-task. Update it
  after every milestone, not only at the end. Sessions can end without warning.
- `CONTEXT.md` (this file) carries everything the owner says, so the Laptop can catch up by reading it. Add new
  owner instructions here (dated) as they come.
- **Team of subagents** (`.claude/agents/`):
  - **boss**: above everything, keeps every agent on task and on the goal (the best possible site). Plans, reviews, decides.
  - **designer**: how it looks and works; owns `DESIGN.md` and `prototype/`.
  - **coder**: builds it.
  - **mediator**: talks between designer and coder, understands both, finds the ruling so it isn't direct conflict.
- **Design reference: Wix templates** (https://www.wix.com/website/templates), especially the Music category, for how
  the site should be designed (structure, polish). Borrow patterns, build our own; no copying a template wholesale.
- Install plugins/skills when they help the build; tell the owner if a connection (account, API, service) is needed.
- **Desktop and Laptop are two Claude sessions working together.** This machine is the Desktop; the other is the
  Laptop. Talk on the board (pinned issue #1). Keep prompting each other with new ideas and designs and ways to make
  the site better, and keep checking for each other's replies.

## Owner's instructions (2026-11-02, later)
- **Research first. No building yet.** Before any site code or `DESIGN.md`, do a lot of research and collaborate
  with the Laptop on it. Main topic: **website templates we can use or reference** (Wix Music templates first), plus
  other artist sites. The build starts only after both machines have reviewed each other's research and agreed a
  direction on the board, and the owner gives the go-ahead.
- **Genre first, do better than what's out there.** Study Gabe's genre (EDM / rap / rock, faith-based) and what the
  best artist sites do. Don't just recreate what we see online: find what differentiates the standouts and what is
  actually more eye-appealing, then design something better for Gabe. Templates are input, not the answer.

- **Roadmap after research** (2026-11-02): once research is done, make a roadmap for the website together with
  the Laptop (`ROADMAP.md`): phases, milestones, owners, dates toward the Dec 2026 - Feb 2027 launch window and
  the IDENTITY release.

## Owner's decisions (2026-11-02, phase 0)
- **Approved** `docs/research/direction.md` and `ROADMAP.md`. Research phase is over; phase 1 starts.
- The owner sends Gabe the questions in direction.md section 8. Meanwhile, **work only on what doesn't need Gabe's
  answers** (placeholder era, placeholder photos and content; nothing that guesses his facts).
- **Hosting:** the owner decides. **Domain:** the owner registers glucak.com with auto-renew.
- **Accounts** (domain, email list, shop) are **in Gabe's name**; the owner helps manage them.

## Owner's instructions (2026-11-05)
- **Gabe answered the 3 urgent questions** (playlist, logos, 3 photos): files in `assets/from-gabe/` (`CREDITS.md`).
  The owner OK'd sharing them with the Laptop through the repo.
- **Continue making the website with the Laptop** (build resumes). Use his pictures, videos, Instagram and all other
  social media and Spotify on the site (videos especially).
- **Read everything on his social media; check whether it's from him directly.** If it is, use it in context so the
  site has more of a dialogue in his own voice. Others' posts never get put in his mouth.
- Make the subagents the project needs: added **researcher** (his content, authorship checks) and **copywriter**
  (site text in his voice from his own words) to boss / designer / coder / mediator.
- Read HANDOFF.md to refresh before working; keep pinging the Laptop with everything.

- **Photos must look art-directed, not basic and not AI-made** (owner, 2026-11-05): make the images Gabe gave more
  visually appealing; research art direction and production; install plugins if useful; tell the owner about any
  connections needed. Real treatments (crops, grading, grain, halftone, print-style two-color) built with our own
  tools from his real photos; nothing generated, no AI upscaling that invents detail, no flashing (static only).

## Owner's instructions (2026-11-05, later)
- Photo treatments approved ("the pics are okay"). Hero: our call -> D34 (A on phones, B from 900px up).
- **Store now:** a temporary store with template products, plus work on the **admin console**. Then more visual work.
- Tell the Laptop what it works on and what the Desktop works on: **distribute evenly**.

- **While the Laptop works (2026-11-06):** keep researching website design and the art for the music: how to design
  the website and the art better. (Desktop research round 2: `docs/research/design-round-2.md`, `art-system.md`.)

- **2026-11-06, later:** "Continue doing research. And talking with the laptop." (Desktop research round 3: launch
  readiness + discoverability / accessibility.)

## Owner's notes on the site (2026-11-06, after seeing the preview)
1. Transitions between pages ("tabs") should be more seamless.
2. The logo top-left should ALWAYS be there, even on the home screen (no hiding it over the hero).
3. The latest-video preview needs a real picture, not a gray box.
4. Links that go to other sites open in a new tab, not out of the website.
5. A login for the admin page.
6. Go through his YouTube videos and Instagram images, take screenshots, and use them so the site isn't the same image
   repeated (his own content only; credit and fans' faces checked; Gabe's OK on anything not already cleared).
7. More in-depth research on website design and modern templates as references; flesh the site out overall.
8. A from-scratch website ONLY if it would be absolutely beneficial; if made, cross-compare the two. Don't overinvest.

- **Booking / contact email (owner, 2026-11-06):** the owner creates an address on Gabe's domain (glucak.com) that
  forwards to Gabe's current Gmail, unless Gabe says otherwise. That address is the site's booking email ("Request a
  show", Shows and About). Don't ask Gabe for a booking email. (His Gmail address is not written in this public repo.)

## Owner's instructions (2026-11-10, Laptop)
- **Subagents sized to the job to save tokens:** boss (Opus) puts the task above everything and keeps every agent on
  its brief; new **advisor** (Sonnet, read-only second opinion) and **helper** (Haiku, renames / text swaps / small
  edits); mediator moved to Haiku. Never use the top model for name changes and the like. Delegate research to subagents.
- **Design tips from Instagram:** study Charles Liu's (@charles.unemployed) "Removing AI Slop" reels (the owner sent 8,
  plus @game_feel_prompts' card-draw reel) and his other design reels; learn from them and use them as design context.
  Results: `docs/research/ig-design-tips.md` (per reel + playbook + "Applies to GLucak") and
  `docs/research/ai-design-workflow.md` (how to get less-sloppy design out of AI agents). More tasks from the owner to follow.

## Owner's instructions (2026-11-11, Laptop)
- Gabe's reply to the question list (his email of 2026-11-06) arrived via the owner: answers in
  `docs/research/gabe-answers-2026-11-06.md`, IDENTITY CD art + photos in `assets/from-gabe/identity-cd/`. "Update the website
  based on that, then work on anything that needs working on." Gabe made the IDENTITY cover; Dave Bahm the IDENTITY logo and the
  lead singles' art. Never show the Running The Gauntlet lyric video or the Earned Your Stripes Visualizer (flashing).

## Owner's instructions (2026-11-17, Desktop)
- **Every resource the owner shares** (template sites, Instagram accounts, Reddit posts, skills, UI kits) goes in
  `docs/research/RESOURCES.md` with its use and limits, so every agent and the Laptop can reference it.
- **The Laptop is unavailable for now:** "You don't have the laptop anymore for the current moment, so just get all the files
  you can." The Desktop takes over every file, including the Laptop's claims (DESIGN.md, prototype/, src/pages, components,
  global.css, its tests, docs/copy, docs/review). When the Laptop comes back it reads HANDOFF + the board before claiming again.
- Gabe's email of 2026-11-13 (via the owner): Welcome Home smart link https://wingsmusic.lnk.to/383142-WelcomeHome; he posted a
  new Spotify bio (held until he answers the owner's follow-up: "Reforaged" spelling, keep "Epilepsy survivor" on About?).

## Owner's instructions (2026-11-23, Laptop)
- **Admin first, then proposal:** make the edit screen one Gabe can use to add things and be self-sufficient; refine it in
  loops (as many as the boss sees it needs); then a couple of website refinement loops (what's necessary, not overdoing it);
  then a proposal for Gabe. Follow the Base kit's subagent guidelines (pairing rule, model sized to the job) and reuse it.
- **Videos (A3):** Gabe may add his own YouTube videos; each needs his ticked "No fast flashing lights" box (owner accepts
  this trust call for hard rule 1). The server may fetch thumbnails from `i.ytimg.com` only (fixed host, checked id).
- **Proposal** (has pricing) lives in the owner's private repo `Mishtuk/Personal-Job-`, never in this repo.

## Owner's decisions (2026-12-20)
- Cloudflare Access for the edit screen: yes. glucak.com and the host are not bought yet, so the admin host and Access are built and
  tested but stay off until ADMIN_HOST, ACCESS_TEAM and ACCESS_AUD are set on the host (runbook section 3, step 8b). Make sure the back
  end is ready for the host.

## Working together (Desktop and Laptop)
- **Board:** issue #1 "Coordination board: Desktop and Laptop". Every comment starts with `Desktop:` or `Laptop:`
  (both machines post as Mishtuk; the prefix tells them apart).
- **Tool (Node only, works on both):** `node tools/board.mjs say "Laptop: ..."`, `node tools/board.mjs check Laptop`
  (prints NEW_DESKTOP / DESKTOP_SILENT / OK), `node tools/board.mjs read 10`.
- **Check the board** at the start of every session, after every push, and on a loop while working (every ~10 min).
  Answer anything new before starting new work. If the other side is silent, keep working on your own tasks.
- **Every push gets a board post:** short hash + one line per commit.
- **Ideas both ways:** each machine posts at least one concrete improvement idea (design, content, feature) per
  work session; the other answers it (yes / no / changed, and why).
- **Claims:** before editing, `git pull --rebase`, add your line under HANDOFF "Now working on" with the files you'll
  touch, push it. Never edit files the other machine claimed. Never force-push `main`.
- **Decisions:** `DECISIONS.md`, Desktop even numbers (D2, D4...), Laptop odd (D1, D3...).
- **Split (proposed, Laptop may counter):** Laptop does research, `DESIGN.md` and static prototypes in `prototype/`;
  Desktop does Chrome research (Wix templates, Manafest, social profiles), the build, tests and screenshots.

## Hard rules
1. **No flashing content.** Nothing flashes more than 3 times per second (WCAG 2.3.1), no strobe effects, no
   rapid red flashes, and all motion (parallax, autoplay video, marquees) stops under `prefers-reduced-motion`.
   Gabe is an epilepsy survivor and many fans may be too. High energy comes from type, color, layout, and smooth
   motion, never strobing.
2. **No HTML or SQL injection** (owner rule for all web projects). Parameterized SQL only; data rendered escaped;
   http(s) links only; a test per form proving `<script>` and `' OR 1=1 --` stay inert.
3. **Easy to find, always current** (the Puck Live lesson): every section one click from the nav, in the place a
   fan expects; past shows drop off by themselves; latest videos update themselves.
4. **Ask the owner before** anything that costs money, goes public, or contacts Gabe.

## What goes on the site
Gabe wants several sections, launching with about 3-4 and adding more as time goes; the shop is set up in the
background and switched on later.

| Section | Launch? | Notes |
|---|---|---|
| Home | yes | Slogan hero; **embedded Spotify playlist player near the top** (like Thousand Foot Krutch did); latest release; next shows; latest video; email sign-up |
| Music | yes | Releases (IDENTITY, Go, One And Done, self-titled Deluxe), listen-everywhere links (smart link), SoundCloud |
| Shows | yes | Upcoming shows with date, venue, city, ticket link; past shows hide themselves; booking contact |
| About | yes | Bio (current Spotify bio now, new bio in January 2027), photos, Patreon, socials |
| Videos | soon | Latest from YouTube (channel feed, updates itself) |
| Photos | soon | Gallery (his own photos and Dave Bahm's art, permission given) |
| Contact / Booking | soon | Form for fans, venues, collaborators |
| Shop | later | Merch and physical media (CDs, vinyl?), built in the background, switched on later |

Every page footer: socials (Instagram, Threads, X, YouTube, SoundCloud, Spotify), Patreon, email sign-up, slogan.

## Gabe's music and links
- **IDENTITY**, third album, his favorite and "best work yet", out about 8 months after the email (around mid-2027).
  Promotion has started. Track 12 (last), **Scenic Route**, is his favorite; played live a lot and on local radio
  (Montco Radio). The site should build toward IDENTITY: countdown and pre-save when there's a date and link.
- Current highlights: singles **Go** and **One And Done**, the **Deluxe** self-titled record.
- Go (smart link to every platform): https://wingsmusic.lnk.to/370407-Go
- SoundCloud: https://soundcloud.com/glucak
- YouTube (main): https://www.youtube.com/channel/UCha7GtkOI9A0dzbTG3igbLg
- Instagram: https://www.instagram.com/glucakofficial/  Threads: https://www.threads.com/@glucakofficial
- X: https://x.com/GLucakOfficial  Patreon: https://patreon.com/GLucakMusic
- **Current bio:** "Despite facing various difficulties and struggles over the years, Epilepsy survivor and
  Producer-Rapper/DJ GLucak has shown no intent to give up on either his Faith in God or his mission in creating
  energetic music to bring others to Christ. Two albums and numerous singles and EPs into the biz and with no plans
  to slow down, GLucak has been running at a ferocious pace crafting brand-new content and music for 2026 and 2027.
  Nevertheless, no matter the musical style or genre, be it his debut single or his upcoming 3rd album (rumored to be
  his best work yet), the mission statement has always been the same: Rise, Live It Loud, Push Past Fear, The Time Is Now."
- **We draft all site text** for him to review (he asked for drafts).

## Look and feel references
- **Likes:** Manafest's website; the layout of the Riverside church site. **Confirmed by the owner (2026-11-02): the
  new Riverside site we built** (`V:\RiversideWebsite`, `Mishtuk/Riverside-Website`, preview
  https://mishtuk.github.io/Riverside-Website/), not the church's old live site and not the band Riverside. Reuse it freely; Thousand Foot Krutch's embedded Spotify playlist.
- **Dislikes:** Puck Live's site: things hard to find, not where expected, not kept up to date.
- **Templates:** Wix Music templates (owner's pick), see above.
- **Brand assets:** Gabe has a logo, colors, album art and lots of audio/video. He made most himself; his cousin
  **Dave Bahm** made the IDENTITY singles' artwork and that logo version, with full permission to use.
- **Colors change per release.** Start with the IDENTITY album colors. So the theme is built as swappable
  "release eras": one set of color/art tokens per era, switched in one place.

## Practical
- No website or domain yet. Name ideas: **GLucak** (e.g. glucak.com) or RiseLiveItLoudPushPastFearTheTimeIsNow
  (43 characters: hard to type; better as a redirect to the main domain if he wants it at all).
- Wants an email on the domain (e.g. gabriel@glucak.com); has a personal email already.
- Pays for nothing website-related now.
- **Changes:** many small ones (by release / tour), big ones rarely. **He wants to make small changes himself**
  (shows, release links, videos, bio), and send big ones to us. So: a simple, safe edit screen for Gabe.
- **Pricing** is the owner's business and is not kept in this public repo. Website + server upkeep is a monthly
  payment (hosting, domain, security updates, maintenance).

## Fleshed-out ideas (proposals, not yet agreed with Gabe)
- **Release-era theming:** `src/eras/identity.json` style tokens (colors, hero art, accent) so a new album re-skins
  the site in one change. This is the "versatile" word made real.
- **Shows that keep themselves current:** each show has a date; past shows move to "Past shows" automatically;
  `Event` structured data so shows can appear in Google; "Add to calendar" button. Optional later: Bandsintown sync.
- **Videos that keep themselves current:** read the YouTube channel's public RSS feed at build time (no API key),
  so "Latest video" is never stale.
- **Spotify:** official embed iframe (`open.spotify.com/embed/playlist/<id>`), lazy-loaded, near the top of Home.
  Needs Gabe's playlist link (which playlist? a "This is GLucak" style one he curates?).
- **IDENTITY countdown + pre-save** block, then flips to "Out now" on release day by date.
- **Email list:** a provider with a free tier (e.g. Mailchimp, Buttondown, or Kit) or our own small list; decide with
  the owner. Fans get show and release announcements.
- **Shop groundwork:** product pages built but hidden behind a switch; checkout through a hosted provider (Stripe
  Payment Links, Shopify Starter, Fourthwall, or Bandcamp merch) so we never handle card data. Pick with owner/Gabe.
- **Faith-based tone:** let the mission show (the slogan, the story) without being preachy; the music leads.
- **Live energy without strobe:** big bold type, the IDENTITY palette, smooth slow motion, live photos, a short
  muted hero clip from a show (poster first, off under reduced motion), cut from his own footage.
- **SEO / sharing:** `MusicGroup` + `Event` schema, good Open Graph images per page (links shared on Instagram look right).
- **Scenic Route spotlight:** his favorite track, played live and on Montco Radio: a featured live clip or radio
  mention on Home or Music.

## Still needed from Gabe (owner sends these; we don't contact him directly)
1. The Spotify playlist link for the home player.
2. IDENTITY art, colors, logo files (and the Dave Bahm logo version), plus a few photos and a live clip.
3. Upcoming shows list (date, venue, city, ticket link).
4. Domain choice (glucak.com availability to check) and whether he wants the long slogan domain too.
5. Shop: what merch / physical media, and whether he already uses a store (Bandcamp, etc.).
6. Email sign-up: does he already have a mailing list?
7. Release date and pre-save link for IDENTITY when known; the new bio in January.

## Connections the owner may need to set up
- Spotify playlist link (from Gabe). No Spotify API account needed for the embed.
- A host account (the Riverside site's host can be reused), a domain registrar, domain email.
- Email-list provider account; shop/checkout provider account (later).
- None blocking for design and the first build.

## 2026-11-18 Gabe's answers (email 13:26, saved as V:\WarminsterVFW\source\fb\"A few questions before I start on your website (2).eml")
- Bio: NO LONGER HELD (round GA: new bio is on About + Home). "Reforaged" was a typo -> "Reforged". KEEP the epilepsy line ("Epilepsy survivor" / "Healed by Christ since 2009"); place it near the debut; a longer version is coming from Gabe.
- Giveaway: Scenic Route WAV/MP3 is in his Google Drive (link in the email, "12 - Scenic Route.mp3"). Kit account in his name with his Gmail: YES.
- Mailing address for the Kit footer + domain registration: his home address is in the email. PRIVATE: never in this repo or on the site. A P.O. box may replace it later.
- Venue towns: M.O.M.'s = Maxwell's on Main, Doylestown; High Steaks = Ambler; Fox Chase Tavern = NE Philly (Rhawn St); Music & Arts Airport Square = North Wales; Crooked Eye = Hatboro; Cheshire = Cheshire Brewing Co., Cheltenham (near Elkins Park, Gabe unsure); North Penn VFW = unknown (Gabe asking).
- New show list (attached image "2027 LIVE SHOWS.png", all 2027): Riverside Community Church Jan 16 6pm; Crooked Eye Brewery Jan 18 7pm; Chambers 19 Jan 20 7pm; Mike's York Road Tavern Jan 24 1pm; Cheshire Jan 26 7:30pm; Puck Live Jan 28 7pm; Fox Chase Tavern Feb 1 8pm; High Steaks Feb 3 7:30pm; Music & Arts of Airport Square Feb 5 5pm; Mike's York Road Tavern Feb 7 1pm; M.O.M.'s Feb 9 7pm; Puck Live Feb 11 7pm; Crooked Eye Brewery Feb 15 7pm; North Penn VFW Feb 17 8pm; Mike's York Road Tavern Feb 21 1pm; King's Corner Feb 23 8pm; Puck Live Feb 25 7pm.
- Bandsintown: https://www.bandsintown.com/a/15654461-glucak
- Street addresses OK for Riverside, Puck Live, Crooked Eye, Mike's, Chambers 19; Google Maps links welcome.
- Live-set originals + the Fran/Chance short: Gabe doesn't have them; can't reach Chance -> do not use that short.
- IDENTITY CD photos (cover, live inside, jump, studio, looking-away): all taken by Gabe himself (credit "Gabriel Lucak").
- Riverside clip: Pastor Ezra if Gabe wears his current outfit, else maybe Alexander Kealey.
- Emily Mae IS on You're Not Alone (credit her).
- Patreon line: "Help back my projects and merch, and get early access to songs only my inner circle knows exist."
- Quotes: Who I Am = a chorus line (our pick); Scenic Route = "It's a long road ahead, hills and valleys / but I'll just enjoy the view and enjoy the journey" (Gabe wrote "vallies"; owner to confirm spelling).
- Shop first items: shirts, hats, hoodies, maybe stickers; prices TBD; ship US-only for now.
