// mivoo portrait avatars: renderer and maker. The art lives in avatar-parts.js.
import { api } from './api.js';
import { PARTS, COLORS, CATEGORIES, find, toPersona, renderAvatarSvg } from './avatar-svg.js';
import { State, renderRailUser } from './app.js';
import { $, $$, esc, toast } from './ui.js';

export { toPersona, renderAvatarSvg };

export async function mountAvatarMaker(host, { onSaved } = {}) {
  let owned = new Set();
  try {
    const cat = await api.get('/store/catalog');
    owned = new Set(cat.owned?.avatarItems || []);
  } catch {}

  const draft = toPersona(State.me?.avatar);
  draft.type = 'persona';
  let cat = 'skin';
  const locked = (o) => o.store && !owned.has(o.store);

  const paint = () => {
    const swatches = COLORS[cat];
    const choices = swatches
      ? swatches.map(([id, hex]) => `
          <button type="button" class="pa-swatch ${draft[cat] === id ? 'on' : ''}" data-pick="${id}" style="background:${hex}" aria-label="${id}"></button>`).join('')
      : PARTS[cat].map((o) => `
          <button type="button" class="pa-tile ${draft[cat] === o.id ? 'on' : ''}" data-pick="${o.id}">
            ${renderAvatarSvg({ ...draft, [cat]: o.id })}
            <span>${esc(o.label)}</span>
            ${locked(o) ? '<i class="pa-lock">🔒</i>' : ''}
          </button>`).join('');
    const scrollX = $('.pa-tabs', host)?.scrollLeft || 0;
    host.innerHTML = `
      <div class="pa-maker">
        <div class="pa-stage">
          <div class="pa-preview">${renderAvatarSvg(draft)}</div>
          <div class="pa-actions">
            <button type="button" class="btn-ghost" data-shuffle>Shuffle</button>
            <button type="button" class="btn-primary" data-save>Save avatar</button>
          </div>
        </div>
        <div class="pa-tabs" role="tablist">
          ${CATEGORIES.map(([key, label]) => `<button type="button" role="tab" class="pa-tab ${key === cat ? 'on' : ''}" data-cat="${key}">${label}</button>`).join('')}
        </div>
        <div class="${swatches ? 'pa-swatches' : 'pa-grid'}">${choices}</div>
      </div>`;
    $('.pa-tabs', host).scrollLeft = scrollX;

    $$('[data-cat]', host).forEach((b) => (b.onclick = () => { cat = b.dataset.cat; paint(); }));
    $$('[data-pick]', host).forEach((b) => (b.onclick = () => {
      const option = !COLORS[cat] && find(cat, b.dataset.pick);
      if (option && locked(option)) return toast('Unlock this in the Store → Wardrobe', 'err');
      draft[cat] = b.dataset.pick;
      paint();
    }));
    $('[data-shuffle]', host).onclick = () => {
      const any = (list) => list[Math.floor(Math.random() * list.length)];
      for (const key of Object.keys(COLORS)) draft[key] = any(COLORS[key])[0];
      for (const key of Object.keys(PARTS)) draft[key] = any(PARTS[key].filter((o) => !locked(o))).id;
      paint();
    };
    $('[data-save]', host).onclick = async () => {
      try {
        const { user } = await api.patch('/users/me', { avatar: draft });
        State.me = user;
        renderRailUser();
        document.dispatchEvent(new CustomEvent('mik:me-updated'));
        toast('Avatar saved', 'ok');
        onSaved?.(user);
      } catch (e) { toast(e.message, 'err'); }
    };
  };

  paint();
}
