// Rule (round R7, P1): the Home film is never requested on Save-Data or a 2g/3g link, never under Motion off / reduced motion,
// and otherwise starts only after the page (and so the still hero) has loaded. Runs public/js/app.js against a stub page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { join } from 'node:path';

const src = readFileSync(join(import.meta.dirname, '..', 'public/js/app.js'), 'utf8');

// Returns the stub page after app.js ran: { plays, fire(load), settle() }.
function boot({ connection, motion = 'on', reduce = false, readyState = 'loading' }) {
  const loads = []; let plays = 0; const frames = [];
  const el = (extra = {}) => ({ addEventListener() {}, setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} }, dataset: {}, ...extra });
  const film = el({ paused: true, pause() {}, play() { plays++; return Promise.resolve(); }, closest: () => el() });
  const nodes = { '.hero-film video': film, '#motion': el() };
  const win = {
    document: { documentElement: { dataset: { motion } }, readyState, querySelector: (s) => nodes[s] ?? null, querySelectorAll: () => [] },
    matchMedia: () => ({ matches: reduce, addEventListener() {} }),
    navigator: { connection }, localStorage: { getItem: () => null, setItem() {} },
    addEventListener: (t, f) => { if (t === 'load') loads.push(f); },
    requestAnimationFrame: (f) => frames.push(f), IntersectionObserver: class { observe() {} }, ResizeObserver: class { observe() {} },
    location: { search: '' }, getComputedStyle: () => ({ getPropertyValue: () => '' }), innerWidth: 390, innerHeight: 844,
  };
  win.window = win;
  runInNewContext(src, win);
  return { plays: () => plays, async load() { win.document.readyState = 'complete'; loads.forEach((f) => f()); await null; await null; frames.splice(0).forEach((f) => f()); await null; } };
}

test('film: nothing plays before the page has loaded; after load it plays once', async () => {
  const p = boot({});
  assert.equal(p.plays(), 0);
  await p.load();
  assert.equal(p.plays(), 1);
});

test('film: an already loaded page (Motion switched on later) starts it without waiting', async () => {
  const p = boot({ readyState: 'complete' });
  await null; await null;
  assert.equal(p.plays(), 0, 'still waits one frame');
  await p.load();
  assert.equal(p.plays(), 1);
});

test('film: Save-Data and 2g/3g/slow-2g never play; 4g does', async () => {
  for (const [connection, n] of [[{ saveData: true, effectiveType: '4g' }, 0], [{ effectiveType: '2g' }, 0], [{ effectiveType: 'slow-2g' }, 0], [{ effectiveType: '3g' }, 0], [{ saveData: false, effectiveType: '4g' }, 1]]) {
    const p = boot({ connection }); await p.load();
    assert.equal(p.plays(), n, JSON.stringify(connection));
  }
});

test('film: Motion off and reduced motion never play (hard rule 1)', async () => {
  for (const o of [{ motion: 'off' }, { reduce: true }]) {
    const p = boot(o); await p.load();
    assert.equal(p.plays(), 0, JSON.stringify(o));
  }
});
