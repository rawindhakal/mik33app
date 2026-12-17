// Profile add-ons: badge shelf and the Ask-me-anything box.
import { api } from './api.js';
import { State } from './app.js';
import { $, $$, esc } from './ui.js';

export function profileExtrasSection() {
  return '<section class="pf-card pf-extras" data-extras></section>';
}

export async function loadProfileExtras(root, userId) {
  const host = $('[data-extras]', root);
  if (!host) return;
  const mine = userId === State.me?.id;
  let ach, qa;
  try { [ach, qa] = await Promise.all([api.get(`/engage/achievements?userId=${userId}`), api.get(`/engage/qa/${userId}`)]); } catch { return; }
  if (!host.isConnected) return;
  const earned = ach.badges.filter((b) => b.earned);
  const say = (text, bad) => { const m = $('[data-qmsg]', host); if (m) { m.className = `lg-msg ${bad ? 'bad' : 'ok'}`; m.textContent = text; } };
  const paint = () => {
    host.innerHTML = `
      <h4>Badges <small>${ach.earned}/${ach.total}</small></h4>
      <div class="pf-badges">${earned.length ? earned.map((b) => `<span title="${esc(b.name)}">${b.icon}</span>`).join('') : '<p class="pf-empty">No badges yet</p>'}</div>
      <h4 style="margin-top:12px">Ask me anything</h4>
      ${mine ? '' : '<div class="pf-ask"><input data-q maxlength="280" placeholder="Ask a question…"/><label><input type="checkbox" data-anon checked/> anonymous</label><button class="btn-primary btn-sm" data-ask>Ask</button></div>'}
      <div data-qmsg class="lg-msg"></div>
      <div class="pf-qa">${qa.questions.map((q) => `<div class="pf-q" data-qid="${q.id}"><b>Q: ${esc(q.question)}</b>${q.from ? `<small> — @${esc(q.from)}</small>` : ''}
        ${q.answer ? `<p>${esc(q.answer)}</p>` : mine ? '<div class="pf-ans"><input data-a maxlength="500" placeholder="Write your answer"/><button class="btn-primary btn-sm" data-send>Reply</button><button class="btn-ghost btn-sm" data-del>✕</button></div>' : ''}</div>`).join('') || `<p class="pf-empty">${mine ? 'No questions yet — share your profile!' : 'No answered questions yet'}</p>`}</div>`;
    $('[data-ask]', host)?.addEventListener('click', async () => {
      try {
        await api.post(`/engage/qa/${userId}`, { question: $('[data-q]', host).value, anonymous: $('[data-anon]', host).checked });
        $('[data-q]', host).value = '';
        say('Question sent! They will see it in their Ask box.');
      } catch (e) { say(e.message, true); }
    });
    $$('[data-qid]', host).forEach((row) => {
      const id = row.dataset.qid;
      $('[data-send]', row)?.addEventListener('click', async () => {
        try { await api.post(`/engage/qa/answer/${id}`, { answer: $('[data-a]', row).value }); qa = await api.get(`/engage/qa/${userId}`); paint(); }
        catch (e) { say(e.message, true); }
      });
      $('[data-del]', row)?.addEventListener('click', async () => {
        try { await api.del(`/engage/qa/${id}`); qa = await api.get(`/engage/qa/${userId}`); paint(); } catch {}
      });
    });
  };
  paint();
}
