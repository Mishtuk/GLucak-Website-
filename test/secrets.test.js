// No secrets in tracked files (loop 5; key shapes after gitleaks' rules, our own regexes). Scans every file git tracks
// that is not binary (a NUL byte means binary, so .env.example, .cjs, .ts and .py are scanned too).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SHAPES = {
  'AWS key id': /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  'GitHub token': /\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{60,}\b/,
  'Anthropic / OpenAI key': /\bsk-(?:ant-)?[A-Za-z0-9_-]{32,}\b/,
  'Slack token': /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/,
  'Stripe live key': /\b[rs]k_live_[A-Za-z0-9]{20,}\b/,
  'Google API key': /\bAIza[0-9A-Za-z_-]{35}\b/,
  'private key block': /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
  'scrypt editor hash': /\b[a-z0-9_-]{1,32}:(?:s2\.)?[0-9a-f]{32}\.[0-9a-f]{128}\b/, // EDITOR_USERS belongs in the host's env, never the repo
  'Kit API key': /KIT_API_KEY\s*[=:]\s*['"]?[A-Za-z0-9_-]{16,}/,
  'session secret': /SESSION_SECRET\s*[=:]\s*['"]?\S{32,}/,
  'Render deploy hook': /api\.render\.com\/deploy\/srv-[a-z0-9]+\?key=/,
};

/** The names of the shapes found in one file; a file over 2 MB or with a NUL byte is binary and skipped. */
function scan(path) {
  let buf; try { if (statSync(path).size > 2e6) return []; buf = readFileSync(path); } catch { return []; }
  if (buf.includes(0)) return [];
  const s = buf.toString('utf8');
  return Object.entries(SHAPES).filter(([, re]) => re.test(s)).map(([name]) => name);
}

test('no tracked file holds a secret-shaped string', () => {
  const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter((f) => f && f !== 'test/secrets.test.js');
  const hits = files.flatMap((f) => scan(f).map((name) => `${f}: ${name}`));
  assert.deepEqual(hits, []);
});

test('the shapes catch what they should', () => {
  assert.ok(SHAPES['GitHub token'].test(`ghp_${'a'.repeat(36)}`));
  assert.ok(SHAPES['AWS key id'].test('AKIAABCDEFGHIJKLMNOP'));
  assert.ok(SHAPES['scrypt editor hash'].test(`gabe:s2.${'a'.repeat(32)}.${'b'.repeat(128)}`));
  assert.ok(!SHAPES['GitHub token'].test('ghp_short'));
});

test('planted KIT_API_KEY, SESSION_SECRET and Render hook samples are found in a .env.example and a .cjs, binary files are skipped', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gl-secrets-')); // outside the repo, so the repo scan never sees the samples
  try {
    const kit = 'KIT_API_KEY=' + 'k'.repeat(24), sess = 'SESSION_SECRET=' + 's'.repeat(40), hook = 'https://api.render.com/deploy/srv-abc123?key=' + 'x'.repeat(10);
    writeFileSync(join(dir, '.env.example'), `${kit}\n${sess}\n`);
    writeFileSync(join(dir, 'deploy.cjs'), `module.exports = '${hook}';\n`);
    writeFileSync(join(dir, 'blob.bin'), Buffer.concat([Buffer.from([0]), Buffer.from(kit)]));
    writeFileSync(join(dir, 'clean.md'), 'Set KIT_API_KEY in the host environment.\n');
    assert.deepEqual(scan(join(dir, '.env.example')), ['Kit API key', 'session secret']);
    assert.deepEqual(scan(join(dir, 'deploy.cjs')), ['Render deploy hook']);
    assert.deepEqual(scan(join(dir, 'blob.bin')), []);
    assert.deepEqual(scan(join(dir, 'clean.md')), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
