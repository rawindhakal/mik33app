// Full-screen avatar maker.
import { Tabs } from '../tabs.js';
import { mountAvatarMaker } from '../avatar-maker.js';
import { $ } from '../ui.js';

export async function renderAvatarMakerScreen(root) {
  root.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="av-back" aria-label="Back">←</button>
          <h2>Avatar Maker</h2>
        </div>
      </div>
      <div class="v2-page v2-sub-body" id="av-body"></div>
    </div>`;
  $('#av-back', root).onclick = () => Tabs.goBack();
  await mountAvatarMaker($('#av-body', root));
}
