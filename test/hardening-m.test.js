// Round M hardening: photo conversions run one at a time (a failure never jams the queue), and the DEV_EDITOR
// sign-in bypass stays off behind a proxy (TRUST_PROXY=1), where the loopback socket could be the proxy itself.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { toWebp } from '../src/lib/upload.js';

test('toWebp: a bad file in the queue does not block the next one, and parallel calls all settle', async () => {
  const { default: sharp } = await import('sharp');
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#05024c' } }).png().toBuffer();
  const r = await Promise.allSettled([toWebp(Buffer.from('not a photo')), toWebp(png), toWebp(png)]);
  assert.equal(r[0].status, 'rejected');
  assert.equal(r[0].reason.message, 'not_image');
  for (const x of r.slice(1)) { assert.equal(x.status, 'fulfilled'); assert.equal(x.value.toString('latin1', 8, 12), 'WEBP'); }
});

const dir = mkdtempSync(join(tmpdir(), 'gl-hard-'));
mkdirSync(join(dir, 'edit'));
writeFileSync(join(dir, 'edit/index.html'), '<!doctype html><title>Edit</title>');
writeFileSync(join(dir, 'shipped.json'), '[]');
Object.assign(process.env, { DIST_DIR: dir, DATA_DIR: join(dir, 'data'), SHOWS_FILE: join(dir, 'shipped.json'), SESSION_SECRET: 's'.repeat(48), DEV_EDITOR: '1' });
delete process.env.NODE_ENV;
const { server } = await import('../server.js');
let base;
before(() => new Promise((r) => server.listen(0, '127.0.0.1', () => { base = `http://localhost:${server.address().port}`; r(); })));
after(() => { server.close(); delete process.env.DEV_EDITOR; delete process.env.TRUST_PROXY; });

test('DEV_EDITOR: signed in on localhost, refused once TRUST_PROXY=1', async () => {
  assert.equal((await fetch(`${base}/edit/api/shows`)).status, 200, 'dev bypass works locally');
  process.env.TRUST_PROXY = '1';
  try { assert.equal((await fetch(`${base}/edit/api/shows`)).status, 401, 'behind a proxy the bypass is off'); }
  finally { delete process.env.TRUST_PROXY; }
});
