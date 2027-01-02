// Settings Screen — exact match to Screenshots 19 & 20 in mivoo theme.
import { devicesDialog, reportsDialog, downloadMyData } from '../safety-ui.js';
import { paintEntryPicker } from '../entry-fx.js';
import { openStoreTab } from './market.js';
import { api, analyticsAllowed, setAnalytics } from '../api.js';
import { fx, fxEnabled, setFxEnabled } from '../fx.js';
import { State, openTab, refreshMe } from '../app.js';
import { Tabs } from '../tabs.js';
import {
  THEME_ACCENTS, getAccentPref, setAccentPref,
  getThemePref, setThemePref, resolveTheme,
  getFontScale, setFontScale, getDensityPref, setDensityPref,
  getComfort, setComfort, getChatSize, setChatSize,
} from '../theme.js';
import { $, $$, esc, avatarHtml, modal, toast, nameClass } from '../ui.js';

let container = null;
let cfg = null;

export async function renderSettings(root) {
  container = root;
  root.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="st-back">←</button>
          <h2>Settings</h2>
        </div>
      </div>
      <div class="v2-page v2-sub-body" id="st-body"><div class="v2-empty">Loading settings…</div></div>
    </div>
  `;
  $('#st-back', root).onclick = () => Tabs.goBack();
  try {
    cfg = await api.get('/community/settings');
    paint();
  } catch (e) {
    $('#st-body', root).innerHTML = `<div class="v2-card v2-empty">${esc(e.message)}</div>`;
  }
}

function paint() {
  const body = $('#st-body', container);
  if (!body || !cfg) return;
  const p = cfg.privacy || {};
  const sec = cfg.security || {};
  const curAccent = getAccentPref();
  const isNight = resolveTheme(getThemePref()) === 'dark';
  const curScale = getFontScale();
  const curDens = getDensityPref();
  const densLabel = curDens.charAt(0).toUpperCase() + curDens.slice(1);

  const pSwitch = (key, icon, bg, title, sub) => `
    <label class="v2-set-row">
      <span class="v2-set-ic" style="background:${bg}">${icon}</span>
      <span class="v2-set-txt">
        <b>${title}</b>
        <small>${sub}</small>
      </span>
      <span class="v2-switch">
        <input type="checkbox" data-priv="${key}" ${p[key] !== false ? 'checked' : ''}/>
        <span class="v2-sw-track"></span>
      </span>
    </label>`;

  body.innerHTML = `
    <div class="v2-card v2-list-card">
      <button class="v2-set-row clickable" id="st-notif">
        <span class="v2-set-ic" style="background:#dbeafe">🔔</span>
        <span class="v2-set-txt"><b>Notification Settings</b><small>Manage push notifications</small></span>
        <span class="v2-chev">›</span>
      </button>
    </div>

    <div class="v2-sec-lbl">Privacy</div>
    <div class="v2-card v2-list-card">
      ${pSwitch('messages_from_non_friends', '💬', '#dbeafe', 'Messages from non-friends', "Let people who aren't your friend message you.")}
      ${pSwitch('tagging_from_coin_transfers', '🏷️', '#fef3c7', 'Tagging from coin transfers', 'Allow mentors and friends to tag you by sending coins.')}
      ${pSwitch('mentions_in_posts', '@', '#ede9fe', 'Mentions in posts & comments', 'Allow anyone (not just friends) to @mention you.')}
      ${pSwitch('find_by_phone', '📇', '#dcfce7', 'Let people find me by my number', 'People who have your number in their contacts see your profile. Add your number under Friends › From contacts.')}
      ${pSwitch('public_profile', '🌐', '#e0f2fe', 'Public profile page', 'Anyone with your link (/u/your-name) can see your profile and public posts without logging in.')}
      ${pSwitch('show_joined_chatrooms', '🚪', '#ccfbf1', 'Show joined chatrooms on profile', "Display the rooms you're currently in on your profile.")}
    </div>

    ${cfg.silentEntry?.allowed ? `
    <div class="v2-sec-lbl">Chatroom presence</div>
    <div class="v2-card v2-list-card">
      <label class="v2-set-row">
        <span class="v2-set-ic" style="background:#e0e7ff">🤫</span>
        <span class="v2-set-txt"><b>Silent entry</b><small>Enter and leave rooms without an announcement</small></span>
        <span class="v2-switch">
          <input type="checkbox" id="st-silent" ${cfg.silentEntry.enabled ? 'checked' : ''}/>
          <span class="v2-sw-track"></span>
        </span>
      </label>
    </div>` : ''}

    <div class="v2-sec-lbl">Appearance</div>
    <div class="v2-card v2-list-card">
      <button class="v2-set-row clickable" id="st-appear">
        <span class="v2-set-ic" style="background:#ede9fe">Tt</span>
        <span class="v2-set-txt"><b>Appearance</b><small>System default · ${curScale}% · ${densLabel}</small></span>
        <span class="v2-chev">›</span>
      </button>
      <div class="v2-theme-block">
        <div class="v2-tb-lbl">Theme Color</div>
        <div class="v2-swatches">
          ${Object.entries(THEME_ACCENTS).map(([k, v]) => `
            <button type="button" class="v2-swatch-btn ${curAccent === k ? 'active' : ''}" data-acc="${k}">
              <span class="v2-swatch-dot" style="background:${v.hex}"></span>
              <small>${v.name}</small>
            </button>`).join('')}
        </div>
      </div>
      <label class="v2-set-row">
        <span class="v2-set-ic" style="background:#ede9fe">🌙</span>
        <span class="v2-set-txt"><b>Night View</b><small>Use darker, lower-glare colors</small></span>
        <span class="v2-switch">
          <input type="checkbox" id="st-night" ${isNight ? 'checked' : ''}/>
          <span class="v2-sw-track"></span>
        </span>
      </label>
      <label class="v2-set-row">
        <span class="v2-set-ic" style="background:#fef3c7">🌅</span>
        <span class="v2-set-txt"><b>Eye comfort</b><small>Warm, softer light for long chats</small></span>
        <span class="v2-switch">
          <input type="checkbox" id="st-comfort" ${getComfort() ? 'checked' : ''}/>
          <span class="v2-sw-track"></span>
        </span>
      </label>
      <label class="v2-set-row">
        <span class="v2-set-ic" style="background:#dbeafe">📈</span>
        <span class="v2-set-txt"><b>Usage analytics</b><small>Screen, language, time zone and approximate city</small></span>
        <span class="v2-switch">
          <input type="checkbox" id="st-analytics" ${analyticsAllowed() ? 'checked' : ''}/>
          <span class="v2-sw-track"></span>
        </span>
      </label>
      <div class="v2-theme-block">
        <div class="v2-tb-lbl">Chat text size</div>
        <div class="v2-swatches">
          ${[['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']].map(([k, n]) => `
            <button type="button" class="v2-swatch-btn ${getChatSize() === k ? 'active' : ''}" data-csize="${k}"><small>${n}</small></button>`).join('')}
        </div>
      </div>
    </div>

    <div class="v2-sec-lbl">Entry effect</div>
    <div class="v2-card v2-list-card" id="st-entry"></div>

    <div class="v2-sec-lbl">Sound &amp; vibration</div>
    <div class="v2-card v2-list-card">
      ${[['game', '🎮', 'Game sounds', 'Cards, bets, your turn and wins'],
        ['notify', '🔔', 'Notification sound', 'New messages and alerts'],
        ['vibrate', '📳', 'Vibration', 'Buzz on game events and alerts']].map(([key, ic, title, sub]) => `
        <label class="v2-set-row">
          <span class="v2-set-ic" style="background:#dcfce7">${ic}</span>
          <span class="v2-set-txt"><b>${title}</b><small>${sub}</small></span>
          <span class="v2-switch">
            <input type="checkbox" data-fx="${key}" ${fxEnabled(key) ? 'checked' : ''}/>
            <span class="v2-sw-track"></span>
          </span>
        </label>`).join('')}
    </div>

    <div class="v2-sec-lbl">Security</div>
    <div class="v2-card v2-list-card">
      <div class="v2-set-row">
        <span class="v2-set-ic" style="background:#dcfce7">🛡️</span>
        <span class="v2-set-txt"><b>Two-factor authentication</b><small>${sec.two_factor_enabled ? '2FA protection is enabled' : 'Protect login with email or an authenticator app'}</small></span>
        <button class="v2-soft-btn" id="st-2fa">${sec.two_factor_enabled ? 'Disable' : 'Enable'}</button>
      </div>
      <div class="v2-set-row">
        <span class="v2-set-ic" style="background:#fef3c7">🔢</span>
        <span class="v2-set-txt"><b>MPIN</b><small>${cfg.hasTransferPin ? 'MPIN is set' : 'Protect credit transfers with a 4–6 digit PIN'}</small></span>
        <button class="v2-soft-btn" id="st-mpin">${cfg.hasTransferPin ? 'Change' : 'Set'}</button>
      </div>
      <div class="v2-set-row">
        <span class="v2-set-ic" style="background:#ccfbf1">❓</span>
        <span class="v2-set-txt"><b>Security Questions</b><small>${sec.security_answer_set ? 'Security question is set' : 'Add a recovery question for your account'}</small></span>
        <button class="v2-soft-btn" id="st-secq">${sec.security_answer_set ? 'Change' : 'Set'}</button>
      </div>
      <div class="v2-set-row">
        <span class="v2-set-ic" style="background:#e0e7ff">🔒</span>
        <span class="v2-set-txt"><b>Password</b><small>Change your account password</small></span>
        <button class="v2-soft-btn" id="st-pw">Change</button>
      </div>
    </div>

    <div class="v2-sec-lbl">Safety &amp; Legal</div>
    <div class="v2-card v2-list-card">
      <button class="v2-set-row clickable" id="st-blocked">
        <span class="v2-set-ic" style="background:#fee2e2">🚫</span>
        <span class="v2-set-txt"><b>Blocked Users</b><small>${cfg.blockedCount ? `${cfg.blockedCount} blocked` : 'See and unblock the people you have blocked'}</small></span>
        <span class="v2-chev">›</span>
      </button>
      <button class="v2-set-row clickable" id="st-eula">
        <span class="v2-set-ic" style="background:#f1f5f9">📄</span>
        <span class="v2-set-txt"><b>Terms of Use (EULA)</b><small>Zero tolerance for objectionable content</small></span>
        <span class="v2-chev">›</span>
      </button>
      <button class="v2-set-row clickable" id="st-priv">
        <span class="v2-set-ic" style="background:#f1f5f9">🛡️</span>
        <span class="v2-set-txt"><b>Privacy Policy</b><small>How we handle your data</small></span>
        <span class="v2-chev">›</span>
      </button>
    </div>

    <div class="v2-sec-lbl">Your account and safety</div>
    <div class="v2-card">
      ${[['st-devices', '📱', 'Your devices', 'See sign-ins and sign out the others'], ['st-reports', '🚩', 'Your reports', 'What happened to what you reported'], ['st-data', '📦', 'Download your data', 'A copy of your profile, posts and history']]
        .map(([id, ic, title, sub]) => `<button class="v2-set-row clickable" id="${id}"><span class="v2-set-ic" style="background:#f1f5f9">${ic}</span><span class="v2-set-txt"><b>${title}</b><small>${sub}</small></span><span class="v2-chev">›</span></button>`).join('')}
    </div>

    <div class="v2-sec-lbl">Account</div>
    <div class="v2-card v2-del-card">
      <div class="v2-del-head">
        <span class="v2-set-ic" style="background:#fee2e2">🗑️</span>
        <b>Delete Account</b>
      </div>
      <p class="v2-del-txt">Delete your mivoo account and your content. It is erased for good after a waiting period of at least 7 days — signing in again during that time cancels it.</p>
      <button class="v2-del-btn" id="st-del-acc">🗑️ ${sec.delete_requested_at ? 'Cancel scheduled deletion' : 'Delete my account'}</button>
    </div>
  `;

  $('#st-notif', body).onclick = () => openTab('notif_settings');
  $('#st-appear', body).onclick = openAppearanceModal;
  paintEntryPicker($('#st-entry', body), () => openStoreTab('entry'));
  $('#st-night', body).onchange = (e) => {
    setThemePref(e.target.checked ? 'dark' : 'light');
  };
  $('#st-analytics', body).onchange = (e) => setAnalytics(e.target.checked);
  $('#st-comfort', body).onchange = (e) => setComfort(e.target.checked);
  $$('[data-csize]', body).forEach((b) => (b.onclick = () => { setChatSize(b.dataset.csize); paint(); }));
  $$('[data-acc]', body).forEach((b) => (b.onclick = () => {
    setAccentPref(b.dataset.acc);
    paint();
  }));
  $$('[data-fx]', body).forEach((inp) => (inp.onchange = () => {
    setFxEnabled(inp.dataset.fx, inp.checked);
    if (inp.checked) fx(inp.dataset.fx === 'game' ? 'win' : 'notify');
  }));
  const silent = $('#st-silent', body);
  if (silent) silent.onchange = async () => {
    try {
      await api.patch('/community/settings', { silentEntry: silent.checked });
      cfg.silentEntry.enabled = silent.checked;
      toast(silent.checked ? 'Silent entry on' : 'Silent entry off', 'ok');
    } catch (e) { silent.checked = !silent.checked; toast(e.message, 'err'); }
  };
  $$('[data-priv]', body).forEach((inp) => (inp.onchange = async () => {
    const k = inp.dataset.priv;
    cfg.privacy[k] = inp.checked;
    try { await api.patch('/community/settings', { privacy: { [k]: inp.checked } }); }
    catch {}
  }));

  $('#st-2fa', body).onclick = async () => {
    const next = !cfg.security.two_factor_enabled;
    try {
      await api.patch('/community/settings', { security: { two_factor_enabled: next } });
      cfg.security.two_factor_enabled = next;
      paint();
    } catch {}
  };

  $('#st-mpin', body).onclick = openMpinModal;
  $('#st-secq', body).onclick = openSecQuestionModal;
  $('#st-pw', body).onclick = openPasswordModal;
  $('#st-blocked', body).onclick = openBlockedModal;
  $('#st-devices', body).onclick = devicesDialog;
  $('#st-reports', body).onclick = reportsDialog;
  $('#st-data', body).onclick = downloadMyData;
  $('#st-eula', body).onclick = () => openTab('legal_terms');
  $('#st-priv', body).onclick = () => openTab('legal_privacy');
  $('#st-del-acc', body).onclick = async () => {
    if (cfg.security.delete_requested_at) {
      await api.patch('/community/settings', { security: { delete_requested_at: null } });
      cfg.security.delete_requested_at = null;
      paint();
      return;
    }
    const days = await api.get('/app/status').then((s) => s.deletionDays).catch(() => 7);
    if (!confirm(`Schedule your mivoo account for deletion in ${days} days? Signing in again before then cancels it.`)) return;
    const now = new Date().toISOString();
    await api.patch('/community/settings', { security: { delete_requested_at: now } });
    cfg.security.delete_requested_at = now;
    paint();
  };
}

function openAppearanceModal() {
  const curScale = getFontScale();
  const curDens = getDensityPref();
  modal('Text Size & Density', `
    <div class="field"><label>Text Scale</label>
      <div class="pill-row">
        ${[90, 100, 110].map((s) => `<button type="button" class="btn-ghost btn-sm ${curScale === s ? 'active' : ''}" data-sc="${s}">${s}%</button>`).join('')}
      </div>
    </div>
    <div class="field"><label>Layout Density</label>
      <div class="pill-row">
        ${['compact', 'comfortable', 'spacious'].map((d) => `<button type="button" class="btn-ghost btn-sm ${curDens === d ? 'active' : ''}" data-dn="${d}">${d[0].toUpperCase() + d.slice(1)}</button>`).join('')}
      </div>
    </div>
    <div class="row" style="margin-top:12px"><button class="btn-primary" data-close style="flex:1">Done</button></div>`, (bg) => {
    $$('[data-sc]', bg).forEach((b) => (b.onclick = () => {
      setFontScale(Number(b.dataset.sc));
      $$('[data-sc]', bg).forEach((x) => x.classList.toggle('active', x === b));
      paint();
    }));
    $$('[data-dn]', bg).forEach((b) => (b.onclick = () => {
      setDensityPref(b.dataset.dn);
      $$('[data-dn]', bg).forEach((x) => x.classList.toggle('active', x === b));
      paint();
    }));
  });
}

function openMpinModal() {
  modal(cfg.hasTransferPin ? 'Change MPIN' : 'Set MPIN', `
    <div class="field"><label>Account Password</label><input id="mp-pw" type="password" placeholder="Current password"/></div>
    <div class="field"><label>New 4–6 Digit MPIN</label><input id="mp-pin" type="password" inputmode="numeric" maxlength="6" placeholder="e.g. 1234"/></div>
    <div id="mp-err" style="color:#dc2626;font-size:12.5px;margin-bottom:8px;display:none"></div>
    <div class="row">
      <button class="btn-ghost" data-close style="flex:1">Cancel</button>
      <button class="btn-primary" id="mp-go" style="flex:1">Save MPIN</button>
    </div>`, (bg, close) => {
    const showErr = (m) => { const e = $('#mp-err', bg); if (e) { e.textContent = m; e.style.display = 'block'; } };
    $('#mp-go', bg).onclick = async () => {
      try {
        await api.post('/credits/pin', { currentPassword: $('#mp-pw', bg).value, pin: $('#mp-pin', bg).value.trim() });
        cfg.hasTransferPin = true;
        await refreshMe();
        close();
        paint();
      } catch (e) { showErr(e.message); }
    };
  });
}

function openSecQuestionModal() {
  modal('Security Question', `
    <div class="field"><label>Question</label>
      <select id="sq-q">
        <option>What was the name of your first pet?</option>
        <option>What city were you born in?</option>
        <option>What was your first chatroom name?</option>
        <option>What is your favorite childhood game?</option>
      </select>
    </div>
    <div class="field"><label>Answer</label><input id="sq-a" placeholder="Your secret answer"/></div>
    <div id="sq-err" style="color:#dc2626;font-size:12.5px;margin-bottom:8px;display:none"></div>
    <div class="row"><button class="btn-ghost" data-close style="flex:1">Cancel</button><button class="btn-primary" id="sq-go" style="flex:1">Save</button></div>`, (bg, close) => {
    $('#sq-go', bg).onclick = async () => {
      const a = $('#sq-a', bg).value.trim();
      const err = $('#sq-err', bg);
      if (a.length < 2) { if (err) { err.textContent = 'Enter an answer (min 2 chars)'; err.style.display = 'block'; } return; }
      try {
        await api.patch('/community/settings', { security: { security_question: $('#sq-q', bg).value, security_answer_set: true } });
        cfg.security.security_answer_set = true;
        close();
        paint();
      } catch (e) { if (err) { err.textContent = e.message; err.style.display = 'block'; } }
    };
  });
}

function openPasswordModal() {
  modal('Change Password', `
    <div class="field"><label>Current Password</label><input id="cp-old" type="password"/></div>
    <div class="field"><label>New Password (min 6 chars)</label><input id="cp-new" type="password" minlength="6"/></div>
    <div id="cp-err" style="color:#dc2626;font-size:12.5px;margin-bottom:8px;display:none"></div>
    <div class="row"><button class="btn-ghost" data-close style="flex:1">Cancel</button><button class="btn-primary" id="cp-go" style="flex:1">Update Password</button></div>`, (bg, close) => {
    $('#cp-go', bg).onclick = async () => {
      try {
        await api.patch('/users/me/password', { currentPassword: $('#cp-old', bg).value, newPassword: $('#cp-new', bg).value });
        close();
      } catch (e) { const err = $('#cp-err', bg); if (err) { err.textContent = e.message; err.style.display = 'block'; } }
    };
  });
}

async function openBlockedModal() {
  try {
    const { blocked = [] } = await api.get('/community/blocks');
    modal('Blocked Users', blocked.length
      ? `<div class="v2-list-card">${blocked.map((u) => `
          <div class="v2-fr-row">
            ${avatarHtml(u.avatar, u.username, 'sm', u.activeFrame)}
            <div class="v2-fr-mid"><b class="${nameClass(u)}">@${esc(u.username)}</b></div>
            <button class="v2-pill-btn" data-unblk="${u.id}">Unblock</button>
          </div>`).join('')}</div>`
      : '<div class="muted" style="text-align:center;padding:18px">You have not blocked anyone.</div>', (bg, close) => {
      $$('[data-unblk]', bg).forEach((b) => (b.onclick = async () => {
        await api.del(`/community/blocks/${b.dataset.unblk}`);
        cfg.blockedCount = Math.max(0, (cfg.blockedCount || 1) - 1);
        toast('User unblocked', 'ok');
        close();
        paint();
      }));
    });
  } catch (e) { toast(e.message, 'err'); }
}

export function showLegalModal(title, text) {
  modal(title, `<p style="font-size:13.5px;line-height:1.55;margin:0 0 14px">${esc(text)}</p><button class="btn-primary" data-close style="width:100%">Close</button>`);
}
