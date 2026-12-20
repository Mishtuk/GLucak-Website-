// Editor sign-in: session cookie, password hashes, rate limit, lockout, Origin check.
import { randomBytes, scryptSync } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { _limitKeys, _resetLimits, allow, checkLogin, cookieHeader, hashPassword, locked, parseEditors, passwordProblem, readCookie, recordFailure, clearFailures,
  sameOrigin, signSession, verifyPassword, verifySession, COOKIE, LOCK, USER_LOCK } from '../src/lib/auth.js';

const SECRET = 'x'.repeat(40);
const NOW = Date.parse('2026-11-05T15:00:00Z');
const GABE = hashPassword('a long test password');
const USERS = new Map([['gabe', GABE], ['alex', hashPassword('another long password')]]);

test('session cookie: valid, expired, wrong secret, tampered, removed editor, new password', () => {
  const v = signSession('gabe', NOW + 7 * 864e5, SECRET, GABE);
  assert.equal(verifySession(v, SECRET, USERS, NOW), 'gabe');
  assert.equal(verifySession(v, SECRET, USERS, NOW + 8 * 864e5), null, 'expired');
  assert.equal(verifySession(v, 'y'.repeat(40), USERS, NOW), null, 'other secret');
  assert.equal(verifySession(v, null, USERS, NOW), null, 'no secret');
  const [data, sig] = v.split('.');
  const ver = Buffer.from(data, 'base64url').toString().split('.').pop();
  const forge = (s) => `${Buffer.from(s).toString('base64url')}.${sig}`;
  assert.equal(verifySession(forge(`gabe.${NOW + 365 * 864e5}.${ver}`), SECRET, USERS, NOW), null, 'cannot extend expiry');
  assert.equal(verifySession(forge(`alex.${NOW + 864e5}.${ver}`), SECRET, USERS, NOW), null, 'cannot swap the name');
  assert.equal(verifySession(v, SECRET, new Map([['alex', USERS.get('alex')]]), NOW), null, 'removed from EDITOR_USERS');
  assert.equal(verifySession(v, SECRET, new Map([['gabe', hashPassword('a brand new password')]]), NOW), null, 'new password ends old sessions');
  for (const junk of [undefined, '', 'abc', 'a.b.c', '.', `${v}x`, `${data}.`]) assert.equal(verifySession(junk, SECRET, USERS, NOW), null, String(junk));
});

test('cookie header: HttpOnly, SameSite=Strict, Path=/edit, Secure on https', () => {
  assert.match(cookieHeader('abc.def', { secure: true }), /^gl_edit=abc\.def; Path=\/edit; HttpOnly; SameSite=Strict; Max-Age=604800; Secure$/);
  assert.doesNotMatch(cookieHeader('x', { secure: false }), /Secure/);
  assert.match(cookieHeader('', { secure: true, maxAge: 0 }), /Max-Age=0/);
  assert.equal(readCookie(`a=1; ${COOKIE}=abc.def; b=2`), 'abc.def');
  assert.equal(readCookie('a=1'), null);
  assert.equal(readCookie(undefined), null);
});

test('passwords: scrypt (async), salted, wrong password and unknown name fail', async () => {
  const a = hashPassword('correct horse battery'), b = hashPassword('correct horse battery');
  assert.notEqual(a, b, 'same password, different salt');
  assert.match(a, /^s2\.[0-9a-f]{32}\.[0-9a-f]{128}$/);
  assert.ok(verifyPassword('x', a) instanceof Promise, 'never blocks the event loop');
  assert.ok(await verifyPassword('correct horse battery', a));
  assert.ok(!(await verifyPassword('correct horse batterY', a)));
  assert.ok(!(await verifyPassword('x', 'garbage')));
  assert.equal(await checkLogin(USERS, ' Gabe ', 'a long test password'), 'gabe', 'name is trimmed and not case-sensitive');
  assert.equal(await checkLogin(USERS, 'gabe', 'wrong password'), null);
  assert.equal(await checkLogin(USERS, 'nobody', 'a long test password'), null);
  assert.equal(await checkLogin(USERS, 'gabe', undefined), null);
  assert.ok(passwordProblem('short') && !passwordProblem('twelve chars'));
});

test('EDITOR_USERS parsing skips bad entries', () => {
  const warned = [];
  const m = parseEditors(`gabe:${GABE}, Alex:${GABE} ,bad,:${GABE},eve:nothash,<script>:${GABE}`, (w) => warned.push(w));
  assert.deepEqual([...m.keys()], ['gabe', 'alex']);
  assert.equal(warned.length, 4);
  assert.ok(!warned.join().includes(GABE), 'hashes never logged');
  assert.equal(parseEditors(undefined).size, 0);
});

test('rate limit: max tries per window', () => {
  const key = `ip:test-${Math.random()}`;
  for (let i = 0; i < 10; i++) assert.ok(allow(key, 10, 15 * 60e3, NOW + i));
  assert.ok(!allow(key, 10, 15 * 60e3, NOW + 20), 'eleventh try refused');
  assert.ok(allow(key, 10, 15 * 60e3, NOW + 15 * 60e3 + 20), 'works again after 15 minutes');
});

test('lockout: 5 failures lock a name for 15 minutes', () => {
  const key = `user:test-${Math.random()}`;
  for (let i = 0; i < LOCK.max - 1; i++) recordFailure(key, NOW + i);
  assert.ok(!locked(key, NOW + 10));
  recordFailure(key, NOW + 20);
  assert.ok(locked(key, NOW + 21));
  assert.ok(!locked(key, NOW + 21 + LOCK.ms), 'unlocked after 15 minutes');
  clearFailures(key);
});

test('lockout on the name alone is looser: 50 failures in an hour', () => {
  const key = `user:test-${Math.random()}`;
  for (let i = 0; i < USER_LOCK.max - 1; i++) recordFailure(key, NOW + i, USER_LOCK);
  assert.ok(!locked(key, NOW + 100), '49 failures: still open');
  recordFailure(key, NOW + 100, USER_LOCK);
  assert.ok(locked(key, NOW + 101));
  assert.ok(locked(key, NOW + 101 + LOCK.ms), 'still locked after 15 minutes');
  assert.ok(!locked(key, NOW + 101 + USER_LOCK.ms), 'unlocked after an hour');
});

test('same-origin: Origin must be present and match the host', () => {
  assert.ok(sameOrigin({ origin: 'https://glucak.com', host: 'glucak.com' }));
  assert.ok(sameOrigin({ origin: 'http://localhost:8080', host: 'localhost:8080' }));
  assert.ok(!sameOrigin({ origin: 'https://evil.example', host: 'glucak.com' }));
  assert.ok(!sameOrigin({ origin: 'https://glucak.com.evil.example', host: 'glucak.com' }));
  assert.ok(!sameOrigin({ origin: 'null', host: 'glucak.com' }));
  assert.ok(!sameOrigin({ host: 'glucak.com' }), 'missing Origin is refused');
});

test('old two-part hashes still verify; new s2 hashes verify; wrong and malformed fail', async () => {
  const salt = randomBytes(16);
  const old = `${salt.toString('hex')}.${scryptSync('old password here', salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex')}`;
  const fresh = hashPassword('new password here');
  assert.ok(fresh.startsWith('s2.'));
  assert.ok(await verifyPassword('old password here', old));
  assert.ok(await verifyPassword('new password here', fresh));
  assert.ok(!(await verifyPassword('wrong password!!', old)));
  assert.ok(!(await verifyPassword('wrong password!!', fresh)));
  assert.ok(!(await verifyPassword('old password here', fresh)), 'params are not interchangeable');
  for (const bad of [undefined, '', 'garbage', 's2.abc.def', `s3.${fresh.slice(3)}`, `${fresh}.x`, fresh.toUpperCase()]) assert.equal(await verifyPassword('x', bad), false, String(bad));
  const m = parseEditors(`a:${old},b:${fresh}`, () => {});
  assert.deepEqual([...m.keys()], ['a', 'b']);
  const v = signSession('b', Date.now() + 864e5, SECRET, fresh);
  assert.equal(verifySession(v, SECRET, m), 'b', 'sessions work on s2 hashes');
  assert.equal(await checkLogin(m, 'a', 'old password here'), 'a');
});

test('sweep: a login:all call (60 s) keeps live 15-minute and 24-hour buckets and drops stale keys (each key by its own window)', () => {
  _resetLimits();
  for (let i = 0; i < 5001; i++) allow(`stale:${i}`, 1, 60e3, NOW);
  for (let i = 0; i < 10; i++) allow('ip:1.2.3.4', 10, 15 * 60e3, NOW + 1000);
  for (let i = 0; i < 100; i++) allow('upload-day:gabe', 100, 864e5, NOW + 1000);
  const later = NOW + 5 * 60e3; // stale keys are over a minute old; the ip bucket is 5 minutes into 15, the day bucket 5 minutes into 24 hours
  assert.ok(allow('login:all', 30, 60e3, later)); // size is over 5000, so this sweeps
  assert.equal(_limitKeys(), 3, 'only the two live buckets and login:all are left');
  assert.ok(!allow('ip:1.2.3.4', 10, 15 * 60e3, later), 'the live 15-minute bucket still refuses');
  assert.ok(!allow('upload-day:gabe', 100, 864e5, later), 'the live day bucket still refuses');
  _resetLimits();
});

test('sweep runs at most once a minute, so a flood of fresh keys cannot make every allowed call walk the whole map', () => {
  _resetLimits();
  for (let i = 0; i < 5001; i++) allow(`a:${i}`, 1, 1000, NOW); // the 5001st call sweeps (nothing stale yet)
  allow('x', 9, 1000, NOW + 30e3); // 30 s later every a: key is stale, but the last sweep was under a minute ago
  assert.ok(_limitKeys() > 5000, 'no second sweep inside the minute');
  allow('x', 9, 1000, NOW + 61e3);
  assert.equal(_limitKeys(), 1, 'after a minute the stale keys go');
});
