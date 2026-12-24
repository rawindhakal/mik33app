// In-app camera with live colour filters. Resolves with a JPEG data URL, or null.
// Filters are 4x5 colour matrices (offsets in 0-255), the same ones the Android app uses.
import { icon } from './icons.js';
import { el, toast } from './ui.js';

export const FILTERS = [
  { name: 'Original', m: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0] },
  { name: 'Glow', m: [1.12, 0.04, 0, 0, 12, 0.02, 1.08, 0.02, 0, 10, 0, 0.04, 1.06, 0, 12] },
  { name: 'Golden', m: [1.2, 0.1, 0, 0, 8, 0.05, 1.05, 0, 0, 4, 0, 0, 0.82, 0, 0] },
  { name: 'Frost', m: [0.9, 0, 0.05, 0, 0, 0, 1.02, 0.08, 0, 6, 0.05, 0.1, 1.2, 0, 14] },
  { name: 'Retro', m: [0.39, 0.54, 0.13, 0, 12, 0.35, 0.69, 0.12, 0, 4, 0.27, 0.45, 0.2, 0, 0] },
  { name: 'Noir', m: [0.32, 0.9, 0.1, 0, -22, 0.32, 0.9, 0.1, 0, -22, 0.32, 0.9, 0.1, 0, -22] },
  { name: 'Neon', m: [1.45, -0.2, 0.1, 0, 0, -0.15, 1.25, 0.05, 0, 0, 0.15, -0.1, 1.5, 0, 6] },
  { name: 'Sunset', m: [1.15, 0.12, 0.05, 0, 14, 0, 0.9, 0.08, 0, 0, 0.1, 0, 0.95, 0, 12] },
];

const VERT = 'attribute vec2 p;uniform float flip;varying vec2 uv;void main(){uv=vec2((p.x*flip+1.)/2.,(1.-p.y)/2.);gl_Position=vec4(p,0.,1.);}';
const FRAG = 'precision mediump float;varying vec2 uv;uniform sampler2D img;uniform mat3 m;uniform vec3 off;void main(){vec3 c=texture2D(img,uv).rgb;gl_FragColor=vec4(clamp(m*c+off,0.,1.),1.);}';

export function painter(canvas) {
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true });
  if (!gl) return null;
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const loc = (n) => gl.getUniformLocation(prog, n);
  return (source, w, h, f, mirror) => {
    const scale = Math.min(1, 1280 / Math.max(w, h));
    const cw = Math.round(w * scale);
    const ch = Math.round(h * scale);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    gl.viewport(0, 0, cw, ch);
    const m = f.m;
    // GLSL matrices are column-major.
    gl.uniformMatrix3fv(loc('m'), false, [m[0], m[5], m[10], m[1], m[6], m[11], m[2], m[7], m[12]]);
    gl.uniform3f(loc('off'), m[4] / 255, m[9] / 255, m[14] / 255);
    gl.uniform1f(loc('flip'), mirror ? -1 : 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
}

function fileFromGallery() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => resolve(input.files?.[0] || null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export function openCamera() {
  return new Promise((resolve) => {
    const box = el(`<div class="cam" role="dialog" aria-label="Camera">
      <canvas class="cam-view"></canvas>
      <div class="cam-hint">Starting camera…</div>
      <div class="cam-top">
        <button type="button" data-c="close" aria-label="Close camera">${icon('close', 22)}</button>
        <button type="button" data-c="flip" aria-label="Switch camera">${icon('flip', 22)}</button>
      </div>
      <div class="cam-bottom">
        <div class="cam-filters">${FILTERS.map((f, i) => `<button type="button" data-f="${i}" class="${i ? '' : 'on'}">${f.name}</button>`).join('')}</div>
        <div class="cam-actions">
          <button type="button" data-c="gallery" aria-label="Choose from gallery">${icon('image', 26)}</button>
          <button type="button" data-c="shoot" class="cam-shutter" aria-label="Take photo"></button>
          <button type="button" data-c="use" class="cam-use hidden" aria-label="Use photo">${icon('check', 26)}</button>
          <button type="button" data-c="retake" aria-label="Retake" class="cam-retake">${icon('refresh', 26)}</button>
        </div>
      </div>
    </div>`);
    document.body.appendChild(box);
    const canvas = box.querySelector('canvas');
    const hint = box.querySelector('.cam-hint');
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    const paint = painter(canvas);
    let stream = null;
    let still = null; // captured or picked image; null while previewing
    let facing = 'user';
    let filter = FILTERS[0];
    let done = false;
    let frame = 0;

    const stop = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; };
    const finish = (value) => {
      done = true;
      cancelAnimationFrame(frame);
      stop();
      box.remove();
      resolve(value);
    };

    const draw = () => {
      if (!paint) return;
      if (still) paint(still, still.width, still.height, filter, false);
      else if (video.readyState >= 2) paint(video, video.videoWidth, video.videoHeight, filter, facing === 'user');
    };
    const loop = () => { if (done) return; if (!still) draw(); frame = requestAnimationFrame(loop); };

    const mode = (reviewing) => {
      box.querySelector('.cam-shutter').classList.toggle('hidden', reviewing);
      box.querySelector('.cam-use').classList.toggle('hidden', !reviewing);
      box.querySelector('.cam-retake').style.visibility = reviewing ? 'visible' : 'hidden';
      box.querySelector('[data-c="flip"]').style.visibility = reviewing ? 'hidden' : 'visible';
    };

    async function start() {
      stop();
      hint.textContent = 'Starting camera…';
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 } }, audio: false });
        if (done || still) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        video.srcObject = s;
        await video.play();
        hint.textContent = '';
      } catch {
        hint.textContent = 'No camera access. Pick a photo from your gallery instead.';
      }
    }

    box.onclick = async (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.f) {
        filter = FILTERS[Number(btn.dataset.f)];
        box.querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('on', b === btn));
        return draw();
      }
      const act = btn.dataset.c;
      if (act === 'close') return finish(null);
      if (act === 'flip') { facing = facing === 'user' ? 'environment' : 'user'; return start(); }
      if (act === 'retake') { still = null; mode(false); return start(); }
      if (act === 'shoot') {
        if (!video.videoWidth) return;
        const shot = document.createElement('canvas');
        shot.width = video.videoWidth;
        shot.height = video.videoHeight;
        const ctx = shot.getContext('2d');
        if (facing === 'user') { ctx.translate(shot.width, 0); ctx.scale(-1, 1); }
        ctx.drawImage(video, 0, 0);
        still = shot;
        stop();
        mode(true);
        return draw();
      }
      if (act === 'gallery') {
        const file = await fileFromGallery();
        if (!file || done) return;
        try { still = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { return toast('Could not open that photo', 'err'); }
        stop();
        hint.textContent = '';
        mode(true);
        return draw();
      }
      if (act === 'use') {
        draw();
        return finish(canvas.toDataURL('image/jpeg', 0.82));
      }
    };

    if (!paint) {
      toast('This browser cannot run the camera filters', 'err');
      return finish(null);
    }
    mode(false);
    start();
    loop();
  });
}
