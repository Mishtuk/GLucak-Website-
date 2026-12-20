// Security round 2026-11-29: the sign-up body stops at its cap (413 / cut / 408 when it stalls), rate limits key an IPv6
// client on its /64 (IPv4-mapped counts as IPv4), and tools/preview.mjs keeps GITHUB_TOKEN away from the build and the server.
// Round R1 (X3, X5): the limiter stops recording past its limit, and a Kit failure leaves one log line with the status only.
// The `<script>` / `' OR 1=1 --` inert check for this form lives in test/signup-http.test.js (not repeated here).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'gl-sh-'));
mkdirSync(join(dir, 'dist'));
writeFileSync(join(dir, 'dist/index.html'), '<!doctype html><title>t</title><main>home</main>');
writeFileSync(join(dir, 'shows.json'), '[]');
Object.assign(process.env, { DIST_DIR: join(dir, 'dist'), SHOWS_FILE: join(dir, 'shows.json'), RELEASES_FILE: join(dir, 'none.json'), DATA_DIR: join(dir, 'data'), BODY_IDLE_MS: '300' });
delete process.env.KIT_API_KEY; delete process.env.KIT_FORM_ID; // never reach the real Kit API from a test
const { server, clientIp, ipKey } = await import('../server.js');
const { _resetLimits, _hitCount, limited, signup } = await import('../src/lib/signup.js');
let port;
before(() => new Promise((r) => server.listen(0, '127.0.0.1', () => { port = server.address().port; r(); })));
after(() => server.close());

const post = (body, ip) => fetch(`http://127.0.0.1:${port}/api/signup`, { method: 'POST', body,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(ip ? { 'X-Forwarded-For': ip } : {}) } });

/** Raw HTTP: send `head` + `body`, then wait for the server to answer and close. Resolves with what came back. */
const raw = (head, body) => new Promise((resolve, reject) => {
  const s = connect(port, '127.0.0.1');
  let got = '';
  const t = setTimeout(() => { s.destroy(); reject(new Error('the server neither answered nor closed in 5 s')); }, 5000);
  s.on('data', (d) => { got += d; });
  s.on('error', () => {}); // a reset counts as closed
  s.on('close', () => { clearTimeout(t); resolve(got); });
  s.write(head + body);
});

test('a sign-up body over 2 KB answers 413', async () => {
  const r = await post(JSON.stringify({ email: 'a@b.co', pad: 'x'.repeat(3000) }), '10.9.0.1');
  assert.equal(r.status, 413);
  assert.deepEqual(await r.json(), { ok: false });
});

test('a huge sign-up body is cut, not read to the end', async () => {
  const size = 4 * 1024 * 1024;
  const head = `POST /api/signup HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nAccept: application/json\r\nContent-Length: ${size}\r\n\r\n`;
  const got = await raw(head, 'x'.repeat(2 * 1024 * 1024)); // half of it, then the socket stays open: only a cut (past 2 KB + 1 MB) ends this
  assert.ok(got === '' || got.startsWith('HTTP/1.1 413'), `got: ${got.slice(0, 40)}`);
});

test('a sign-up body that stalls answers 408 and the connection closes', async () => {
  const head = 'POST /api/signup HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nAccept: application/json\r\nContent-Length: 100\r\n\r\n';
  const t0 = Date.now();
  const got = await raw(head, '{"email":'); // 9 of 100 bytes, then silence
  assert.match(got, /^HTTP\/1\.1 408/);
  assert.match(got, /connection: close/i);
  assert.ok(Date.now() - t0 < 4000);
});

test('ipKey: IPv4 as is, IPv4-mapped as IPv4, IPv6 as its /64 (with :: compression)', () => {
  assert.equal(ipKey('1.2.3.4'), '1.2.3.4');
  assert.equal(ipKey('::ffff:1.2.3.4'), '1.2.3.4');
  assert.equal(ipKey('::FFFF:10.0.0.9'), '10.0.0.9');
  assert.equal(ipKey('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(ipKey('2001:db8:0:0:ffff:1:2:3'), '2001:db8:0:0::/64');
  assert.equal(ipKey('2001:0DB8:0000:0000:1::'), '2001:db8:0:0::/64');
  assert.equal(ipKey('2001:db8:aa:bb:1:2:3:4'), '2001:db8:aa:bb::/64');
  assert.notEqual(ipKey('2001:db8:aa:bb::1'), ipKey('2001:db8:aa:bc::1'));
  assert.equal(ipKey('::1'), '0:0:0:0::/64');
  assert.equal(ipKey('fe80::1%eth0'), 'fe80:0:0:0::/64');
  assert.equal(ipKey('64:ff9b::1.2.3.4'), '64:ff9b:0:0::/64');
  assert.equal(ipKey('not an ip'), 'not an ip'); // unchanged, so it can never merge with a real address
  assert.equal(ipKey(undefined), undefined);
});

test('clientIp returns the normalised key (X-Forwarded-For and the socket)', () => {
  const req = (xff, remoteAddress = '10.0.0.9') => ({ headers: { 'x-forwarded-for': xff }, socket: { remoteAddress } });
  assert.equal(clientIp(req(undefined, '::ffff:10.0.0.9')), '10.0.0.9');
  assert.equal(clientIp(req(undefined, '2001:db8::5')), '2001:db8:0:0::/64');
  process.env.TRUST_PROXY = '1';
  try {
    assert.equal(clientIp(req('6.6.6.6, 1.2.3.4:5678')), '1.2.3.4');
    assert.equal(clientIp(req('[2001:db8:1:2::9]:443')), '2001:db8:1:2::/64');
    assert.equal(clientIp(req('::ffff:7.7.7.7')), '7.7.7.7');
  } finally { delete process.env.TRUST_PROXY; }
});

test('sign-up limit: one /64 shares a bucket, another /64 does not, IPv4 is still per address', async () => {
  _resetLimits();
  process.env.TRUST_PROXY = '1';
  try {
    for (let i = 1; i <= 5; i++) assert.equal((await post('{}', `2001:db8:1:2::${i}`)).status, 400, `try ${i}`); // no email: 400, but it counts
    assert.equal((await post('{}', '2001:db8:1:2:ffff:ffff:ffff:ffff')).status, 429, 'same /64, new address: still limited');
    assert.equal((await post('{}', '2001:db8:1:3::1')).status, 400, 'next /64: its own bucket');
    for (let i = 1; i <= 5; i++) assert.equal((await post('{}', '10.8.0.1')).status, 400);
    assert.equal((await post('{}', '::ffff:10.8.0.1')).status, 429, 'IPv4-mapped is the same client as plain IPv4');
    assert.equal((await post('{}', '10.8.0.2')).status, 400, 'IPv4 neighbours are not merged');
  } finally { delete process.env.TRUST_PROXY; _resetLimits(); }
});

test('preview.mjs: GITHUB_TOKEN is taken out of the environment before any child runs, and only git gets it', () => {
  const src = readFileSync(new URL('../tools/preview.mjs', import.meta.url), 'utf8');
  const del = src.indexOf('delete process.env.GITHUB_TOKEN');
  assert.ok(del > 0, 'the token is deleted from process.env');
  assert.equal(src.match(/process\.env\.GITHUB_TOKEN/g).length, 2, 'read once, deleted once, never read again');
  assert.ok(del < src.indexOf("sh('npm run build')") && del < src.indexOf("spawn(process.execPath"), 'deleted before the build and the server');
  assert.ok(!/x-access-token:'\s*\+|@github\.com/.test(src), 'never in the clone / push URL');
  assert.ok(!/console\.\w+\([^)]*TOKEN/.test(src), 'never logged');
  for (const line of src.split('\n').filter((l) => /\bgit (clone|ls-remote)|push -q/.test(l))) assert.match(line, /gitEnv/, `git with the token env: ${line.trim()}`);
});

test('1000 sign-up checks from one IP keep at most 6 entries, and the limit still lifts when the window ends', () => {
  _resetLimits();
  const t = 1e9;
  for (let i = 0; i < 1000; i++) assert.equal(limited('7.7.7.7', t + i), i >= 5);
  assert.ok(_hitCount('7.7.7.7') <= 6);
  assert.equal(limited('7.7.7.7', t + 10 * 60 * 1000 + 5), false); // 10 minutes later the first tries have aged out
  _resetLimits();
});

test('a Kit 401 logs one line with the status, never the email or the key, and the fan still gets 503', async () => {
  _resetLimits();
  const lines = [];
  const orig = console.error;
  console.error = (...a) => lines.push(a.join(' '));
  try {
    const key = 'kit-secret-key-1234567890', kitEnv = { KIT_API_KEY: key, KIT_FORM_ID: '311' };
    const r = await signup({ email: 'fan@example.com' }, { ip: '8.8.8.8', headers: {}, host: 'glucak.com', env: kitEnv, fetchImpl: async () => ({ ok: false, status: 401 }) });
    assert.deepEqual(r, { status: 503, body: { ok: false } });
    assert.equal(lines.length, 1);
    assert.match(lines[0], /Kit sign-up failed: 401/);
    assert.doesNotMatch(lines[0], /fan@example|kit-secret/);
    lines.length = 0;
    await signup({ email: 'fan@example.com' }, { ip: '8.8.8.9', headers: {}, host: 'glucak.com', env: kitEnv, fetchImpl: async () => { throw new Error(`boom fan@example.com ${key}`); } });
    assert.equal(lines.length, 1);
    assert.doesNotMatch(lines[0], /fan@example|kit-secret|boom/);
  } finally { console.error = orig; _resetLimits(); }
});
