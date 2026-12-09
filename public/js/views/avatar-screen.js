// Full-Screen Avatar Maker — exact layout & controls from Screenshot 2, powered by mig33 Chibi SVG engine.
import { api } from '../api.js';
import { State, renderRailUser } from '../app.js';
import { Tabs } from '../tabs.js';
import { DEFAULT_CHIBI, PARTS, SKINS, renderChibiSvg } from '../avatar-maker.js';
import { $, $$, esc, toast } from '../ui.js';

const MAIN_CATS = [
  { id: 'face',   label: 'Face',   subs: [['eyes', 'Eyes'], ['brows', 'Eyebrows'], ['nose', 'Nose'], ['mouth', 'Mouth'], ['hair', 'Headgear'], ['skin', 'Skin']] },
  { id: 'top',    label: 'Top',    subs: [['top', 'Tops'], ['acc', 'Accessories']] },
  { id: 'bottom', label: 'Bottom', subs: [['bottom', 'Bottoms'], ['shoes', 'Shoes']] },
  { id: 'full',   label: 'Full',   subs: [['outfit', 'Full Outfits']] },
  { id: 'scene',  label: 'Scene',  subs: [['scene', 'Scenes']] },
];

export async function renderAvatarMakerScreen(root) {
  let owned = new Set();
  try {
    const cat = await api.get('/store/catalog');
    owned = new Set(cat.owned?.avatarItems || []);
  } catch {}

  const cur = State.me?.avatar?.type === 'chibi' ? State.me.avatar : {};
  const draft = { ...DEFAULT_CHIBI, ...cur, type: 'chibi' };
  let mainCat = 'face';
  let subPart = 'eyes';
  let packFilter = 'all'; // all | basics

  const paint = () => {
    const catObj = MAIN_CATS.find((c) => c.id === mainCat) || MAIN_CATS[0];
    if (!catObj.subs.some(([k]) => k === subPart)) subPart = catObj.subs[0][0];

    let items = subPart === 'skin'
      ? Object.entries(SKINS).map(([id, s]) => ({ id, label: s.name }))
      : (PARTS[subPart] || []);
    if (packFilter === 'basics') items = items.filter((it) => !it.store);

    root.innerHTML = `
      <div class="v2-sub-shell">
        <div class="v2-sub-header">
          <div class="v2-sh-row">
            <button class="v2-back-btn" id="av-back" aria-label="Back">←</button>
            <h2>Avatar Maker</h2>
            <div class="flex" style="gap:6px">
              <button class="v2-sh-act" id="av-rand" title="Randomize">↻</button>
              <button class="v2-sh-act" id="av-save" title="Save avatar">✓</button>
              <button class="v2-sh-act" data-open-drawer title="Menu">☰</button>
            </div>
          </div>
        </div>

        <div class="v2-page v2-sub-body v2-av-page">
          <div class="v2-av-preview-wrap">
            <div class="v2-av-stage">${renderChibiSvg(draft)}</div>
          </div>

          <div class="v2-av-seg">
            ${MAIN_CATS.map((c) => `
              <button class="v2-av-seg-btn ${c.id === mainCat ? 'active' : ''}" data-mcat="${c.id}">${c.label}</button>`).join('')}
          </div>

          ${catObj.subs.length > 1 ? `
          <div class="v2-chip-scroll">
            ${catObj.subs.map(([k, lbl]) => `
              <button class="v2-fchip ${k === subPart ? 'active' : ''}" data-spart="${k}">${lbl}</button>`).join('')}
          </div>` : ''}

          <div class="v2-chip-scroll" style="margin-top:6px">
            <button class="v2-fchip ${packFilter === 'all' ? 'active' : ''}" data-pk="all">⊞ All packs</button>
            <button class="v2-fchip ${packFilter === 'basics' ? 'active' : ''}" data-pk="basics">🗃 Basics</button>
          </div>

          <div class="v2-av-grid">
            ${items.map((it) => {
              const locked = it.store && !owned.has(it.store);
              const selected = draft[subPart] === it.id;
              return `
                <button class="v2-av-tile ${selected ? 'selected' : ''} ${locked ? 'locked' : ''}" data-pick="${esc(it.id)}" data-locked="${locked ? esc(it.store) : ''}">
                  ${selected ? '<span class="v2-av-chk">✓</span>' : ''}
                  ${locked ? '<span class="v2-av-lock">🔒</span>' : ''}
                  <div class="v2-av-thumb">
                    ${it.id === 'none'
                      ? '<span class="v2-av-none">⊘</span>'
                      : renderChibiSvg({ ...draft, [subPart]: it.id })}
                  </div>
                  <span class="v2-av-lbl">${esc(it.label)}</span>
                </button>`;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    $('#av-back', root).onclick = () => Tabs.goBack();
    $('#av-rand', root).onclick = () => {
      const pick = (arr) => {
        const free = arr.filter((x) => !x.store || owned.has(x.store));
        return free[Math.floor(Math.random() * free.length)].id;
      };
      draft.skin = Object.keys(SKINS)[Math.floor(Math.random() * 4)];
      draft.eyes = pick(PARTS.eyes);
      draft.brows = pick(PARTS.brows);
      draft.nose = pick(PARTS.nose);
      draft.mouth = pick(PARTS.mouth);
      draft.hair = pick(PARTS.hair);
      draft.top = pick(PARTS.top);
      draft.bottom = pick(PARTS.bottom);
      draft.shoes = pick(PARTS.shoes);
      draft.outfit = 'none';
      draft.acc = pick(PARTS.acc);
      draft.scene = pick(PARTS.scene);
      paint();
    };
    $('#av-save', root).onclick = async () => {
      try {
        const { user } = await api.patch('/users/me', { avatar: draft });
        State.me = user;
        renderRailUser();
        document.dispatchEvent(new CustomEvent('mik:me-updated'));
        toast('Avatar saved! ✨', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    };

    $$('[data-mcat]', root).forEach((b) => (b.onclick = () => { mainCat = b.dataset.mcat; paint(); }));
    $$('[data-spart]', root).forEach((b) => (b.onclick = () => { subPart = b.dataset.spart; paint(); }));
    $$('[data-pk]', root).forEach((b) => (b.onclick = () => { packFilter = b.dataset.pk; paint(); }));
    $$('[data-pick]', root).forEach((b) => (b.onclick = () => {
      if (b.dataset.locked) return toast('Unlock this item in Store → Wardrobe!', 'err');
      draft[subPart] = b.dataset.pick;
      if (subPart === 'top' || subPart === 'bottom') draft.outfit = 'none';
      paint();
    }));
  };

  paint();
}
