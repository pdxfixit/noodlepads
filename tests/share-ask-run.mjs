// One start of the real app for tests/share-ask.test.mjs, in a process of its
// own: `node share-ask-run.mjs '<setup JSON>'`. Prints `SAW {start, <step>: …}`,
// what the app showed, saved, kept and sent at the start and after each step.
// Setup: {settings, local, fresh, unreadable, steps}.

import { installPage } from './fake-dom.mjs';
import { fakeIndexedDB } from './fake-idb.mjs';
import { testManifest } from './test-board.mjs';
import { db } from '../web/store.js';

const setup = JSON.parse(process.argv[2]);
console.error = () => {};
const store = new Map(Object.entries(setup.local ?? {}));
const storage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
  get length() { return store.size; },
  key: (i) => [...store.keys()][i] ?? null,
};
const idb = fakeIndexedDB();
globalThis.indexedDB = idb;
if (!setup.fresh) {
  await db.open();
  for (const [key, value] of Object.entries(setup.settings ?? {})) await db.put('settings', { key, value });
  db.handle = null;
}
if (setup.unreadable) globalThis.indexedDB = { open() { throw new Error('refused'); } };

const page = installPage({ firstSteps: true, storage, ...(setup.fresh ? {} : { manifest: testManifest() }) });
globalThis.localStorage = storage;
globalThis.location.hostname = 'noodlepads.com';
globalThis.location.origin = 'https://noodlepads.com';
const sent = [];
const events = (body) => String(body).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const pageFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (opts?.method === 'POST' && String(url).startsWith('/api/')) {
    sent.push(/events/.test(url) ? { url, events: events(opts.body) } : { url, body: opts.body });
    return { ok: true, status: 204 };
  }
  return pageFetch(url, opts);
};
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { ...globalThis.navigator, sendBeacon: (url, body) => { sent.push({ url, events: events(body) }); return true; } } });
const heard = [];
const add = globalThis.addEventListener;
globalThis.addEventListener = (type, fn, ...rest) => { if (type === 'storage') heard.push(fn); else add?.call(globalThis, type, fn, ...rest); };

await (await import('../web/app.js')).ready;
await page.settle();
const settings = await import('../web/settings.js');
const { appMeta } = await import('../web/device-meta.js');
const { countPlay } = await import('../web/play-count.js');
const { logEvent } = await import('../web/log.js');
const { usageOn } = await import('../web/usage.js');
const { AFTER_DIALOG_MS } = await import('../web/share-ask.js');
const $ = page.$;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const tap = (id) => $(id).dispatch('click');
const digits = (n) => { for (const d of String(n)) $('#kids-sum-keys').querySelector(`[data-digit="${d}"]`).dispatch('click'); };
const sum = () => Number($('#kids-sum-a').textContent) + Number($('#kids-sum-b').textContent);
const load = async (list) => {
  const { cleanBackup } = await import('../web/backup.js');
  const { storeLoaded, whatIsHere } = await import('../web/backup-ui.js');
  const doc = { format: 'noodlepads', version: '1.2', people: [], clips: [], settings: list };
  await storeLoaded(cleanBackup(doc, () => null, whatIsHere()));
};
const otherTab = (yes) => {
  store.set('switch:sharePlay', yes ? 'on' : 'off');
  for (const fn of heard) fn({ key: 'switch:sharePlay', newValue: yes ? 'on' : 'off' });
};
let said = 0;
const STEPS = {
  // A pad played and something odd logged, marked by when.
  play: () => { countPlay('pads'); logEvent('error', { message: usageOn() ? 'after-yes' : 'before-yes', source: 'x.js', line: ++said }); },
  hide: () => {
    document.visibilityState = 'hidden';
    page.docEvent('visibilitychange');
  },
  closeWelcome: async () => { $('#welcome').close(); await wait(AFTER_DIALOG_MS + 50); },
  openSettings: () => tap('#settings-open'),
  yes: () => tap('#share-ask-yes'),
  no: () => tap('#share-ask-no'),
  dismiss: () => {
    $('#share-ask').dispatch('cancel');
  },
  closeSum: () => $('#kids-sum').close(),
  wrong: async () => { digits(sum() === 20 ? 21 : 20); await wait(450); },   // the head shake, then it closes
  right: () => digits(sum()),
  on: () => settings.setSetting('sharePlay', true),
  off: () => settings.setSetting('sharePlay', false),
  kids: () => settings.setSetting('level', 'kids'),
  backupOldOn: () => load([{ key: 'sendUsage', value: true }]),
  backupOldOff: () => load([{ key: 'sendUsage', value: false }]),
  backupYes: () => load([{ key: 'sharePlay', value: true }]),
  backupYesAfterNo: () => load([{ key: 'sendUsage', value: false }, { key: 'sharePlay', value: true }]),
  backupReports: () => load([{ key: 'sendLogs', value: true }]),
  backupReportsOff: () => load([{ key: 'sendLogs', value: false }]),
  otherTabNo: () => otherTab(false),
  otherTabYes: () => otherTab(true),
};

async function look() {
  const rows = setup.unreadable ? [] : await db.all('settings');
  return {
    at: Date.now(),
    welcome: $('#welcome').open === true,
    asking: $('#share-ask').open === true,
    sum: $('#kids-sum').open === true,
    answer: settings.shareAnswered() ? settings.getSetting('sharePlay') : null,
    on: usageOn(),
    header: appMeta('v', 400, true),
    saved: Object.fromEntries(rows.map((r) => [r.key, r.value])),
    kept: [...store].filter(([k]) => k.startsWith('events:')).map(([, v]) => v),
    older: store.get('switch:sendUsage') ?? null,
    opened: store.has('telemetry-opened'),
    player: store.get('telemetry-player') ?? null,
    device: store.get('log-device') ?? null,
    shown: $('#send-logs-code').hidden ? null : $('#send-logs-device').textContent,
    sent: sent.slice(),
  };
}
const saw = { start: await look() };
for (const step of setup.steps) {
  const from = Date.now();
  await STEPS[step.replace(/\d$/, '')]();   // play2: play, seen apart from the first
  await page.settle();
  saw[step] = { ...await look(), from };
  if (step === 'hide') document.visibilityState = 'visible';
}
console.log(`SAW ${JSON.stringify(saw)}`);
process.exit(0);
