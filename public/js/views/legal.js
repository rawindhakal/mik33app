import { api } from '../api.js';
import { $, esc, fmtDate } from '../ui.js';
import { Tabs } from '../tabs.js';

let cachedLegal = null;

async function fetchLegal(force = false) {
  if (cachedLegal && !force) return cachedLegal;
  try {
    cachedLegal = await api.get('/community/legal');
  } catch {
    cachedLegal = {
      terms: 'mig33 has zero tolerance for harassment, scams, impersonation, hate speech, or illegal content. Accounts violating community rules may be muted or permanently suspended.',
      privacy: 'mig33 stores only your account profile, messages in private DMs, virtual items, and preferences needed to operate chatrooms, games, and alerts. We never sell your personal data.',
      updatedAt: null,
    };
  }
  return cachedLegal;
}

function renderLegalDoc(root, kind) {
  const isTerms = kind === 'terms';
  const title = isTerms ? 'Terms of Use (EULA)' : 'Privacy Policy';
  const subtitle = isTerms ? 'Community rules & acceptable use' : 'How mig33 handles your data';
  const icon = isTerms ? '📜' : '🛡️';

  root.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="lg-back" aria-label="Back">←</button>
          <h2>${title}</h2>
        </div>
      </div>
      <div class="v2-page v2-sub-body" id="lg-body"><div class="v2-empty">Loading…</div></div>
    </div>`;
  $('#lg-back', root).onclick = () => Tabs.goBack();

  fetchLegal(true).then((doc) => {
    const bodyText = isTerms ? doc.terms : doc.privacy;
    const updated = doc.updatedAt ? `Last updated: ${fmtDate(doc.updatedAt)}` : subtitle;
    $('#lg-body', root).innerHTML = `
      <div class="v2-card" style="padding:18px 16px">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">
          <span class="v2-set-ic" style="background:rgba(123,77,255,.12)">${icon}</span>
          <div>
            <b style="display:block;font-size:15.5px">${title}</b>
            <small class="muted">${esc(updated)}</small>
          </div>
        </div>
        <div style="font-size:13.8px;line-height:1.62;white-space:pre-wrap;color:var(--ink)">${esc(bodyText || '')}</div>
        <p><a href="/child-safety.html" target="_blank" rel="noopener">Child safety standards</a></p>
      </div>`;
  });
}

export function renderTerms(root) {
  renderLegalDoc(root, 'terms');
}

export function renderPrivacy(root) {
  renderLegalDoc(root, 'privacy');
}
