#!/usr/bin/env python3
"""Draws the country gift badges into public/img/gifts (macOS: uses Apple Color Emoji and Swift for flags)."""
import json, os, subprocess, tempfile
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'img', 'gifts')
data = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
    "import {COUNTRY_ROOMS as C} from './src/country-gifts.js'; console.log(JSON.stringify(C))"], cwd=ROOT))

EMOJI = {'morningkiss': '💋', 'goodnight': '🌙', 'missyou': '🥺', 'bestie': '🤝', 'mom': '👩‍', 'dad': '👨‍',
         'iloveyou': '💖', 'darling': '🌹', 'newyear': '🎆', 'festival': '🪔', 'sayang': '🥰'}
EMOJI.update({'mom': '💐', 'dad': '👔'})
FESTIVAL = {'NP': '🪁', 'IN': '🪔', 'ID': '🕌', 'BD': '🕌', 'PK': '🕌', 'LK': '🏮', 'MY': '🕌', 'PH': '🎄', 'MV': '🕌', 'MZ': '🎉'}
RING = {'NP': ('#dc143c', '#003893'), 'IN': ('#ff9933', '#138808'), 'ID': ('#e70011', '#cbd5e1'), 'BD': ('#006a4e', '#f42a41'),
        'PK': ('#01411c', '#cbd5e1'), 'LK': ('#8d153a', '#ffb700'), 'MY': ('#cc0001', '#010066'), 'PH': ('#0038a8', '#fcd116'),
        'MV': ('#d21034', '#007e3a'), 'MZ': ('#009736', '#ffd100')}
FILL = {'morningkiss': ('#fecdd3', '#fb7185'), 'goodnight': ('#6366f1', '#1e1b4b'), 'missyou': ('#bae6fd', '#38bdf8'),
        'bestie': ('#fde68a', '#f59e0b'), 'mom': ('#fbcfe8', '#ec4899'), 'dad': ('#bfdbfe', '#2563eb'),
        'iloveyou': ('#fda4af', '#e11d48'), 'darling': ('#f5d0fe', '#a21caf'), 'newyear': ('#4338ca', '#0f172a'),
        'festival': ('#fdba74', '#c2410c'), 'pride': ('#fef9c3', '#eab308'), 'sayang': ('#fecaca', '#ef4444')}

def rgb(h): return tuple(int(h[i:i+2], 16) for i in (1, 3, 5))

# Flag emoji need CoreText to combine, so Swift draws them once.
tmp = tempfile.mkdtemp()
swift = os.path.join(tmp, 'flags.swift')
open(swift, 'w').write('''import AppKit
let dir = CommandLine.arguments[1]
for a in CommandLine.arguments.dropFirst(2) {
  let parts = a.split(separator: "=").map(String.init)
  let img = NSImage(size: NSSize(width: 200, height: 200)); img.lockFocus()
  (parts[1] as NSString).draw(at: NSPoint(x: 10, y: 0), withAttributes: [.font: NSFont.systemFont(ofSize: 160)])
  img.unlockFocus()
  let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: dir + "/" + parts[0] + ".png"))
}
''')
subprocess.check_call(['swift', swift, tmp] + [f"{c['cc']}={c['flag']}" for c in data])
flags = {c['cc']: (lambda i: i.crop(i.getbbox()))(Image.open(f"{tmp}/{c['cc']}.png").convert('RGBA')) for c in data}
font = ImageFont.truetype('/System/Library/Fonts/Apple Color Emoji.ttc', 160)

def emoji(ch):
    im = Image.new('RGBA', (200, 200))
    ImageDraw.Draw(im).text((20, 20), ch, font=font, embedded_color=True)
    return im.crop(im.getbbox())

def fit(im, box):
    k = box / max(im.size)
    return im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)

def badge(cc, key, price):
    S = 512
    base = Image.new('RGBA', (S, S))
    a, b = RING[cc]
    ring = Image.new('RGBA', (S, S))
    rd = ImageDraw.Draw(ring)
    for i in range(8):
        rd.pieslice((8, 8, S - 8, S - 8), i * 45, (i + 1) * 45, fill=rgb(a if i % 2 == 0 else b))
    mask = Image.new('L', (S, S)); ImageDraw.Draw(mask).ellipse((8, 8, S - 8, S - 8), fill=255)
    base.paste(ring, (0, 0), mask)
    d = ImageDraw.Draw(base)
    if price >= 2500:  # gold rim for the big gifts
        d.ellipse((34, 34, S - 34, S - 34), fill=(250, 204, 21))
    d.ellipse((46, 46, S - 46, S - 46), fill=(255, 255, 255))
    top, bot = FILL[key]
    grad = Image.new('RGBA', (S, S))
    gd = ImageDraw.Draw(grad)
    for y in range(S):
        t = y / S
        gd.line([(0, y), (S, y)], fill=tuple(int(x + (z - x) * t) for x, z in zip(rgb(top), rgb(bot))) + (255,))
    m2 = Image.new('L', (S, S)); ImageDraw.Draw(m2).ellipse((60, 60, S - 60, S - 60), fill=255)
    base.paste(grad, (0, 0), m2)
    gloss = Image.new('RGBA', (S, S)); ImageDraw.Draw(gloss).ellipse((120, 72, S - 120, 220), fill=(255, 255, 255, 70))
    base = Image.alpha_composite(base, gloss)
    main = flags[cc] if key == 'pride' else emoji(FESTIVAL[cc] if key == 'festival' else EMOJI[key])
    main = fit(main, 300 if key == 'pride' else 270)
    pos = ((S - main.width) // 2, (S - main.height) // 2 - (0 if key == 'pride' else 8))
    shadow = Image.new('RGBA', (S, S)); shadow.paste((0, 0, 0, 90), (pos[0], pos[1] + 14), main.split()[3])
    base = Image.alpha_composite(base, shadow.filter(ImageFilter.GaussianBlur(10)))
    base.alpha_composite(main, pos)
    if key != 'pride':  # small country flag in the corner
        f = fit(flags[cc], 150)
        base.alpha_composite(f, (S - f.width - 6, S - f.height - 6))
    return base.resize((128, 128), Image.LANCZOS)

os.makedirs(OUT, exist_ok=True)
n = 0
for c in data:
    for key, _name, price in c['gifts']:
        badge(c['cc'], key, price).save(os.path.join(OUT, f"{c['cc'].lower()}_{key}.png"), optimize=True); n += 1
print('drew', n)
