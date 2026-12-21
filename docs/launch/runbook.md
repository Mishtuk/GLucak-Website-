# GLucak launch runbook

For the person doing the launch. Written 2026-11-06 from `docs/research/launch-readiness.md` and the code (`server.js`, `src/lib/`,
`tools/`). The recommended host is **Render** (Starter + 1 GB disk). Everything that is specific to a host is in **section 3**; on
another host, swap only that section. Sections 1, 2 and 4-10 are host-neutral. Companion: `checklist.md`.

**Unverified** marks a price or a step taken from a search summary or a third-party page, or not read at all. Re-check it in the
vendor's own page on the day. **No secrets go in this file.** Keep them in the host dashboard and the password manager.

## 1. What the site needs
- Node >= 22.23.4. Build: `npm ci && npm run build` (Astro, plus `sharp`, a native module; `npm ci` installs exactly what `package-lock.json` pins). Start: `node server.js`.
- **Never deploy `dist/` alone to a static host.** Its event markers are empty (0 rows on `/shows/`); the 17 shows reach visitors and Googlebot only through `server.js`.
- One process and one persistent disk. It must not run as several copies (file writes and rate limits are in memory).
- Outbound HTTPS to `api.kit.com`.
- The build output (`dist/`) lives in the app folder; the live data lives in `DATA_DIR`. A redeploy rebuilds `dist/` and leaves `DATA_DIR` alone.
- `npm test` runs a build first (`pretest`) and should be green on the commit you ship.

## 2. Environment variables
Set these on the host. Leave out any that say "leave unset".

| Variable | Set to | What it does |
|---|---|---|
| `SESSION_SECRET` | 32+ random characters | Signs the `/edit/` login cookie. In production, if it is missing or shorter than 32, the edit routes answer 503 and log "Edit screen off". Changing it signs everyone out (fine). |
| `EDITOR_USERS` | `gabe:<hash>` (more with commas: `gabe:<hash>,alex:<hash>`) | Who may sign in at `/edit/`. Name then a password hash (`s2.`, 32 hex, a dot, 128 hex; older hashes without the `s2.` still work). A bad entry is skipped with a warning. A new hash ends that editor's old sessions. |
| `DATA_DIR` | the persistent disk path, e.g. `/var/data` | Where `shows.json`, `shows.prev.json`, `products.json` and `uploads/` live. Default is `.data/` inside the app, which is lost on redeploy on most hosts. |
| `TRUST_PROXY` | `1` | Trust the host's `X-Forwarded-For` and `X-Forwarded-Proto` headers: real client IP for rate limits, and HTTPS detection for secure cookies and HSTS. Only set it behind the host's proxy. |
| `KIT_API_KEY` | from Kit (Settings > Developer / API) | Server-side sign-up to Kit API v4 (sent as `X-Kit-Api-Key`). Never in the browser or the repo. |
| `KIT_FORM_ID` | the number of the one Kit Form | The form new subscribers are added to. |
| `SHOP_ENABLED` | leave **unset** at launch (`1` turns the shop on) | `1` adds Shop to the nav, phone bar and footer. Read per request, so flipping it needs a restart, not a rebuild. |
| `NODE_ENV` | `production` | Production mode (also on if `WEBSITE_SITE_NAME` is set, as Azure does). Render sets it at run time for Node services; setting it yourself is harmless. |
| `PORT` | leave unset on Render (it supplies one) | Port the server listens on; default 8080. |
| `SITE` / `SITE_URL` | leave unset | Canonical site, default `https://glucak.com`: read at build time (canonical, og:url, Home JSON-LD) and by server.js at run time (show JSON-LD url and @id), so set it in both or neither. Only set to preview on another address (for a staging build). |
| `ADMIN_HOST` | leave **unset** until the domain, the host and Cloudflare Access are set up (section 3, step 8b); then `studio.glucak.com` | The edit screen's own address. Not a secret. Set it at **build and run time** (both or neither): the build points the footer Sign in at `https://<ADMIN_HOST>/`, and the server answers on it: `/` opens `/edit/`, other pages go to `SITE_URL`, every reply is noindex. On every other host (glucak.com, www, `*.onrender.com`) `/edit/` is then the normal 404. A value that is not a plain host name (no `https://`, port or path) turns the edit screen off (503, log line "Edit screen off"). Unset: `/edit/` on every host, as before. |
| `ACCESS_TEAM` | the Zero Trust team name: `myteam` for `myteam.cloudflareaccess.com` | With `ACCESS_AUD`: every request to the admin host except GET/HEAD of `/`, which only redirects to `/edit/` so the host's health check stays healthy (every `/edit/` request if `ADMIN_HOST` is unset) needs a valid Cloudflare Access token, which the server checks itself (`src/lib/access.js`) before anything else; without one it answers a plain 403. Not a secret. From Zero Trust settings, the team domain (**unverified** menu path). Set both or neither: one alone, or a malformed value, turns the edit screen off (503, "Edit screen off"). In production the server warns if `ADMIN_HOST` is set without these, or these without `TRUST_PROXY=1`. Set them only together with `ADMIN_HOST`. Without it the check runs on glucak.com/edit/, which is not behind Cloudflare (DNS-only), so every /edit/ request is a 403. |
| `ACCESS_AUD` | the Access application's AUD tag (64 hex characters) | Which Access application the token must be for. Not a secret. From the studio application's overview, "Application Audience (AUD) Tag" (**unverified** label). |
| `DEV_EDITOR` | **must NOT be set** | A localhost-only login bypass. It is ignored in production, but keep it out. |
| `SHOWS_FILE`, `PRODUCTS_FILE`, `RELEASES_FILE`, `DIST_DIR` | leave unset | Path overrides for tests and tools. |

### Make SESSION_SECRET
On any machine with Node 24:

    node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

Copy the output straight into the host's env var screen and the password manager. Do not paste it into chat or a file in the repo.

### Make the EDITOR_USERS hash (`tools/hash-password.mjs`)
From the repo folder:

    node tools/hash-password.mjs

It asks for the password (typing is hidden and never lands in shell history) and prints a hash. Alex generates Gabe's password with this tool
(it refuses weak ones and says why), stores it in the shared password manager, and hands it to Gabe in person; Gabe changes it later by asking Alex for a new hash. Then set `EDITOR_USERS` to `gabe:<the hash>`. Do not use `echo 'pw' | ...` or pass the
password as an argument; both put it in shell history. A password manager's CLI can pipe into the tool instead. To change a password,
make a new hash and replace it in the env var; his old sessions end at once. New hashes use the stronger scrypt setting (`s2.` prefix); an old-style hash keeps working until you remake it.

## 3. Host-specific: Render (swap only this section for another host)
Render figures are from search summaries of Render's pages: **unverified** until you read them. Starter about $7/mo, disk about $0.25/GB/mo.
Free web services sleep and cannot have a disk, so use a paid one.

1. Create a Render account (in Gabe's name, owner as a team member where roles exist). Connect the GitHub repo `Mishtuk/GLucak-Website-`.
2. New > **Web Service**. Runtime Node. Region near New York. Instance type **Starter**. **One instance only.**
3. Build command: `npm ci && npm run build`. Start command: `node server.js`.
4. Node version: Render reads `.node-version` (24). Change that file, not `NODE_VERSION`, to move Node. (The `engines` range >= 22.23.4 alone would give the newest Node, a major nobody tested; CI tests the 22 floor.)
5. Add a **Disk**: 1 GB, mount path `/var/data`. Set `DATA_DIR=/var/data`. (Adding a disk disables zero-downtime deploys: expect a few seconds down per deploy.)
6. Add the env vars from section 2.
6b. Auto-rebuild: in Render, Settings > Deploy Hook, copy the URL. In GitHub (repo Settings > Secrets and variables > Actions) add a repository secret named **`RENDER_DEPLOY_HOOK`** with that URL. The `deploy` job in `.github/workflows/daily.yml` then POSTs it after each daily test pass; with no secret it prints "skipping" and does nothing.
7. Health check path: `/`. First deploy; open the `*.onrender.com` URL and run the smoke test (section 7) there before touching DNS.
8. Custom domain: Settings > Custom Domains > add `glucak.com` and `www.glucak.com`. Render shows the DNS targets and issues free TLS once DNS verifies. Use the exact values it shows in section 4.
8b. **Admin address and Access: switch them on in this order**, after the domain and the host (until then `ADMIN_HOST`, `ACCESS_TEAM` and `ACCESS_AUD` stay unset):
    1. Add `studio.glucak.com` as a custom domain on the **same** web service (one instance, same disk). Apex, www and studio make three custom domains; check the plan allows that (**unverified**).
    2. Add the `studio` CNAME at Cloudflare **DNS-only** (grey, section 4) and wait until Render shows its certificate issued.
    3. Create the Access application for `studio.glucak.com` (checklist section 3), then turn the `studio` record's proxy on (orange). SSL/TLS mode **Full (strict)**.
    4. Set `ADMIN_HOST`, `ACCESS_TEAM` and `ACCESS_AUD` **together** (section 2) and redeploy, so the build and the server both see them (Render env vars reach the build, **unverified**). Access on a record that is still grey is a 403 for every studio request: Cloudflare adds its token only on proxied records.
    5. Ship in the same deploy: the Privacy page naming Cloudflare (2.3, section 4, and its `CF_Authorization` cookie next to `gl_edit` in 6.3; the owner gives the words) and `docs/guide/gabe-guide.md` section 1 (the new address and the Cloudflare step). Send Gabe the new address: his old `/edit/` bookmark is now the 404 page.
    6. Run the admin-host checks in section 7. First, view source on glucak.com: the footer Sign in must be `https://studio.glucak.com/` (proves the build saw `ADMIN_HOST`; if not, Clear build cache & deploy).
9. **Deploy hook**: done in 6b (the URL is a secret; it lives only in the GitHub secret `RENDER_DEPLOY_HOOK`).
10. **Daily rebuild** (needed so the IDENTITY days-to-go and release flips update): the `deploy` job in `.github/workflows/daily.yml` (6b) POSTs the hook after the 09:00 UTC tests pass. Do not add a second rebuild workflow. Run `daily` once by hand (`workflow_dispatch`) before launch and check Render's Events log; a deploy takes a minute or two with a few seconds down.
11. Logs: Render dashboard > Logs. Snapshots: Render snapshots the disk every 24 h and keeps 7 days; a restore from a snapshot wipes later changes. **Treat this as a convenience, not the backup** (section 10).
12. Rollback: Render dashboard > Events > pick the last good deploy > Rollback (**verify** the button name on the day). Locate it before launch day.

On **Azure App Service (Linux)** instead: use `/home/data` as `DATA_DIR` (**confirm** `/home` persistence on Linux), `WEBSITE_SITE_NAME` makes the server treat itself as production, and the daily rebuild is a GitHub Actions schedule that redeploys. On **Fly.io**: a Volume, a Dockerfile, 512 MB RAM (sharp is tight on 256 MB), and `fly deploy` from Actions.

## 4. DNS
Registrar and DNS at Cloudflare is the recommendation (free DNS, fast changes). Use the exact targets your host and mail providers show; the values below are placeholders.

**The day before cutover (e.g. Sun Jan 10, or earlier if the site goes live on the domain before launch):** lower the TTL of the existing apex and `www` records to **300 seconds**. Wait for the old TTL to pass.

| Record | Name | Value | Notes |
|---|---|---|---|
| A or ALIAS/CNAME-flattened | `glucak.com` (apex) | the host's target (Render shows an A record or CNAME; Cloudflare flattens a CNAME at the apex) | If the host allows only A records at the apex, make `www` the canonical and redirect the apex to it. |
| CNAME | `www` | the host's target (Render: `<service>.onrender.com`) | Both names must land on one canonical address over HTTPS. |
| CNAME | `studio` (the admin host) | the host's target (Render: `<service>.onrender.com`) | Add it DNS-only (grey). Turn the proxy on (orange) for this record only, and only after the host shows its certificate issued; Cloudflare Access works only on proxied records (**unverified**). SSL/TLS mode **Full (strict)**. The apex and `www` stay DNS-only. |
| MX | `glucak.com` | Cloudflare Email Routing records (or the paid mailbox provider's) | Added by turning Email Routing on. Forwarding only; it cannot send. |
| TXT (SPF) | `glucak.com` | one record only, e.g. `v=spf1 include:<kit-or-mail-provider> ... ~all` | **Only one SPF record may exist.** Merge senders into it. Use the include values Kit and the mailbox provider give you. |
| CNAME/TXT (DKIM) | as given | the DKIM records Kit and the mailbox provider give you | Needed for Kit to send from the domain. Verify the exact steps in Kit's help on the day (not read). |
| TXT (DMARC) | `_dmarc` | `v=DMARC1; p=none; rua=mailto:<owner mailbox>` | Start at `p=none`. After a few clean weeks, move to `p=quarantine`. |

If Cloudflare proxies the site (orange cloud), start with DNS-only (grey) until the host's certificate is issued, to avoid a redirect loop (**check** on the day).
Check mail with a test send to a Gmail and an Outlook inbox; in Gmail use "Show original" and read SPF / DKIM / DMARC = PASS.

## 5. Before the cutover (night before / morning of)
1. Host service built from the exact approved commit and healthy on its own `onrender.com` URL; smoke test (section 7) passes there.
2. Env vars as in section 2; `SHOP_ENABLED` unset; `DEV_EDITOR` unset.
3. TTL lowered a day ahead (section 4).
4. Old DNS values written down (export the zone or screenshot it). Keep the old site, if any, up for a week.
5. A fresh backup taken and stored off the server (section 10). **After host decision.**
6. Uptime monitor created (UptimeRobot free: 5-minute checks, email alerts, **unverified** current limits) on `https://glucak.com/`. **After host decision.**
7. Search Console: Gabe's Google account verifies glucak.com (DNS TXT record) so the sitemap can go in (section 11).
8. `npm audit` on the exact commit to ship (the 4 moderate findings are build-time only, via svgo/css-what); note the result in `HANDOFF.md`.
9. DNS security: a CAA record naming the CA the host uses (`letsencrypt.org` on Render, **verify**), and DNSSEC on at Cloudflare with the DS record added at the registrar (a Cloudflare Registrar domain does it in one click).

## 6. Cutover
1. Add or change the apex and `www` records to the host's values (section 4). Do mail records the same day if not already in.
2. In the host, check both names show as verified and the certificate is issued.
3. Wait for DNS: `nslookup glucak.com` and `nslookup www.glucak.com` should return the host. With a 300 s TTL it takes minutes.
4. **Before HSTS counts on anything**, run all four and read the status line: `curl -I http://glucak.com/`, `curl -I http://www.glucak.com/`, `curl -I https://glucak.com/`, `curl -I https://www.glucak.com/`. Each must be a single `301` to `https://glucak.com/` (apex is canonical) or a `200` there, never a loop or a different host. Then check the HTTPS reply has `Strict-Transport-Security`.
5. Run the smoke test (section 7) on the real domain.
6. Only then tell Gabe and announce. Raise the TTL back to 3600 or higher after a stable day.

## 7. Smoke test (on the domain, phone and desktop)
- [ ] `/`, `/music/`, `/shows/`, `/about/`, `/privacy/` load, no console errors, fonts do not reflow, Spotify player shows.
- [ ] Nav: every page is one tap from the menu. `/shop/` is not linked and is noindex.
- [ ] `/robots.txt` and `/sitemap.xml` exist; the sitemap lists no `/shop/`.
- [ ] View source of Home: canonical is `https://glucak.com/...`, share image 1200x630, no stray `localhost`.
- [ ] **404 status:** open `/no-such-page/`. The page reads "That page isn't here. The music is." **and** the HTTP status is 404 (`curl -I https://glucak.com/no-such-page/` shows `404`). It sends `X-Robots-Tag: noindex`.
- [ ] **`/edit/` sign-in:** open `/edit/` (once `ADMIN_HOST` is set: `https://studio.glucak.com/`), sign in as `gabe` (his password). A wrong password is refused and, after several tries, rate limited. Signed out `/edit/api/shows` answers not signed in.
- [ ] **A test show:** add a show dated in the future (venue "TEST"), see it on `/shows/` and Home without a rebuild, then delete it. Past shows drop off by themselves.
- [ ] **The `.ics`:** on an upcoming show tap Add to calendar (`/shows/<id>.ics`): it downloads `glucak-<id>.ics` as `text/calendar` and opens in the calendar on iPhone and Android. A past or unknown id returns 404.
- [ ] **Sign-up with Kit:** on Home use the sign-up form with a real address you own: the page says to check the inbox, the confirmation email arrives (not in spam), clicking it makes the subscriber active in Kit. Then try a duplicate and a bad address. The honeypot field stays empty. If it fails, check `KIT_API_KEY`, `KIT_FORM_ID` and the host logs; the single-add endpoint path in `src/lib/signup.js` may need the by-id form (see the checklist).
- [ ] Download a backup from `/edit/` ("Download a backup") and open the JSON: shows, products and uploads present.
- [ ] Share-card: paste the Home URL into the Facebook Sharing Debugger and a phone chat; title, description and image show.
- [ ] Uptime monitor green (**after host decision**).
- [ ] `tools/check-site.mjs` (the kit's checker) run with `--live` on `https://glucak.com/` exits 0.
- [ ] Cloudflare > Security > Events (if the proxy is on): no challenge or block for Googlebot. Search Console URL Inspection > Test live URL (section 11) is the proof.
- [ ] **Client IP (on the `*.onrender.com` URL, before DNS and before `ADMIN_HOST`):** from a phone on mobile data, make one wrong sign-in at `/edit/`, then find the Render log line `sign-in wrong: <ip>`. It must be the phone's own public IP (or its /64). If it is any other address, stop: `clientIp` in `server.js` needs a hop count before launch.
- [ ] **Admin host and Access (once `ADMIN_HOST`, `ACCESS_TEAM` and `ACCESS_AUD` are set).** Write what you saw in `HANDOFF.md`.
  - View source on glucak.com: the footer Sign in is `https://studio.glucak.com/` (proves the build saw `ADMIN_HOST`; if not, Clear build cache & deploy).
  - In a private window `https://studio.glucak.com/` shows Cloudflare's sign-in page; an email that is not on the list is refused.
  - `curl -si -H "Host: studio.glucak.com" https://<service>.onrender.com/edit/api/shows` gives `403` with `x-robots-tag: noindex`, `cache-control: no-store` and the body `Forbidden` (the server's own refusal: the host's own address skips Cloudflare). Any other status or headers means the host's edge answered first: still no edit screen, but the server's check was not tested; then try `curl -si --connect-to studio.glucak.com:443:<service>.onrender.com:443 https://studio.glucak.com/edit/api/shows` (the right TLS name, straight to the host). Same with a junk header added: `-H "Cf-Access-Jwt-Assertion: x"`.
  - `curl -sI https://glucak.com/edit/` gives `404`, and the page is the normal 404 page.
  - Gabe on his own phone: the Access sign-in (Google, or the emailed code), then his name and password, add a test show, see it on glucak.com, delete it, sign out. His sign-in getting through also proves the server reads Cloudflare's real token (`iss`, `aud`, `exp`): the code was tested only with a local key.
  - Break-glass rehearsed once (section 8, step 6), then everything put back and this list run again.

## 8. Rollback
Pick the smallest fix first.
1. **Bad deploy / bad code:** in the host, roll back to the previous good deploy (Render: Events > Rollback, **verify**). `DATA_DIR` is untouched by a rollback. Re-run the smoke test.
2. **Bad content (a wrong show list):** in `/edit/`, use the one-step undo (the server keeps `shows.prev.json`), or fix the rows.
3. **Wrong DNS or certificate trouble:** put the old DNS values back (kept from section 5, step 4). Cheap with the 300 s TTL.
4. **Damaged or lost data:** restore from the off-server backup (section 9). Render's 7-day disk snapshot is a second chance, not the first.
5. **Host down:** check the host's status page, redeploy the last good build, then restore from backup if the disk is gone. While it is down visitors see an error and Kit sign-ups are lost (the form posts to our server); keep a Kit-hosted form link for Gabe's Instagram bio as a fallback.
6. **Break-glass: Access broken, or nobody can get past it.** In the host, unset `ACCESS_AUD` and `ACCESS_TEAM` (both: one alone keeps the edit screen off), and `ADMIN_HOST` too if the studio address itself is the problem; restart. In Cloudflare DNS set the `studio` record to DNS-only (grey). Sign in with the name and password only: at `https://studio.glucak.com/`, or at `https://glucak.com/edit/` if `ADMIN_HOST` was unset. When Access is fixed, put the variables back, orange-cloud `studio` again, restart, and run the admin-host checks in section 7. (If the server cannot fetch Cloudflare's keys, it answers 403 and tries again at most every 5 minutes; wait 5 minutes before break-glass.)
7. Write down what happened in `HANDOFF.md`.

## 9. Restore from a backup (`tools/backup.mjs`)
Run on the server's shell (Render: the web service's Shell tab), with the same env as the app, so `DATA_DIR` is the disk. Needs a shell on the box; on Render the shell is **verify**.

    node tools/backup.mjs export [out-file]        # one JSON file; same as the edit screen's download
    node tools/backup.mjs restore <file>           # DRY RUN: validates everything and changes nothing
    node tools/backup.mjs restore <file> --yes     # restores

1. Get the backup file onto the server (the file is untrusted; the tool checks every row and photo first and refuses anything over 50 MB).
2. Run the dry run. It prints the data folder, shows and products now vs in the backup, and how many photos are new or overwritten (other photos are kept). Fix any listed problems; a failed check changes nothing.
3. Run again with `--yes`. It first saves the current data as `DATA_DIR/pre-restore-<time>.json`, then replaces the data with atomic writes.
4. Reload `/shows/` and `/edit/`; confirm counts and photos.
5. Gabe can also download a backup himself from `/edit/` any time; restore is owner-only.

**Rehearse this once before launch** against a scratch `DATA_DIR` (checklist section 5).

## 10. Backups and upkeep
- **Off-server backup (after host decision):** weekly (and before any big change), `node tools/backup.mjs export`, or Gabe's download from `/edit/`, copied to a place the owner and Gabe can both read. Host snapshots are not enough (7 days, host-local, a restore wipes later changes). A scheduled job to automate this is a Coder item.
- **Daily rebuild:** the GitHub Actions workflow in section 3, step 10. Check it ran after launch; if it fails the site still serves, but days-to-go and release flips go stale.
- **Rotate secrets:** `SESSION_SECRET` yearly or on a lost laptop; `EDITOR_USERS` when Gabe changes his password; `KIT_API_KEY` in Kit if it ever shows up in a screenshot or chat. Update the host env var and restart.
- **Access upkeep (once it is on):** to end someone's Access session (a lost phone), revoke it in Zero Trust for that user or for the studio application (**unverified** menu path), and also end their edit session: Sign out on any device (it ends that editor's sessions everywhere), or a new hash in `EDITOR_USERS`. To remove someone, take their email out of the application's Allow policy, then revoke their sessions (removing the email may not end a session already open, **unverified**), and remove their entry from `EDITOR_USERS`.
- **Renewals** in the owner's calendar: domain, host card, Kit.
- **Logs (after host decision):** the host's log view. The code must not log emails or hashes; if you see either, treat it as a bug and tell the Desktop.

## 11. Search and indexing (accounts in Gabe's name, Alex added as a user)
Do these the day the domain resolves, in order. Nothing here goes in the repo; no tag is added to the site (the CSP and the Privacy page forbid one).
- [ ] **Search Console:** Gabe signs in to `search.google.com/search-console` with his Google account, adds a **Domain** property `glucak.com`, adds the TXT record at Cloudflare DNS (host `@`), clicks Verify, and never removes the record. Settings > Users and permissions: add Alex as **Full** user.
- [ ] **Sitemap:** Sitemaps > submit `https://glucak.com/sitemap.xml`; status Success.
- [ ] **Request indexing** (URL Inspection) for `/`, `/music/`, `/shows/`, `/videos/`, `/about/`, `/privacy/`.
- [ ] **Test live URL** on `https://glucak.com/shows/` > View tested page > HTML: the 17 shows are in it. Also shows Googlebot is not challenged or blocked.
- [ ] **Rich Results Test** (`search.google.com/test/rich-results`) on `https://glucak.com/` and `https://glucak.com/shows/`: the Event items are valid.
- [ ] **Bing Webmaster Tools:** Gabe signs in, Import from Google Search Console, add Alex as a user, submit the sitemap by hand.
- [ ] **28 days after launch:** Alex reviews Search Console (Pages: indexed count, Performance: queries, Enhancements: Events) and writes the result in `HANDOFF.md`.
