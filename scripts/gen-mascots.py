#!/usr/bin/env python3
"""Draws the level mascots (all original art): an egg that hatches and a little creature that evolves
through 12 forms as you climb from level 1 to 1000. The level number is drawn by the apps on its badge.

Output: public/levels/m<tier>.png (+ locked.png) and the same in mobile_app/assets/levels/.
"""
import importlib.util
import math
import os

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
spec = importlib.util.spec_from_file_location('stickers', os.path.join(HERE, 'gen-stickers.py'))
art = importlib.util.module_from_spec(spec)
spec.loader.exec_module(art)
Pen = art.Pen
INK = '#2b2f3a'

# tier: (first level, body, shade, belly)
TIERS = [
    (1, '#fff7e6', '#e7d3a8', '#ffffff'),      # 0 egg
    (5, '#fff7e6', '#e7d3a8', '#ffffff'),      # 1 cracked egg
    (10, '#ffd23f', '#e0a800', '#fff1b0'),     # 2 sunny
    (25, '#ff9f43', '#d9731a', '#ffe0bf'),     # 3 orange
    (50, '#f0524f', '#b93230', '#ffc9c7'),     # 4 red
    (100, '#5ccf5c', '#2f9a3a', '#d6f7c9'),    # 5 green
    (200, '#3db8e8', '#1f86b8', '#c8ecfa'),    # 6 sky
    (350, '#8b6cf0', '#5a3fc0', '#dcd1ff'),    # 7 violet
    (500, '#f06fb0', '#c23a84', '#ffd1e9'),    # 8 pink, wings
    (700, '#f6c33a', '#c28a0a', '#fff0b3'),    # 9 gold, crown
    (900, '#3a3f66', '#1d2040', '#8e96d6'),    # 10 shadow, horns, aura
    (1000, '#ff6bd6', '#7a5cff', '#fff3a8'),   # 11 legend
]
TIER_STARTS = [t[0] for t in TIERS]


def shadow(p):
    p.oval(80, 147, 36, 6, '#00000030')


def egg(p, cracked):
    shadow(p)
    p.oval(80, 88, 40, 52, '#fff7e6', INK, 3.5)
    p.oval(80, 100, 30, 38, '#ffffff')
    for x, y, r in ((64, 70, 6), (96, 98, 7), (70, 112, 5), (92, 66, 4)):
        p.oval(x, y, r, r, '#e7d3a8')
    p.oval(64, 56, 7, 12, '#ffffffaa')
    if cracked:
        zig = [(44, 74), (56, 84), (66, 70), (78, 84), (90, 70), (102, 84), (116, 74)]
        p.line(zig, INK, 3)
        p.oval(70, 98, 6, 7, '#ffffff', INK, 2)
        p.oval(92, 98, 6, 7, '#ffffff', INK, 2)
        p.oval(71, 100, 3, 3.5, INK)
        p.oval(91, 100, 3, 3.5, INK)
        p.arc(80, 112, 9, 6, 20, 160, INK, 2.5)


def creature(p, tier):
    _, body, dark, belly = TIERS[tier]
    shadow(p)
    if tier >= 10:  # aura
        col = '#8e96d655' if tier == 10 else '#ffd23f66'
        p.oval(80, 88, 66, 66, col)
        p.oval(80, 88, 56, 56, '#ffffff22')
    if tier >= 8:  # wings
        wing = '#ffffff' if tier != 10 else '#5560a8'
        for s in (-1, 1):
            p.poly([(80 + s * 30, 84), (80 + s * 70, 46), (80 + s * 64, 72), (80 + s * 74, 80), (80 + s * 60, 96), (80 + s * 40, 104)],
                   wing, INK, 3)
    if tier >= 10:  # horns
        for s in (-1, 1):
            p.poly([(80 + s * 22, 46), (80 + s * 40, 14), (80 + s * 34, 52)], '#ffd23f', INK, 3)
    # feet, arms, ears
    for s in (-1, 1):
        p.oval(80 + s * 18, 140, 14, 8, dark, INK, 3)
        p.oval(80 + s * 44, 102, 9, 15, body, INK, 3)
    for s in (-1, 1):
        p.oval(80 + s * 34, 52, 15, 15, body, INK, 3.5)
        p.oval(80 + s * 34, 53, 8, 8, belly)
    p.oval(80, 92, 45, 47, body, INK, 3.5)
    p.oval(80, 106, 28, 30, belly)
    if tier >= 3:  # head spots / stripes grow with the tier
        for i in range(min(3, tier - 2)):
            p.oval(80 + (i - 1) * 16, 56, 4, 4, dark)
    # face
    for s in (-1, 1):
        p.oval(80 + s * 14, 78, 10, 12, '#ffffff', INK, 2.5)
        p.oval(80 + s * 13, 80, 5.5, 7, INK)
        p.oval(80 + s * 11, 77, 2, 2, '#ffffff')
    p.arc(80, 92, 11, 8, 20, 160, INK, 3)
    p.oval(54, 94, 6, 4, '#ff7a8a88')
    p.oval(106, 94, 6, 4, '#ff7a8a88')
    # chest gem
    p.oval(80, 118, 9, 9, '#38bdf8', INK, 2.5)
    p.oval(77, 115, 3, 3, '#ffffffcc')
    if tier >= 9:  # crown
        p.poly([(56, 40), (60, 16), (70, 30), (80, 10), (90, 30), (100, 16), (104, 40)], '#ffd23f', INK, 3)
        p.oval(80, 24, 4, 4, '#ef4444')
    if tier == 11:  # sparkles
        for x, y in ((24, 30), (136, 40), (30, 120), (132, 118)):
            p.poly(art.star_pts(x, y, 9, 0.4, 4, -90), '#ffffff', '#ffd23f', 2)


def locked(p):
    shadow(p)
    col = '#0b2a47'
    for s in (-1, 1):
        p.oval(80 + s * 18, 140, 14, 8, col)
        p.oval(80 + s * 44, 102, 9, 15, col)
        p.oval(80 + s * 34, 52, 15, 15, col)
    p.oval(80, 92, 45, 47, col)
    try:
        from PIL import ImageFont
        f = ImageFont.truetype(art.FONT, 54 * art.S)
        p.d.text((80 * art.S, 92 * art.S), '?', font=f, fill='#4d7ea8', anchor='mm')
    except Exception:
        p.line([(72, 78), (80, 70), (88, 78), (80, 92), (80, 100)], '#4d7ea8', 7)
        p.oval(80, 112, 4, 4, '#4d7ea8')


def save(p, name):
    im = p.im.resize((160, 160), Image.LANCZOS)
    for d in (os.path.join(ROOT, 'public', 'levels'), os.path.join(ROOT, 'mobile_app', 'assets', 'levels')):
        os.makedirs(d, exist_ok=True)
        im.save(os.path.join(d, name + '.png'))


def main():
    for t in range(len(TIERS)):
        p = Pen()
        if t == 0:
            egg(p, False)
        elif t == 1:
            egg(p, True)
        else:
            creature(p, t)
        save(p, f'm{t}')
    p = Pen()
    locked(p)
    save(p, 'locked')
    print('tiers', len(TIERS), 'starts', TIER_STARTS)


if __name__ == '__main__':
    main()
