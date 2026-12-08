// Settings Screen — exact match to Screenshots 19 & 20 in mig33 theme.
import { api } from '../api.js';
import { State, openTab, refreshMe } from '../app.js';
import { Tabs } from '../tabs.js';
import {
  THEME_ACCENTS, getAccentPref, setAccentPref,
  getThemePref, setThemePref, resolveTheme,
  getFontScale, setFontScale, getDensityPref, setDensityPref,
} from '../theme.js';
import { $, $$, esc, avatarHtml, modal, toast } from '../ui.js';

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
          <span></span>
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
      <button class="v2-set-row clickable" id="st-verify">
        <span class="v2-set-ic" style="background:#e0f2fe">☑️</span>
        <span class="v2-set-txt">
          <b>Verify profile</b>
          <small>${cfg.verifyStatus === 'pending' ? 'Application submitted — pending review' : 'Apply for the verified badge'}</small>
        </span>
        <span class="v2-chev">›</span>
      </button>
    </div>

    <div class="v2-sec-lbl">Privacy</div>
    <div class="v2-card v2-list-card">
      ${pSwitch('messages_from_non_friends', '💬', '#dbeafe', 'Messages from non-friends', "Let people who aren't your friend message you.")}
      ${pSwitch('tagging_from_coin_transfers', '🏷️', '#fef3c7', 'Tagging from coin transfers', 'Allow mentors and merchants to tag you by sending coins.')}
      ${pSwitch('mentions_in_posts', '@', '#ede9fe', 'Mentions in posts & comments', 'Allow anyone (not just friends) to @mention you.')}
      ${pSwitch('show_joined_chatrooms', '🚪', '#ccfbf1', 'Show joined chatrooms on profile', "Display the rooms you're currently in on your profile.")}
    </div>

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

    <div class="v2-sec-lbl">Account</div>
    <div class="v2-card v2-del-card">
      <div class="v2-del-head">
        <span class="v2-set-ic" style="background:#fee2e2">🗑️</span>
        <b>Delete Account</b>
      </div>
      <p class="v2-del-txt">Delete your mig33 account and your content. It is hidden straight away and erased for good 7 days later — logging back in during those 7 days cancels it.</p>
      <button class="v2-del-btn" id="st-del-acc">🗑️ ${sec.delete_requested_at ? 'Cancel scheduled deletion' : 'Delete my account'}</button>
    </div>
  `;

  $('#st-notif', body).onclick = () => openTab('notif_settings');
  $('#st-verify', body).onclick = openVerifyModal;
  $('#st-appear', body).onclick = openAppearanceModal;
  $('#st-night', body).onchange = (e) => {
    setThemePref(e.target.checked ? 'dark' : 'light');
  };
  $$('[data-acc]', body).forEach((b) => (b.onclick = () => {
    setAccentPref(b.dataset.acc);
    paint();
  }));
  $$('[data-priv]', body).forEach((inp) => (inp.onchange = async () => {
    const k = inp.dataset.priv;
    cfg.privacy[k] = inp.checked;
    try { await api.patch('/community/settings', { privacy: { [k]: inp.checked } }); }
    catch (e) { toast(e.message, 'err'); }
  }));

  $('#st-2fa', body).onclick = async () => {
    const next = !cfg.security.two_factor_enabled;
    try {
      await api.patch('/community/settings', { security: { two_factor_enabled: next } });
      cfg.security.two_factor_enabled = next;
      toast(next ? 'Two-factor authentication enabled!' : 'Two-factor authentication disabled', 'ok');
      paint();
    } catch (e) { toast(e.message, 'err'); }
  };

  $('#st-mpin', body).onclick = openMpinModal;
  $('#st-secq', body).onclick = openSecQuestionModal;
  $('#st-pw', body).onclick = openPasswordModal;
  $('#st-blocked', body).onclick = openBlockedModal;
  $('#st-eula', body).onclick = () => showLegalModal('Terms of Use (EULA)', 'mig33 has zero tolerance for harassment, scams, impersonation, hate speech, or illegal content. Accounts violating community rules may be muted or permanently suspended.');
  $('#st-priv', body).onclick = () => showLegalModal('Privacy Policy', 'mig33 stores only your account profile, messages in private DMs, virtual items, and preferences needed to operate chatrooms, games, and alerts. We never sell your personal data.');
  $('#st-del-acc', body).onclick = async () => {
    if (cfg.security.delete_requested_at) {
      await api.patch('/community/settings', { security: { delete_requested_at: null } });
      cfg.security.delete_requested_at = null;
      toast('Account deletion cancelled', 'ok');
      paint();
      return;
    }
    if (!confirm('Schedule your mig33 account for deletion in 7 days? Logging back in cancels it.')) return;
    const now = new Date().toISOString();
    await api.patch('/community/settings', { security: { delete_requested_at: now } });
    cfg.security.delete_requested_at = now;
    toast('Deletion scheduled (7-day grace window)', 'ok');
    paint();
  };
}

function openVerifyModal() {
  modal('Verify Profile', `
    <p class="muted" style="font-size:13px;margin:0 0 10px">Tell the mig33 team why you are applying for a verified community badge.</p>
    <div class="field"><label>Reason / Community Role</label><textarea id="vf-reason" rows="3" placeholder="e.g. Room owner, tournament host, long-time mig33 member…"></textarea></div>
    <div class="row"><button class="btn-ghost" data-close style="flex:1">Cancel</button><button class="btn-primary" id="vf-go" style="flex:1">Submit Application</button></div>`, (bg, close) => {
    $('#vf-go', bg).onclick = async () => {
      try {
        await api.post('/community/verify-request', { reason: $('#vf-reason', bg).value.trim() });
        cfg.verifyStatus = 'pending';
        toast('Verification request submitted!', 'ok');
        close();
        paint();
      } catch (e) { toast(e.message, 'err'); }
    };
  });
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
    <div class="row">
      <button class="btn-ghost" data-close style="flex:1">Cancel</button>
      ${cfg.hasTransferPin ? '<button class="btn-danger" id="mp-off" style="flex:1">Disable</button>' : ''}
      <button class="btn-primary" id="mp-go" style="flex:1">Save MPIN</button>
    </div>`, (bg, close) => {
    $('#mp-go', bg).onclick = async () => {
      try {
        await api.post('/credits/pin', { currentPassword: $('#mp-pw', bg).value, pin: $('#mp-pin', bg).value.trim() });
        cfg.hasTransferPin = true;
        await refreshMe();
        toast('MPIN saved!', 'ok');
        close();
        paint();
      } catch (e) { toast(e.message, 'err'); }
    };
    const offBtn = $('#mp-off', bg);
    if (offBtn) {
      offBtn.onclick = async () => {
        try {
          await api.post('/credits/pin', { currentPassword: $('#mp-pw', bg).value, disable: true });
          cfg.hasTransferPin = false;
          await refreshMe();
          toast('MPIN disabled', 'ok');
          close();
          paint();
        } catch (e) { toast(e.message, 'err'); }
      };
    }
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
    <div class="row"><button class="btn-ghost" data-close style="flex:1">Cancel</button><button class="btn-primary" id="sq-go" style="flex:1">Save</button></div>`, (bg, close) => {
    $('#sq-go', bg).onclick = async () => {
      const a = $('#sq-a', bg).value.trim();
      if (a.length < 2) return toast('Enter an answer', 'err');
      try {
        await api.patch('/community/settings', { security: { security_question: $('#sq-q', bg).value, security_answer_set: true } });
        cfg.security.security_answer_set = true;
        toast('Security question saved!', 'ok');
        close();
        paint();
      } catch (e) { toast(e.message, 'err'); }
    };
  });
}

function openPasswordModal() {
  modal('Change Password', `
    <div class="field"><label>Current Password</label><input id="cp-old" type="password"/></div>
    <div class="field"><label>New Password (min 6 chars)</label><input id="cp-new" type="password" minlength="6"/></div>
    <div class="row"><button class="btn-ghost" data-close style="flex:1">Cancel</button><button class="btn-primary" id="cp-go" style="flex:1">Update Password</button></div>`, (bg, close) => {
    $('#cp-go', bg).onclick = async () => {
      try {
        await api.patch('/users/me/password', { currentPassword: $('#cp-old', bg).value, newPassword: $('#cp-new', bg).value });
        toast('Password updated!', 'ok');
        close();
      } catch (e) { toast(e.message, 'err'); }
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
            <div class="v2-fr-mid"><b>@${esc(u.username)}</b></div>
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
