// Photo sharing: pick from camera or gallery, shrink on-device, upload, preview full screen.
import { icon } from './icons.js';
import { api } from './api.js';
import { el, toast } from './ui.js';
import { openCamera } from './camera.js';

export const isPhotoUrl = (u) => /^\/uploads\/photos\/[\w.-]+$/.test(String(u || ''));

async function shrink(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.8);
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

// Takes a picked File, or the camera's ready-made data URL.
async function upload(source) {
  if (!source) return null;
  try {
    toast('Uploading photo…');
    const { url } = await api.post('/uploads/image', { data: typeof source === 'string' ? source : await shrink(source) });
    return url;
  } catch (e) {
    toast(e.message || 'Could not upload that photo', 'err');
    return null;
  }
}

// Shows a Camera / Gallery sheet and resolves with the uploaded URL (or null).
export function pickPhoto() {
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
      resolve(src ? await upload(src === 'camera' ? await openCamera() : await choose()) : null);
    };
  });
}

// Straight to the camera, for stories.
export async function snapPhoto() {
  return upload(await openCamera());
}

export function viewPhoto(url) {
  const box = el('<div class="nx-lightbox" title="Close"><img alt="Shared photo"/></div>');
  box.querySelector('img').src = url;
  box.onclick = () => box.remove();
  document.body.appendChild(box);
}

document.addEventListener('click', (e) => {
  const img = e.target.closest('img[data-photo]');
  if (img) viewPhoto(img.getAttribute('src'));
});
