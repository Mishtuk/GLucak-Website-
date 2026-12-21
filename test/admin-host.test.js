// B1 admin host (ADMIN_HOST, owner 2026-12-20): the edit screen on its own address. There: / goes to /edit/, the edit page and every file it
// loads are served as today, any other page is a 301 to SITE_URL, every reply is noindex, and a same-site API GET is refused. On every other
// host /edit/* answers exactly like an unknown address. A bad ADMIN_HOST turns the edit screen off. Real build in dist/ (npm test builds first).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashPassword } from '../src/lib/auth.js';

const DIST = join(import.meta.dirname, '../dist');
const data = mkdtempSync(join(tmpdir(), 'gl-admin-'));
const UPLOAD = `${'ab'.repeat(16)}.webp`;
mkdirSync(join(data, 'uploads'));
writeFileSync(join(data, 'uploads', UPLOAD), 'RIFF\0\0\0\0WEBPVP8 ');
const ADMIN = 'studio.glucak.com';
const setEnv = (vars) => { for (const [k, v] of Object.entries(vars)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
setEnv({ DATA_DIR: data, SITE_URL: 'https://glucak.com', ADMIN_HOST: ADMIN, SESSION_SECRET: 's'.repeat(48), EDITOR_USERS: `gabe:${hashPassword('gabes long password')}`,
  DIST_DIR: undefined, ACCESS_TEAM: undefined, ACCESS_AUD: undefined, DEV_EDITOR: undefined, TRUST_PROXY: undefined, NODE_ENV: undefined, EDIT_READONLY: undefined });
const { server } = await import('../server.js');
let PORT; // a free port, as in the other test files
before(() => new Promise((r) => server.listen(0, '127.0.0.1', () => { PORT = server.address().port; r(); })));
after(() => server.close());

/** One raw request with our own Host header (fetch will not send one). */
const ask = (path, { method = 'GET', host = ADMIN, headers = {}, body } = {}, port = PORT) => new Promise((ok, no) => {
  const r = request({ host: '127.0.0.1', port, path, method, headers: { host, ...headers }, agent: false }, (res) => {
    const parts = [];
    res.on('data', (c) => parts.push(c));
    res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
  });
  r.on('error', no);
  r.end(body);
});
/** Same status, same headers (but Date), same bytes. */
const same = (a, b, what) => {
  const h = ({ date, ...rest }) => rest;
  assert.equal(a.status, b.status, what);
  assert.deepEqual(h(a.headers), h(b.headers), what);
  assert.ok(a.body.equals(b.body), `${what}: body`);
};
const json = { 'content-type': 'application/json', accept: 'application/json' };
const login = JSON.stringify({ username: 'gabe', password: 'gabes long password' });

test('other hosts: /edit, /edit/ and /edit/api/* are byte for byte the normal 404; POST to them is the unknown-path 405', async () => {
  for (const host of ['glucak.com', 'www.glucak.com', 'glucak-website.onrender.com', `127.0.0.1:${PORT}`, 'xstudio.glucak.com', 'studio.glucak.com.evil.example']) {
    for (const method of ['GET', 'HEAD']) {
      const none = await ask('/no-such-page/', { host, method });
      assert.equal(none.status, 404);
      for (const path of ['/edit', '/edit/', '/edit/api/shows', '/edit/api/backup', '/edit/?login=wrong', '/%65dit/', '/x/..%2Fedit/', '/edit::$INDEX_ALLOCATION/']) same(await ask(path, { host, method }), none, `${host} ${method} ${path}`);
    }
    const post = { method: 'POST', host, headers: { ...json, origin: `https://${host}` }, body: login };
    const unknown = await ask('/no-such-page/', post);
    assert.equal(unknown.status, 405);
    for (const path of ['/edit/login', '/edit/logout', '/edit/api/shows', '/edit/api/upload']) same(await ask(path, post), unknown, `${host} POST ${path}`);
  }
  const home = await ask('/', { host: 'glucak.com' });
  assert.equal(home.status, 200, 'the public site is unchanged');
  assert.equal(home.headers['x-robots-tag'], undefined);
});

test('admin host: / goes to /edit/; the edit page is 200, no-store, noindex', async () => {
  const r = await ask('/');
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, '/edit/');
  const page = await ask('/edit/');
  assert.equal(page.status, 200);
  assert.equal(page.headers['cache-control'], 'no-store');
  assert.equal(page.headers['x-robots-tag'], 'noindex');
  assert.match(page.body.toString(), /<form id="login"/);
  const bare = await ask('/edit');
  assert.equal(bare.status, 301);
  assert.equal(bare.headers.location, '/edit/');
});

test('admin host: any other page is a 301 to SITE_URL, same path and query, never to the request Host', async () => {
  for (const path of ['/music/', '/shows/?when=next&x=1', '/about/', '/privacy/', '/404.html']) {
    const r = await ask(path, { headers: { 'x-forwarded-host': 'evil.example' } });
    assert.equal(r.status, 301, path);
    assert.equal(r.headers.location, `https://glucak.com${path}`, path);
  }
});

test('admin host: every file the edit page loads is served exactly as on the public site', async () => {
  const page = readFileSync(join(DIST, 'edit/index.html'), 'utf8');
  const files = [...page.matchAll(/<(?:script|link)\b[^>]*\s(?:src|href)="(\/[^"]+)"|url\((\/[^)"']+)\)/g)].map((m) => m[1] ?? m[2]);
  assert.ok(files.includes('/js/edit.js') && files.some((f) => f.startsWith('/fonts/')), `found ${files}`);
  const sleeve = readdirSync(join(DIST, 'media/sleeves')).find((f) => f.endsWith('-320.webp')); // edit.js shows a video's sleeve
  for (const f of [...new Set(files), `/media/sleeves/${sleeve}`, `/media/uploads/${UPLOAD}`]) {
    const a = await ask(f), b = await ask(f, { host: 'glucak.com' });
    assert.equal(a.status, 200, f);
    assert.equal(a.headers['content-type'], b.headers['content-type'], f);
    assert.ok(a.body.equals(b.body), f);
    assert.equal(a.headers['x-robots-tag'], 'noindex', f);
    if (a.headers.etag) assert.equal((await ask(f, { headers: { 'if-none-match': a.headers.etag } })).headers['x-robots-tag'], 'noindex', `${f} 304`);
  }
  assert.equal((await ask('/js/edit.js')).headers['cache-control'], 'no-cache', 'edit.js has no version in its URL: a deploy reaches the edit screen at once');
  assert.equal((await ask('/js/edit.js', { host: 'glucak.com' })).headers['cache-control'], 'public, max-age=86400', 'the public site keeps its day');
});

test('admin host: X-Robots-Tag noindex on every reply', async () => {
  const replies = [await ask('/'), await ask('/edit/'), await ask('/music/'), await ask('/no-such-page/'), await ask('/media/uploads/nope.webp'), await ask('/js/edit.js'),
    await ask('/edit/api/shows'), await ask('/', { method: 'POST' }), await ask('/edit/login', { method: 'POST', headers: { ...json, origin: `http://${ADMIN}` }, body: '{"username":"gabe","password":"wrong one!"}' }),
    await ask('/edit/api/shows', { method: 'POST', headers: { ...json, origin: 'https://evil.example' }, body: '{}' })];
  assert.deepEqual(replies.map((r) => r.status), [303, 200, 301, 404, 404, 200, 401, 405, 401, 403]);
  for (const r of replies) assert.equal(r.headers['x-robots-tag'], 'noindex', String(r.status));
});

test('admin host: sign-in works; an API GET that says same-site or cross-site is refused', async () => {
  const r = await ask('/edit/login', { method: 'POST', headers: { ...json, origin: `http://${ADMIN}` }, body: login });
  assert.equal(r.status, 200);
  const cookie = r.headers['set-cookie'][0].split(';')[0];
  const get = (site) => ask('/edit/api/shows', { headers: { cookie, ...(site ? { 'sec-fetch-site': site } : {}) } });
  for (const site of [undefined, 'same-origin', 'none']) assert.equal((await get(site)).status, 200, String(site));
  for (const site of ['same-site', 'cross-site']) assert.equal((await get(site)).status, 403, site);
  const sibling = await ask('/edit/api/shows', { method: 'POST', headers: { ...json, cookie, origin: 'https://glucak.com', 'sec-fetch-site': 'same-site' }, body: '{}' });
  assert.equal(sibling.status, 403, 'a POST from glucak.com is refused too');
});

test('the admin host is matched with any port, case or trailing dot', async () => {
  for (const host of ['studio.glucak.com:443', 'STUDIO.Glucak.COM', 'studio.glucak.com.', 'Studio.Glucak.Com.:8080']) {
    const r = await ask('/', { host });
    assert.equal(r.status, 303, host);
    assert.equal(r.headers['x-robots-tag'], 'noindex', host);
    assert.equal((await ask('/edit/', { host })).status, 200, host);
  }
});

test('a bad ADMIN_HOST turns the edit screen off on every host (503, one log line), never on wider', async () => {
  const bad = ['https://studio.glucak.com', 'studio.glucak.com:443', '*.glucak.com', 'studio..glucak.com', 'studio.glucak.com/edit', '-studio.glucak.com'];
  for (const [i, value] of bad.entries()) {
    const lines = [], error = console.error;
    console.error = (...a) => lines.push(a.join(' '));
    setEnv({ ADMIN_HOST: value });
    let s;
    try { ({ server: s } = await import(`../server.js?admin-bad=${i}`)); } finally { console.error = error; setEnv({ ADMIN_HOST: ADMIN }); }
    assert.deepEqual(lines.filter((l) => l.startsWith('Edit screen off')), ['Edit screen off: ADMIN_HOST must be a plain host name, like studio.glucak.com.'], value);
    const port = await new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));
    try {
      for (const host of [ADMIN, 'glucak.com']) {
        for (const path of ['/edit/', '/edit', '/edit/api/shows']) assert.equal((await ask(path, { host }, port)).status, 503, `${value} ${host} ${path}`);
        assert.equal((await ask('/edit/login', { method: 'POST', host, headers: { ...json, origin: `http://${host}` }, body: login }, port)).status, 503, `${value} ${host} sign-in`);
        assert.equal((await ask('/', { host }, port)).status, 200, `${value} ${host}: the public site is up`);
      }
    } finally { await new Promise((r) => s.close(r)); }
  }
});

test('ADMIN_HOST set to the public site\'s own address turns the edit screen off and leaves the public site up', async () => {
  for (const [i, value] of ['glucak.com', 'WWW.glucak.com.'].entries()) {
    const lines = [], error = console.error;
    console.error = (...a) => lines.push(a.join(' '));
    setEnv({ ADMIN_HOST: value });
    let s;
    try { ({ server: s } = await import(`../server.js?admin-same=${i}`)); } finally { console.error = error; setEnv({ ADMIN_HOST: ADMIN }); }
    assert.deepEqual(lines.filter((l) => l.startsWith('Edit screen off')), ["Edit screen off: ADMIN_HOST must be its own address, not the public site's."], value);
    const port = await new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));
    try {
      for (const host of ['glucak.com', 'www.glucak.com']) {
        for (const path of ['/', '/music/']) assert.equal((await ask(path, { host }, port)).status, 200, `${value} ${host} ${path}: no redirect loop`);
        assert.equal((await ask('/edit/', { host }, port)).status, 503, `${value} ${host} /edit/`);
      }
    } finally { await new Promise((r) => s.close(r)); }
  }
});
