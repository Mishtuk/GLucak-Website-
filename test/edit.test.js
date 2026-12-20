// Gabe's edit screen over real HTTP: sign-in, Origin check, 401s, saving, validation, injection, size cap, atomic write.
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashPassword, _resetLimits } from '../src/lib/auth.js';

const dir = mkdtempSync(join(tmpdir(), 'gl-edit-'));
const data = join(dir, 'data');
mkdirSync(join(dir, 'shows'));
mkdirSync(join(dir, 'edit'));
writeFileSync(join(dir, 'edit/index.html'), '<!doctype html><title>Edit shows</title>');
writeFileSync(join(dir, 'shows/index.html'), '<!doctype html><title>t</title><ul><!--gl:shows--></ul>');
const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
writeFileSync(join(dir, 'shipped.json'), JSON.stringify([{ date: d(10), type: 'show', venue: 'Shipped Venue', city: 'PA' }]));
Object.assign(process.env, {
  DIST_DIR: dir, DATA_DIR: data, SHOWS_FILE: join(dir, 'shipped.json'), SESSION_SECRET: 's'.repeat(48),
  EDITOR_USERS: `gabe:${hashPassword('gabes long password')},alex:${hashPassword('alexs long password')}`,
});
delete process.env.DEV_EDITOR;
const { server } = await import('../server.js');
let base, origin;
before(() => new Promise((r) => server.listen(0, '127.0.0.1', () => { base = origin = `http://127.0.0.1:${server.address().port}`; r(); })));
after(() => server.close());

const post = (path, body, headers = {}) => fetch(`${base}${path}`, { method: 'POST', redirect: 'manual',
  headers: { origin, 'content-type': 'application/json', accept: 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const page = async () => (await fetch(`${base}/shows/`)).text();
let cookie;
const signIn = async (username = 'alex', password = 'alexs long password') => {
  const r = await post('/edit/login', { username, password });
  if (r.ok) cookie = r.headers.get('set-cookie').split(';')[0];
  return r;
};
const version = async () => (await (await fetch(`${base}/edit/api/shows`, { headers: { cookie } })).json()).version;
const save = async (shows, headers = {}, v) => post('/edit/api/shows', { version: v === undefined ? await version() : v, shows }, { cookie, ...headers });
// Pretend to be behind the host's proxy, coming from `ip` (the rightmost X-Forwarded-For entry is the one that counts).
const proxied = async (ip, fn) => { process.env.TRUST_PROXY = '1'; try { return await fn({ 'x-forwarded-for': `6.6.6.6, ${ip}:4321` }); } finally { delete process.env.TRUST_PROXY; } };
const row = (o = {}) => ({ date: d(5), time: '', type: 'show', venue: 'The Venue', city: 'Doylestown, PA', with: '', link: '', ...o });

test('not signed in: API is 401, public page shows the shipped list', async () => {
  assert.equal((await fetch(`${base}/edit/api/shows`)).status, 401);
  assert.equal((await post('/edit/api/shows', { shows: [row()] })).status, 401);
  assert.equal((await post('/edit/logout', {})).status, 401);
  assert.equal((await fetch(`${base}/edit/api/shows`, { headers: { cookie: 'gl_edit=forged.value' } })).status, 401);
  assert.ok((await page()).includes('Shipped Venue'));
});

test('sign in: cookie is HttpOnly, SameSite=Strict, Path=/edit; wrong password is 401', async () => {
  assert.equal((await signIn('alex', 'wrong password!')).status, 401);
  assert.equal((await signIn('nobody', 'alexs long password')).status, 401);
  const r = await signIn();
  assert.equal(r.status, 200);
  const sc = r.headers.get('set-cookie');
  assert.match(sc, /^gl_edit=[\w-]+\.[\w-]+; Path=\/edit; HttpOnly; SameSite=Strict; Max-Age=\d+$/, 'no Secure over plain http');
  assert.equal(r.headers.get('strict-transport-security'), null, 'no HSTS over plain http');
  const me = await (await fetch(`${base}/edit/api/shows`, { headers: { cookie } })).json();
  assert.equal(me.editor, 'alex');
  assert.equal(me.shows[0].venue, 'Shipped Venue', 'falls back to the shipped list');
});

test('same-origin: cross-site or missing Origin is refused on every POST', async () => {
  for (const path of ['/edit/login', '/edit/logout', '/edit/api/shows']) {
    assert.equal((await post(path, { shows: [row()] }, { cookie, origin: 'https://evil.example' })).status, 403, path);
    const r = await fetch(`${base}${path}`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{}' });
    assert.equal(r.status, 403, `${path} without Origin`);
  }
  assert.equal((await post('/edit/api/shows', 'shows=x', { cookie, 'content-type': 'application/x-www-form-urlencoded' })).status, 415, 'JSON only');
});

test('valid save: on the public page at the next request, old list kept as .prev, no temp files left', async () => {
  const r = await save([row({ venue: 'Brand New Venue', time: '19:30', with: 'Fran Carroll', link: 'https://example.com/t' })]);
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.message, "Saved. It’s on the site now.");
  assert.deepEqual(b.shows[0], { date: d(5), time: '19:30', type: 'show', venue: 'Brand New Venue', city: 'Doylestown, PA', with: 'Fran Carroll', link: 'https://example.com/t' });
  const html = await page();
  assert.ok(html.includes('Brand New Venue') && html.includes('With Fran Carroll') && !html.includes('Shipped Venue'));
  assert.ok(JSON.parse(readFileSync(join(data, 'shows.prev.json'), 'utf8'))[0].venue === 'Shipped Venue', 'prev = the shipped list');
  assert.equal((await save([row({ venue: 'Second Save' })])).status, 200);
  assert.equal(JSON.parse(readFileSync(join(data, 'shows.prev.json'), 'utf8'))[0].venue, 'Brand New Venue', 'prev = the last saved list');
  assert.deepEqual(readdirSync(data).sort(), ['history', 'shows.json', 'shows.prev.json']); // history/ = the last 10 saves per tab (A2)
  assert.ok(!readdirSync(join(data, 'history', 'shows')).some((f) => f.endsWith('.tmp')), 'no temp files in history');
  const stored = JSON.parse(readFileSync(join(data, 'shows.json'), 'utf8'));
  assert.deepEqual(Object.keys(stored[0]), ['date', 'type', 'venue', 'city'], 'empty optional fields dropped');
});

test('invalid rows: whole save rejected, one plain message per bad row, nothing written', async () => {
  const before = readFileSync(join(data, 'shows.json'), 'utf8');
  const r = await save([row(), row({ date: '2026-02-30' }), row({ link: 'javascript:alert(1)' }), row({ venue: '  ' }), row({ type: 'party' }), row({ time: '25:00' }), 'junk']);
  assert.equal(r.status, 400);
  const { errors } = await r.json();
  assert.deepEqual(errors.map((e) => e.row), [1, 2, 3, 4, 5, 6]);
  assert.match(errors[0].message, /^Show 2: Pick a real date/);
  assert.match(errors[1].message, /^Show 3: The link has to start with https:\/\//);
  assert.equal(readFileSync(join(data, 'shows.json'), 'utf8'), before, 'nothing saved');
  assert.equal((await save(Array.from({ length: 201 }, () => row()))).status, 400, 'more than 200 shows');
  assert.equal((await save([row({ venue: 'x'.repeat(301) })])).status, 400, 'field too long');
  assert.equal((await post('/edit/api/shows', '{not json', { cookie })).status, 400);
});

test('injection: <script> and SQL text are stored as plain text and rendered escaped', async () => {
  const evil = row({ venue: '<script>alert(1)</script>', city: "' OR 1=1 --", with: '"><img src=x onerror=alert(1)>', link: 'https://x.com/?a="><script>' });
  assert.equal((await save([evil])).status, 200);
  const stored = JSON.parse(readFileSync(join(data, 'shows.json'), 'utf8'))[0];
  assert.equal(stored.venue, '<script>alert(1)</script>');
  assert.equal(stored.city, "' OR 1=1 --");
  const html = await page();
  assert.ok(!html.includes('<script>') && !html.includes('<img src=x'), 'no live markup');
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'), 'the with-line payload is shown escaped');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && html.includes('‘ OR 1=1 --') && html.includes('“&gt;&lt;img'));
  const api = await (await fetch(`${base}/edit/api/shows`, { headers: { cookie } })).json();
  assert.equal(api.shows[0].city, "' OR 1=1 --", 'the editor gets the exact text back');
});

test('body over 32 KB is 413 and nothing is written', async () => {
  const before = readFileSync(join(data, 'shows.json'), 'utf8');
  const r = await save([row({ venue: 'x'.repeat(33 * 1024) })]);
  assert.equal(r.status, 413);
  assert.equal(readFileSync(join(data, 'shows.json'), 'utf8'), before);
  assert.equal((await post('/edit/login', { username: 'x'.repeat(40 * 1024) })).status, 413);
});

test('lockout: 5 wrong passwords lock that name for 15 minutes, even with the right one', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await signIn('gabe', `wrong guess ${i}`)).status, 401);
  const r = await signIn('gabe', 'gabes long password');
  assert.equal(r.status, 429);
  assert.match((await r.json()).message, /Wait up to an hour/);
  // the lock is per name + IP: a stranger's bad guesses don't lock Gabe out from his own IP
  const other = await proxied('203.0.113.7', (h) => post('/edit/login', { username: 'gabe', password: 'gabes long password' }, h));
  assert.equal(other.status, 200, 'same name, other IP');
});

test('rate limit: the 11th sign-in try from one IP in 15 minutes is 429', async () => {
  // earlier tests made 9 tries from 127.0.0.1 (3 in sign in, 6 in lockout); refused posts (Origin, 413) don't count
  assert.equal((await signIn()).status, 200, '10th try');
  assert.equal((await signIn()).status, 429, '11th try, right password');
});

test('save conflict: a save based on an older list is 409, nothing written, the newer save kept', async () => {
  const v1 = await version();
  assert.match(v1, /^[0-9a-f]{16}$/);
  const first = await save([row({ venue: 'Tab One' })], {}, v1);
  assert.equal(first.status, 200);
  const v2 = (await first.json()).version;
  assert.notEqual(v2, v1);
  const stale = await save([row({ venue: 'Tab Two' })], {}, v1);
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).message, "This was saved from another screen or tab, so yours didn’t save. Your changes are kept.");
  assert.equal((await save([row({ venue: 'Tab Two' })], {}, null)).status, 409, 'no version sent');
  assert.equal(JSON.parse(readFileSync(join(data, 'shows.json'), 'utf8'))[0].venue, 'Tab One');
  assert.equal((await save([row({ venue: 'Tab Two' })], {}, v2)).status, 200, 'with the new version it saves');
});

test('sign out clears the cookie; the edit page path is never cached', async () => {
  const r = await post('/edit/logout', {}, { cookie });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /^gl_edit=; Path=\/edit; .*Max-Age=0/);
  assert.equal((await fetch(`${base}/edit/api/shows`, { headers: { cookie } })).headers.get('cache-control'), 'no-store');
  const shell = await fetch(`${base}/edit/`);
  assert.equal(shell.headers.get('cache-control'), 'no-store');
  assert.equal(shell.headers.get('x-robots-tag'), 'noindex');
});

test('Secure cookie behind an https proxy (X-Forwarded-Proto with TRUST_PROXY=1), plus HSTS', async () => {
  const r = await proxied('203.0.113.8', (h) => post('/edit/login', { username: 'alex', password: 'alexs long password' }, { ...h, 'x-forwarded-proto': 'https' }));
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /; Secure$/);
  assert.equal(r.headers.get('strict-transport-security'), 'max-age=31536000');
});

test('injection on the login form (JSON and form-encoded): a plain 401 that echoes nothing back', async () => {
  let n = 0;
  for (const evil of ['<script>alert(1)</script>', "' OR 1=1 --"]) {
    for (const [username, password] of [[evil, 'whatever password'], ['gabe', evil]]) {
      for (const form of [false, true]) {
        const body = form ? new URLSearchParams({ username, password }).toString() : { username, password };
        const r = await proxied(`198.51.100.${++n}`, (h) => post('/edit/login', body, form ? { ...h, 'content-type': 'application/x-www-form-urlencoded' } : h));
        const text = await r.text();
        assert.equal(r.status, 401, `${evil} form=${form}`);
        assert.equal(r.headers.get('set-cookie'), null);
        assert.ok(!text.includes(evil) && !text.includes('<script') && !text.includes('OR 1=1'), text);
        assert.equal(JSON.parse(text).error, 'wrong');
      }
    }
  }
});

// Last: it uses up the global sign-in budget for the rest of this minute.
test('global cap: rotating IPs still hit 30 sign-in tries a minute', async () => {
  const statuses = [];
  for (let i = 1; i <= 31; i++) statuses.push((await proxied(`192.0.2.${i}`, (h) => post('/edit/login', { username: 'alex', password: 'wrong guess' }, h))).status);
  assert.ok(statuses.includes(429), 'capped even though every try came from a new IP');
  assert.ok(statuses.slice(statuses.indexOf(429)).every((s) => s === 429), 'stays capped');
});

test('backup link: plain download fallback kept, JS fetch handles 401 / 413 / 429 with the copy-file words, no innerHTML', () => {
  const js = readFileSync(join(import.meta.dirname, '../public/js/edit.js'), 'utf8');
  const page = readFileSync(join(import.meta.dirname, '../dist/edit/index.html'), 'utf8');
  assert.match(page, /<a [^>]*href="\/edit\/api\/backup"[^>]* download[^>]*>Download a backup<\/a>/);
  assert.match(page, /<p id="backup-msg"[^>]*role="status"/);
  assert.match(js, /fetch\('\/edit\/api\/backup', \{ credentials: 'same-origin' \}\)/);
  for (const s of ['You were signed out. Sign in above, then download again.', 'This backup is too big for one file. Tell the person who runs the site.',
    'Too many backups. Wait an hour, then try again.', "That didn’t download. Try again.", 'Making your backup…', 'Done. Look for it in your downloads.']) assert.ok(js.includes(s), s);
  assert.match(js, /r\.status === 401/); assert.match(js, /r\.status === 413/); assert.match(js, /r\.status === 429/);
  assert.doesNotMatch(js, /innerHTML/);
});

// ---- DESIGN 28i (OV4a): tabs, compact rows, Played fold, Delete inside the form, "See it on the site" ----
const src = (f) => readFileSync(join(import.meta.dirname, '..', f), 'utf8');
test('28i: six tabs in order, each controlling an existing tabpanel; keys incl. Home/End; no innerHTML', () => {
  const page = src('src/pages/edit/index.astro'), js = src('public/js/edit.js');
  const tabs = [...page.matchAll(/role="tab"[^>]*aria-controls="([\w-]+)"[^>]*>([^<]+)</g)];
  assert.deepEqual(tabs.map((t) => t[2]), ['Shows', 'Releases', 'IDENTITY', 'Bio', 'Products', 'Videos']);
  for (const [, panel] of tabs) assert.match(page, new RegExp(`id="${panel}" class="ed-panel" role="tabpanel"`));
  for (const k of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) assert.ok(js.includes(k), k);
  assert.ok(!js.includes('innerHTML') && !js.includes('insertAdjacentHTML'));
  assert.ok(!/scrollIntoView\([^)]*smooth/.test(js) && js.includes("scrollIntoView({ block: 'nearest' })"));
});
test('28i: Delete is appended to the form (not the row head); Played fold; ed-see hidden by default, one per tab', () => {
  const page = src('src/pages/edit/index.astro'), js = src('public/js/edit.js');
  assert.ok(js.includes('box.form.append(box.delBar)') && js.includes("`Delete this ${noun}`") && !/ed-row-head'[^;]*\bdel\b/.test(js));
  assert.match(page, /<details id="played" class="ed-played"/);
  const see = [...page.matchAll(/<a class="ed-see text-link" href="([^"]+)" target="_blank" rel="noopener" hidden>See it on the site<\/a>/g)].map((m) => m[1]);
  assert.deepEqual(see, ['/shows/', '/music/', '/music/#identity', '/about/', '/shop/', '/videos/']);
  assert.ok(js.includes("see.hidden = state !== 'ok'"));
});
test('28i: IDENTITY and Bio fields have the caps the server enforces, Save buttons named, one shared site version', () => {
  const page = src('src/pages/edit/index.astro'), js = src('public/js/edit.js');
  assert.match(page, /id="b-home" rows="4" maxlength="400"/);
  assert.match(page, /id="b-bio" class="ed-bio" rows="14" maxlength="4000"/);
  assert.match(page, /id="i-link" type="url"[^>]*maxlength="300"/);
  for (const t of ['Save IDENTITY', 'Save bio']) assert.ok(page.includes(`>${t}<`), t);
  assert.ok(js.includes("api('/edit/api/site', { version: siteVersion, site: SITE_PART[kind]() })") && js.includes('siteVersion = b.version'));
});

// ---- R2 (X9, X10, X12): honest lock message, no typed name in the log, daily upload cap ----
test('R2: the lock message says "up to an hour" in the server, the edit page script, the guide and the copy list', () => {
  const say = /Too many tries\. Wait up to an hour, then try again\./;
  for (const f of ['server.js', 'public/js/edit.js', 'docs/guide/gabe-guide.md', 'docs/copy/admin.md']) assert.match(src(f), say, f);
  assert.doesNotMatch(src('server.js') + src('public/js/edit.js'), /Wait 15 minutes/);
});

test('R2: a password typed into Name is never logged, and 100 refusals from one IP write one line', async () => {
  _resetLimits();
  const lines = [], warn = console.warn;
  console.warn = (...a) => lines.push(a.join(' '));
  try {
    const secret = 'my<script>secret' + "' OR 1=1 --";
    const first = await post('/edit/login', { username: secret, password: 'x' });
    assert.equal(first.status, 401);
    for (let i = 0; i < 100; i++) await post('/edit/login', { username: `nobody${i}`, password: 'x' });
  } finally { console.warn = warn; }
  assert.equal(lines.length, 1, 'one line for the window');
  assert.match(lines[0], /\(other name, 27 chars\)/);
  assert.ok(!lines[0].includes('secret') && !lines[0].includes('script'));
  _resetLimits();
});

test('R2: the 101st upload in a day is 429 with a plain message; 1-100 are not', async () => {
  _resetLimits();
  assert.equal((await signIn('alex', 'alexs long password')).status, 200);
  mock.timers.enable({ apis: ['Date'], now: Date.now() });
  try {
    let status = [];
    for (let i = 0; i < 101; i++) {
      if (i && i % 30 === 0) mock.timers.tick(11 * 60e3); // the 10-minute caps (30 each) reset; the day cap must not
      const r = await fetch(`${base}/edit/api/upload`, { method: 'POST', headers: { origin, cookie, 'content-type': 'image/webp' }, body: 'not a photo' });
      status.push(r.status);
      if (i === 100) assert.equal((await r.json()).message, 'That is 100 uploads in a day. Try again tomorrow.');
    }
    assert.ok(status.slice(0, 100).every((s) => s === 400), 'the first 100 get past the cap (then fail as not a photo)');
    assert.equal(status[100], 429);
  } finally { mock.timers.reset(); _resetLimits(); }
});
