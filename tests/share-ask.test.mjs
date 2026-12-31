// 📊 "Grown-ups: share play data?" (web/share-ask.js): off until yes. The real
// app on the stand-in page, started once per case in a process of its own
// (tests/share-ask-run.mjs), since a page load can't be repeated in one.
// The look and the focus need a browser: `just look share-ask share-ask-sum`.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';

const RUN = fileURLToPath(new URL('./share-ask-run.mjs', import.meta.url));
// Starts the app with these saved settings, takes the steps, and returns what
// it saw after the start and after each.
async function run(setup) {
  const { stdout } = await promisify(execFile)(process.execPath, [RUN, JSON.stringify(setup)], { timeout: 60000 });
  return JSON.parse(stdout.split('\n').find((l) => l.startsWith('SAW ')).slice(4));
}
const cases = [];
const it = (name, setup, check) => cases.push([name, async () => check(await run(setup))]);

const QUIET = { sent: [], kept: [], player: null, device: null, header: null };
const quiet = (saw, why) => assert.deepEqual({ sent: saw.sent, kept: saw.kept, player: saw.player, device: saw.device, header: saw.header }, QUIET, why);

test('the question\'s words, exactly', () => {
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const box = html.slice(html.indexOf('<dialog id="share-ask"'), html.indexOf('</dialog>', html.indexOf('<dialog id="share-ask"')));
  assert.match(box, />Grown-ups: share play data\?<\/h2>/);
  assert.ok(box.includes('>Send us how the app is used and what goes wrong, so we can make it better. It carries a random code, never a name. You can change this in Settings any time.</p>'));
  const buttons = [...box.matchAll(/<button type="button" class="(\w+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(buttons, [['secondary', 'No thanks'], ['secondary', 'Yes, share']], 'alike, neither preselected');
  assert.match(box, /href="https:\/\/privacy\.pdxfixit\.com\/noodlepads\/"[^>]*>Privacy policy</);
});

it('a new device: the welcome first, then the question; before a yes nothing is recorded, sent or given a code', {
  fresh: true, steps: ['play', 'hide', 'closeWelcome', 'play', 'hide', 'openSettings'],
}, ({ start, play, closeWelcome, hide, openSettings }) => {
  assert.deepEqual([start.welcome, start.asking], [true, false], 'not on top of the welcome');
  assert.equal(closeWelcome.asking, true);
  for (const saw of [start, play, closeWelcome, hide, openSettings]) quiet(saw);
  assert.equal(hide.answer, null, 'closed before an answer: asked at the next opening');
});

it('yes takes the sum: wrong or closed leaves it off, right turns it on, and nothing from before goes', {
  steps: ['play', 'yes', 'closeSum', 'yes', 'wrong', 'yes', 'right', 'play', 'hide'],
}, ({ start, yes, closeSum, wrong, right, hide }) => {
  assert.equal(start.asking, true);
  assert.deepEqual([yes.sum, yes.answer], [true, null]);
  assert.deepEqual([closeSum.asking, closeSum.answer], [true, null], 'back at the question');
  assert.deepEqual([wrong.asking, wrong.sum, wrong.answer], [true, false, null], 'wrong decides nothing: back at the question');
  quiet(wrong);
  assert.deepEqual([right.asking, right.sum, right.answer, right.on], [false, false, true, true]);
  assert.equal(right.saved.sharePlay, true);
  assert.ok(right.header, 'profile counts too');
  assert.equal(right.opened, false, 'the visit with the yes records no app.open');
  const events = hide.sent.filter((s) => s.url.startsWith('/api/v2/events')).flatMap((s) => s.events);
  assert.ok(events.length > 0);
  assert.ok(events.every((e) => e.at >= right.from), 'every record is from after the yes');
  assert.ok(!events.some((e) => ['app.open', 'noodlepads.level', 'dialog.close'].includes(e.event)), 'nor what began before it');
  assert.deepEqual(events.find((e) => e.event === 'noodlepads.play')?.details, { pads: 1 }, 'the pad before the yes is not counted');
  const shown = events.find((e) => e.event === 'app.background').details.shown_ms;
  assert.ok(shown <= hide.at - right.from, `time shown counts from the yes (${shown})`);
  const report = hide.sent.find((s) => s.url === '/api/v2/log').body;
  assert.match(report, /after-yes/);
  assert.doesNotMatch(report, /before-yes/);
  assert.ok(hide.sent.every((s) => s.url.startsWith('/api/v2/')), 'only to the new addresses');
});

for (const [how, step] of [['No thanks', 'no'], ['Esc or a tap beside it', 'dismiss']]) {
  it(`${how}: off, no sum, saved, and never sent`, { steps: [step, 'play', 'hide'] }, (saw) => {
    assert.deepEqual([saw[step].asking, saw[step].sum, saw[step].answer, saw[step].saved.sharePlay], [false, false, false, false]);
    quiet(saw.hide);
  });
}
it('a saved no is not asked again', { settings: { sharePlay: false }, steps: ['play', 'hide'] }, ({ start, hide }) => {
  assert.equal(start.asking, false);
  quiet(hide);
});
it('a saved yes is not asked again, and sends from the start', { settings: { sharePlay: true }, local: { 'switch:sharePlay': 'on' }, steps: ['play', 'hide'] }, ({ start, hide }) => {
  assert.equal(start.asking, false);
  const open = hide.sent.flatMap((s) => s.events ?? []).find((e) => e.event === 'app.open');
  assert.equal(open.details.first_run, true, 'the first one recorded here');
});

const WAITING = { 'events:noodlepads:old': JSON.stringify({ t: 1, queue: ['{"event":"old"}'], batches: [{ id: 'b', body: '{"event":"old"}\n' }] }) };
for (const settings of [{}, { sendUsage: true }, { sendUsage: true, sendLogs: true }]) {
  it(`someone who already uses the app (${JSON.stringify(settings)}): stopped, what waited is deleted, asked once`, { settings, local: { ...WAITING, 'switch:sendUsage': 'on' }, steps: ['play', 'hide', 'yes', 'right', 'hide'] }, ({ start, right, hide }) => {
    assert.deepEqual([start.asking, start.on], [true, false], 'an old on is no yes');
    quiet(start, 'the old queue is gone');
    assert.equal(right.on, true);
    assert.doesNotMatch(JSON.stringify(hide.sent), /"old"/);
  });
}
it('someone who had switched it off: stays off, not asked, and saved as a no', { settings: { sendUsage: false }, local: WAITING, steps: ['play', 'hide'] }, ({ start, hide }) => {
  assert.deepEqual([start.asking, start.answer, start.saved.sharePlay], [false, false, false]);
  quiet(hide);
});
it('📮 switched off before stays off after a yes', { settings: { sendLogs: false }, steps: ['yes', 'right', 'play', 'hide'] }, ({ right, hide }) => {
  assert.equal(right.on, true);
  assert.ok(hide.sent.length && !hide.sent.some((s) => s.url.endsWith('/log')));
});

it('the saved answer can\'t be read: off for the run, and not asked', { settings: { sharePlay: true }, unreadable: true, steps: ['play', 'hide'] }, ({ start, hide }) => {
  assert.equal(start.asking, false);
  assert.deepEqual(hide.sent, []);
  assert.deepEqual(hide.kept, []);
});

it('an old backup\'s on is no yes: still asked', { steps: ['backupOldOn'] }, ({ backupOldOn: s }) => {
  assert.deepEqual([s.asking, s.answer, s.on], [true, null, false]);
});
it('an old backup\'s off is a no', { steps: ['backupOldOff'] }, ({ backupOldOff: s }) => {
  assert.deepEqual([s.asking, s.answer, s.on], [false, false, false]);
});
it('a yes in a new backup is no yes here: still asked', { steps: ['backupYes', 'backupYesAfterNo', 'hide'] }, ({ backupYes: s, backupYesAfterNo: t, hide }) => {
  assert.deepEqual([s.asking, s.answer, s.on], [true, null, false]);
  assert.deepEqual([t.asking, t.answer, t.on], [true, null, false], 'nor is the off from before that yes a no');
  quiet(hide);
});
for (const settings of [{ sharePlay: false }, { sendUsage: false }]) {
  it(`a backup's yes never turns on a device that said no (${JSON.stringify(settings)})`, { settings, steps: ['backupYes', 'hide'] }, ({ backupYes: s, hide }) => {
    assert.deepEqual([s.answer, s.on], [false, false]);
    quiet(hide);
  });
}

// A no whose save failed is only in localStorage: it holds, and is saved now.
for (const [what, settings, local, step] of [
  ['a no that did not save, then a backup\'s yes', {}, { 'switch:sharePlay': 'off' }, 'backupYes'],
  ['a no over a saved yes that did not save, then any backup', { sharePlay: true }, { 'switch:sharePlay': 'off' }, 'backupOldOn'],
  ['the older switch\'s off that did not save', { sendUsage: true }, { 'switch:sendUsage': 'off' }, 'backupYes'],
  ['a later off in a tab on the older version', { sharePlay: true, sendUsage: false }, { 'switch:sharePlay': 'on', 'switch:sendUsage': 'off' }, 'backupYes'],
]) {
  it(`${what}: still a no`, { settings, local, steps: [step, 'play', 'hide'] }, ({ start, [step]: s, hide }) => {
    assert.deepEqual([start.asking, start.answer, start.saved.sharePlay], [false, false, false]);
    assert.deepEqual([s.answer, s.on], [false, false]);
    quiet(hide);
  });
}
it('a no is also the older switch\'s off, for a tab on the older version; a yes never turns that on', { steps: ['no', 'on', 'hide'] }, ({ no, on, hide }) => {
  assert.deepEqual([no.saved.sendUsage, no.older], [false, 'off']);
  assert.deepEqual([on.on, on.saved.sharePlay, on.saved.sendUsage, on.older], [true, true, false, null]);
  assert.ok(hide.on);
});

const OLD_ID = '0b6f2c1e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
it('the codes from before anyone was asked: the usage one goes, so a yes starts a new one; the reports one stays', {
  settings: { sendUsage: true }, local: { 'telemetry-player': OLD_ID, 'log-device': 'K7Q4-M2XD' }, steps: ['yes', 'right', 'play', 'hide'],
}, ({ start, hide }) => {
  assert.equal(start.player, null);
  assert.match(hide.player, /^[0-9a-f-]{36}$/);
  assert.notEqual(hide.player, OLD_ID);
  assert.ok(hide.sent.flatMap((s) => s.events ?? []).every((e) => e.player === hide.player));
  assert.equal(hide.device, 'K7Q4-M2XD');
});
it('a yes in Settings while the saved answer can\'t be read starts a new usage code too', { unreadable: true, local: { 'telemetry-player': OLD_ID }, steps: ['on', 'play', 'hide'] }, ({ hide }) => {
  assert.ok(hide.player);
  assert.notEqual(hide.player, OLD_ID);
});
it('turning it off later keeps the usage code, at once and at the next start', { settings: { sharePlay: true }, local: { 'telemetry-player': OLD_ID }, steps: ['off', 'on', 'hide'] }, ({ off, hide }) => {
  assert.equal(off.player, OLD_ID);
  assert.equal(hide.player, OLD_ID);
});
it('a start with a saved no keeps it', { settings: { sharePlay: false }, local: { 'telemetry-player': OLD_ID }, steps: [] }, ({ start }) => {
  assert.equal(start.player, OLD_ID);
});

it("a backup's 📮 on never comes in, so a device sends only after a problem; its off does", { steps: ['backupReports', 'yes', 'right', 'hide', 'backupReportsOff'] }, ({ backupReports: on, hide, backupReportsOff: off }) => {
  assert.equal(on.saved.sendLogs, undefined);
  assert.equal(hide.sent.filter((s) => s.url.includes('/log')).length, 0, 'nobody here ticked 📮');
  assert.equal(off.saved.sendLogs, false);
});

it("a no still shows the reports code this device had, to ask about an earlier report", { local: { 'log-device': 'K7Q4-M2XD' }, steps: ['no', 'openSettings'] }, ({ openSettings: s }) => {
  assert.deepEqual([s.shown, s.device], ['K7Q4-M2XD', 'K7Q4-M2XD']);
});
it('a no on a device without one shows and makes none', { steps: ['no', 'openSettings'] }, ({ openSettings: s }) => {
  assert.deepEqual([s.shown, s.device], [null, null]);
});

it('answered no in another tab: the question closes here, with the sum over it', { steps: ['yes', 'otherTabNo'] }, ({ yes, otherTabNo: s }) => {
  assert.equal(yes.sum, true);
  assert.deepEqual([s.asking, s.sum, s.answer, s.on], [false, false, false, false]);
});
it('answered yes in another tab: it closes and shares here from then on', { steps: ['play', 'otherTabYes', 'play', 'hide'] }, ({ otherTabYes: s, hide }) => {
  assert.deepEqual([s.asking, s.on], [false, true]);
  assert.doesNotMatch(JSON.stringify(hide.sent), /before-yes|app\.open/);
});

it('turned off in Settings after a yes: what waits is deleted and nothing more goes', { settings: { sharePlay: true }, steps: ['play', 'off', 'play2', 'hide'] }, ({ play, off, hide }) => {
  assert.ok(play.kept.length > 0);
  assert.doesNotMatch(JSON.stringify(off.sent), /sharePlay/);
  assert.deepEqual([off.on, off.kept, off.header], [false, [], null]);
  assert.deepEqual(hide.sent, []);
});

it('🧸 Kids taking the screen closes it with no answer', { steps: ['kids'] }, ({ kids }) => {
  assert.deepEqual([kids.asking, kids.answer], [false, null]);
});

describe('the question in the app', { concurrency: 3 }, () => {
  for (const [name, fn] of cases) test(name, fn);
});
