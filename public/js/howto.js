// "How to play" guides for every game. The text lives in /howto.json, which the Android app reads too.
import { $, $$, esc, modal } from './ui.js';

let cache = null;
const load = async () => (cache ||= (await (await fetch('/howto.json')).json()).games);

/** Opens one game's guide (by id), or the list of games (optionally only one group). */
export async function openHowTo(id = '', group = '') {
  let games;
  try { games = await load(); } catch { cache = null; return; }
  const g = games.find((x) => x.id === id);
  if (g) {
    return modal(`${g.icon} ${g.name}`, `<div class="ht"><p class="ht-goal">🎯 ${esc(g.goal)}</p><ol>${g.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol><p class="ht-win">🏆 ${esc(g.win)}</p>
      <div class="row"><button class="btn-ghost" data-all style="flex:1">All games</button><button class="btn-primary" data-close style="flex:1">Got it</button></div></div>`,
    (bg, close) => { $('[data-all]', bg).onclick = () => { close(); openHowTo('', group); }; });
  }
  const list = games.filter((x) => !group || x.group === group);
  const groups = [...new Set(list.map((x) => x.group))];
  modal('❓ How to play', `<div class="ht">${groups.map((n) => `<h4>${esc(n)}</h4><div class="ht-list">${list.filter((x) => x.group === n).map((x) => `<button type="button" data-ht="${x.id}"><span>${x.icon}</span>${esc(x.name)}</button>`).join('')}</div>`).join('')}
    <div class="row"><button class="btn-ghost" data-close style="flex:1">Close</button></div></div>`,
  (bg, close) => { $$('[data-ht]', bg).forEach((b) => (b.onclick = () => { close(); openHowTo(b.dataset.ht, group); })); });
}
