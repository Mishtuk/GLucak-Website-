// Rule: a film request never leaves a file open or a socket idle forever (round R1, X1/X2). Aborted Range requests must give their
// file back, the film goes out as a stream, and a client that stops talking is dropped by server.timeout.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const dir = mkdtempSync(join(tmpdir(), 'gl-stream-'));
mkdirSync(join(dir, 'media/film'), { recursive: true });
const small = randomBytes(300_000);
writeFileSync(join(dir, 'media/film/small.mp4'), small);
writeFileSync(join(dir, 'media/film/big.mp4'), Buffer.alloc(48e6)); // too big for the socket buffers, so an abort lands mid-stream
Object.assign(process.env, { DIST_DIR: dir, DATA_DIR: join(dir, 'data'), SESSION_SECRET: 's'.repeat(48) });
const { server } = await import('../server.js');
let port;
before(() => new Promise((r) => server.listen(0, '127.0.0.1', () => { port = server.address().port; r(); })));
after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lowestFreeHandle = () => { const fd = openSync(join(dir, 'media/film/small.mp4'), 'r'); closeSync(fd); return fd; };
const openConnections = () => new Promise((r) => server.getConnections((_, n) => r(n)));

test('20 aborted Range requests leave no file handle open', async () => {
  await sleep(100);
  const before = lowestFreeHandle();
  await Promise.all(Array.from({ length: 20 }, () => new Promise((resolve) => {
    const s = connect(port, '127.0.0.1', () => s.write('GET /media/film/big.mp4 HTTP/1.1\r\nHost: localhost\r\nRange: bytes=0-\r\n\r\n'));
    s.once('data', () => { s.destroy(); resolve(); }); // the first chunk is in; the client walks away
  })));
  for (let i = 0; i < 50 && (await openConnections()) > 0; i++) await sleep(50);
  assert.equal(lowestFreeHandle(), before);
});

test('the film is streamed: whole file, one range, a suffix range, HEAD, and a range past the end', async () => {
  const get = (path, headers) => fetch(`http://127.0.0.1:${port}${path}`, { headers });
  const all = await get('/media/film/small.mp4');
  assert.equal(all.status, 200);
  assert.equal(all.headers.get('content-length'), String(small.length));
  assert.equal(all.headers.get('accept-ranges'), 'bytes');
  assert.equal(all.headers.get('content-type'), 'video/mp4');
  assert.ok(all.headers.get('content-security-policy'));
  assert.ok(Buffer.from(await all.arrayBuffer()).equals(small));
  const part = await get('/media/film/small.mp4', { Range: 'bytes=10-19' });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 10-19/${small.length}`);
  assert.ok(Buffer.from(await part.arrayBuffer()).equals(small.subarray(10, 20)));
  const tail = await get('/media/film/small.mp4', { Range: 'bytes=-5' });
  assert.ok(Buffer.from(await tail.arrayBuffer()).equals(small.subarray(-5)));
  const head = await fetch(`http://127.0.0.1:${port}/media/film/small.mp4`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-length'), String(small.length));
  assert.equal((await head.arrayBuffer()).byteLength, 0);
  assert.equal((await get('/media/film/small.mp4', { Range: `bytes=${small.length}-` })).status, 416);
});

test('no stream is piped bare: server.js uses pipeline, which closes the file on an abort', () => {
  assert.doesNotMatch(readFileSync(new URL('../server.js', import.meta.url), 'utf8'), /\.pipe\(/);
});

test('server.timeout is set, drops an idle socket, and leaves a slow but active one alone', async () => {
  assert.equal(server.timeout, 120000); // an idle timer like requestTimeout: it resets on every byte, so it also covers the upload and edit sockets
  const was = server.timeout;
  server.timeout = 300; // the real value is two minutes; a lower one proves the same thing without the wait
  try {
    const idle = await new Promise((resolve) => {
      const s = connect(port, '127.0.0.1', () => s.write('GET / HTTP/1.1\r\nHost: localhost\r\n')); // headers never finish, then silence
      const t0 = Date.now();
      s.on('close', () => resolve(Date.now() - t0));
      setTimeout(() => { s.destroy(); resolve(-1); }, 3000);
    });
    assert.ok(idle > 0 && idle < 2500, `the idle socket was dropped after ${idle} ms`);
    const body = '{"email":"x"}'; // one byte every 100 ms: 1.3 s in all, well past the 300 ms timer, but never idle for 300 ms
    const answer = await new Promise((resolve) => {
      let out = '';
      const s = connect(port, '127.0.0.1', async () => {
        s.write(`POST /api/signup HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nAccept: application/json\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n`);
        for (const c of body) { await sleep(100); s.write(c); }
      });
      s.on('data', (d) => { out += d; });
      s.on('close', () => resolve(out));
    });
    assert.match(answer, /^HTTP\/1\.1 400/); // an answer to the finished body ('x' is not an email), not a cut socket
  } finally { server.timeout = was; }
});
