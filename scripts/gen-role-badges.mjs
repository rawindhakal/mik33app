// Draws one emblem per role: public/badges/<tier>.svg, and PNG copies for the Android app.
//   node scripts/gen-role-badges.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

// Frames: every role family has its own silhouette, so they differ even in black and white.
const FRAME = {
  shield: 'M32 3 57 12v18c0 16-10.5 26-25 31C17.500 56 7 46 7 30V12Z',
  hex: 'M32 3 57 17.500v29L32 61 7 46.500v-29Z',
  circle: 'M32 4a28 28 0 1 1 0 56 28 28 0 0 1 0-56Z',
  square: 'M18 5h28c8 0 13 5 13 13v28c0 8-5 13-13 13H18C10 59 5 54 5 46V18C5 10 10 5 18 5Z',
  octagon: 'M21 4h22l17 17v22L43 60H21L4 43V21Z',
  diamond: 'M32 2 62 32 32 62 2 32Z',
  pin: 'M32 2C18 2 8 12 8 26c0 16 18 31 24 36 6-5 24-20 24-36C56 12 46 2 32 2Z',
  bubble: 'M32 6c16 0 28 10 28 23S48 52 32 52c-3 0-6-.4-9-1L9 60l4-14C7 42 4 36 4 29 4 16 16 6 32 6Z',
  seal: `M${Array.from({ length: 28 }, (_, i) => { const t = (i * Math.PI) / 14, r = i % 2 ? 26.5 : 30; return `${(32 + r * Math.sin(t)).toFixed(1)} ${(32 - r * Math.cos(t)).toFixed(1)}`; }).join(' ')}Z`,
};
const crown = (y = 0, s = 1) => `<g transform="translate(32 ${32 + y}) scale(${s}) translate(-32 -32)"><path d="M14 42l-3-22 12 9 9-14 9 14 12-9-3 22Z"/><rect x="15" y="45" width="34" height="5" rx="2.500"/></g>`;
const star = (cx, cy, r) => `<path d="${Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, d = i % 2 ? r * 0.44 : r; return `${i ? 'L' : 'M'}${(cx + Math.cos(a) * d).toFixed(1)} ${(cy + Math.sin(a) * d).toFixed(1)}`; }).join('')}Z"/>`;
const line = (d, w = 5) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

// tier: [frame, light, dark, rim, symbol]
const B = {
  founder: ['seal', '#ffe98a', '#b7791f', '#fff3bf', `${crown(1, 0.82)}<circle cx="32" cy="36" r="4" fill="#dc2626"/>`],
  super_admin: ['shield', '#ff6b6b', '#991b1b', '#ffd166', `${crown(-1, 0.76)}`],
  platform_admin: ['shield', '#ffa94d', '#c2410c', '#ffe0b2', star(32, 30, 17)],
  admin: ['shield', '#ffa94d', '#c2410c', '#ffe0b2', star(32, 30, 17)],
  staff: ['square', '#34d3c0', '#0f5f58', '#a7f3e8', `<rect x="17" y="18" width="30" height="31" rx="5"/><rect x="26" y="12" width="12" height="9" rx="3"/><circle cx="32" cy="29" r="5" fill="#0f766e"/><path d="M23 44c1-8 17-8 18 0Z" fill="#0f766e"/>`],
  moderator: ['hex', '#c084fc', '#6b21a8', '#eed9ff', `<g transform="rotate(-42 32 30)"><rect x="19" y="15" width="26" height="13" rx="3.500"/><rect x="29" y="27" width="6" height="22" rx="3"/></g><rect x="33" y="45" width="19" height="6" rx="3"/>`],
  country_admin: ['circle', '#f472b6', '#9d174d', '#fbcfe8', `${line('M32 14a18 18 0 1 1 0 36 18 18 0 0 1 0-36ZM14 32h36M32 14c-11 10-11 26 0 36M32 14c11 10 11 26 0 36', 3.2)}${star(47, 17, 10)}`],
  country_mod: ['pin', '#38dbf0', '#0e7490', '#cffafe', line('M21 26l8 8 15-16', 6.5)],
  support: ['circle', '#94a3b8', '#334155', '#e2e8f0', `${line('M17 35v-5a15 15 0 0 1 30 0v5M47 41c0 7-6 9-13 9', 4.2)}<rect x="13" y="31" width="10" height="15" rx="4"/><rect x="41" y="31" width="10" height="15" rx="4"/><circle cx="32" cy="50" r="4"/>`],
  merchant_manager: ['hex', '#c8894a', '#6b3410', '#f2d3ae', `<rect x="14" y="25" width="36" height="23" rx="4"/>${line('M25 24v-5c0-2 1-3 3-3h8c2 0 3 1 3 3v5', 4)}<rect x="14" y="33" width="36" height="3" fill="#6b3410"/><rect x="28" y="31" width="8" height="8" rx="2" fill="#facc15"/>`],
  merchant: ['square', '#4ade80', '#166534', '#bbf7d0', `<path d="M15 16h34l4 12a5.500 5.500 0 0 1-10.500 2 5.500 5.500 0 0 1-10.500 0 5.500 5.500 0 0 1-10.500 0A5.500 5.500 0 0 1 11 28Z"/><path d="M16 37h32v13H37v-9H27v9H16Z"/>`],
  room_owner: ['bubble', '#60a5fa', '#1e40af', '#dbeafe', `<path d="M16 28 32 15l16 13h-5v14H21V28Z"/><rect x="28" y="31" width="8" height="11" rx="2" fill="#1e40af"/>`],
  room_mod: ['bubble', '#2dd4bf', '#115e59', '#ccfbf1', `<path d="M32 13l14 5v10c0 9-6 14-14 17-8-3-14-8-14-17V18Z"/>${line('M25 28l5 5 10-10', 4).replace('#fff', '#0f766e')}`],
  game_master: ['octagon', '#818cf8', '#3730a3', '#e0e7ff', `<path d="M20 22h24c8 0 12 20 6 23-4 2-7-5-11-6H25c-4 1-7 8-11 6-6-3-2-23 6-23Z"/><path d="M22 27v10M17 32h10" stroke="#3730a3" stroke-width="3.500" stroke-linecap="round"/><circle cx="41" cy="29" r="2.800" fill="#3730a3"/><circle cx="46" cy="34" r="2.800" fill="#3730a3"/>`],
  ambassador: ['seal', '#fb7185', '#9f1239', '#ffe4e6', `<path d="M16 27h8l18-10v30L24 37h-8Z"/><path d="M22 38h7l3 11h-7Z"/>${line('M47 25c4 3 4 11 0 14', 3.5)}`],
  vip_plus: ['diamond', '#4b3a12', '#0f0a02', '#facc15', `<g fill="#fde047"><path d="M20 27 32 17l12 10-12 21Z"/><path d="M18 30c-5-1-9-4-11-8 2 10 7 15 15 16ZM46 30c5-1 9-4 11-8-2 10-7 15-15 16Z"/></g>${line('M20 27h24M27 27l5 20 5-20', 1.8).replace('#fff', '#a16207')}`],
  vip: ['diamond', '#a78bfa', '#4c1d95', '#ede9fe', `<path d="M21 23h22l7 9-18 20-18-20Z"/>${line('M14 32h36M26 23l-3 9 9 20 9-20-3-9', 2).replace('#fff', '#7c3aed')}`],
  verified: ['seal', '#38bdf8', '#0369a1', '#e0f2fe', line('M19 33l9 9 17-19', 7)],
  user: ['circle', '#7dd3fc', '#0284c7', '#e0f2fe', `<circle cx="32" cy="24" r="10"/><path d="M14 50c1-19 35-19 36 0-10 8-26 8-36 0Z"/>`],
  new_user: ['circle', '#bef264', '#3f6212', '#ecfccb', `${line('M32 50V30', 4.5)}<path d="M31 33C18 34 14 25 15 18c11-1 17 5 16 15ZM33 28c0-11 7-16 17-15 0 10-6 16-17 15Z"/>`],
  bot: ['square', '#64748b', '#1e293b', '#cbd5e1', `${line('M32 20v-7', 3.5)}<circle cx="32" cy="12" r="3.500"/><rect x="15" y="21" width="34" height="27" rx="9"/><circle cx="25" cy="33" r="4" fill="#22d3ee"/><circle cx="39" cy="33" r="4" fill="#22d3ee"/><path d="M26 41h12" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/>`],
};

const svg = (id, [frame, light, dark, rim, symbol]) => `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
<defs><linearGradient id="g" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs>
<path d="${FRAME[frame]}" fill="url(#g)" stroke="${rim}" stroke-width="3" stroke-linejoin="round"/>
<path d="${FRAME[frame]}" transform="translate(32 32) scale(.82) translate(-32 -32)" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.500" stroke-linejoin="round"/>
<g fill="#fff">${symbol}</g>
</svg>\n`;

const SWIFT = `import AppKit
let a = CommandLine.arguments
for i in stride(from: 1, to: a.count, by: 2) {
  let img = NSImage(contentsOfFile: a[i])!
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 144, pixelsHigh: 144, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  img.draw(in: NSRect(x: 0, y: 0, width: 144, height: 144))
  NSGraphicsContext.restoreGraphicsState()
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[i + 1]))
}`;

const args = [];
for (const [id, def] of Object.entries(B)) {
  fs.writeFileSync(`public/badges/${id}.svg`, svg(id, def));
  args.push(`public/badges/${id}.svg`, `mobile_app/assets/badges/${id}.png`);
}
const tmp = `${process.env.TMPDIR || '/tmp'}/badges.swift`;
fs.writeFileSync(tmp, SWIFT);
execFileSync('swift', [tmp, ...args], { stdio: 'inherit' });
console.log(`${Object.keys(B).length} badges`);
