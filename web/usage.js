// The usage switch, as the modules that count and send usage read it: the
// `sendUsage` setting (settings.js), on unless someone turns it off (Ben,
// 2026-10-16: "telemetry on by default with a user switch to turn it off";
// off means nothing is sent, ever). app.js keeps it in step with the setting.
// It imports nothing, so device-meta.js, which the Worker imports too, can
// read it without pulling in the page.

// Not known (null) until this device's saved settings have been read: another
// tab can hold them, or the browser can refuse. Nothing is sent meanwhile, so
// a device that was switched off never sends (Ben, 2026-12-31).
let on = null;

// What was last chosen for a data switch, in any open tab: 'on' or 'off' in
// localStorage, which every tab reads at once, even one that was asleep when
// it changed. Each tab holds the settings in memory, so without this another
// open tab would go on sending. The saved setting stays the real one; an
// 'off' here only ever stops a tab. (The Worker has no localStorage.)
export const TAB_SWITCH = 'switch:';
export function switchedOff(key) {
  try { return globalThis.localStorage?.getItem(TAB_SWITCH + key) === 'off'; } catch { return false; }
}
export function tellTabs(key, value) {
  try { globalThis.localStorage?.setItem(TAB_SWITCH + key, value ? 'on' : 'off'); } catch { /* storage blocked or full: this tab only */ }
}

export const usageOn = () => on === true && !switchedOff('sendUsage');
export const usageKnown = () => on !== null;
export function setUsage(value) { on = value !== false; }
