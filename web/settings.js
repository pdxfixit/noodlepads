// Settings: the app's choices, each declared here with its default and the
// values it may take, so a stored value from an older or newer copy of the
// app that this copy doesn't understand reads as the default instead of
// breaking.
//
// Most settings are the person's (`scope: 'person'`): each person on a device
// has their own, kept in IndexedDB `prefs` ({personId, values}), and they
// travel with the person to the cloud and in backups (Ben, 2026-10-11:
// "settings travel with the profile"). A person who never chose one reads
// this device's older choice (IndexedDB `settings`, {key, value}, from before
// settings were per person), else the default. The rest belong to the device
// (`scope: 'device'`) and stay in `settings`. Backups carry every setting
// declared here, a device's included.

import { state, persist, settingsRead } from './state.js';
import { recall } from './util.js';
import { logEvent } from './log.js';
import { LAYOUT_NAMES } from './rhythm.js';
import { PAD_STOPS, fromOldSize } from './pad-size.js';
import { SKIN_IDS } from './skins.js';
import { cleanSeen, cleanReaches } from './firsts.js';
import { PLAYED, instrumentIds } from './instruments.js';
import { cleanStamp, STAMP } from './merge3.js';
import { unsignedAs } from './old-beats.js';
import { TAB_SWITCH, switchedOff, tellTabs, untellTabs } from './usage.js';

// A person's level (ADR 0019): 🧸 Kids, Regular or Advanced.
export const LEVELS = ['kids', 'regular', 'advanced'];

// The level a person's stored settings say, or undefined when they say none.
// The level is kept as `level` with `advancedBeats` beside it (true only for
// Advanced), so an older copy of the app, which knows only `advancedBeats`,
// still shows Advanced as Advanced and Kids as Regular. An older copy that
// changes the switch drops `level` (it keeps only the keys it knows), so when
// the two disagree the switch was the last thing changed and wins.
export function levelOf(values) {
  if (!values || typeof values !== 'object') return undefined;
  const level = LEVELS.includes(values.level) ? values.level : undefined;
  if (values.advancedBeats === true) return 'advanced';
  if (values.advancedBeats === false) return level === 'advanced' || !level ? 'regular' : level;
  return level;
}

// How long a pad or key must be held before it keeps looping, in ms. A
// slow tap must not turn into a loop by accident (accessibility seat, council
// round 1): 350 is the quick hold the app began with, and slower holds suit
// a hand that rests on the screen a little longer.
export const LOOP_HOLDS = [350, 500, 750, 1000, 1500];

export const SETTINGS = {
  // The person's level (ADR 0019, Ben 2026-10-12): 🧸 Kids, Regular or
  // Advanced, chosen in Settings. Read through levelOf, so a person stored
  // by an older copy (only `advancedBeats`) reads as Advanced or Regular.
  level: { default: 'regular', values: LEVELS, scope: 'person', read: levelOf },
  // "Advanced" as it was first stored: true exactly when the level is
  // Advanced. Code that asks about Advanced still reads it, and setting it
  // sets the level. Off keeps the beat maker simple: 4/4, no per-row
  // controls. On shows each row's speed (½×, 1×, 2×) and the
  // time signature.
  advancedBeats: { default: false, values: [false, true], scope: 'person', read: (v) => { const l = levelOf(v); return l === undefined ? undefined : l === 'advanced'; } },
  // Beats per bar over the note that gets the beat. A pill is always a
  // sixteenth and BPM always counts quarter notes. Each beat has its own now
  // (pattern.signature); this old choice is read only to stamp a beat saved
  // before that, with advancedBeats on (old-beats.js unsignedAs).
  timeSignature: { default: '4/4', values: ['4/4', '3/4', '5/4', '6/8', '7/8'], scope: 'person' },
  // How big the sound pads are on the Pads screen (pads.js, pad-size.js):
  // where the slider sits between this screen's smallest and biggest pads,
  // 0 to 1, or 'auto' for the screen's own size. Older copies kept a percent
  // (50 to 220) or S M L; `upgrade` reads those as the nearest size, from
  // storage and from backups alike.
  padSize: { default: 'auto', values: PAD_STOPS, upgrade: fromOldSize, scope: 'person' },
  // How every pad looks (skins.js; Ben, 2026-10-16): Tiles, Slam buttons,
  // Lit pads, Switch, Spinner, Jelly or Googly eyes. ⚙️ Settings → 🎨 Look,
  // and 🧸 Kids' skin button. Each person their own, at every level.
  padSkin: { default: 'tiles', values: SKIN_IDS, scope: 'person' },
  // Who plays Notes, Chords and Bass (instruments.js, ADR 0030; Ben,
  // 2026-10-17: remembered per person and synced): the picker on each
  // group's header. Each person their own, at every level.
  instNotes: { default: PLAYED.notes.default, values: instrumentIds('notes'), scope: 'person' },
  instChords: { default: PLAYED.chords.default, values: instrumentIds('chords'), scope: 'person' },
  instBass: { default: PLAYED.bass.default, values: instrumentIds('bass'), scope: 'person' },
  // How long a hold must last before a pad (Pads) or a key (🎤 Live, ⌨️ Keys)
  // keeps looping (pads.js, dj.js; accessibility seat, round 1). Read at each
  // press, so a change counts at once. Each person their own, in backups.
  // ✏️ Layout's drag has its own, shorter hold (finger.js DRAG_HOLD_MS).
  holdToLoop: { default: LOOP_HOLDS[0], values: LOOP_HOLDS, scope: 'person' },
  // 🔁 Loop on the Pads bar (pads.js tapPad, dj.js): while on, a tap on a pad
  // or key starts its loop and a tap on a looping one stops it, with no hold
  // at all, for a hand that cannot hold still or a switch (accessibility
  // seat; Ben, 2026-10-27). Each person their own, in backups.
  tapToLoop: { default: false, values: [false, true], scope: 'person' },
  // 🧸 Kids' own size, look and instrument (council round 1, 2026-10-26): the
  // same choices as `padSize`, `padSkin` and `instNotes`, kept apart so a
  // kid's visit never changes what a grown-up set on Pads and Notes.
  kidsPadSize: { default: 'auto', values: PAD_STOPS, scope: 'person' },
  kidsPadSkin: { default: 'tiles', values: SKIN_IDS, scope: 'person' },
  kidsInstNotes: { default: PLAYED.notes.default, values: instrumentIds('notes'), scope: 'person' },
  // What this person has seen of a new person's first steps (ADR 0028,
  // firsts.js): one-time tips, hint dots, the 🧸 hand. Free-form, so it has
  // `clean` in place of a list of values; `quiet`: a change is not logged
  // (it is not a choice anyone made). Per person, so a tip never repeats on
  // another device or after a backup.
  seen: { default: '', clean: cleanSeen, scope: 'person', quiet: true },
  // A Regular person's reaches for what Advanced adds, one visit id each
  // (firsts.js): three over two visits offer Advanced once (nudge.js).
  reaches: { default: '', clean: cleanReaches, scope: 'person', quiet: true },
  // The keyboard the DJ keys' letters follow (dj.js, rhythm.js): the Q / D
  // keycaps in ✏️ Layout. The device's own keyboard, so it stays with the
  // device (Ben, Q17); a person's from when it travelled is ignored, and
  // dropped when their settings are next saved. Kept in localStorage
  // `dj-layout` before it was a setting; that is read once as the device's
  // choice. Auto, AZERTY and Colemak were choices once (Ben dropped the last
  // two 2026-10-11, Auto 2026-10-16); one stored or backed up reads as not
  // picked, so the keyboard the browser detects decides (dj.js, deviceChoice).
  djLayout: { default: 'qwerty', values: Object.keys(LAYOUT_NAMES), scope: 'device', legacy: () => recall('dj-layout') },
  // `tabs`: a change counts in every open tab at once (usage.js switchedOff,
  // followTabs below), for the switches that stop sending.
  // 📮 Send problem reports (log-send.js). The device's, and backups carry it
  // like every setting (Ben, Q5: "Carry it"): restoring one on a new tablet
  // brings the family's choice along. The device code (log-send.js,
  // localStorage `log-device`) is never in a backup. On by default (Ben,
  // 2026-10-26): a device where someone switched it off keeps it off.
  sendLogs: { default: true, values: [false, true], scope: 'device', tabs: true },
  // 📊 Share play data: usage events, profile counts and problem reports.
  // Off until a grown-up on this device says yes (share-ask.js, or ⚙️
  // Settings → 📊 Data sharing). The device's, as the device is what sends.
  // Nothing stored means nobody has answered (shareAnswered). A yes in a backup
  // never comes in (backup.js). `read`: someone
  // who switched the older `sendUsage` off has said no.
  sharePlay: { default: false, values: [false, true], scope: 'device', tabs: true,
    read: (v) => (typeof v.sharePlay === 'boolean' ? v.sharePlay : v.sendUsage === false ? false : undefined) },
  // The switch before anyone was asked, when it was on by default. An "on"
  // here, or in an old backup, is no yes; an "off" is a no. A no is written
  // here too (storedPair), so an older copy still open stops as well; an on
  // never is.
  sendUsage: { default: false, values: [false, true], scope: 'device', retired: true },
};

// A stored value as this copy reads it: allowed as it is, or upgraded from an
// older copy's value, else undefined. A free-form setting (`clean` instead
// of `values`) is whatever its own cleaner makes of it.
export function allowedValue(key, value) {
  const spec = SETTINGS[key];
  if (!spec) return undefined;
  if (spec.clean) return spec.clean(value);
  if (spec.values.includes(value)) return value;
  if (typeof spec.upgrade === 'function') {
    const now = spec.upgrade(value);
    return spec.values.includes(now) ? now : undefined;
  }
  return spec.upgrade && typeof value === 'string' && Object.hasOwn(spec.upgrade, value) ? spec.upgrade[value] : undefined;
}

// What this device chose for a device setting, or undefined when it never
// chose one this copy knows (getSetting then reads the default).
export function deviceChoice(key) {
  const spec = SETTINGS[key];
  if (spec?.scope !== 'device') return undefined;
  return allowedValue(key, state.settings.get(key)) ?? allowedValue(key, spec.legacy?.());
}

// Whether a device setting's value is really this device's choice: its saved
// settings were read, or someone set it this visit. What sends data asks this
// first, since reports' default is on (usage.js, log-send.js).
export const settingKnown = (key) => settingsRead() || !!state.settings?.has?.(key);

export const isPersonal = (key) => SETTINGS[key]?.scope === 'person';
export const PERSONAL_KEYS = Object.keys(SETTINGS).filter(isPersonal);

// Whether backups save and load this setting: every one declared here.
// Anything else in `settings` (renamedPeople) is this device's alone.
export const inBackups = (key) => Object.hasOwn(SETTINGS, key);

// A person's settings as stored: only keys and values this copy knows, and
// when they were last changed (merge3.js STAMP), so a clash in a sync goes to
// the newer edit.
export function cleanPrefs(raw) {
  const values = {};
  for (const key of PERSONAL_KEYS) {
    const value = raw?.values && Object.hasOwn(raw.values, key) ? allowedValue(key, raw.values[key]) : undefined;
    if (value !== undefined) values[key] = value;
  }
  const changed = cleanStamp(raw?.[STAMP]);
  return { personId: raw?.personId, values, ...(changed === undefined ? {} : { [STAMP]: changed }) };
}

// Whether this device has answered 📊 Share play data: a yes or a no saved
// here, the older switch turned off, or a no any tab heard that did not save.
export const shareAnswered = () => typeof state.settings?.get?.('sharePlay') === 'boolean'
  || state.settings?.get?.('sendUsage') === false || saidNo();

// A no some tab heard. A yes takes the older switch's word back (tellShare),
// so an off there was said later, in a tab on an older version.
const saidNo = () => switchedOff('sharePlay') || switchedOff('sendUsage');

// Every no that is not this device's saved answer yet becomes it: the older
// switch turned off, or a no that did not save. So a yes in a backup never
// comes in over a no, and a saved yes never comes back over a later one.
export function settleShare() {
  if (!settingsRead()) return;
  const saved = state.settings.get('sharePlay');
  if (saved === false || !(saidNo() || (saved === undefined && state.settings.get('sendUsage') === false))) return;
  for (const [key, value] of Object.entries(storedPair('sharePlay', false))) {
    state.settings.set(key, value);
    persist('settings', { key, value });
  }
  tellShare(false);
}

// Tells tabs on the version before the question of a no. A yes says nothing
// to them, and takes an earlier off back.
function tellShare(yes) {
  tellTabs('sharePlay', yes);
  if (yes) untellTabs('sendUsage'); else tellTabs('sendUsage', false);
}

const listeners = new Map();  // key -> Set of functions called with the new value
const told = new Map();       // key -> the value listeners last heard

export function getSetting(key) {
  const spec = SETTINGS[key];
  if (!spec) throw new Error(`unknown setting "${key}"`);
  if (spec.scope === 'person') {
    const mine = state.prefs?.get(state.personId)?.values;
    const value = spec.read ? spec.read(mine) : mine && Object.hasOwn(mine, key) ? allowedValue(key, mine[key]) : undefined;
    if (value !== undefined) return value;
  }
  if (spec.tabs && switchedOff(key)) return false;
  const here = spec.read ? spec.read(Object.fromEntries(state.settings ?? [])) : allowedValue(key, state.settings.get(key));
  return here ?? allowedValue(key, spec.legacy?.()) ?? spec.default;
}

// The signature to write into a beat of `personId`'s that comes in with none,
// a beat saved before each had its own (old-beats.js): what it was read in,
// by their settings here. A beat file is stamped this way.
export const unsignedSignature = (personId) => unsignedAs(state.prefs?.get(personId)?.values, Object.fromEntries(state.settings ?? []));

// What setting `key` to `value` stores: the level and the Advanced switch
// always together (see levelOf); a no to 📊 Share play data as the older
// switch's off too; anything else alone.
export function storedPair(key, value, levelNow) {
  if (key === 'level') return { level: value, advancedBeats: value === 'advanced' };
  if (key === 'advancedBeats') {
    const level = value ? 'advanced' : levelNow === 'advanced' ? 'regular' : levelNow;
    return { level, advancedBeats: value };
  }
  if (key === 'sharePlay' && !value) return { sharePlay: false, sendUsage: false };
  return { [key]: value };
}

function tell(key, value) {
  told.set(key, value);
  for (const fn of listeners.get(key) || []) fn(value);
}

export async function setSetting(key, value) {
  const spec = SETTINGS[key];
  if (!spec) throw new Error(`unknown setting "${key}"`);
  if (allowedValue(key, value) !== value) throw new Error(`"${value}" isn't a value for ${key}`);
  if (!spec.quiet) logEvent('setting', { key, value, was: getSetting(key) });
  const pair = storedPair(key, value, getSetting('level'));
  if (spec.scope === 'person' && state.personId && state.prefs) {
    const was = state.prefs.get(state.personId);
    // Cleaned, so a setting that no longer travels leaves the record.
    const record = cleanPrefs({ personId: state.personId, values: { ...was?.values, ...pair } });
    state.prefs.set(state.personId, record);
    tell(key, value);
    followPerson();   // the level and Advanced change together
    await persist('prefs', record);
    return;
  }
  for (const [k, v] of Object.entries(pair)) state.settings.set(k, v);
  if (key === 'sharePlay') tellShare(value); else if (spec.tabs) tellTabs(key, value);
  tell(key, value);
  followPerson();
  for (const [k, v] of Object.entries(pair)) await persist('settings', { key: k, value: v });
}

const TAB_KEYS = Object.keys(SETTINGS).filter((key) => SETTINGS[key].tabs);

// Another tab changed a data switch: this one takes the choice on too, so it
// stops (or starts) and Settings shows it. That tab has saved it. Call once.
// A tab still on the version before the question says `sendUsage`: its off
// counts here, its on never does.
export function followTabs(win = globalThis) {
  win.addEventListener?.('storage', (e) => {
    if (e.key === `${TAB_SWITCH}sendUsage` && e.newValue === 'off') { setSetting('sharePlay', false); return; }
    const key = TAB_KEYS.find((k) => e.key === TAB_SWITCH + k);
    if (!key || (e.newValue !== 'on' && e.newValue !== 'off')) return;
    state.settings.set(key, e.newValue === 'on');
    tell(key, e.newValue === 'on');
  });
}

// Calls `fn(value)` whenever the setting changes; returns a function that stops it.
export function onSetting(key, fn) {
  if (!listeners.has(key)) listeners.set(key, new Set());
  if (!told.has(key)) told.set(key, getSetting(key));
  listeners.get(key).add(fn);
  return () => listeners.get(key).delete(fn);
}

// Tells every listener the current value of its setting, for when the whole
// store was replaced at once (a backup was loaded).
export function notifyAllSettings() {
  settleShare();
  for (const key of TAB_KEYS) {
    if (!state.settings.has(key)) continue;
    const on = state.settings.get(key) !== false;
    if (key === 'sharePlay') tellShare(on); else tellTabs(key, on);
  }
  for (const [key, fns] of listeners) {
    const value = getSetting(key);
    told.set(key, value);
    for (const fn of fns) fn(value);
  }
}

// After the person showing changes, or their settings arrive from the cloud:
// tells listeners only of the settings whose value is now different.
export function followPerson() {
  for (const key of listeners.keys()) {
    const value = getSetting(key);
    if (told.get(key) !== value) tell(key, value);
  }
}
