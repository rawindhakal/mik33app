// Photo sharing: pick from camera or gallery, crop / rotate / adjust, upload with a progress ring, preview full screen.
import { icon } from './icons.js';
import { auth } from './api.js';
import { el, toast } from './ui.js';
import { openCamera } from './camera.js';

export const isPhotoUrl = (u) => /^\/uploads\/photos\/[\w.-]+$/.test(String(u || ''));

async function shrink(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.9);
}

function choose() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => resolve(input.files?.[0] || null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

// ── Upload with a progress callback (0-100). Resolves to the stored /uploads/photos/... path.
export function uploadPhoto(dataUrl, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/uploads/image');
    x.setRequestHeader('Content-Type', 'application/json');
    if (auth.token) x.setRequestHeader('Authorization', `Bearer ${auth.token}`);
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.min(99, Math.round((e.loaded / e.total) * 100))); };
    x.onerror = () => reject(new Error('Network error while uploading'));
    x.onload = () => {
      let d = {};
      try { d = JSON.parse(x.responseText || '{}'); } catch { /* ignore */ }
      if (x.status >= 200 && x.status < 300 && d.url) { onProgress?.(100); resolve(d.url); }
      else reject(new Error(d.error || `Upload failed (${x.status})`));
    };
    x.send(JSON.stringify({ data: dataUrl }));
  });
}

/** Round progress overlay for an image wrapper: ring.set(pct) / ring.fail(retry) / ring.done(). */
export function progressRing(wrap) {
  const r = el('<div class="up-ring"><i></i><b>0%</b></div>');
  wrap.classList.add('up-wrap');
  wrap.appendChild(r);
  const bar = r.querySelector('b');
  return {
    set(p) { r.style.setProperty('--p', `${p}%`); bar.textContent = `${p}%`; },
    fail(retry) {
      r.classList.add('fail');
      r.innerHTML = '<span>⚠️</span><small>Tap to retry</small>';
      r.onclick = () => { r.onclick = null; r.classList.remove('fail'); r.innerHTML = '<i></i><b>0%</b>'; retry?.(); };
    },
    reset() { r.classList.remove('fail'); r.innerHTML = '<i></i><b>0%</b>'; r.style.setProperty('--p', '0%'); },
    done() { r.remove(); wrap.classList.remove('up-wrap'); },
  };
}

// ── Editor: crop, rotate, flip, brightness / contrast. Resolves to an edited JPEG data URL, or null if cancelled.
export function editPhoto(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(dataUrl);
    img.onload = () => run(img);
    img.src = dataUrl;

    function run(src) {
      const st = { rot: 0, flip: false, bright: 100, contrast: 100, ar: 0 };
      const root = el(`<div class="pe-root" role="dialog" aria-label="Edit photo">
        <header><button type="button" class="pe-x" data-x aria-label="Cancel">✕</button><b>Edit photo</b><button type="button" class="pe-ok" data-ok aria-label="Use photo">✓</button></header>
        <div class="pe-stage" data-stage><canvas data-cv></canvas><div class="pe-crop" data-crop><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div>
        <div class="pe-bar">
          <div class="pe-ar" data-ar>${[['Free', 0], ['1:1', 1], ['4:5', 0.8], ['3:4', 0.75], ['4:3', 4 / 3], ['16:9', 16 / 9]].map(([l, v]) => `<button type="button" data-r="${v}" class="${v === 0 ? 'on' : ''}">${l}</button>`).join('')}</div>
          <div class="pe-tools">
            <button type="button" data-t="rot">⟲<small>Rotate</small></button>
            <button type="button" data-t="flip">⇋<small>Flip</small></button>
            <button type="button" data-t="reset">↺<small>Reset</small></button>
          </div>
          <label class="pe-sl">☀️<input type="range" min="60" max="140" value="100" data-s="bright"/></label>
          <label class="pe-sl">◐<input type="range" min="60" max="140" value="100" data-s="contrast"/></label>
        </div></div>`);
      document.body.appendChild(root);
      const stage = root.querySelector('[data-stage]');
      const cv = root.querySelector('[data-cv]');
      const box = root.querySelector('[data-crop]');
      let crop = { x: 0, y: 0, w: 0, h: 0 };
      let cw = 0; let ch = 0; let ox = 0; let oy = 0;
      const filt = () => `brightness(${st.bright}%) contrast(${st.contrast}%)`;

      const paintBox = () => {
        box.style.cssText = `left:${crop.x + ox}px;top:${crop.y + oy}px;width:${crop.w}px;height:${crop.h}px`;
      };
      const fullCrop = () => {
        if (st.ar) {
          let w = cw; let h = w / st.ar;
          if (h > ch) { h = ch; w = h * st.ar; }
          crop = { x: (cw - w) / 2, y: (ch - h) / 2, w, h };
        } else crop = { x: 0, y: 0, w: cw, h: ch };
        paintBox();
      };
      const layout = (keepCrop) => {
        const swap = st.rot % 2;
        const iw = swap ? src.height : src.width;
        const ih = swap ? src.width : src.height;
        const maxW = stage.clientWidth - 24;
        const maxH = stage.clientHeight - 24;
        const s = Math.min(maxW / iw, maxH / ih);
        cw = Math.round(iw * s); ch = Math.round(ih * s);
        cv.width = cw; cv.height = ch;
        cv.style.width = `${cw}px`; cv.style.height = `${ch}px`;
        stage.style.setProperty('--cw', `${cw}px`);
        const ctx = cv.getContext('2d');
        draw(ctx, cw, ch);
        ox = (stage.clientWidth - cw) / 2; oy = (stage.clientHeight - ch) / 2;
        cv.style.left = `${ox}px`; cv.style.top = `${oy}px`;
        if (!keepCrop) fullCrop(); else paintBox();
      };
      function draw(ctx, tw, th) {
        ctx.save();
        ctx.filter = filt();
        ctx.translate(tw / 2, th / 2);
        ctx.rotate((st.rot * Math.PI) / 2);
        if (st.flip) ctx.scale(-1, 1);
        const sw = st.rot % 2 ? th : tw; const sh = st.rot % 2 ? tw : th;
        ctx.drawImage(src, -sw / 2, -sh / 2, sw, sh);
        ctx.restore();
      }

      // ── dragging the crop box / its corners
      let drag = null;
      box.addEventListener('pointerdown', (e) => {
        const h = e.target.dataset?.h || 'move';
        drag = { h, x: e.clientX, y: e.clientY, c: { ...crop } };
        box.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      box.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
        let { x, y, w, h } = drag.c;
        const min = 48;
        if (drag.h === 'move') {
          x = Math.max(0, Math.min(cw - w, x + dx)); y = Math.max(0, Math.min(ch - h, y + dy));
        } else {
          let x2 = x + w; let y2 = y + h;
          if (drag.h.includes('w')) x = Math.max(0, Math.min(x2 - min, x + dx)); else x2 = Math.min(cw, Math.max(x + min, x2 + dx));
          if (drag.h.includes('n')) y = Math.max(0, Math.min(y2 - min, y + dy)); else y2 = Math.min(ch, Math.max(y + min, y2 + dy));
          w = x2 - x; h = y2 - y;
          if (st.ar) {
            h = w / st.ar;
            if (drag.h.includes('n')) { y = y2 - h; if (y < 0) { y = 0; h = y2; w = h * st.ar; if (drag.h.includes('w')) x = x2 - w; } }
            else if (y + h > ch) { h = ch - y; w = h * st.ar; if (drag.h.includes('w')) x = x2 - w; }
            if (x + w > cw) { w = cw - x; h = w / st.ar; }
          }
        }
        crop = { x, y, w, h };
        paintBox();
      });
      const end = () => { drag = null; };
      box.addEventListener('pointerup', end);
      box.addEventListener('pointercancel', end);

      root.querySelector('[data-ar]').onclick = (e) => {
        const b = e.target.closest('button'); if (!b) return;
        st.ar = Number(b.dataset.r);
        root.querySelectorAll('[data-ar] button').forEach((x) => x.classList.toggle('on', x === b));
        fullCrop();
      };
      root.querySelector('.pe-tools').onclick = (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.t === 'rot') { st.rot = (st.rot + 3) % 4; layout(false); }
        else if (b.dataset.t === 'flip') { st.flip = !st.flip; layout(true); }
        else { Object.assign(st, { rot: 0, flip: false, bright: 100, contrast: 100, ar: 0 }); root.querySelectorAll('[data-s]').forEach((i) => { i.value = 100; }); root.querySelectorAll('[data-ar] button').forEach((x, i) => x.classList.toggle('on', i === 0)); layout(false); }
      };
      root.querySelectorAll('[data-s]').forEach((i) => (i.oninput = () => { st[i.dataset.s] = Number(i.value); layout(true); }));

      const close = (v) => { root.remove(); window.removeEventListener('resize', onResize); resolve(v); };
      const onResize = () => layout(false);
      window.addEventListener('resize', onResize);
      root.querySelector('[data-x]').onclick = () => close(null);
      root.querySelector('[data-ok]').onclick = () => {
        // Render the edit at full size, then cut the crop out of it.
        const swap = st.rot % 2;
        const fw = swap ? src.height : src.width; const fh = swap ? src.width : src.height;
        const k = Math.min(1, 1600 / Math.max(fw, fh));
        const full = document.createElement('canvas');
        full.width = Math.round(fw * k); full.height = Math.round(fh * k);
        draw(full.getContext('2d'), full.width, full.height);
        const rx = full.width / cw; const ry = full.height / ch;
        const out = document.createElement('canvas');
        out.width = Math.max(1, Math.round(crop.w * rx)); out.height = Math.max(1, Math.round(crop.h * ry));
        out.getContext('2d').drawImage(full, crop.x * rx, crop.y * ry, crop.w * rx, crop.h * ry, 0, 0, out.width, out.height);
        const scale = Math.min(1, 1280 / Math.max(out.width, out.height));
        if (scale < 1) {
          const o2 = document.createElement('canvas');
          o2.width = Math.round(out.width * scale); o2.height = Math.round(out.height * scale);
          o2.getContext('2d').drawImage(out, 0, 0, o2.width, o2.height);
          close(o2.toDataURL('image/jpeg', 0.85));
        } else close(out.toDataURL('image/jpeg', 0.85));
      };
      requestAnimationFrame(() => layout(false));
    }
  });
}

// Camera / Gallery sheet → editor. Resolves with the edited photo as a local data URL (nothing uploaded yet), or null.
export function pickPhotoLocal() {
  return new Promise((resolve) => {
    const sheet = el(`<div class="nx-sheet-bg"><div class="nx-sheet" role="dialog" aria-label="Share a photo">
      <button data-src="camera"><span>${icon('camera')}</span>Camera</button>
      <button data-src="gallery"><span>${icon('image')}</span>Gallery</button>
      <button data-src="" class="nx-cancel">Cancel</button>
    </div></div>`);
    document.body.appendChild(sheet);
    sheet.onclick = async (e) => {
      const btn = e.target.closest('button');
      if (!btn && e.target !== sheet) return;
      const src = btn?.dataset.src;
      sheet.remove();
      if (!src) return resolve(null);
      try {
        const raw = src === 'camera' ? await openCamera() : await choose();
        if (!raw) return resolve(null);
        const dataUrl = typeof raw === 'string' ? raw : await shrink(raw);
        resolve(await editPhoto(dataUrl));
      } catch (err) {
        toast(err.message || 'Could not open that photo', 'err');
        resolve(null);
      }
    };
  });
}

// Pick, edit and upload in one go (stories). Resolves with the stored URL or null.
export async function pickPhoto() {
  const local = await pickPhotoLocal();
  if (!local) return null;
  try {
    toast('Uploading photo…');
    return await uploadPhoto(local);
  } catch (e) {
    toast(e.message || 'Could not upload that photo', 'err');
    return null;
  }
}

// Straight to the camera, for stories.
export async function snapPhoto() {
  const raw = await openCamera();
  if (!raw) return null;
  const local = await editPhoto(raw);
  if (!local) return null;
  try { return await uploadPhoto(local); } catch (e) { toast(e.message || 'Could not upload that photo', 'err'); return null; }
}

// Full-screen viewer: tap the photo to zoom, tap outside, ✕ or Esc to close.
export function viewPhoto(url) {
  const box = el('<div class="nx-lightbox"><button type="button" class="nx-lb-x" aria-label="Close">✕</button><img alt="Shared photo"/></div>');
  const img = box.querySelector('img');
  img.src = url;
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
  box.onclick = (e) => {
    if (e.target !== img) return close();
    const r = img.getBoundingClientRect();
    img.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
    box.classList.toggle('zoom');
  };
  document.addEventListener('keydown', onKey);
  document.body.appendChild(box);
}

document.addEventListener('click', (e) => {
  const img = e.target.closest('img[data-photo]');
  if (img) viewPhoto(img.getAttribute('src'));
});
