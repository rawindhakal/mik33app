// User-to-User Credit Transfer (daily cap, no cash value) + Mandatory MPIN safety.
import { api } from '../api.js';
import { State, refreshMe } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, esc, modal, fmtDate } from '../ui.js';

function statusBox(box, msg, ok = false) {
  if (!box) return;
  box.textContent = msg;
  box.style.display = 'block';
  box.style.color = ok ? '#15803d' : '#dc2626';
  box.style.background = ok ? 'rgba(34,197,94,.12)' : 'rgba(239,68,68,.10)';
  box.style.padding = '8px 11px';
  box.style.borderRadius = '10px';
  box.style.fontSize = '12.5px';
  box.style.fontWeight = '600';
}

function buildTransferCardHtml(prefill = '') {
  const bal = (State.me?.mikCredit ?? 0).toLocaleString();
  const hasPin = Boolean(State.me?.hasTransferPin);
  return `
    <div class="v2-card" style="padding:16px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px">
        <div>
          <b style="font-size:15.5px">Send migCredit</b>
          <div class="muted" style="font-size:12px">Daily limit applies · MPIN protected · no cash value</div>
        </div>
        <span class="drw-credit-pill" id="xf-bal">💳 ${bal}</span>
      </div>

      ${!hasPin ? `
      <div class="v2-card" style="background:rgba(245,158,11,.10);border:1px solid rgba(245,158,11,.35);padding:12px;margin-bottom:12px">
        <b style="display:block;font-size:13px;color:#b45309;margin-bottom:4px">🔒 Set your 4–6 digit MPIN first</b>
        <div class="muted" style="font-size:12px;margin-bottom:8px">For account safety, every credit transfer requires your MPIN.</div>
        <div class="field"><label>Account Password</label><input id="xf-setup-pw" type="password" placeholder="Enter your password"/></div>
        <div class="field"><label>Choose 4–6 Digit MPIN</label><input id="xf-setup-pin" type="password" inputmode="numeric" maxlength="6" placeholder="e.g. 1234"/></div>
        <div id="xf-setup-msg" style="display:none;margin-bottom:8px"></div>
        <button class="btn-primary" id="xf-setup-btn" style="width:100%">Save MPIN</button>
      </div>` : ''}

      <div class="field">
        <label>Recipient Username</label>
        <input id="xf-to" value="${esc(prefill)}" placeholder="e.g. alex99" autocomplete="off"/>
      </div>
      <div class="field">
        <label>Amount (migCredit · No Limit)</label>
        <input id="xf-amt" type="number" min="1" step="1" placeholder="Enter amount e.g. 5000"/>
      </div>
      <div class="field">
        <label>🔒 Enter 4–6 Digit MPIN</label>
        <input id="xf-pin" type="password" inputmode="numeric" maxlength="6" placeholder="Your MPIN" ${!hasPin ? 'disabled' : ''}/>
      </div>
      <div id="xf-msg" style="display:none;margin-bottom:10px"></div>
      <button class="btn-primary" id="xf-send" style="width:100%" ${!hasPin ? 'disabled' : ''}>Transfer Credits</button>
    </div>`;
}

function wireTransferCard(scope, onSuccess) {
  const setupBtn = $('#xf-setup-btn', scope);
  if (setupBtn) {
    setupBtn.onclick = async () => {
      const box = $('#xf-setup-msg', scope);
      const currentPassword = $('#xf-setup-pw', scope).value;
      const pin = $('#xf-setup-pin', scope).value.trim();
      if (!/^\d{4,6}$/.test(pin)) return statusBox(box, 'MPIN must be 4 to 6 digits.');
      setupBtn.disabled = true;
      try {
        await api.post('/credits/pin', { currentPassword, pin });
        State.me.hasTransferPin = true;
        await refreshMe();
        if (onSuccess) onSuccess();
      } catch (e) {
        statusBox(box, e.message);
      } finally {
        setupBtn.disabled = false;
      }
    };
  }

  const sendBtn = $('#xf-send', scope);
  if (sendBtn) {
    sendBtn.onclick = async () => {
      const box = $('#xf-msg', scope);
      const username = $('#xf-to', scope).value.trim().replace(/^@/, '');
      const amount = Number($('#xf-amt', scope).value);
      const pin = $('#xf-pin', scope).value.trim();
      if (!username) return statusBox(box, 'Enter a recipient username.');
      if (!Number.isInteger(amount) || amount < 1) return statusBox(box, 'Enter a valid positive amount.');
      if (!/^\d{4,6}$/.test(pin)) return statusBox(box, 'Enter your 4–6 digit MPIN.');
      sendBtn.disabled = true;
      try {
        const res = await api.post('/credits/transfer', { username, amount, pin });
        State.me.mikCredit = res.mikCredit;
        const balEl = $('#xf-bal', scope);
        if (balEl) balEl.textContent = `💳 ${(res.mikCredit ?? 0).toLocaleString()}`;
        $('#xf-amt', scope).value = '';
        $('#xf-pin', scope).value = '';
        statusBox(box, `Sent ${amount.toLocaleString()} migCredit to @${res.to?.username || username}!`, true);
        await refreshMe();
        if (onSuccess) onSuccess(res);
      } catch (e) {
        statusBox(box, e.message);
      } finally {
        sendBtn.disabled = false;
      }
    };
  }
}

export function openTransferModal(prefill = '') {
  modal('Transfer Credits', buildTransferCardHtml(prefill), (bg, close) => {
    wireTransferCard(bg, (res) => {
      if (!res) {
        close();
        openTransferModal(prefill);
      }
    });
  });
}

export async function renderTransfer(root) {
  root.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="xf-back" aria-label="Back">←</button>
          <h2>Transfer Credits</h2>
          <button class="v2-sh-act" data-open-drawer title="Menu">☰</button>
        </div>
      </div>
      <div class="v2-page v2-sub-body" id="xf-body">
        ${buildTransferCardHtml()}
        <div class="v2-sec-head" style="margin-top:14px"><h3>Recent Transfers</h3></div>
        <div class="v2-card v2-list-card" id="xf-hist"><div class="v2-empty">Loading history…</div></div>
      </div>
    </div>`;
  $('#xf-back', root).onclick = () => Tabs.goBack();
  wireTransferCard(root, () => renderTransfer(root));

  try {
    const { history = [] } = await api.get('/credits/history');
    const histEl = $('#xf-hist', root);
    if (!histEl) return;
    histEl.innerHTML = history.length
      ? history.slice(0, 20).map((h) => `
          <div class="v2-fr-row">
            <div class="v2-fr-mid">
              <b>${h.senderId === State.me.id ? `Sent to @${esc(h.toUsername)}` : `Received from @${esc(h.fromUsername)}`}</b>
              <small>${fmtDate(h.createdAt)}</small>
            </div>
            <b style="color:${h.senderId === State.me.id ? '#dc2626' : '#16a34a'}">${h.senderId === State.me.id ? '-' : '+'}${Number(h.amount || 0).toLocaleString()}</b>
          </div>`).join('')
      : '<div class="v2-empty">No transfers yet.</div>';
  } catch {}
}
