// A data switch turned off in one open tab stops every other open tab (Ben,
// 2026-12-31: a switched-off device never sends). This process is one tab; the
// other is what it writes to the localStorage they share.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { state } from '../web/state.js';
import { getSetting, setSetting, onSetting, notifyAllSettings, followTabs } from '../web/settings.js';
import { setUsage, usageOn } from '../web/usage.js';
import { appMeta } from '../web/device-meta.js';

const stored = new Map();
let hear;
globalThis.localStorage = {
  getItem: (k) => stored.get(k) ?? null,
  setItem: (k, v) => { stored.set(k, String(v)); },
  removeItem: (k) => { stored.delete(k); },
};
followTabs({ addEventListener: (type, fn) => { assert.equal(type, 'storage'); hear = fn; } });
console.error = () => {};

beforeEach(() => {
  stored.clear();
  state.settings = new Map([['sharePlay', true], ['sendLogs', true]]);
  setUsage(true);
});

for (const key of ['sharePlay', 'sendLogs']) {
  test(`${key} off in another tab reads off here, even before this tab hears of it`, () => {
    assert.equal(getSetting(key), true);
    stored.set(`switch:${key}`, 'off');
    assert.equal(getSetting(key), false);
  });

  test(`${key} changed here is told to the other tabs`, async () => {
    await setSetting(key, false);
    assert.equal(stored.get(`switch:${key}`), 'off');
    await setSetting(key, true);
    assert.equal(stored.get(`switch:${key}`), 'on');
    assert.equal(getSetting(key), true);
  });

  test(`${key} changed in another tab reaches what listens here, both ways`, () => {
    const heard = [];
    const stop = onSetting(key, (v) => heard.push(v));
    for (const newValue of ['off', 'on']) {
      stored.set(`switch:${key}`, newValue);
      hear({ key: `switch:${key}`, newValue });
      assert.equal(state.settings.get(key), newValue === 'on');
    }
    hear({ key: null, newValue: null });          // storage cleared
    hear({ key: 'switch:other', newValue: 'on' });
    hear({ key: `switch:${key}`, newValue: 'maybe' });
    stop();
    assert.deepEqual(heard, [false, true]);
  });
}

test('usage off in another tab: nothing is counted and cloud calls carry no X-Noodle-Shared', () => {
  assert.ok(appMeta('v', 400, true));
  stored.set('switch:sharePlay', 'off');
  assert.equal(usageOn(), false);
  assert.equal(appMeta('v', 400, true), null);
});

test('on in another tab never turns on a tab whose own saved switch is off', () => {
  state.settings.set('sharePlay', false);
  setUsage(false);
  stored.set('switch:sharePlay', 'on');
  assert.equal(getSetting('sharePlay'), false);
  assert.equal(usageOn(), false);
});

test('a loaded backup\'s switches reach the other tabs', () => {
  state.settings.set('sharePlay', false);
  stored.set('switch:sendLogs', 'off');
  notifyAllSettings();
  assert.equal(stored.get('switch:sharePlay'), 'off');
  assert.equal(stored.get('switch:sendLogs'), 'on');
});

test('storage that refuses never breaks the switch in this tab', async () => {
  const real = globalThis.localStorage;
  globalThis.localStorage = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
  try {
    await setSetting('sharePlay', false);
    assert.equal(getSetting('sharePlay'), false);
  } finally { globalThis.localStorage = real; }
});

test('a tab still on the version before the question: its off is a no here, its on is never a yes', async () => {
  hear({ key: 'switch:sendUsage', newValue: 'off' });
  assert.equal(state.settings.get('sharePlay'), false);
  assert.equal(getSetting('sharePlay'), false);
  state.settings = new Map();
  stored.clear();
  hear({ key: 'switch:sendUsage', newValue: 'on' });
  assert.equal(state.settings.has('sharePlay'), false);
  assert.equal(getSetting('sharePlay'), false);
});
