// The story camera: opens straight into a live camera with filters and effects, then stickers,
// text and drawing on the picture. Everything you see is baked into the shared photo, except the
// poll / question / slider sticker, which stays interactive.
import { api } from './api.js';
import { el, toast } from './ui.js';
import { icon } from './icons.js';
import { FILTERS, painter } from './camera.js';
import { uploadPhoto } from './photo.js';
import { EFFECTS, FRAMES, EMOJI, LABELS, COLORS, BACKGROUNDS, drawEffect, drawFrame, drawItem, drawStrokes } from './story-art.js';

const PW = 720, PH = 1280; // preview
const OW = 1080, OH = 1920; // shared picture

const myPosition = () => new Promise((resolve) => {
  if (!navigator.geolocation) return resolve(null);
  navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }), () => resolve(null), { timeout: 8000, maximumAge: 300000 });
});

function pickFile() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => resolve(input.files?.[0] || null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

/** Resolves true when a story was posted. */
export function openStoryStudio() {
  return new Promise((resolve) => {
    const box = el(`<div class="st" role="dialog" aria-label="New story">
      <div class="st-stage">
        <canvas class="st-view" width="${PW}" height="${PH}"></canvas>
        <div class="st-hint"></div>
        <div class="st-count"></div>
        <div class="st-trash hidden">${icon('trash', 24)}</div>
        <div class="st-top">
          <button type="button" data-a="close" aria-label="Close">${icon('close', 22)}</button>
          <div class="st-tools cam-only">
            <button type="button" data-a="flash" aria-label="Flash">⚡</button>
            <button type="button" data-a="timer" aria-label="Timer">⏱</button>
            <button type="button" data-a="flip" aria-label="Switch camera">${icon('flip', 22)}</button>
          </div>
          <div class="st-tools edit-only">
            <button type="button" data-a="text" aria-label="Add text">Aa</button>
            <button type="button" data-a="stickers" aria-label="Stickers">${icon('smile', 22)}</button>
            <button type="button" data-a="draw" aria-label="Draw">${icon('edit', 22)}</button>
            <button type="button" data-a="where" aria-label="Add my location">${icon('pin', 22)}</button>
          </div>
        </div>
      </div>
      <div class="st-panel">
        <div class="st-row st-tabs"><button type="button" data-tab="filter" class="on">Filters</button><button type="button" data-tab="effect">Effects</button><button type="button" data-tab="frame">Frames</button></div>
        <div class="st-row st-choices"></div>
        <div class="st-actions cam-only">
          <button type="button" data-a="gallery" aria-label="Choose from gallery">${icon('image', 24)}</button>
          <button type="button" data-a="shoot" class="st-shutter" aria-label="Take photo"></button>
          <button type="button" data-a="write" aria-label="Text story">Aa</button>
        </div>
        <div class="st-actions edit-only">
          <button type="button" data-a="retake" aria-label="Back to camera">${icon('refresh', 24)}</button>
          <button type="button" data-a="share" class="st-share">Your story ➤</button>
          <button type="button" data-a="save" aria-label="Save to device">⬇</button>
        </div>
      </div>
      <div class="st-sheet hidden"></div>
    </div>`);
    document.body.appendChild(box);
    const view = box.querySelector('.st-view');
    const ctx = view.getContext('2d');
    const hint = box.querySelector('.st-hint');
    const sheet = box.querySelector('.st-sheet');
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    const gl = document.createElement('canvas');
    const paint = painter(gl);

    const s = {
      mode: 'camera', facing: 'user', filter: 0, effect: 'None', frame: 'None', tab: 'filter',
      still: null, bg: null, items: [], strokes: [], drawing: false, color: COLORS[0],
      timer: 0, flash: false, zoom: 1, sticker: null, spot: null, busy: false,
    };
    let stream = null, frame = 0, done = false, filtered = '';

    const stop = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; };
    const finish = (posted) => { done = true; cancelAnimationFrame(frame); stop(); box.remove(); resolve(posted); };

    // Fill the target with the source, cropping the sides or the top and bottom.
    const cover = (c, src, sw, sh, W, H) => {
      const k = Math.max(W / sw, H / sh);
      c.drawImage(src, (W - sw * k) / 2, (H - sh * k) / 2, sw * k, sh * k);
    };

    function render(c, W, H, t, forExport) {
      const f = FILTERS[s.filter];
      c.fillStyle = '#05070b';
      c.fillRect(0, 0, W, H);
      if (s.bg) {
        const g = c.createLinearGradient(0, 0, W, H);
        g.addColorStop(0, s.bg[0]);
        g.addColorStop(1, s.bg[1]);
        c.fillStyle = g;
        c.fillRect(0, 0, W, H);
      } else if (s.still) {
        // A still only needs filtering again when the filter changes.
        if (filtered !== f.name) { paint(s.still, s.still.width, s.still.height, f, false); filtered = f.name; }
        cover(c, gl, gl.width, gl.height, W, H);
      } else if (video.readyState >= 2 && video.videoWidth) {
        paint(video, video.videoWidth, video.videoHeight, f, s.facing === 'user');
        filtered = '';
        cover(c, gl, gl.width, gl.height, W, H);
      }
      drawEffect(c, s.effect, W, H, t);
      drawFrame(c, s.frame, W, H);
      drawStrokes(c, s.strokes, W, H);
      // The interactive sticker is drawn by the story viewer, not burnt into the picture.
      for (const item of s.items) if (!forExport || item.type !== 'card') drawItem(c, item, W, H);
    }
    const loop = (now) => { if (done) return; render(ctx, PW, PH, now / 1000); frame = requestAnimationFrame(loop); };

    function choices() {
      const list = s.tab === 'filter' ? FILTERS.map((f) => f.name) : s.tab === 'effect' ? EFFECTS : FRAMES;
      const on = s.tab === 'filter' ? FILTERS[s.filter].name : s[s.tab];
      box.querySelector('.st-choices').innerHTML = list.map((n, i) => `<button type="button" data-pick="${i}" class="${n === on ? 'on' : ''}">${n}</button>`).join('');
      box.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === s.tab));
    }

    const setMode = (mode) => { s.mode = mode; box.dataset.mode = mode; };

    async function start() {
      stop();
      hint.textContent = 'Starting camera…';
      try {
        const got = await navigator.mediaDevices.getUserMedia({ video: { facingMode: s.facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (done || s.mode !== 'camera') { got.getTracks().forEach((t) => t.stop()); return; }
        stream = got;
        video.srcObject = got;
        await video.play();
        s.zoom = 1;
        hint.textContent = '';
      } catch {
        hint.textContent = 'No camera access. Pick a photo from your gallery, or write a text story.';
      }
    }

    const toCamera = () => {
      Object.assign(s, { still: null, bg: null, items: [], strokes: [], drawing: false, sticker: null });
      box.querySelector('[data-a="draw"]').classList.remove('on');
      setMode('camera');
      start();
    };
    const toEditor = () => { stop(); hint.textContent = ''; filtered = ''; setMode('edit'); };

    async function shoot() {
      if (!video.videoWidth || s.busy) return;
      s.busy = true;
      const count = box.querySelector('.st-count');
      for (let n = s.timer; n > 0; n--) { count.textContent = n; await new Promise((r) => setTimeout(r, 1000)); }
      count.textContent = '';
      const track = stream?.getVideoTracks()[0];
      const torch = s.flash && track?.getCapabilities?.().torch;
      if (torch) { await track.applyConstraints({ advanced: [{ torch: true }] }).catch(() => {}); await new Promise((r) => setTimeout(r, 450)); }
      else if (s.flash) { box.classList.add('flash'); await new Promise((r) => setTimeout(r, 350)); }
      if (!done && video.videoWidth) {
        const shot = document.createElement('canvas');
        shot.width = video.videoWidth;
        shot.height = video.videoHeight;
        const c = shot.getContext('2d');
        if (s.facing === 'user') { c.translate(shot.width, 0); c.scale(-1, 1); }
        c.drawImage(video, 0, 0);
        s.still = shot;
        toEditor();
      }
      box.classList.remove('flash');
      s.busy = false;
    }

    const add = (item) => s.items.push({ x: 0.5, y: 0.42 + (s.items.length % 5) * 0.09, scale: 1, rot: 0, ...item });
    const closeSheet = () => { sheet.classList.add('hidden'); sheet.innerHTML = ''; };
    const openSheet = (html) => { sheet.innerHTML = html; sheet.classList.remove('hidden'); };

    function textSheet(item) {
      let color = item?.color || COLORS[0];
      let bg = item?.bg || '';
      openSheet(`<div class="st-card"><textarea maxlength="160" rows="3" placeholder="Type something…"></textarea>
        <div class="st-swatches">${COLORS.map((c) => `<button type="button" data-color="${c}" style="background:${c}" aria-label="Colour"></button>`).join('')}</div>
        <div class="st-row"><button type="button" data-bgtoggle>Background</button><button type="button" data-cancel>Cancel</button><button type="button" class="st-ok" data-ok>Done</button></div></div>`);
      const input = sheet.querySelector('textarea');
      input.value = item?.text || '';
      const style = () => { input.style.color = color; input.style.background = bg || 'rgba(0,0,0,.35)'; };
      style();
      input.focus();
      sheet.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.color) { color = b.dataset.color; if (bg) bg = color === '#ffffff' || color === '#fde047' ? '#111827' : '#ffffff'; style(); }
        if ('bgtoggle' in b.dataset) { bg = bg ? '' : color === '#ffffff' || color === '#fde047' ? '#111827' : '#ffffff'; style(); }
        if ('cancel' in b.dataset) closeSheet();
        if ('ok' in b.dataset) {
          const text = input.value.trim();
          if (item) { if (text) Object.assign(item, { text, color, bg }); else s.items.splice(s.items.indexOf(item), 1); }
          else if (text) add({ type: 'text', text, color, bg });
          closeSheet();
        }
      };
    }

    function stickerSheet() {
      openSheet(`<div class="st-card st-stickers">
        <div class="st-labels">${LABELS.map(([t, bg, fg], i) => `<button type="button" data-label="${i}" style="background:${bg};color:${fg}">${t}</button>`).join('')}
          <button type="button" data-time>🕒 Time</button><button type="button" data-date>📅 Date</button></div>
        <div class="st-emoji">${EMOJI.map((e) => `<button type="button" data-emoji="${e}">${e}</button>`).join('')}</div>
        <div class="st-row"><button type="button" data-kind="poll">📊 Poll</button><button type="button" data-kind="ask">❓ Question</button><button type="button" data-kind="slider">😍 Slider</button><button type="button" data-cancel>Close</button></div></div>`);
      sheet.onclick = (e) => {
        if (e.target === sheet) return closeSheet();
        const b = e.target.closest('button');
        if (!b) return;
        const d = b.dataset;
        if (d.kind) return interactiveSheet(d.kind);
        if (d.emoji) add({ type: 'emoji', text: d.emoji });
        if (d.label) { const [text, bg, color] = LABELS[Number(d.label)]; add({ type: 'label', text, bg, color }); }
        if ('time' in d) add({ type: 'label', text: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), bg: '#111827', color: '#fff' });
        if ('date' in d) add({ type: 'label', text: new Date().toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }), bg: '#fff', color: '#111827' });
        closeSheet();
      };
    }

    function interactiveSheet(kind) {
      openSheet(`<div class="st-card"><input data-q maxlength="80" placeholder="Question"/>
        ${kind === 'poll' ? '<input data-o1 maxlength="24" placeholder="Option A"/><input data-o2 maxlength="24" placeholder="Option B"/>' : ''}
        ${kind === 'slider' ? '<input data-e maxlength="2" value="😍"/>' : ''}
        <div class="st-row"><button type="button" data-cancel>Cancel</button><button type="button" class="st-ok" data-ok>Add</button></div></div>`);
      sheet.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if ('ok' in b.dataset) {
          const val = (k) => sheet.querySelector(k)?.value.trim() || '';
          const q = val('[data-q]');
          if (!q) return toast('Write a question first', 'err');
          s.sticker = { t: kind, q, a: val('[data-o1]'), b: val('[data-o2]'), e: val('[data-e]') };
          s.items = s.items.filter((i) => i.type !== 'card');
          add({ type: 'card', text: q, y: 0.68, hint: kind === 'poll' ? `${s.sticker.a || 'Yes'}  ·  ${s.sticker.b || 'No'}` : kind === 'ask' ? 'Type your answer…' : `${s.sticker.e || '😍'} slide` });
        }
        closeSheet();
      };
    }

    async function exportImage() {
      const out = document.createElement('canvas');
      out.width = OW;
      out.height = OH;
      filtered = '';
      render(out.getContext('2d'), OW, OH, performance.now() / 1000, true);
      return out.toDataURL('image/jpeg', 0.85);
    }

    async function share(btn) {
      if (s.busy) return;
      s.busy = true;
      btn.textContent = 'Sharing…';
      try {
        const imageUrl = await uploadPhoto(await exportImage());
        await api.post('/stories', { imageUrl, sticker: s.sticker, ...(s.spot ? { ...s.spot, place: '' } : {}) });
        toast('Added to your story', 'ok');
        finish(true);
      } catch (e) {
        toast(e.message, 'err');
        btn.textContent = 'Your story ➤';
        s.busy = false;
      }
    }

    box.querySelector('.st-top').onclick = box.querySelector('.st-panel').onclick = async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.tab) { s.tab = b.dataset.tab; return choices(); }
      if (b.dataset.pick) {
        const i = Number(b.dataset.pick);
        if (s.tab === 'filter') s.filter = i; else s[s.tab] = (s.tab === 'effect' ? EFFECTS : FRAMES)[i];
        return choices();
      }
      const a = b.dataset.a;
      if (a === 'close') return finish(false);
      if (a === 'flip') { s.facing = s.facing === 'user' ? 'environment' : 'user'; return start(); }
      if (a === 'flash') { s.flash = !s.flash; return b.classList.toggle('on', s.flash); }
      if (a === 'timer') { s.timer = s.timer === 0 ? 3 : s.timer === 3 ? 10 : 0; b.textContent = s.timer ? `${s.timer}s` : '⏱'; return b.classList.toggle('on', !!s.timer); }
      if (a === 'shoot') return shoot();
      if (a === 'retake') return toCamera();
      if (a === 'write') { s.bg = BACKGROUNDS[0]; toEditor(); return textSheet(); }
      if (a === 'text') return textSheet();
      if (a === 'stickers') return stickerSheet();
      if (a === 'draw') { s.drawing = !s.drawing; b.classList.toggle('on', s.drawing); box.classList.toggle('drawing', s.drawing); return showPen(); }
      if (a === 'where') {
        if (s.spot) { s.spot = null; return b.classList.remove('on'); }
        toast('Finding you…');
        s.spot = await myPosition();
        b.classList.toggle('on', !!s.spot);
        return toast(s.spot ? 'Location added (about 1 km)' : 'Could not get your location', s.spot ? 'ok' : 'err');
      }
      if (a === 'gallery') {
        const file = await pickFile();
        if (!file || done) return;
        try { s.still = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { return toast('Could not open that photo', 'err'); }
        return toEditor();
      }
      if (a === 'save') {
        const link = document.createElement('a');
        link.href = await exportImage();
        link.download = 'mig33-story.jpg';
        return link.click();
      }
      if (a === 'share') return share(b);
    };

    function showPen() {
      box.querySelector('.st-pen')?.remove();
      if (!s.drawing) return;
      const bar = el(`<div class="st-pen">${COLORS.map((c) => `<button type="button" data-color="${c}" style="background:${c}" aria-label="Colour"></button>`).join('')}<button type="button" data-undo aria-label="Undo">↶</button></div>`);
      box.querySelector('.st-stage').appendChild(bar);
      bar.onclick = (e) => {
        const d = e.target.closest('button')?.dataset;
        if (d?.color) s.color = d.color;
        else if (d && 'undo' in d) s.strokes.pop();
      };
    }

    // ── fingers: drag stickers (two fingers resize and turn), draw, or swipe to change filter
    const pointers = new Map();
    const trash = box.querySelector('.st-trash');
    let grab = null, pinch = null, stroke = null, swipe = null, lastTap = 0;
    const at = (e) => { const r = view.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    const hit = ([x, y]) => [...s.items].reverse().find((i) => Math.abs(x - i.x) * PW <= i.w / 2 + 12 && Math.abs(y - i.y) * PH <= i.h / 2 + 12);
    const span = () => { const [a, b] = [...pointers.values()]; return { d: Math.hypot(b[0] - a[0], (b[1] - a[1]) * (PH / PW)), a: Math.atan2((b[1] - a[1]) * PH, (b[0] - a[0]) * PW) }; };

    view.addEventListener('pointerdown', (e) => {
      view.setPointerCapture(e.pointerId);
      const p = at(e);
      pointers.set(e.pointerId, p);
      if (pointers.size === 2) {
        const target = grab?.item || s.items.at(-1);
        stroke = swipe = null;
        pinch = { ...span(), item: target, scale: target?.scale || 1, rot: target?.rot || 0, zoom: s.zoom };
        return;
      }
      if (s.drawing) { stroke = { color: s.color, points: [p] }; s.strokes.push(stroke); return; }
      const item = hit(p);
      if (item) grab = { item, from: p, x: item.x, y: item.y, moved: false };
      else swipe = p;
    });
    view.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      const p = at(e);
      pointers.set(e.pointerId, p);
      if (pinch && pointers.size === 2) {
        const now = span(), k = now.d / (pinch.d || 1);
        if (s.mode === 'camera') {
          const track = stream?.getVideoTracks()[0];
          const range = track?.getCapabilities?.().zoom;
          if (range) { s.zoom = Math.max(range.min, Math.min(range.max, pinch.zoom * k)); track.applyConstraints({ advanced: [{ zoom: s.zoom }] }).catch(() => {}); }
        } else if (pinch.item) {
          pinch.item.scale = Math.max(0.35, Math.min(5, pinch.scale * k));
          pinch.item.rot = pinch.rot + now.a - pinch.a;
        }
        return;
      }
      if (stroke) return stroke.points.push(p);
      if (grab) {
        const dx = p[0] - grab.from[0], dy = p[1] - grab.from[1];
        if (Math.abs(dx) + Math.abs(dy) > 0.012) grab.moved = true;
        grab.item.x = grab.x + dx;
        grab.item.y = grab.y + dy;
        trash.classList.toggle('hidden', !grab.moved);
        trash.classList.toggle('over', p[1] > 0.86);
      }
    });
    const up = (e) => {
      const p = at(e);
      pointers.delete(e.pointerId);
      if (pointers.size) return;
      if (grab && !pinch) {
        if (grab.moved && p[1] > 0.86) {
          s.items.splice(s.items.indexOf(grab.item), 1);
          if (grab.item.type === 'card') s.sticker = null;
        } else if (!grab.moved && grab.item.type === 'text') textSheet(grab.item);
      } else if (swipe && !pinch) {
        const dx = p[0] - swipe[0], dy = p[1] - swipe[1];
        if (Math.abs(dx) > 0.18 && Math.abs(dy) < 0.15 && !s.bg) {
          s.filter = (s.filter + (dx < 0 ? 1 : -1) + FILTERS.length) % FILTERS.length;
          s.tab = 'filter';
          choices();
        } else if (s.bg && Math.abs(dx) + Math.abs(dy) < 0.02) {
          s.bg = BACKGROUNDS[(BACKGROUNDS.indexOf(s.bg) + 1) % BACKGROUNDS.length];
        } else if (s.mode === 'camera' && Math.abs(dx) + Math.abs(dy) < 0.02) {
          if (Date.now() - lastTap < 350) { s.facing = s.facing === 'user' ? 'environment' : 'user'; start(); }
          lastTap = Date.now();
        }
      }
      trash.classList.add('hidden');
      grab = pinch = stroke = swipe = null;
    };
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', up);

    if (!paint) { toast('This browser cannot run the story camera', 'err'); return finish(false); }
    setMode('camera');
    choices();
    start();
    frame = requestAnimationFrame(loop);
  });
}
