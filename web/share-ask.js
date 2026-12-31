// 📊 "Grown-ups: share play data?": the one question a device is asked before
// anything about its use is recorded or sent (settings.js sharePlay). Its
// words and rules are the same in every app of ours.
//
// Asked once per device, at the first start with no answer saved, after the
// welcome and anything else open at the start. "Yes, share" asks the grown-up
// sum, and only a right answer turns sharing on; a wrong one, or closing the
// sum, decides nothing and comes back here. "No thanks", Esc and a tap beside it all mean no. Closed any other way
// (the page goes, 🧸 Kids takes the screen) nothing is saved, and the next
// start asks again. An answer in another tab closes it here.
//
// While the saved answer can't be read, nothing is asked and nothing is sent.

import { openDialog, setupDialog } from './dialogs.js';
import { askSum, closeSum } from './grown-up.js';
import { setSetting, onSetting, shareAnswered } from './settings.js';
import { settingsRead } from './state.js';
import { firstStepsOn } from './firsts.js';

// After another dialog closes: time for the one that follows it (a PIN pad) to open.
export const AFTER_DIALOG_MS = 400;

let dialog = null;

const due = () => firstStepsOn() && !!dialog && !dialog.open && !shareAnswered();

// Asks now, or once every open dialog has closed. app.js calls it once, at
// the end of the start; saved settings that arrive later wait for the next.
export function offerShareAsk() {
  if (settingsRead()) askWhenClear();
}
function askWhenClear() {
  if (!due()) return;
  const other = document.querySelector('dialog[open]');
  if (other) {
    other.addEventListener('close', () => setTimeout(askWhenClear, AFTER_DIALOG_MS), { once: true });
    return;
  }
  // The title takes the focus, so neither answer is chosen beforehand.
  openDialog(dialog, { focus: dialog.querySelector('#share-ask-title') });
}

const answer = (yes) => setSetting('sharePlay', yes).catch((err) => console.error('Saving the play data answer failed:', err));

export function initShareAsk() {
  dialog = document.querySelector('#share-ask');
  if (!dialog) return;
  // The answer closes it (below), whichever tab gave it.
  setupDialog(dialog, { beforeClose: () => { answer(false); return false; } });
  dialog.querySelector('#share-ask-no').addEventListener('click', () => answer(false));
  dialog.querySelector('#share-ask-yes').addEventListener('click', () => askSum({ owner: 'share-ask', right: () => answer(true) }));
  onSetting('sharePlay', () => {
    if (!dialog.open || !shareAnswered()) return;
    closeSum('share-ask');
    dialog.close();
  });
}
