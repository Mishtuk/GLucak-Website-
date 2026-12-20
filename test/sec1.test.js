import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from 'node:net';
import { spawn } from 'node:child_process';

const dir = mkdtempSync(join(tmpdir(), 'gl-sec1-'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><title>t</title>');
mkdirSync(join(dir, 'sub'));
writeFileSync(join(dir, 'sub/index.html'), 'x');
writeFileSync(join(dir, 'a.txt'), 'hello');
Object.assign(process.env, { DIST_DIR: dir, DATA_DIR: join(dir, 'data'), SESSION_SECRET: 's'.repeat(48), BODY_IDLE_MS: '300' });
delete process.env.DEV_EDITOR;
const { server } = await import('../server.js');
let base, port;
before(() => new Promise((r) => server.listen(0, () => { port = server.address().port; base = `http://127.0.0.1:${port}`; r(); })));
after(() => server.close());

const NEED = ['content-security-policy', 'x-content-type-options', 'referrer-policy', 'x-frame-options', 'permissions-policy',
  'cross-origin-opener-policy', 'cross-origin-resource-policy', 'x-permitted-cross-domain-policies', 'origin-agent-cluster'];
const full = (get, label) => {
  for (const h of NEED) assert.ok(get(h), `${label}: missing ${h}`);
  assert.equal(get('cross-origin-opener-policy'), 'same-origin', label);
  assert.equal(get('cross-origin-resource-policy'), 'same-origin', label);
  assert.equal(get('x-permitted-cross-domain-policies'), 'none', label);
  assert.equal(get('origin-agent-cluster'), '?1', label);
};
const viaFetch = async (label, status, path, init) => {
  const r = await fetch(base + path, { redirect: 'manual', ...init });
  assert.equal(r.status, status, label);
  full((h) => r.headers.get(h), label);
  return r;
};
const raw = (text, wait = 0) => new Promise((res) => {
  const s = connect(port, '127.0.0.1', () => s.write(text));
  let out = '';
  s.on('data', (c) => { out += c; });
  s.on('close', () => res(out));
  setTimeout(() => s.destroy(), wait || 2000);
});
const rawHeaders = (out) => Object.fromEntries(out.split('\r\n\r\n')[0].split('\r\n').slice(1).map((l) => [l.slice(0, l.indexOf(':')).toLowerCase(), l.slice(l.indexOf(':') + 1).trim()]));

test('every reply path carries the full header set', async () => {
  await viaFetch('200 page', 200, '/');
  const r = await viaFetch('200 asset', 200, '/a.txt');
  await viaFetch('304', 304, '/a.txt', { headers: { 'If-None-Match': r.headers.get('etag') } });
  await viaFetch('404', 404, '/nope');
  await viaFetch('301', 301, '/sub');
  await viaFetch('405', 405, '/', { method: 'DELETE' });
  await viaFetch('signup 303', 303, '/api/signup', { method: 'POST', body: 'x=1', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  await viaFetch('edit 4xx', 403, '/edit/api/shows', { headers: { 'sec-fetch-site': 'cross-site' } });
  await viaFetch('edit POST error', 403, '/edit/login', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json', origin: 'https://evil.example' } });
  const bad = await raw('GET / HTTP/1.1\r\nHost: a b\r\n\r\n');
  assert.match(bad, /^HTTP\/1\.1 400/);
  full((h) => rawHeaders(bad)[h], 'junk Host 400');
});

test('upgrade-insecure-requests only over https', async () => {
  assert.ok(!(await fetch(base)).headers.get('content-security-policy').includes('upgrade-insecure-requests'));
  process.env.TRUST_PROXY = '1';
  try {
    const r = await fetch(base, { headers: { 'x-forwarded-proto': 'https' } });
    assert.ok(r.headers.get('content-security-policy').includes('upgrade-insecure-requests'));
  } finally { delete process.env.TRUST_PROXY; }
});

test('a stalled body gets 408 with the full headers, not a hang', async () => {
  const out = await raw(`POST /edit/login HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: http://127.0.0.1:${port}\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{"a"`, 3000);
  assert.match(out, /^HTTP\/1\.1 408/);
  full((h) => rawHeaders(out)[h], '408');
});

test('server timeouts are set', () => {
  assert.ok(server.requestTimeout > 0 && server.headersTimeout > 0 && server.headersTimeout <= server.requestTimeout);
  assert.ok(server.timeout > 0, 'a client that stops reading is dropped (the idle timer, see static-stream.test.js)');
});

// Round R1 (X8): a bad path gets a plain 400 or 404 with the full headers, and the server answers the next request.
test('%00, malformed escapes and climbing paths get 400/404, and the server carries on', async () => {
  for (const path of ['/%00', '/a%00.txt', '/%zz', '/%', '/..%2f..%2fa.txt', '/%2e%2e/%2e%2e/package.json', '/%c0%af', '/sub/%00/', '/..%5c..%5ca.txt']) {
    const out = await raw(`GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`);
    assert.match(out, /^HTTP\/1\.1 (400|404)/, path);
    full((h) => rawHeaders(out)[h], path);
    assert.doesNotMatch(out, /hello/, path); // never the contents of a.txt through a climbing path
  }
  assert.equal((await fetch(base + '/a.txt')).status, 200);
});

// Round R1 (X7): only the Spotify and YouTube players may be framed, and images come from this site (or data:).
test('the CSP allows only the Spotify and YouTube hosts as frames, and no outside image host', async () => {
  const csp = (await fetch(base)).headers.get('content-security-policy');
  const dir = (name) => csp.split(';').map((d) => d.trim().split(/\s+/)).find((d) => d[0] === name)?.slice(1);
  assert.deepEqual(dir('frame-src'), ['https://open.spotify.com', 'https://www.youtube-nocookie.com']);
  assert.deepEqual(dir('img-src'), ["'self'", 'data:']); // checked headless at 390 and 1280 on every page and /edit/: no page needs an outside image host
  assert.deepEqual(dir('default-src'), ["'self'"]);
});

// Round R1 (X4, X5): a host that sets only RENDER or K_SERVICE counts as production, so a missing SESSION_SECRET turns the edit screen off
// (503) instead of getting a random secret, and a missing KIT_* warns at start. Run as a child process: PROD is read when the file loads.
for (const [name, port] of [['RENDER', 8203], ['K_SERVICE', 8204]]) {
  test(`${name} alone counts as production: edit routes answer 503 and the missing settings are named at start`, async () => {
    const env = { ...process.env, PORT: String(port), DIST_DIR: dir, DATA_DIR: join(dir, 'data-child'), [name]: '1' };
    for (const k of ['NODE_ENV', 'WEBSITE_SITE_NAME', 'SESSION_SECRET', 'KIT_API_KEY', 'KIT_FORM_ID', 'DEV_EDITOR', 'TRUST_PROXY', 'RENDER', 'K_SERVICE']) if (k !== name) delete env[k];
    const child = spawn(process.execPath, ['server.js'], { cwd: join(import.meta.dirname, '..'), env, stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    try {
      await new Promise((res, rej) => { child.stdout.on('data', (d) => /GLucak site on/.test(d) && res()); child.on('exit', () => rej(new Error('the child exited: ' + err))); setTimeout(() => rej(new Error('no start in 10 s')), 10000); });
      const r = await fetch(`http://127.0.0.1:${port}/edit/login`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
      assert.equal(r.status, 503);
      assert.match(err, /Edit screen off: set SESSION_SECRET/);
      assert.match(err, /KIT_API_KEY or KIT_FORM_ID is not set/);
    } finally { child.kill(); }
  });
}
