// About Screen — exact match to Screenshot 22, featuring official mig33 branding & live Beta version.
import { State } from '../app.js';
import { Tabs } from '../tabs.js';
import { showLegalModal } from './settings.js';
import { $, esc } from '../ui.js';

export function renderAbout(root) {
  const rel = State.release || {};
  const ver = rel.version || '1.0.0-beta.4';
  const build = rel.buildNumber || 4;

  root.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="ab-back">←</button>
          <h2>About</h2>
          <span></span>
        </div>
      </div>

      <div class="v2-page v2-sub-body">
        <div class="v2-about-hero">
          <img src="/icons/logo.png" alt="mig33" class="v2-about-logo"/>
          <span class="v2-about-ver">Version ${esc(ver)} (${build})</span>
        </div>

        <div class="v2-card v2-about-desc">
          mig33 is a social chat platform where you can connect with friends, join chatrooms, play games, send gifts, and much more.
        </div>

        <div class="v2-card v2-dl-banner" style="margin-top:12px">
          <div class="v2-dl-left">
            <div class="v2-dl-title">📱 Download Android App <span class="v2-chip accent">BETA</span></div>
            <div class="v2-dl-sub">v${esc(ver)}${rel.apkSizeMb ? ` · ${rel.apkSizeMb} MB` : ''} · Direct APK</div>
          </div>
          <a class="v2-pill-btn primary" href="/api/releases/download/latest" download style="text-decoration:none">⬇️ Download</a>
        </div>

        <div class="v2-sec-lbl">Legal</div>
        <div class="v2-card v2-list-card">
          <button class="v2-set-row clickable" id="ab-eula">
            <span class="v2-set-ic" style="background:#f1f5f9">📄</span>
            <span class="v2-set-txt"><b>Terms of Use (EULA)</b></span>
            <span class="v2-chev">›</span>
          </button>
          <button class="v2-set-row clickable" id="ab-priv">
            <span class="v2-set-ic" style="background:#f1f5f9">🛡️</span>
            <span class="v2-set-txt"><b>Privacy Policy</b></span>
            <span class="v2-chev">›</span>
          </button>
        </div>

        <div class="v2-about-foot">2026 mig33. All rights reserved.</div>
      </div>
    </div>
  `;

  $('#ab-back', root).onclick = () => Tabs.goBack();
  $('#ab-eula', root).onclick = () => showLegalModal('Terms of Use (EULA)', 'mig33 has zero tolerance for harassment, scams, impersonation, hate speech, or objectionable content. Respect fellow members and follow community guidelines.');
  $('#ab-priv', root).onclick = () => showLegalModal('Privacy Policy', 'mig33 respects your privacy and stores only the account, preference, and direct-message data required to power your social experience.');
}
