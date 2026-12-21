// The GLucak website server: serves the static Astro build in dist/ with strict security headers and fills the
// shows list into the HTML at the <!--gl:shows--> marker on every request (so past shows drop off by themselves), and
// the shop at <!--gl:shop--> the same way. SHOP_ENABLED=1 adds Shop to the nav, phone bar and footer (D8, D36).
// Gabe's edit screen lives under /edit/: sign-in, then GET/POST /edit/api/shows and /edit/api/products, and
// POST /edit/api/upload for product and release images (served back from /media/uploads/), GET /edit/api/backup for a backup file,
// GET /edit/api/history/<kind> and POST /edit/api/history/<kind>/<id> for the last 10 saves of a tab (src/lib/history.js). Node 22+ built-ins, plus sharp for uploads.
// A3: /edit/api/videos (src/lib/videos.js); the Records block and Now showing are filled per visit at the <!--gl:records--> markers, and a new video's
// sleeve is made from YouTube's thumbnail (fixed host i.ytimg.com, src/lib/sleeve.js) into DATA_DIR/sleeves, served at /media/sleeves/.
// Sign-in walls, each off until its env var is set (owner, 2026-12-20): ADMIN_HOST (e.g. studio.glucak.com) gives the edit screen its own
// address, where / goes to /edit/ and other pages go to SITE_URL; on every other host /edit/* is the normal 404. ACCESS_TEAM + ACCESS_AUD:
// Cloudflare Access's signed token is checked first (src/lib/access.js) on every admin-host request but GET /, a redirect, or on every /edit/* one without ADMIN_HOST.
// Over the kit size limit on purpose: the whole request path reads top to bottom in one file; split it after launch.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { isIPv4, isIPv6 } from 'node:net';
import { pipeline } from 'node:stream';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, isAbsolute, join, normalize, relative, sep } from 'node:path';
import { brotliCompressSync, constants as zc, gzipSync } from 'node:zlib';
import { etDay, icsById, nowHtml, showsHtml, showsLdHtml } from './src/lib/shows.js';
import { MAX_FILE, TOO_BIG, backupBytes } from './src/lib/backup.js';
import { signup } from './src/lib/signup.js';
import { allow, checkLogin, clearFailures, cookieHeader, locked, parseEditors, readCookie, recordFailure, sameOrigin, signSession, verifySession, SESSION_DAYS, USER_LOCK } from './src/lib/auth.js';
import { checkSite, fillSite } from './src/lib/site.js';
import { checkReleases, fillReleases } from './src/lib/releases.js';
import { checkShows, fileSavedAt, listVersion, liveFile, readList, readShows, readSignouts, saveList, saveSignouts, savedAt } from './src/lib/store.js';
import { ID as HISTORY_ID, KINDS as HISTORY_KINDS, contentOf, errorCode, listHistory, readEntry, recordHistory } from './src/lib/history.js';
import { checkProducts, productsHtml, shopLinks } from './src/lib/products.js';
import { ID as VIDEO_ID, SITE_KINDS, VIDEO_MARKER, checkVideos, fillVideos } from './src/lib/videos.js';
import { saveStill } from './src/lib/sleeve.js';
import { describeChange } from './src/lib/changes.js';
import { externalize } from './src/lib/ext.js';
import { MAX_BYTES, TYPES as IMAGE_TYPES, UPLOAD_NAME, toWebp } from './src/lib/upload.js';
import { verifyAccess } from './src/lib/access.js';

const ROOT = import.meta.dirname;
const env = process.env;
const DIST = normalize(env.DIST_DIR || join(ROOT, 'dist')); // normalized, so forward slashes on Windows still match
const SHOWS = env.SHOWS_FILE || join(ROOT, 'src/data/shows.json'); // the shipped list
const RELEASES = env.RELEASES_FILE || join(ROOT, 'src/data/releases.json');
const SITE = env.SITE_FILE || join(ROOT, 'src/data/site.json'); // the shipped bio + IDENTITY text
const PRODUCTS = env.PRODUCTS_FILE || join(ROOT, 'src/data/products.json'); // the shipped SAMPLE products
const VIDEOS = env.VIDEOS_FILE || join(ROOT, 'src/data/videos.json'); // the shipped videos (each ticked noFlash, with its sleeve layout and print look)
const PORT = Number(env.PORT) || 8080;
const SITE_URL = (env.SITE_URL ?? 'https://glucak.com').replace(/\/$/, ''); // same default as content.js, which the server cannot import
const PROD = env.NODE_ENV === 'production' || Boolean(env.WEBSITE_SITE_NAME || env.RENDER || env.K_SERVICE); // each host sets its own: App Service WEBSITE_SITE_NAME, Render RENDER, Cloud Run K_SERVICE
// Gabe's saved shows live here, outside the build; DATA/shows.json wins over the shipped SHOWS file. Same for
// products.json; uploaded product images live in DATA/uploads.
const DATA = env.DATA_DIR || join(ROOT, '.data');
const UPLOADS = join(DATA, 'uploads');
const SLEEVES = join(DATA, 'sleeves'); // record sleeves made for the videos Gabe adds; the shipped ones are in dist/media/sleeves
export const hooks = { fetch: (...a) => fetch(...a) }; // the thumbnail and Access certs fetches; tests swap it so nothing leaves the machine
const shopOn = () => env.SHOP_ENABLED === '1'; // read per request; the owner flips it with a restart, no rebuild
const EDITORS = parseEditors(env.EDITOR_USERS);
const SIGNOUTS = readSignouts(DATA); // name -> last sign-out ms; ends that editor's older cookies on every device
// Production needs a real SESSION_SECRET (32+ characters) or the edit routes stay off (503). Dev: a new secret each start.
const SECRET = env.SESSION_SECRET?.length >= 32 ? env.SESSION_SECRET : PROD ? null : randomBytes(32).toString('hex');
if (!SECRET) console.error('Edit screen off: set SESSION_SECRET (32+ characters) to turn it on.');
if (PROD && !env.DATA_DIR) console.error('WARNING: DATA_DIR is not set; the saved shows and uploads live inside the app and are lost on redeploy. Set it to the persistent disk path.');
if (PROD && env.TRUST_PROXY !== '1') console.error('WARNING: TRUST_PROXY is not 1; behind the host proxy, rate limits see one IP and cookies/HSTS may not see HTTPS. Set TRUST_PROXY=1.');
if (PROD && !(env.KIT_API_KEY && /^\d+$/.test(env.KIT_FORM_ID ?? ''))) console.error('WARNING: KIT_API_KEY or KIT_FORM_ID is not set; the email sign-up answers 503 until both are.');
// The admin host and Cloudflare Access (header comment). A bad or half-set value turns the edit screen off (503), never on wider.
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const ADMIN_ENV = String(env.ADMIN_HOST ?? '').toLowerCase().replace(/\.$/, '');
const SITE_HOST = (URL.parse(SITE_URL)?.hostname ?? '').toLowerCase().replace(/^www\./, '');
const SAME = ADMIN_ENV !== '' && [SITE_HOST, `www.${SITE_HOST}`].includes(ADMIN_ENV); // the public site as the admin host would loop or lock out every visitor
const ADMIN = !SAME && ADMIN_ENV.length <= 253 && ADMIN_ENV.split('.').every((l) => LABEL.test(l)) ? ADMIN_ENV : ''; // '' = no admin host
const TEAM = String(env.ACCESS_TEAM ?? '').toLowerCase(), AUD = String(env.ACCESS_AUD ?? '').toLowerCase();
const EDIT_OFF = SAME ? "ADMIN_HOST must be its own address, not the public site's"
  : ADMIN_ENV && !ADMIN ? 'ADMIN_HOST must be a plain host name, like studio.glucak.com'
  : Boolean(TEAM) !== Boolean(AUD) ? 'set both ACCESS_TEAM and ACCESS_AUD, or neither'
  : TEAM && !(LABEL.test(TEAM) && /^[0-9a-f]{64}$/.test(AUD)) ? 'ACCESS_TEAM must be the team name only (myteam for myteam.cloudflareaccess.com) and ACCESS_AUD the 64-character AUD tag' : '';
if (EDIT_OFF) console.error(`Edit screen off: ${EDIT_OFF}.`);
const ACCESS = TEAM && !EDIT_OFF ? { team: TEAM, aud: AUD } : null;
if (PROD && ADMIN && !TEAM && !AUD) console.error('WARNING: ADMIN_HOST is set without ACCESS_TEAM and ACCESS_AUD; the admin host has no Cloudflare check, so anyone who finds it reaches the sign-in.');
if (PROD && (TEAM || AUD) && env.TRUST_PROXY !== '1') console.error('WARNING: ACCESS_TEAM/ACCESS_AUD are set but TRUST_PROXY is not 1; behind Cloudflare and the host proxy, cookies/HSTS may not see HTTPS. Set TRUST_PROXY=1.');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const TEXT = /^(text\/|application\/(json|xml|manifest)|image\/svg)/;

// Astro inlines the stylesheet (style-src 'unsafe-inline'); no inline scripts, so script-src is 'self' only.
// Spotify and YouTube players are the only frames allowed; nothing may frame us and no <base> is used (ASVS 5.0 3.4.3, 3.4.6).
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; " +
  "connect-src 'self'; frame-src https://open.spotify.com https://www.youtube-nocookie.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";

function baseHeaders(req) {
  const h = { 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin', // CORP is on OUR responses only; the Spotify/YouTube frames are their documents
    'X-Permitted-Cross-Domain-Policies': 'none', 'Origin-Agent-Cluster': '?1' };
  if (isHttps(req)) { h['Strict-Transport-Security'] = 'max-age=31536000'; h['Content-Security-Policy'] = `${CSP}; upgrade-insecure-requests`; }
  return h;
}

function compress(req, buf, type, headers) {
  if (!TEXT.test(type) || buf.length < 1024) return buf;
  const ae = String(req.headers['accept-encoding'] ?? '');
  headers.Vary = 'Accept-Encoding';
  if (/\bbr\b/.test(ae)) { headers['Content-Encoding'] = 'br'; return brotliCompressSync(buf, { params: { [zc.BROTLI_PARAM_QUALITY]: 5 } }); }
  if (/\bgzip\b/.test(ae)) { headers['Content-Encoding'] = 'gzip'; return gzipSync(buf); }
  return buf;
}

const statSafe = (f) => { try { return statSync(f); } catch { return null; } };
/** Both sleeve files for a video id are there (the shipped ones in dist, or the ones made for Gabe's videos). */
const stillExists = (id) => VIDEO_ID.test(id) && [join(DIST, 'media', 'sleeves'), SLEEVES].some((d) => [320, 640].every((w) => existsSync(join(d, `${id}-${w}.webp`))));

/** Fill the shop links, the shop, the shows and the Now line. Fails open (caller catches): an unreadable file leaves the static page. */
function inject(html, path) {
  const products = readList(DATA, PRODUCTS, 'products.json');
  html = shopLinks(html, { enabled: shopOn(), path, rows: products });
  if (html.includes('<!--gl:shop-->')) {
    const shop = productsHtml(products);
    html = html.replace('<!--gl:shop-->', () => shop);
  }
  let site = null; // Gabe's bio and IDENTITY (site.json): filled per visit, so the days to go are always today's
  if (/<!--gl:(bio|home-bio|identity)-->/.test(html) || html.includes('<!--gl:now-->')) {
    try { site = checkSite(readList(DATA, SITE, 'site.json')).rows ?? null; } catch (e) { console.error('site.json unreadable, using the built page', e.message); }
    if (site) html = fillSite(html, site, etDay());
  }
  let rel = []; // Gabe's releases (releases.json): the Music crate, Home's newest release and the Now line follow the saved list
  if (/<!--gl:(crate|latest|listen|now)-->/.test(html)) {
    try { rel = readList(DATA, RELEASES, 'releases.json'); } catch (e) { console.error('releases.json unreadable, using the built page', e.message); }
    if (!Array.isArray(rel)) rel = [];
  }
  if (/<!--gl:(crate|latest|listen)-->/.test(html) && rel.length) html = fillReleases(html, rel, etDay());
  if (VIDEO_MARKER.test(html)) { // Gabe's videos: the Records block and Now showing, in the saved order, without the hidden ones
    try { html = fillVideos(html, videosNow(), { sleeve: stillExists, wide: (id) => VIDEO_ID.test(id) && existsSync(join(DIST, 'media', 'videos', `${id}-640.webp`)) }); } catch (e) { console.error('videos.json unreadable, using the built page', e.message); }
  }
  const shows = html.includes('<!--gl:shows-->'), ld = html.includes('<!--gl:shows-ld-->'), now = html.includes('<!--gl:now-->');
  if (!shows && !now && !ld) return externalize(html);
  const rows = readShows(DATA, SHOWS);
  if (now) { // D45: the dated line replaces the static one between the markers; '' leaves the static one
    const all = site ? rel.map((r) => (r?.title === 'IDENTITY' ? { ...r, ...site.identity } : r)) : rel; // one IDENTITY date: the IDENTITY tab's
    const line = nowHtml(rows, new Date(), all);
    if (line) html = html.replace(/<!--gl:now-->[\s\S]*?<!--\/gl:now-->/, () => line);
  }
  if (ld) html = html.replace('<!--gl:shows-ld-->', () => showsLdHtml(rows, SITE_URL));
  return externalize(shows ? html.replace('<!--gl:shows-->', () => showsHtml(rows, new Date(), path === '/' ? { limit: 2, allLink: '/shows/' } : { past: true })) : html);
}

const SPEC = { 'Speculation-Rules': '"/speculation-rules.json"' }; // DESIGN 27a: a header, so CSP needs no inline-speculation-rules
function send(req, res, status, type, body, extra = {}) {
  const headers = { ...baseHeaders(req), 'Content-Type': type, ...extra };
  const out = compress(req, body, type, headers);
  res.writeHead(status, headers);
  res.end(req.method === 'HEAD' ? undefined : out);
}

/** The 404 page (src/pages/404.astro) with status 404; the shop links are filled in like any page. Plain text if the build is missing. */
function notFound(req, res) {
  const f = join(DIST, '404.html');
  let body = Buffer.from('Not found');
  if (existsSync(f)) {
    let html = readFileSync(f, 'utf8');
    try { html = inject(html, '/404'); } catch (e) { console.error('inject failed on 404', e.message); }
    body = Buffer.from(html);
  }
  send(req, res, 404, TYPES['.html'], body, { 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex', ...SPEC });
}

/** POST /api/signup. Form or JSON body, max 2 KB. JSON reply for the page's script; 303 back to the form without JS.
 *  The body goes through readBody: past the cap it answers 413 (cut 1 MB past it), a stalled body answers 408 and closes. */
function handleSignup(req, res) {
  const finish = async () => {
    const reply = (status, body, extra = {}) => {
      if (/json/.test(req.headers.accept ?? '')) return send(req, res, status, 'application/json', Buffer.from(JSON.stringify(body)), { 'Cache-Control': 'no-store', ...extra });
      res.writeHead(303, { ...baseHeaders(req), Location: `/?signup=${body.ok ? 'ok' : 'error'}#join`, 'Cache-Control': 'no-store', ...extra });
      res.end();
    };
    const buf = await readBody(req, 2048);
    if (buf == null) {
      if (req.socket.destroyed) return; // cut off or aborted: nobody to answer
      return req.timedOut ? reply(408, { ok: false }, { Connection: 'close' }) : reply(413, { ok: false });
    }
    const raw = buf.toString('utf8');
    let fields = {};
    try { fields = /json/.test(req.headers['content-type'] ?? '') ? JSON.parse(raw || '{}') : Object.fromEntries(new URLSearchParams(raw)); } catch { return reply(400, { ok: false }); }
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) fields = {}; // valid JSON that isn’t an object (null, [], "x", 5): no email, so 400
    const r = await signup(fields, { ip: clientIp(req), headers: req.headers, host: req.headers.host });
    reply(r.status, r.body);
  };
  finish().catch((e) => fail(req, res, e)); // a throw in here must answer 500, never end the process
}

// X-Forwarded-* only when TRUST_PROXY=1 (behind the host's proxy); otherwise anyone could spoof them.
// The client IP is the RIGHTMOST X-Forwarded-For entry (the one our proxy added); entries to its left are whatever the
// client sent. App Service writes "1.2.3.4:port" or "[v6]:port", so the port is stripped.
// Every limiter keys on this, so it goes through ipKey: an IPv6 client counts as its /64 (one home or phone gets a whole /64).
export function clientIp(req) {
  const last = env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim();
  return ipKey((last && last.replace(/^\[(.*)\](:\d+)?$/, '$1').replace(/^([\d.]+):\d+$/, '$1')) || req.socket.remoteAddress);
}
/** IPv4 as is; IPv4-mapped IPv6 (::ffff:1.2.3.4) as plain IPv4; any other IPv6 as its /64 ("2001:db8:0:0::/64"). Anything else unchanged. */
export function ipKey(ip) {
  if (typeof ip !== 'string') return ip;
  const a = ip.toLowerCase().replace(/%.*$/, ''); // drop a zone id (fe80::1%eth0)
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
  if (v4 && isIPv4(v4[1])) return v4[1];
  if (!isIPv6(a)) return ip;
  const part = (s) => (s ? s.split(':').flatMap((h) => (h.includes('.') ? ['0', '0'] : [h])) : []); // a dotted tail fills two hextets
  const [head, tail] = a.split('::');
  const full = tail === undefined ? part(head) : [...part(head), ...Array(8 - part(head).length - part(tail).length).fill('0'), ...part(tail)];
  return `${full.slice(0, 4).map((h) => parseInt(h, 16).toString(16)).join(':')}::/64`;
}
export const isHttps = (req) => Boolean(req.socket.encrypted) || (env.TRUST_PROXY === '1' && req.headers['x-forwarded-proto'] === 'https');

// ---------- Edit screen: /edit/ ----------
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const BODY_MAX = 32 * 1024;
// Each list the edit screen saves, same model for both: validate all, version check -> 409, atomic write + .prev.
// releases.json damaged or empty: the shipped list stands in (like the public pages), so Gabe can still save and repair it.
const releasesNow = () => { try { return readList(DATA, RELEASES, 'releases.json'); } catch { return JSON.parse(readFileSync(RELEASES, 'utf8')); } };
// videos.json damaged: the shipped list stands in. The Shorts (kind other) are never shown in the tab; the check puts them back.
const videosNow = () => { try { return readList(DATA, VIDEOS, 'videos.json'); } catch { return JSON.parse(readFileSync(VIDEOS, 'utf8')); } };
const LISTS = {
  shows: { file: 'shows.json', fallback: SHOWS, check: checkShows, max: BODY_MAX, big: 'That list is too big to save. Delete some old shows.' },
  // The Bio and IDENTITY tabs: one object, one version. A tab sends only its own fields; the server merges them onto the saved site.
  site: { file: 'site.json', fallback: SITE, check: (x) => checkSite(x, readList(DATA, SITE, 'site.json')), max: BODY_MAX, big: 'That is too big to save. Shorten the bio.' },
  // The Releases tab: IDENTITY stays in the file (the IDENTITY tab owns it); the tab never sends it, so the check adds the saved row back.
  releases: { file: 'releases.json', fallback: RELEASES, check: (x) => checkReleases(x, releasesNow().filter((r) => r?.title === 'IDENTITY')), max: 128 * 1024, big: 'That list is too big to save. Delete some old releases.' },
  products: { file: 'products.json', fallback: PRODUCTS, check: checkProducts, max: 256 * 1024, big: 'That list is too big to save. Delete some products or shorten descriptions.' },
  videos: { file: 'videos.json', fallback: VIDEOS, check: (x) => checkVideos(x, videosNow().filter((v) => !SITE_KINDS.includes(v?.kind))), max: 64 * 1024, big: 'That list is too big to save. Hide the videos you don’t need.' },
};
/** What a tab's GET returns: releases without a broken file stopping it, videos without the Shorts, in the site's order. */
const rowsOf = (kind, list) => (kind === 'releases' ? releasesNow() : kind === 'videos' ? contentOf('videos', videosNow()) : readList(DATA, list.fallback, list.file));

/** The signed-in editor, or null. DEV_EDITOR=1 works only off production, on a localhost URL, from this machine. */
function editor(req, url) {
  if (env.DEV_EDITOR === '1' && !PROD && env.TRUST_PROXY !== '1' && ['localhost', '127.0.0.1'].includes(url.hostname) && LOOPBACK.has(req.socket.remoteAddress)) return 'dev';
  return verifySession(readCookie(req.headers.cookie), SECRET, EDITORS, Date.now(), SIGNOUTS);
}

/** The body bytes up to `max`, or null when bigger (the excess is read and dropped; 1 MB past `max` the socket is cut).
 *  A body that goes quiet for BODY_IDLE_MS also gives null with req.timedOut set; json() turns that into 408. */
function readBody(req, max = BODY_MAX) {
  return new Promise((resolve) => {
    const parts = [];
    let size = 0;
    const idle = Number(env.BODY_IDLE_MS) || 10000;
    let timer;
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => { req.timedOut = true; resolve(null); }, idle); };
    arm();
    const done = (v) => { clearTimeout(timer); resolve(v); };
    req.on('data', (c) => { arm(); size += c.length; if (size <= max) parts.push(c); else if (size > max + 1024 * 1024) req.destroy(); });
    req.on('end', () => done(size > max ? null : Buffer.concat(parts)));
    req.on('error', () => done(null));
    req.on('close', () => done(null)); // cut off or aborted; a no-op after 'end'
  });
}

function redirect(req, res, location, extra = {}) {
  res.writeHead(303, { ...baseHeaders(req), Location: location, 'Cache-Control': 'no-store', ...extra });
  res.end();
}

// One line per IP per 15 minutes, so a flood of refusals can't flood the log. A name that isn't an editor may be a password typed
// into the wrong box, so only its length is logged.
const warnLogin = (why, ip, username) => {
  if (!allow(`log:${ip}`, 1, 15 * 60e3)) return;
  console.warn(new Date().toISOString(), `sign-in ${why}:`, ip, EDITORS.has(username) ? username : `(other name, ${username.length} chars)`);
};
const WRONG = "That name and password don’t match. Check them and try again.";
const LOCKED = 'Too many tries. Wait up to an hour, then try again.'; // a name locked from everywhere waits an hour (USER_LOCK)
const STALE = () => 'This was saved from another screen or tab, so yours didn’t save. Your changes are kept.'; // Amendment 5: the same sentence the page shows
const NOT_IMAGE = "That file isn’t a photo we can use. Try a JPG, PNG or WebP.";

// The tabs with a History: shows, releases, products, and IDENTITY and Bio (two halves of site.json).
const listOf = (h) => LISTS[h === 'identity' || h === 'bio' ? 'site' : h];
const siteParts = (input) => (input && typeof input === 'object' ? [...('identity' in input ? ['identity'] : []), ...('homeBio' in input || 'bio' in input ? ['bio'] : [])] : []);
const GONE = "That version isn’t there any more. Pick another.";
const BAD_VERSION = "That version can’t be used. Pick another.";
const SLOW = 'Too many tries. Wait a few minutes, then try again.';

/** The first save of a tab keeps what it replaces, so even that first save can be undone. Best effort: a failure here never blocks the save. */
function seedHistory(hist, list) {
  for (const h of hist) {
    try {
      if (listHistory(DATA, h).length) continue;
      const cur = readList(DATA, list.fallback, list.file);
      const r = list.check(h === 'releases' || h === 'videos' ? contentOf(h, cur) : cur);
      if (!r.errors) recordHistory(DATA, h, contentOf(h, r.rows), statSync(liveFile(DATA, list.fallback, list.file)).mtime);
    } catch (e) { console.error(new Date().toISOString(), `history not seeded for ${h}:`, e.code ?? e.name); }
  }
}

/** The one save path: Save and Go back both end here. `input` is what the tab's check takes (rows, or one tab's site fields).
 *  Validate, then the version check (409), then write, then keep the new version in History. Returns [status, body]. */
function commit(kind, input, sent, who) {
  const list = LISTS[kind];
  const r = list.check(input);
  if (r.errors) return [400, { error: 'invalid', errors: r.errors }];
  // Two tabs or two editors: refuse a save based on an older list instead of silently dropping the other's changes.
  const version = () => listVersion(DATA, list.fallback, list.file);
  if (sent !== version()) return [409, { error: 'stale', message: STALE(kind), errors: [{ row: null, message: STALE(kind) }] }];
  const hist = kind === 'site' ? siteParts(input) : [kind];
  seedHistory(hist, list);
  let before = null; // what this replaces, for the "what changed" line
  try { before = readList(DATA, list.fallback, list.file); } catch { /* a damaged file: no comparison */ }
  saveList(DATA, r.rows, list.fallback, list.file);
  for (const h of hist) {
    try { recordHistory(DATA, h, contentOf(h, r.rows)); } catch (e) { console.error(new Date().toISOString(), `history not kept for ${h}:`, e.code ?? e.name); }
  }
  console.log(new Date().toISOString(), `${kind} saved by ${who}: ${Array.isArray(r.rows) ? `${r.rows.length} rows` : 'saved'}`);
  const changes = before == null ? '' : hist.map((h) => describeChange(h, contentOf(h, before), contentOf(h, r.rows))).filter(Boolean).join(' ');
  return [200, { ok: true, [kind]: kind === 'videos' ? contentOf('videos', r.rows) : r.rows, version: version(), savedAt: savedAt(DATA), fileSavedAt: fileSavedAt(DATA, list.file), changes,
    message: kind === 'products' && !shopOn() ? "Saved. The shop isn’t open to fans yet, so they won’t see it until it’s switched on." : "Saved. It’s on the site now." }];
}

const MAX_STILLS = 3; // pictures fetched per save
/** Make the sleeve for each listed video that has none (a new one, or one whose picture failed before). Only i.ytimg.com, only checked ids, rate-limited like uploads.
 *  The row is already saved: when a picture is still missing the reply says so in plain words. */
async function addStills(body, who, ip) {
  const missing = () => body.videos.filter((v) => !stillExists(v.id));
  const todo = missing().slice(0, MAX_STILLS);
  if (todo.length && allow(`thumb:${who}`, 30, 10 * 60e3) && allow(`thumb-ip:${ip}`, 30, 10 * 60e3)) {
    for (const v of todo) {
      if (await saveStill({ id: v.id, style: v.style, dir: SLEEVES, fetchImpl: hooks.fetch })) console.log(new Date().toISOString(), `sleeve made for ${v.id} by ${who}`);
    }
  }
  if (missing().length) body.message = 'Saved. We couldn’t get YouTube’s picture, so it shows with a plain card for now.';
}

async function handleEdit(req, res, url, admin) {
  const p = url.pathname;
  const json = (status, body, extra = {}) => {
    if (req.timedOut && status === 413) { status = 408; body = { error: 'timeout', message: 'The upload stalled. Try again.' }; extra = { ...extra, Connection: 'close' }; }
    req.resume(); // drain any unread body
    send(req, res, status, 'application/json', Buffer.from(JSON.stringify(body)), { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...extra });
  };
  if (!SECRET || EDIT_OFF) return json(503, { error: 'off', message: "The edit screen isn’t switched on yet. Tell the person who runs the site." });
  // Look-around mode (owner 2026-11-24): EDIT_READONLY=1 lets an editor sign in and open every tab, but no save, upload or
  // go-back writes anything. Read per request, so a restart without it turns saving back on.
  if (env.EDIT_READONLY === '1' && req.method !== 'GET' && req.method !== 'HEAD' && p !== '/edit/login' && p !== '/edit/logout') {
    const message = 'Look-around mode: nothing is saved right now.';
    return json(403, { error: 'readonly', message, errors: [{ message }] });
  }
  // belt and braces over SameSite=Strict: a browser that says the GET came from another site gets nothing. On the admin host a sibling
  // (glucak.com is the same "site" as studio.glucak.com, so SameSite lets the cookie through) gets nothing either.
  const from = req.headers['sec-fetch-site'];
  if (req.method === 'GET' && p.startsWith('/edit/api/') && (from === 'cross-site' || (admin && from === 'same-site'))) return json(403, { error: 'origin', message: "That didn’t go through. Try again." });
  const kind = p.match(/^\/edit\/api\/(shows|site|products|releases|videos)$/)?.[1], list = LISTS[kind];
  if (req.method === 'GET' && list) {
    const who = editor(req, url);
    if (!who) return json(401, { error: 'signed_out' });
    return json(200, { editor: who, [kind]: rowsOf(kind, list), version: listVersion(DATA, list.fallback, list.file), savedAt: savedAt(DATA), fileSavedAt: fileSavedAt(DATA, list.file) });
  }
  // History: GET /edit/api/history/<kind> lists the last saves (times and counts only); POST .../<kind>/<id> goes back to one.
  // The kind must be one of ours and the id one of our own server-made names; anything else is a 404, never a path.
  const hp = p === '/edit/api/history' || p.startsWith('/edit/api/history/') ? p.slice('/edit/api/history'.length).split('/').slice(1) : null; // ['shows'] or ['shows', '<id>']; /edit/api/historyFOO is not ours
  if (hp && req.method === 'GET') {
    const who = editor(req, url);
    if (!who) return json(401, { error: 'signed_out' });
    if (hp.length !== 1 || !HISTORY_KINDS.includes(hp[0])) return json(404, { error: 'not_found' });
    if (!allow(`history:${who}`, 120, 60e3)) return json(429, { error: 'slow_down', message: SLOW });
    const h = hp[0], list = listOf(h);
    let now; // the entry that is what the site shows now gets a tag instead of a button
    try { now = JSON.stringify(contentOf(h, readList(DATA, list.fallback, list.file))); } catch { now = undefined; }
    const all = listHistory(DATA, h), liveAt = now === undefined ? -1 : all.findIndex((e) => JSON.stringify(e.data) === now); // newest first: only the newest entry equal to the live file is "on the site now"
    const entries = all.map((e, i) => ({ id: e.id, at: e.at, ...(Array.isArray(e.data) ? { count: e.data.length } : {}), live: i === liveAt, what: i + 1 < all.length ? describeChange(h, all[i + 1].data, e.data, { names: false }) : '' }));
    return json(200, { kind: h, entries });
  }
  if (req.method === 'GET' && p === '/edit/api/backup') { // one JSON file of the live data (src/lib/backup.js), for Gabe to keep
    const who = editor(req, url);
    if (!who) return json(401, { error: 'signed_out' });
    if (!allow(`backup:${who}`, 10, 60 * 60e3)) return json(429, { error: 'slow_down', message: 'Too many backups. Wait an hour, then try again.' });
    const body = backupBytes(DATA, { shows: SHOWS, products: PRODUCTS, site: SITE, releases: RELEASES, videos: VIDEOS }); // ponytail: built in memory, fine under the 50 MB restore cap
    if (body.length > MAX_FILE) { // restore would refuse it: say so now, not on the day it’s needed
      console.error(new Date().toISOString(), `backup refused for ${who}: ${body.length} bytes is over the ${MAX_FILE}-byte restore cap`);
      return json(413, { error: 'too_big', message: TOO_BIG });
    }
    console.log(new Date().toISOString(), `backup downloaded by ${who}: ${body.length} bytes`);
    // written directly, not through send(): no compression, so a big backup never stalls the public site on sync brotli
    res.writeHead(200, { ...baseHeaders(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Content-Disposition': `attachment; filename="glucak-backup-${etDay()}.json"` });
    return res.end(body);
  }
  if (req.method !== 'POST') return json(405, { error: 'method' }, { Allow: 'POST' });
  // Origin must name this host, and a browser that says the request came from another site (or a sibling one) is refused too: same-origin, none (typed or tapped) or no header at all
  const fetchSite = req.headers['sec-fetch-site'];
  if (!sameOrigin(req.headers) || (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none')) return json(403, { error: 'origin', message: "That didn’t go through. Try again." });

  if (p === '/edit/login') {
    const isJson = /json/.test(req.headers['content-type'] ?? '');
    const asJson = isJson || /json/.test(req.headers.accept ?? ''); // JSON reply for scripts; a plain browser form gets a redirect
    const raw = (await readBody(req))?.toString('utf8');
    if (raw == null) return json(413, { error: 'too_big' });
    let b;
    try { b = isJson ? JSON.parse(raw || '{}') : Object.fromEntries(new URLSearchParams(raw)); } catch { return json(400, { error: 'bad_body' }); }
    const username = String(b?.username ?? '').trim().toLowerCase().slice(0, 64);
    const fail = (status, error, message) => (asJson ? json(status, { error, message }) : redirect(req, res, `/edit/?login=${error}`));
    // 10 tries per IP per 15 minutes, 30 per minute across all IPs (each try costs a scrypt). 5 wrong passwords lock that
    // name from that IP for 15 minutes; 50 in an hour lock the name everywhere (known or not, so it reveals nothing).
    const ip = clientIp(req), userIp = `user:${username}|ip:${ip}`, user = `user:${username}`;
    if (!allow(`ip:${ip}`, 10, 15 * 60e3) || !allow('login:all', 30, 60e3) || locked(userIp) || locked(user)) { warnLogin('locked', ip, username); return fail(429, 'locked', LOCKED); }
    const name = await checkLogin(EDITORS, username, b?.password);
    if (!name) { warnLogin('wrong', ip, username); recordFailure(userIp); recordFailure(user, Date.now(), USER_LOCK); return fail(401, 'wrong', WRONG); }
    clearFailures(userIp);
    clearFailures(user);
    console.log(new Date().toISOString(), 'editor signed in:', name);
    const cookie = cookieHeader(signSession(name, Date.now() + SESSION_DAYS * 864e5, SECRET, EDITORS.get(name)), { secure: PROD || isHttps(req) });
    return asJson ? json(200, { ok: true, editor: name }, { 'Set-Cookie': cookie }) : redirect(req, res, '/edit/', { 'Set-Cookie': cookie });
  }

  const who = editor(req, url);
  if (!who) return json(401, { error: 'signed_out' });
  if (p === '/edit/logout') {
    SIGNOUTS.set(who, Date.now());
    try { saveSignouts(DATA, SIGNOUTS); } catch (e) { console.error('could not save signouts.json:', e.message); } // still signed out until restart
    return json(200, { ok: true }, { 'Set-Cookie': cookieHeader('', { secure: PROD || isHttps(req), maxAge: 0 }) });
  }
  if (hp) { // Go back to one of the last saves: the stored data is checked like a normal save (a damaged file is refused), then saved the normal way
    if (hp.length !== 2 || !HISTORY_KINDS.includes(hp[0]) || !HISTORY_ID.test(hp[1])) return json(404, { error: 'not_found' });
    if (!allow(`history-go:${who}`, 20, 10 * 60e3) || !allow(`history-go-ip:${clientIp(req)}`, 60, 10 * 60e3)) return json(429, { error: 'slow_down', message: SLOW });
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) return json(415, { error: 'json_only' });
    const raw = (await readBody(req, 4096))?.toString('utf8');
    if (raw == null) return json(413, { error: 'too_big' });
    let b;
    try { b = JSON.parse(raw); } catch { return json(400, { error: 'bad_body' }); }
    const [h, id] = hp, e = readEntry(DATA, h, id);
    if (e.gone) return json(404, { error: 'gone', message: GONE });
    if (e.bad) return json(422, { error: 'bad_version', message: BAD_VERSION });
    const site = h === 'identity' || h === 'bio';
    const [status, body] = commit(site ? 'site' : h, contentOf(h, e.data), b?.version, who); // only this tab's fields go back; the merge rule keeps the rest
    if (status === 400) return json(422, { error: 'bad_version', message: BAD_VERSION });
    if (status === 200) console.log(new Date().toISOString(), `${h} restored by ${who} from ${id}`);
    return json(status, body);
  }
  if (list) {
    // JSON only: a cross-site HTML form can't send this content type (one more wall on top of SameSite and Origin).
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) return json(415, { error: 'json_only' });
    const raw = (await readBody(req, list.max))?.toString('utf8');
    if (raw == null) return json(413, { error: 'too_big', errors: [{ row: null, message: list.big }] });
    let b;
    try { b = JSON.parse(raw); } catch { return json(400, { error: 'bad_body', errors: [{ row: null, message: "That didn’t save. Try again." }] }); }
    const [status, body] = commit(kind, Array.isArray(b) ? b : b?.[kind], b?.version, who);
    if (status === 200 && kind === 'videos') await addStills(body, who, clientIp(req)); // after the save: a failed picture never loses the row
    return json(status, body);
  }
  if (p === '/edit/api/upload') {
    // The raw image is the body. The declared type only gates the door; sharp decides what the bytes really are.
    const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (!IMAGE_TYPES.includes(type)) return json(415, { error: 'type', message: NOT_IMAGE });
    if (!allow(`upload:${who}`, 30, 10 * 60e3) || !allow(`upload-ip:${clientIp(req)}`, 30, 10 * 60e3)) {
      return json(429, { error: 'slow_down', message: 'Too many uploads. Wait a few minutes, then try again.' });
    }
    // Uploads are never deleted and the disk is 1 GB, so a day's total is capped too.
    if (!allow(`upload-day:${who}`, 100, 864e5)) return json(429, { error: 'daily_limit', message: 'That is 100 uploads in a day. Try again tomorrow.' });
    const buf = await readBody(req, MAX_BYTES);
    if (!buf) return json(413, { error: 'too_big', message: 'That photo is over 5 MB. Pick a smaller one.' });
    let out;
    try { out = await toWebp(buf); } catch (e) {
      return json(400, e.message === 'too_many_pixels'
        ? { error: 'too_many_pixels', message: 'That photo is too big (over 40 megapixels). Shrink it or pick another one.' } : { error: 'not_image', message: NOT_IMAGE });
    }
    const name = `${randomBytes(16).toString('hex')}.webp`; // our name, never the client’s
    mkdirSync(UPLOADS, { recursive: true });
    writeFileSync(join(UPLOADS, name), out, { flag: 'wx' });
    console.log(new Date().toISOString(), `image uploaded by ${who}: ${name} (${out.length} bytes)`);
    return json(200, { ok: true, path: `/media/uploads/${name}` });
  }
  return json(404, { error: 'not_found' });
}

/** A generic 500 (JSON when the caller asked for JSON); nothing from the error reaches the client. */
function fail(req, res, e) {
  console.error(new Date().toISOString(), 'request failed:', req.method, e?.message ?? e);
  if (res.headersSent) return res.destroy();
  const json = /json/.test(req.headers.accept ?? '');
  res.writeHead(500, { ...baseHeaders(req), 'Content-Type': json ? 'application/json' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(json ? '{"ok":false}' : 'Something went wrong.');
}

// A client leaving mid-film is normal; anything else (file gone, EMFILE) should reach the log.
const filmErr = (e) => { if (e && e.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(new Date().toISOString(), 'film stream failed:', e.code ?? e.message); };
const notAllowed = (req, res) => { res.writeHead(405, { ...baseHeaders(req), Allow: 'GET, HEAD' }); res.end(); };
/** The request's host name: lower case, no port, no trailing dot. Only ever compared with ADMIN, never put in a reply. */
const hostOf = (req) => String(req.headers.host ?? '').toLowerCase().replace(/:\d*$/, '').replace(/\.$/, '');
const EDIT_DIR = join(DIST, 'edit');
/** /edit, /edit/..., or any other spelling the static branch would resolve into dist/edit (/%65dit/, /x/..%2fedit/). */
function editPath(pathname) {
  if (/^\/edit(\/|$)/.test(pathname)) return true;
  try {
    const d = decodeURIComponent(pathname);
    if (d.includes(':')) return true; // NTFS stream names (/edit::$INDEX_ALLOCATION/) open dist\edit on Windows; no dist file has a colon
    const r = relative(EDIT_DIR, normalize(join(DIST, d))); return !(r === '..' || r.startsWith(`..${sep}`) || isAbsolute(r));
  } catch { return false; }
}

function handle(req, res) {
  let url;
  try { url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`); } catch { // a junk Host header ('a b', '[')
    res.writeHead(400, { ...baseHeaders(req), Connection: 'close' });
    return res.end();
  }
  const admin = ADMIN !== '' && hostOf(req) === ADMIN, editReq = editPath(url.pathname);
  if (admin) res.setHeader('X-Robots-Tag', 'noindex'); // on every admin-host reply, whichever branch writes it
  // With an admin host, the edit screen is not on any other host (glucak.com, www, *.onrender.com): answer like any unknown address
  if (ADMIN && !admin && editReq) return req.method === 'GET' || req.method === 'HEAD' ? notFound(req, res) : notAllowed(req, res);
  // The admin host's front door is the edit screen. Before Access: the host's health check may come with this Host and no token (3xx is healthy)
  if (admin && url.pathname === '/' && (req.method === 'GET' || req.method === 'HEAD')) return redirect(req, res, '/edit/');
  // Cloudflare Access first: before any body is read, any scrypt, any rate-limit or lockout count. Failure is a plain 403.
  if (ACCESS && (admin || (!ADMIN && editReq))) {
    return verifyAccess(req.headers['cf-access-jwt-assertion'], { ...ACCESS, fetchImpl: hooks.fetch })
      .then((ok) => (ok ? route(req, res, url, admin, editReq) : send(req, res, 403, TYPES['.txt'], Buffer.from('Forbidden'), { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' })))
      .catch((e) => fail(req, res, e));
  }
  route(req, res, url, admin, editReq);
}

function route(req, res, url, admin, editReq) {
  if (req.method === 'POST' && url.pathname === '/api/signup') return handleSignup(req, res);
  if (['/edit/login', '/edit/logout'].includes(url.pathname) || url.pathname.startsWith('/edit/api/') || (EDIT_OFF && editReq)) {
    return handleEdit(req, res, url, admin).catch((e) => {
      const code = errorCode(); // the same 6 characters go to the reply (he sends them to us) and to the log line, so we can find the failure
      console.error(new Date().toISOString(), `edit failed [${code}]:`, req.method, e?.name, e?.code ?? '', String(e?.message ?? '').slice(0, 160));
      if (!res.headersSent) { res.writeHead(500, { ...baseHeaders(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify({ error: 'server', code })); }
    });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return notAllowed(req, res);
  const ics = url.pathname.match(/^\/shows\/([a-z0-9-]+)\.ics$/); // Add to calendar: an upcoming show by id (showId in src/lib/shows.js)
  if (ics) {
    let text = null;
    try { text = icsById(readShows(DATA, SHOWS), ics[1]); } catch (e) { console.error('ics failed', e.message); }
    if (!text) return notFound(req, res);
    return send(req, res, 200, 'text/calendar; charset=utf-8', Buffer.from(text), { 'Content-Disposition': `attachment; filename="glucak-${ics[1]}.ics"`, 'Cache-Control': 'no-cache' });
  }
  const sleeve = url.pathname.match(/^\/media\/sleeves\/([\w-]{11})-(320|640)\.webp$/); // a video Gabe added: its sleeve is under DATA_DIR; the shipped ones fall through to dist
  if (sleeve && statSafe(join(SLEEVES, `${sleeve[1]}-${sleeve[2]}.webp`))?.isFile()) return send(req, res, 200, 'image/webp', readFileSync(join(SLEEVES, `${sleeve[1]}-${sleeve[2]}.webp`)), { 'Cache-Control': 'public, max-age=86400' });
  if (url.pathname.startsWith('/media/uploads/')) { // only server-made names (32 hex + .webp), so nothing can climb out
    const name = url.pathname.slice('/media/uploads/'.length);
    const st = UPLOAD_NAME.test(name) ? statSafe(join(UPLOADS, name)) : null;
    if (!st?.isFile()) return notFound(req, res);
    return send(req, res, 200, 'image/webp', readFileSync(join(UPLOADS, name)), { 'Cache-Control': 'public, max-age=31536000, immutable' });
  }
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { return notFound(req, res); }
  let file = normalize(join(DIST, p));
  if (file !== DIST && !file.startsWith(DIST + sep)) return notFound(req, res);
  let st = statSafe(file);
  if (st?.isDirectory()) {
    if (!p.endsWith('/')) { res.writeHead(301, { ...baseHeaders(req), Location: `/${url.pathname.replace(/^\/+/, '')}/${url.search}` }); return res.end(); }
    file = join(file, 'index.html');
    st = statSafe(file);
  }
  if (!st?.isFile()) return notFound(req, res);
  const type = p === '/speculation-rules.json' ? 'application/speculationrules+json' : TYPES[extname(file)] ?? 'application/octet-stream'; // Chrome ignores the rules under any other type
  if (type.startsWith('text/html')) {
    // Any other page on the admin host goes to the public site (View site, See it on the site); SITE_URL, never the request's Host
    if (admin && !editReq) { res.writeHead(301, { ...baseHeaders(req), Location: `${SITE_URL}${url.pathname}${url.search}` }); return res.end(); }
    let html = readFileSync(file, 'utf8');
    try { html = inject(html, p); } catch (e) { console.error('inject failed, serving the static page', e.message); }
    const edit = p.startsWith('/edit/') ? { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
      : p.startsWith('/shop/') && !shopOn() ? { 'X-Robots-Tag': 'noindex' } : {}; // the shop preview stays out of search
    return send(req, res, 200, type, Buffer.from(html), { 'Cache-Control': 'no-cache', ...(p.startsWith('/edit/') ? {} : SPEC), ...edit });
  }
  const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`; // weak: the body may be gzipped per request
  const cache = { 'Cache-Control': p.startsWith('/_astro/') ? 'public, max-age=31536000, immutable' : admin ? 'no-cache' : 'public, max-age=86400', ETag: etag }; // admin: edit.js has no version in its URL, so a deploy reaches Gabe at once
  if ((req.headers['if-none-match'] ?? '').split(',').some((t) => t.trim() === etag)) { res.writeHead(304, { ...baseHeaders(req), ...cache }); return res.end(); }
  if (type === 'video/mp4') { // the Home film: Safari plays video only with byte ranges. One range (bytes=a-b, a-, -n); anything else gets the whole file.
    cache['Accept-Ranges'] = 'bytes';
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (m && (m[1] || m[2])) {
      const size = st.size, a = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]), b = m[1] === '' || m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
      if (a > b || a >= size) { res.writeHead(416, { ...baseHeaders(req), 'Content-Range': `bytes */${size}` }); return res.end(); }
      res.writeHead(206, { ...baseHeaders(req), ...cache, 'Content-Type': type, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1 });
      return req.method === 'HEAD' ? res.end() : pipeline(createReadStream(file, { start: a, end: b }), res, filmErr); // pipeline closes the file when the client leaves (plain stream piping leaked one handle per aborted request)
    }
    res.writeHead(200, { ...baseHeaders(req), ...cache, 'Content-Type': type, 'Content-Length': st.size });
    return req.method === 'HEAD' ? res.end() : pipeline(createReadStream(file), res, filmErr); // streamed, not read whole into memory
  }
  send(req, res, 200, type, readFileSync(file), cache);
}

export const server = createServer((req, res) => { try { handle(req, res); } catch (e) { fail(req, res, e); } });
server.timeout = 120000; // idle socket timer (resets on every byte): a client that stops reading is dropped; a slow but moving upload is not
server.requestTimeout = 120000; server.headersTimeout = 20000; server.keepAliveTimeout = 120000; // slowloris: headers 20 s + body idle 10 s; 120 s total so a 5 MB photo on slow phone data (~0.5 Mbps) still fits. Keep-alive outlasts Render's edge (idle up to 75 s), or a reused socket gets a 502
// Tests import this file without listening; `node server.js` listens.
if (process.argv[1] && import.meta.filename === process.argv[1]) {
  process.on('unhandledRejection', (e) => console.error(new Date().toISOString(), 'unhandled rejection:', e?.message ?? e));
  server.listen(PORT, () => console.log(`GLucak site on :${PORT}`));
}
