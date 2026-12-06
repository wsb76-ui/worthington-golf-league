import { bindPlayerCode, playerPanelHtml } from './passcode.js';

export function renderIdentity() {
  return `<div class="modal-scrim" data-close-sheet>
    <div class="modal" role="dialog">
      ${playerPanelHtml({ id: 'player-code-identity' })}
    </div>
  </div>`;
}

export function bindIdentity(root) {
  bindPlayerCode(root);
}
