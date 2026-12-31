// The version usage events carry on the live site: the release alone, as in
// every app that follows the shared standard. The rest of the app keeps the
// deploy's whole label. (A dev copy: tests/telemetry-app.test.mjs.)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installPage } from './fake-dom.mjs';
import { fakeIndexedDB } from './fake-idb.mjs';
import { testManifest } from './test-board.mjs';
import { state } from '../web/state.js';
import { db } from '../web/store.js';

test('usage events carry the release alone; the app keeps the whole label', async () => {
  globalThis.indexedDB = fakeIndexedDB();
  await db.open();
  await db.put('settings', { key: 'sharePlay', value: true });   // someone said yes on an earlier visit
  db.handle = null;
  const page = installPage({ manifest: testManifest() });
  const pageFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => (String(url) === 'version.json'
    ? new Response(JSON.stringify({ version: 'v1.0.277-b328291', commit: 'b328291', date: '2026-10-19 21:27 UTC' }))
    : pageFetch(url, init));
  await (await import('../web/app.js')).ready;
  await page.settle();
  const { currentTelemetry } = await import('../web/telemetry.js');
  const records = currentTelemetry().queued();
  assert.ok(records.length);
  assert.deepEqual([...new Set(records.map((r) => r.version))], ['1.0.277']);
  assert.equal(state.version, 'v1.0.277-b328291', 'the update check compares the label');
});
