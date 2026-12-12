// Flappy Run — the playable course. Every player in a room flies the SAME pipes because the
// course is generated from the seed the server hands out; the simulation is tied to the
// wall clock (start time) so devices of any speed stay in step. Android has a Dart twin of
// this file (mobile_app/lib/widgets/flappy_game.dart) — keep the constants identical.
import { fxEnabled } from './fx.js';

export const FLAPPY = {
  W: 360, H: 480, GROUND: 56,
  BIRD_X: 96, BIRD_R: 13, HIT: 11,
  GRAVITY: 1500, FLAP: -430, MAX_FALL: 620,
  PIPE_W: 58, GAP: 150, SPEED: 150, SPACING: 210, FIRST_X: 456,
  GAP_MIN: 105, GAP_STEP: 140,
  TICK: 1 / 120,
};
const PLAY_H = FLAPPY.H - FLAPPY.GROUND;

// Small seeded generator (mulberry32) — identical on web and Android.
export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gap centres for the first n pipes of a seed. */
export function flappyCourse(seed, n) {
  const rng = mulberry32(seed);
  const out = [];
  let y = PLAY_H / 2;
  for (let k = 0; k < n; k++) {
    y += (rng() - 0.5) * 2 * FLAPPY.GAP_STEP;
    y = Math.min(PLAY_H - FLAPPY.GAP_MIN, Math.max(FLAPPY.GAP_MIN, y));
    out.push(y);
  }
  return out;
}

let audioCtx = null;
function blip(kind) {
  try {
    if (!fxEnabled('game')) return;
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const ctx = audioCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime;
    o.connect(g); g.connect(ctx.destination);
    if (kind === 'flap') { o.type = 'square'; o.frequency.setValueAtTime(380, t); o.frequency.exponentialRampToValueAtTime(620, t + 0.08); g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1); o.start(t); o.stop(t + 0.11); }
    else if (kind === 'score') { o.type = 'triangle'; o.frequency.setValueAtTime(660, t); o.frequency.setValueAtTime(990, t + 0.07); g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.start(t); o.stop(t + 0.21); }
    else if (kind === 'crash') { o.type = 'sawtooth'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.35); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.38); o.start(t); o.stop(t + 0.4); }
    else if (kind === 'beep') { o.type = 'sine'; o.frequency.setValueAtTime(520, t); g.gain.setValueAtTime(0.07, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14); o.start(t); o.stop(t + 0.15); }
    else if (kind === 'go') { o.type = 'sine'; o.frequency.setValueAtTime(880, t); g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.start(t); o.stop(t + 0.32); }
  } catch { /* sound is optional */ }
}

export class FlappyRun {
  /**
   * @param canvas  the canvas to draw on (sized by CSS; resolution is set here)
   * @param opts    { seed, startAt (local ms), playable, onScore(score), onDead(score) }
   */
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.seed = opts.seed;
    this.startAt = opts.startAt;
    this.playable = opts.playable !== false;
    this.onScore = opts.onScore || (() => {});
    this.onDead = opts.onDead || (() => {});
    this.course = flappyCourse(this.seed, 200);
    this.y = PLAY_H / 2;
    this.vy = 0;
    this.tick = 0;
    this.score = 0;
    this.dead = false;
    this.deadAt = 0;
    this.flapAt = -1;
    this.raf = 0;
    this.lastCount = 4;
    this.particles = [];
    this.clouds = (() => { const r = mulberry32(this.seed ^ 0x9e3779b9); return Array.from({ length: 6 }, () => ({ x: r() * 520, y: 30 + r() * 170, s: 0.6 + r() * 0.9, v: 8 + r() * 14 })); })();
    this._onKey = (e) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); this.flap(); }
    };
    this._onPtr = (e) => { e.preventDefault(); this.flap(); };
  }

  start() {
    this.resize();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(this.canvas);
    if (this.playable) {
      window.addEventListener('keydown', this._onKey);
      this.canvas.addEventListener('pointerdown', this._onPtr);
    }
    const loop = () => { this.raf = requestAnimationFrame(loop); this.frame(); };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this._ro?.disconnect();
    window.removeEventListener('keydown', this._onKey);
    this.canvas.removeEventListener('pointerdown', this._onPtr);
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas.clientWidth || 300;
    const h = this.canvas.clientHeight || 400;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.dpr = dpr;
  }

  flap() {
    if (!this.playable || this.dead) return;
    const t = (Date.now() - this.startAt) / 1000;
    if (t < 0) return; // wait for take-off
    this.vy = FLAPPY.FLAP;
    this.flapAt = t;
    blip('flap');
  }

  pipeX(k, t) { return FLAPPY.FIRST_X + k * FLAPPY.SPACING - FLAPPY.SPEED * t; }

  step() {
    const dt = FLAPPY.TICK;
    this.vy = Math.min(FLAPPY.MAX_FALL, this.vy + FLAPPY.GRAVITY * dt);
    this.y += this.vy * dt;
    this.tick++;
    const t = this.tick * dt;
    if (this.y < FLAPPY.BIRD_R) { this.y = FLAPPY.BIRD_R; if (this.vy < 0) this.vy = 0; }
    // Score: a pipe's centre has passed the bird.
    const passed = Math.max(0, Math.floor((FLAPPY.BIRD_X - FLAPPY.FIRST_X + FLAPPY.SPEED * t) / FLAPPY.SPACING) + 1);
    if (passed > this.score) {
      this.score = passed;
      blip('score');
      this.onScore(this.score);
    }
    // Hit the ground.
    if (this.y + FLAPPY.BIRD_R >= PLAY_H) { this.y = PLAY_H - FLAPPY.BIRD_R; return this.crash(); }
    // Hit a pipe.
    const k0 = Math.max(0, Math.floor((FLAPPY.BIRD_X - FLAPPY.FIRST_X + FLAPPY.SPEED * t) / FLAPPY.SPACING) - 1);
    for (let k = k0; k <= k0 + 2; k++) {
      const cx = this.pipeX(k, t);
      if (Math.abs(cx - FLAPPY.BIRD_X) < FLAPPY.PIPE_W / 2 + FLAPPY.HIT) {
        const gy = this.course[k];
        if (this.y - FLAPPY.HIT < gy - FLAPPY.GAP / 2 || this.y + FLAPPY.HIT > gy + FLAPPY.GAP / 2) return this.crash();
      }
    }
    return false;
  }

  crash() {
    if (this.dead) return true;
    this.dead = true;
    this.deadAt = Date.now();
    blip('crash');
    for (let i = 0; i < 14; i++) this.particles.push({ x: FLAPPY.BIRD_X, y: this.y, vx: (Math.random() - 0.5) * 260, vy: -80 - Math.random() * 200, life: 1 });
    this.onDead(this.score);
    return true;
  }

  frame() {
    if (!this.canvas.isConnected) return this.destroy(); // the panel was closed
    const now = Date.now();
    const t = (now - this.startAt) / 1000;
    if (t >= 0 && !this.dead && this.playable) {
      const target = Math.floor(t / FLAPPY.TICK);
      let guard = 0;
      while (this.tick < target && !this.dead && guard++ < 4000) this.step();
    } else if (t < 0) {
      this.y = PLAY_H / 2 + Math.sin(now / 180) * 7; // hovering while the countdown runs
      const n = Math.ceil(-t);
      if (n !== this.lastCount && n <= 3) { this.lastCount = n; blip('beep'); }
    }
    if (t >= 0 && this.lastCount !== 0) { this.lastCount = 0; blip('go'); }
    this.draw(t, now);
  }

  draw(t, now) {
    const { ctx, canvas } = this;
    const cw = canvas.width, ch = canvas.height;
    const sc = Math.min(cw / FLAPPY.W, ch / FLAPPY.H);
    const ox = (cw - FLAPPY.W * sc) / 2, oy = (ch - FLAPPY.H * sc) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.setTransform(sc, 0, 0, sc, ox, oy);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, FLAPPY.W, FLAPPY.H); ctx.clip();

    // Sky
    const sky = ctx.createLinearGradient(0, 0, 0, PLAY_H);
    sky.addColorStop(0, '#4cc3e8'); sky.addColorStop(1, '#bdeaf5');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, FLAPPY.W, FLAPPY.H);
    // Clouds drift slowly
    const tt = Math.max(0, t);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (const c of this.clouds) {
      const x = ((c.x - c.v * tt) % 520 + 520) % 520 - 80;
      ctx.beginPath();
      ctx.ellipse(x, c.y, 34 * c.s, 14 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 22 * c.s, c.y - 8 * c.s, 22 * c.s, 13 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 22 * c.s, c.y - 4 * c.s, 20 * c.s, 11 * c.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Pipes
    const first = Math.max(0, Math.floor((FLAPPY.BIRD_X - FLAPPY.FIRST_X + FLAPPY.SPEED * tt - FLAPPY.W) / FLAPPY.SPACING));
    for (let k = first; k < first + 4; k++) {
      const cx = this.pipeX(k, tt);
      if (cx < -60 || cx > FLAPPY.W + 60) continue;
      const gy = this.course[k];
      this.drawPipe(cx - FLAPPY.PIPE_W / 2, 0, gy - FLAPPY.GAP / 2, true);
      this.drawPipe(cx - FLAPPY.PIPE_W / 2, gy + FLAPPY.GAP / 2, PLAY_H - (gy + FLAPPY.GAP / 2), false);
    }
    // Ground
    ctx.fillStyle = '#ded895'; ctx.fillRect(0, PLAY_H, FLAPPY.W, FLAPPY.GROUND);
    ctx.fillStyle = '#73bf2e'; ctx.fillRect(0, PLAY_H, FLAPPY.W, 12);
    ctx.fillStyle = '#5aa01f';
    const off = (FLAPPY.SPEED * tt) % 24;
    for (let x = -24; x < FLAPPY.W + 24; x += 24) {
      ctx.beginPath(); ctx.moveTo(x - off, PLAY_H); ctx.lineTo(x - off + 12, PLAY_H); ctx.lineTo(x - off + 4, PLAY_H + 12); ctx.lineTo(x - off - 8, PLAY_H + 12); ctx.closePath(); ctx.fill();
    }
    // Bird
    this.drawBird(now, tt);
    // Particles
    for (const p of this.particles) {
      p.x += p.vx / 60; p.y += p.vy / 60; p.vy += 12; p.life -= 0.02;
      if (p.life > 0) { ctx.fillStyle = `rgba(255,214,64,${p.life})`; ctx.fillRect(p.x - 3, p.y - 3, 6, 6); }
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    // Score + overlays
    ctx.textAlign = 'center';
    if (this.playable && t >= 0 && !this.dead) {
      ctx.font = '900 54px system-ui, sans-serif';
      ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.fillStyle = '#fff';
      ctx.strokeText(String(this.score), FLAPPY.W / 2, 78); ctx.fillText(String(this.score), FLAPPY.W / 2, 78);
    }
    if (t < 0) {
      const n = Math.ceil(-t);
      ctx.font = '900 84px system-ui, sans-serif';
      ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.fillStyle = '#fff';
      ctx.strokeText(String(n), FLAPPY.W / 2, 210); ctx.fillText(String(n), FLAPPY.W / 2, 210);
      ctx.font = '800 17px system-ui, sans-serif';
      ctx.strokeText(this.playable ? 'Get ready — tap / Space to flap' : 'Race starting…', FLAPPY.W / 2, 252);
      ctx.fillText(this.playable ? 'Get ready — tap / Space to flap' : 'Race starting…', FLAPPY.W / 2, 252);
    } else if (this.dead) {
      ctx.fillStyle = 'rgba(15,23,42,.38)'; ctx.fillRect(0, 0, FLAPPY.W, FLAPPY.H);
      ctx.font = '900 40px system-ui, sans-serif'; ctx.fillStyle = '#fff';
      ctx.fillText('💥 Crashed', FLAPPY.W / 2, 190);
      ctx.font = '900 64px system-ui, sans-serif'; ctx.fillStyle = '#fde047';
      ctx.fillText(String(this.score), FLAPPY.W / 2, 262);
      ctx.font = '800 15px system-ui, sans-serif'; ctx.fillStyle = '#e2e8f0';
      ctx.fillText('Waiting for the other flyers…', FLAPPY.W / 2, 296);
    } else if (t >= 0 && t < 0.7 && this.playable) {
      ctx.font = '900 40px system-ui, sans-serif'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 6;
      ctx.strokeText('GO!', FLAPPY.W / 2, 210); ctx.fillText('GO!', FLAPPY.W / 2, 210);
    }
    ctx.restore();
  }

  drawPipe(x, y, h, top) {
    if (h <= 0) return;
    const { ctx } = this;
    const g = ctx.createLinearGradient(x, 0, x + FLAPPY.PIPE_W, 0);
    g.addColorStop(0, '#5aa01f'); g.addColorStop(0.35, '#9be34d'); g.addColorStop(1, '#4b8a18');
    ctx.fillStyle = g; ctx.fillRect(x + 4, y, FLAPPY.PIPE_W - 8, h);
    ctx.strokeStyle = '#2f5d0c'; ctx.lineWidth = 2; ctx.strokeRect(x + 4, y, FLAPPY.PIPE_W - 8, h);
    const capH = 22, cy = top ? y + h - capH : y;
    ctx.fillStyle = g; ctx.fillRect(x, cy, FLAPPY.PIPE_W, capH);
    ctx.strokeRect(x, cy, FLAPPY.PIPE_W, capH);
  }

  drawBird(now, tt) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(FLAPPY.BIRD_X, this.y);
    const tilt = this.dead ? 1.2 : Math.max(-0.45, Math.min(1.1, this.vy / 520));
    ctx.rotate(tilt);
    const flapPhase = this.dead ? 0 : Math.sin((tt - (this.flapAt > 0 ? this.flapAt : 0)) * 28) * (this.flapAt >= 0 && tt - this.flapAt < 0.3 ? 1 : 0.35);
    ctx.fillStyle = '#fcd34d'; ctx.strokeStyle = '#92400e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, 17, 13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(7, -5, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(9, -5, 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fb923c'; ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(25, 3); ctx.lineTo(13, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.ellipse(-5, 3 + flapPhase * 5, 9, 6, -0.3 + flapPhase * 0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}
