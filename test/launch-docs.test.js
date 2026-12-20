// Launch docs rule: a launch builds from the lockfile, so the docs must say `npm ci`, never `npm install`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const f of ['runbook.md', 'checklist.md']) {
  test(`docs/launch/${f} never says npm install`, () => {
    const text = readFileSync(new URL(`../docs/launch/${f}`, import.meta.url), 'utf8');
    assert.ok(!text.includes('npm install'));
  });
}
