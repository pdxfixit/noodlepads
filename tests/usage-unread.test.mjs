// A device where someone switched 📊 Share play data off never sends (Ben,
// 2026-12-31), even while its saved settings can't be read: another tab holds
// the database. What another tab last said (localStorage) was a yes here, so
// what happens may wait in memory, and goes nowhere. The real app on the stand-in page, with the database held back.

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { installPage } from './fake-dom.mjs';
import { fakeIndexedDB } from './fake-idb.mjs';
import { testManifest } from './test-board.mjs';
import { db } from '../web/store.js';
import { state } from '../web/state.js';
import { getSetting, setSetting, settingKnown } from '../web/settings.js';
import { usageKnown, usageOn } from '../web/usage.js';
import { appMeta } from '../web/device-meta.js';

let page;
let tel;
let release;
const stored = new Map([['switch:sharePlay', 'on']]);
before(async () => {
  console.error = () => {};
  const idb = fakeIndexedDB();
  globalThis.indexedDB = idb;
  await db.open();
  await db.put('settings', { key: 'sharePlay', value: false });
  db.handle = null;
  // From here the database opens only when the test lets it.
  const held = new Promise((resolve) => { release = resolve; });
  globalThis.indexedDB = {
    databases: idb.databases,
    open(...args) {
      const req = { result: null, error: null };
      held.then(() => {
        const real = idb.open(...args);
        for (const on of ['onupgradeneeded', 'onsuccess', 'onerror']) {
          real[on] = (e) => { req.result = real.result; req.error = real.error; req.transaction = real.transaction; req[on]?.(e); };
        }
      });
      return req;
    },
  };
  page = installPage({ manifest: testManifest() });
  globalThis.localStorage = {
    getItem: (k) => (stored.has(k) ? stored.get(k) : null),
    setItem: (k, v) => { stored.set(k, String(v)); },
    removeItem: (k) => { stored.delete(k); },
    get length() { return stored.size; },
    key: (i) => [...stored.keys()][i] ?? null,
  };
  await (await import('../web/app.js')).ready;
  await page.settle();
  tel = (await import('../web/telemetry.js')).currentTelemetry();
});

test('while the saved switch can\'t be read, events wait in memory and nothing can send', () => {
  assert.equal(getSetting('sharePlay'), false, 'reads as off');
  assert.equal(settingKnown('sharePlay'), false, 'which is not known to be this device\'s choice');
  assert.equal(usageKnown(), false);
  assert.ok(tel.waiting().some(([e]) => e === 'app.open'), 'kept for when it is read');
  assert.equal(tel.client(), null, 'no client, so nothing is sent');
  assert.ok(![...stored.keys()].some((k) => k.startsWith('events:')), 'nor kept in localStorage');
  assert.equal(appMeta('v', 400, true), null, 'cloud calls carry no X-Noodle-Shared');
});

test('the database opens and the switch was off: what waited is dropped, and it stays off', async () => {
  release();
  for (let i = 0; i < 50 && !usageKnown(); i++) await new Promise((r) => setTimeout(r, 10));
  await page.settle();
  assert.equal(usageKnown(), true);
  assert.equal(usageOn(), false);
  assert.deepEqual(tel.waiting(), []);
  assert.deepEqual(tel.queued(), []);
  assert.equal(tel.track('screen.view', {}), false);
  assert.equal(state.settings.get('sharePlay'), false);
});

test('switched on by hand, it tracks', async () => {
  await setSetting('sharePlay', true);
  assert.equal(tel.track('screen.view', {}), true);
  assert.deepEqual(tel.queued().map((r) => r.event), ['screen.view'], 'and nothing from before');
});
