// B2 Cloudflare Access at the origin (ACCESS_TEAM + ACCESS_AUD, owner 2026-12-20): a local RSA key stands in for Access and hooks.fetch
// serves its public key as the team's certs, so nothing leaves the machine (the kit's test model, patterns/event-admin.md).
// Every bad token is a plain 403 before any body, scrypt or lockout count; a valid one passes to the normal edit screen.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { createHmac, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashPassword, _resetLimits } from '../src/lib/auth.js';
import { _reset, verifyAccess } from '../src/lib/access.js';

const dir = mkdtempSync(join(tmpdir(), 'gl-access-'));
for (const d of ['edit', 'js']) mkdirSync(join(dir, d));
writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Home</title>');
writeFileSync(join(dir, 'edit/index.html'), '<!doctype html><title>Edit</title><form id="login"></form>');
writeFileSync(join(dir, 'js/edit.js'), '// edit');
const ADMIN = 'studio.glucak.com', TEAM = 'glteam', AUD = '0123456789abcdef'.repeat(4), ISS = `https://${TEAM}.cloudflareaccess.com`;
const CERTS = `${ISS}/cdn-cgi/access/certs`, EMAIL = 'editor@example.com';
const setEnv = (vars) => { for (const [k, v] of Object.entries(vars)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
const BASE_ENV = { DIST_DIR: dir, DATA_DIR: join(dir, 'data'), ADMIN_HOST: ADMIN, ACCESS_TEAM: TEAM, ACCESS_AUD: AUD, SESSION_SECRET: 's'.repeat(48),
  EDITOR_USERS: `gabe:${hashPassword('gabes long password')}`, DEV_EDITOR: undefined, TRUST_PROXY: undefined, NODE_ENV: undefined, EDIT_READONLY: undefined };
setEnv(BASE_ENV);
const { server, hooks } = await import('../server.js');
let PORT; // a free port, as in the other test files
before(() => new Promise((r) => server.listen(0, '127.0.0.1', () => { PORT = server.address().port; r(); })));
after(() => server.close());

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
const JWK = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const calls = [];
const certs = async (url) => { calls.push(url); return new Response(JSON.stringify({ keys: [JWK], public_cert: { kid: 'k1' }, public_certs: [] }), { headers: { 'content-type': 'application/json' } }); };
hooks.fetch = certs;
const fresh = () => { _reset(); _resetLimits(); calls.length = 0; hooks.fetch = certs; };

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const secs = () => Math.floor(Date.now() / 1000);
/** A token signed like Access signs one; any header field, claim or key can be swapped. */
function token({ head = {}, claims = {}, key = privateKey } = {}) {
  const h = b64({ alg: 'RS256', kid: 'k1', typ: 'JWT', ...head });
  const p = b64({ iss: ISS, aud: [AUD], email: EMAIL, sub: 'user-1', iat: secs(), nbf: secs(), exp: secs() + 3600, type: 'app', ...claims });
  return `${h}.${p}.${sign('sha256', Buffer.from(`${h}.${p}`), key).toString('base64url')}`;
}

/** One raw request with our own Host header; `jwt` goes in Cf-Access-Jwt-Assertion. */
const ask = (path, { method = 'GET', host = ADMIN, jwt, headers = {}, body } = {}, port = PORT) => new Promise((ok, no) => {
  const r = request({ host: '127.0.0.1', port, path, method, agent: false, headers: { host, ...(jwt === undefined ? {} : { 'cf-access-jwt-assertion': jwt }), ...headers } }, (res) => {
    const parts = [];
    res.on('data', (c) => parts.push(c));
    res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts).toString() }));
  });
  r.on('error', no);
  r.end(body);
});
const signIn = (jwt, password = 'gabes long password', host = ADMIN, port = PORT) => ask('/edit/login', { method: 'POST', host, jwt, body: JSON.stringify({ username: 'gabe', password }),
  headers: { origin: `http://${host}`, 'content-type': 'application/json', accept: 'application/json' } }, port);
const forbidden = (r, what) => {
  assert.equal(r.status, 403, what);
  assert.equal(r.body, 'Forbidden', what);
  assert.equal(r.headers['cache-control'], 'no-store', what);
  assert.equal(r.headers['x-robots-tag'], 'noindex', what);
};
/** A new server.js with these env changes (read at start), plus what it logged on start. */
let n = 0;
async function boot(vars) {
  const lines = [], error = console.error;
  console.error = (...a) => lines.push(a.join(' '));
  setEnv(vars);
  try { return { ...(await import(`../server.js?access=${++n}`)), lines }; } finally { console.error = error; setEnv(BASE_ENV); }
}
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));
const close = (s) => new Promise((r) => s.close(r));

test('a valid token passes; the keys come from the team certs URL, fetched once and cached', async () => {
  fresh();
  const page = await ask('/edit/', { jwt: token() });
  assert.equal(page.status, 200);
  assert.match(page.body, /<form id="login">/);
  assert.deepEqual(calls, [CERTS]);
  assert.equal((await ask('/edit/api/shows', { jwt: token() })).status, 401, 'past Access, the normal sign-in still applies');
  assert.equal((await ask('/js/edit.js', { jwt: token() })).status, 200);
  assert.equal((await ask('/edit/', { jwt: token({ claims: { aud: AUD } }) })).status, 200, 'aud as a plain string');
  assert.equal((await ask('/edit/', { jwt: token({ claims: { nbf: secs() + 30 } }) })).status, 200, 'nbf inside the 60 s skew');
  assert.equal((await ask('/edit/', { jwt: token({ claims: { nbf: undefined } }) })).status, 200, 'no nbf');
  assert.equal((await ask('/edit/', { jwt: token({ claims: { pad: 'x'.repeat(5000) } }) })).status, 200, 'a long token under the 8 KB cap');
  assert.deepEqual(calls, [CERTS], 'no second fetch');
  const r = await signIn(token());
  assert.equal(r.status, 200);
  const cookie = r.headers['set-cookie'][0].split(';')[0];
  assert.equal((await ask('/edit/api/shows', { jwt: token(), headers: { cookie } })).status, 200);
  assert.equal((await ask('/edit/api/shows', { headers: { cookie } })).status, 403, 'a session cookie alone is not enough');
});

test('every bad token is a plain 403', async () => {
  fresh();
  const h = b64({ alg: 'RS256', kid: 'k1' }), p = token().split('.')[1];
  const none = b64({ alg: 'none', kid: 'k1' }), hs = b64({ alg: 'HS256', kid: 'k1', typ: 'JWT' });
  const rs512 = b64({ alg: 'RS512', kid: 'k1' });
  const bad = {
    'no header': undefined, empty: '', garbage: 'garbage', 'three junk parts': 'a.b.c', 'four parts': `${token()}.x`, 'signature with padding': `${token()}=`,
    'over the length cap': token({ claims: { pad: 'x'.repeat(9000) } }),
    'wrong key': token({ key: other }), 'wrong aud': token({ claims: { aud: ['f'.repeat(64)] } }), 'no aud': token({ claims: { aud: undefined } }),
    'wrong iss': token({ claims: { iss: 'https://otherteam.cloudflareaccess.com' } }), 'no iss': token({ claims: { iss: undefined } }),
    expired: token({ claims: { exp: secs() - 1 } }), 'no exp': token({ claims: { exp: undefined } }), 'exp as text': token({ claims: { exp: String(secs() + 3600) } }),
    'nbf in the future': token({ claims: { nbf: secs() + 600 } }),
    'alg none, no signature': `${none}.${p}.`, 'alg none, any signature': `${none}.${p}.x`,
    HS256: `${hs}.${p}.${createHmac('sha256', publicKey.export({ type: 'spki', format: 'pem' })).update(`${hs}.${p}`).digest('base64url')}`,
    RS512: `${rs512}.${p}.${sign('sha512', Buffer.from(`${rs512}.${p}`), privateKey).toString('base64url')}`,
    'unknown kid': token({ head: { kid: 'nope' } }), 'no kid': token({ head: { kid: undefined } }),
    'claims changed after signing': `${h}.${b64({ iss: ISS, aud: [AUD], exp: secs() + 9e6 })}.${token().split('.')[2]}`,
    'header is not an object': `${b64(null)}.${p}.x`,
  };
  for (const [what, jwt] of Object.entries(bad)) {
    for (const path of ['/edit/', '/edit/api/shows', '/music/']) forbidden(await ask(path, { jwt }), `${what} ${path}`);
    forbidden(await signIn(jwt), `${what} sign-in`);
  }
  assert.ok(calls.length <= 1, `certs fetched ${calls.length} times`);
});

test('the host\'s own address with Host: studio.glucak.com and no token is 403 everywhere but GET /; other hosts are untouched', async () => {
  fresh();
  for (const method of ['GET', 'HEAD']) { // the host's health check may send this Host and no token: / stays a 303 (healthy), nothing past it is served
    const front = await ask('/', { method });
    assert.equal(front.status, 303, method);
    assert.equal(front.headers.location, '/edit/', method);
    assert.equal(front.headers['x-robots-tag'], 'noindex', method);
  }
  for (const path of ['/edit/', '/edit', '/edit/api/shows', '/edit/api/backup', '/js/edit.js', '/no-such-page/']) forbidden(await ask(path), path);
  forbidden(await ask('/', { method: 'POST' }), 'POST /');
  forbidden(await signIn(undefined), 'sign-in');
  assert.equal((await ask('/', { host: 'glucak.com' })).status, 200, 'the public site needs no token');
  assert.equal((await ask('/edit/', { host: 'glucak.onrender.com' })).status, 404, 'the edit screen is not on other hosts');
  assert.deepEqual(calls, [], 'no token, no fetch');
});

test('a flood of unknown kids makes at most one certs fetch per 5 minutes', async () => {
  fresh();
  const flood = await Promise.all(Array.from({ length: 30 }, (_, i) => ask('/edit/', { jwt: token({ head: { kid: `fake-${i}` } }) })));
  for (const r of flood) forbidden(r, 'fake kid');
  for (let i = 0; i < 10; i++) forbidden(await ask('/edit/', { jwt: token({ head: { kid: `later-${i}` } }) }), 'fake kid');
  assert.equal(calls.length, 1);
  assert.equal((await ask('/edit/', { jwt: token() })).status, 200, 'the real kid still works from the cache');
  // the clock moved by hand: one more fetch only once 5 minutes have passed
  fresh();
  const cfg = { team: TEAM, aud: AUD, fetchImpl: certs }, t0 = Date.now(), fake = token({ head: { kid: 'fake' } });
  assert.equal(await verifyAccess(fake, cfg, t0), false);
  assert.equal(await verifyAccess(fake, cfg, t0 + 299e3), false);
  assert.equal(calls.length, 1);
  assert.equal(await verifyAccess(fake, cfg, t0 + 300e3), false);
  assert.equal(calls.length, 2);
});

test('the first requests after a start share one certs fetch', async () => {
  fresh();
  const rs = await Promise.all(Array.from({ length: 8 }, () => ask('/js/edit.js', { jwt: token() })));
  assert.deepEqual(rs.map((r) => r.status), Array(8).fill(200));
  assert.equal(calls.length, 1);
});

test('a certs fetch that throws, fails, sends junk or hangs gives 403, never 500', async () => {
  const broken = {
    throws: async () => { throw new Error('offline'); }, 'answers 500': async () => new Response('down', { status: 500 }),
    'not JSON': async () => new Response('<html>'), 'keys not a list': async () => new Response('{"keys":"x"}'), 'no keys': async () => new Response('{}'),
    'returns nothing': async () => undefined,
  };
  for (const [what, f] of Object.entries(broken)) {
    fresh();
    hooks.fetch = f;
    forbidden(await ask('/edit/', { jwt: token() }), what);
  }
  fresh();
  hooks.fetch = () => new Promise(() => {}); // never answers
  const t = Date.now();
  forbidden(await ask('/edit/', { jwt: token() }), 'hangs');
  assert.ok(Date.now() - t < 6000, `a hung fetch held the request ${Date.now() - t} ms`);
  // keys already held are kept when a later refetch fails (an hour on, Cloudflare down)
  fresh();
  const cfg = { team: TEAM, aud: AUD }, t0 = Date.now(), long = token({ claims: { exp: secs() + 7200 } });
  assert.equal(await verifyAccess(long, { ...cfg, fetchImpl: certs }, t0), true);
  let tries = 0;
  assert.equal(await verifyAccess(long, { ...cfg, fetchImpl: async () => { tries++; throw new Error('offline'); } }, t0 + 3601e3), true);
  assert.equal(tries, 1, 'the hour-old keys were refetched (and the fetch failed)');
  hooks.fetch = certs;
});

test('a refused request touches no rate limit or lockout: the right password works right after a flood', async () => {
  fresh();
  for (let i = 0; i < 60; i++) forbidden(await signIn(i % 2 ? undefined : 'junk', 'wrong password!!'), `flood ${i}`);
  const r = await signIn(token());
  assert.equal(r.status, 200, 'not locked, not rate limited');
});

test('neither the token nor its email claim reaches the log', async () => {
  fresh();
  const lines = [], keep = { log: console.log, warn: console.warn, error: console.error };
  for (const k of Object.keys(keep)) console[k] = (...a) => lines.push(a.join(' '));
  const jwt = token(), bad = token({ key: other });
  try {
    await ask('/edit/', { jwt });
    await ask('/edit/', { jwt: bad });
    await signIn(jwt, 'wrong password!!');
    await signIn(jwt);
  } finally { Object.assign(console, keep); }
  assert.ok(lines.some((l) => l.includes('editor signed in: gabe')), 'the sign-in is still logged');
  for (const l of lines) for (const secret of [EMAIL, jwt, bad, jwt.split('.')[2]]) assert.ok(!l.includes(secret), l);
});

test('ADMIN_HOST unset: Access guards every /edit/* request and nothing else', async () => {
  fresh();
  const s = await boot({ ADMIN_HOST: undefined });
  s.hooks.fetch = certs;
  const port = await listen(s.server);
  try {
    const at = (path, o = {}) => ask(path, { host: 'glucak.com', ...o }, port);
    assert.equal((await at('/')).status, 200);
    assert.equal((await at('/js/edit.js')).status, 200);
    for (const path of ['/edit/', '/edit', '/edit/api/shows', '/%65dit/', '/x/..%2Fedit/', '/edit::$INDEX_ALLOCATION/']) forbidden(await at(path), path);
    forbidden(await signIn(undefined, undefined, 'glucak.com', port), 'sign-in');
    assert.equal((await at('/edit/', { jwt: token() })).status, 200);
    assert.equal((await at('/edit/api/shows', { jwt: token() })).status, 401);
    assert.equal((await signIn(token(), undefined, 'glucak.com', port)).status, 200);
  } finally { await close(s.server); }
});

test('a half-set or malformed ACCESS_* keeps the edit screen off (503, one log line), even with a valid token', async () => {
  const cases = [
    [{ ACCESS_AUD: undefined }, 'set both ACCESS_TEAM and ACCESS_AUD, or neither'], [{ ACCESS_TEAM: undefined }, 'set both ACCESS_TEAM and ACCESS_AUD, or neither'],
    [{ ACCESS_TEAM: 'gl.team' }], [{ ACCESS_TEAM: ISS }], [{ ACCESS_TEAM: '-glteam' }],
    [{ ACCESS_AUD: 'abc' }], [{ ACCESS_AUD: `${AUD}0` }], [{ ACCESS_AUD: 'g'.repeat(64) }],
  ];
  for (const [i, [vars, why = 'ACCESS_TEAM must be the team name only (myteam for myteam.cloudflareaccess.com) and ACCESS_AUD the 64-character AUD tag']] of cases.entries()) {
    fresh();
    const s = await boot(vars), what = JSON.stringify(vars);
    s.hooks.fetch = certs;
    assert.deepEqual(s.lines.filter((l) => l.startsWith('Edit screen off')), [`Edit screen off: ${why}.`], what);
    const port = await listen(s.server);
    try {
      for (const path of ['/edit/', '/edit/api/shows']) assert.equal((await ask(path, { jwt: token() }, port)).status, 503, `${what} ${path}`);
      assert.equal((await signIn(token(), undefined, ADMIN, port)).status, 503, `${what} sign-in`);
      assert.equal((await ask('/edit/', { host: 'glucak.com' }, port)).status, 404, `${what}: still hidden on the public host`);
    } finally { await close(s.server); }
  }
  const s = await boot({ ADMIN_HOST: undefined, ACCESS_AUD: undefined }); // no admin host either: off on every host
  const port0 = await listen(s.server);
  try { for (const host of [ADMIN, 'glucak.com']) assert.equal((await ask('/edit/', { host }, port0)).status, 503, host); } finally { await close(s.server); }
});

test('production warnings: an admin host without Access, Access without TRUST_PROXY', async () => {
  const NO_ACCESS = 'WARNING: ADMIN_HOST is set without ACCESS_TEAM and ACCESS_AUD', NO_PROXY = 'WARNING: ACCESS_TEAM/ACCESS_AUD are set but TRUST_PROXY is not 1';
  const warned = (lines, start) => lines.some((l) => l.startsWith(start));
  let { lines } = await boot({ NODE_ENV: 'production', ACCESS_TEAM: undefined, ACCESS_AUD: undefined, TRUST_PROXY: '1' });
  assert.ok(warned(lines, NO_ACCESS) && !warned(lines, NO_PROXY));
  ({ lines } = await boot({ NODE_ENV: 'production' }));
  assert.ok(warned(lines, NO_PROXY) && !warned(lines, NO_ACCESS));
  ({ lines } = await boot({ NODE_ENV: 'production', TRUST_PROXY: '1' }));
  assert.ok(!warned(lines, NO_PROXY) && !warned(lines, NO_ACCESS));
  ({ lines } = await boot({}));
  assert.ok(!warned(lines, NO_PROXY) && !warned(lines, NO_ACCESS), 'no warnings off production');
});
