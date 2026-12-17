// Pick a short video (max 15 s / 10 MB), upload it and resolve to its URL ('' if cancelled).
import { uploadVideo } from './api.js';
import { toast } from './ui.js';

export function pickVideo() {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'video/mp4,video/webm,video/*';
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return resolve('');
      if (f.size > 10 * 1024 * 1024) { toast('Video is too large — keep it under 10 MB (about 15 seconds).', 'err'); return resolve(''); }
      const v = document.createElement('video');
      v.preload = 'metadata';
      const ok = await new Promise((r) => { v.onloadedmetadata = () => r(v.duration <= 15.5); v.onerror = () => r(true); v.src = URL.createObjectURL(f); });
      if (!ok) { toast('Videos can be up to 15 seconds.', 'err'); return resolve(''); }
      try { resolve(await uploadVideo(f)); } catch (e) { toast(e.message, 'err'); resolve(''); }
    };
    inp.click();
  });
}
