import { esc } from './format.js';
import { enablePush, isAndroidDevice, isIosDevice, paintPush } from './push.js';
import { commit } from './state.js';

export const PHONE_SETUP_KEY = 'wgl2_phone_setup_done';

export function phoneSetupDone() {
  try { return localStorage.getItem(PHONE_SETUP_KEY) === '1'; } catch { return false; }
}

export function markPhoneSetupDone() {
  try { localStorage.setItem(PHONE_SETUP_KEY, '1'); } catch { /* private mode */ }
}

function stepsFor(ios, android) {
  if (ios) {
    return [
      'Tap the Share button, then Add to Home Screen.',
      'After that, always open the league from the new icon.',
      'Notifications only work from that Home Screen app. Leave the icon installed. Deleting it turns them off, and a winter message will not arrive.',
      'To stop location questions: Settings, then Apps, then Safari, then Location, then Allow. Or in Safari tap aA, then Website Settings, then Location, then Allow.'
    ];
  }
  if (android) {
    return [
      'In Chrome, open the menu and choose Install app or Add to Home screen.',
      'Choose Allow for notifications and for location.',
      'Leave the icon installed. Deleting it turns notifications off.'
    ];
  }
  return [
    'Install the app, or add it to your home screen, and open it from that icon.',
    'Choose Allow for notifications and for location when the phone asks.',
    'Leave the icon installed so a message still arrives months later.'
  ];
}

export function renderPhoneSetup() {
  const ios = isIosDevice();
  const android = isAndroidDevice();
  const steps = stepsFor(ios, android);
  const lead = ios
    ? 'Add WGL to your Home Screen once. Notifications on an iPhone only stick when you open the app from that icon.'
    : 'Do this once. Then league messages keep coming, even if you do not open the app until winter.';
  const items = steps.map(s => `<li>${esc(s)}</li>`).join('');
  return `<div class="modal-scrim"><div class="modal" role="dialog" aria-labelledby="phone-setup-title">
    <div class="serif t-head" id="phone-setup-title">Phone setup</div>
    <p class="t-small mt8">${esc(lead)}</p>
    <ol class="setup-steps">${items}</ol>
    <button class="btn forest mt16" type="button" data-action="push">Turn on notifications</button>
    <p id="push-note" class="t-small mt8"></p>
    <button class="text-btn mt8" type="button" data-action="setup-done">Got it</button>
  </div></div>`;
}

export function bindPhoneSetup(root) {
  paintPush();
  const on = root.querySelector('[data-action=push]');
  const done = root.querySelector('[data-action=setup-done]');
  if (on) on.addEventListener('click', () => enablePush());
  if (done) done.addEventListener('click', () => {
    markPhoneSetupDone();
    commit({ sheet: null });
  });
}
