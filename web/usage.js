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

export const usageOn = () => on === true;
export const usageKnown = () => on !== null;
export function setUsage(value) { on = value !== false; }
