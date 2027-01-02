#!/usr/bin/env python3
"""Build the in-app logo (light and dark, transparent) from scripts/logo-source.png.

The source sits on white. The mark and the orange pill are cut out from the edges inwards, so
the white inside them stays. The lettering is un-mixed from white, which also clears the holes
in the letters. The dark variant sets the navy word and grey tagline in light colours.
Needs Pillow. Run from anywhere: python3 scripts/gen-logo.py
"""
from collections import deque
from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
src = Image.open(ROOT / 'scripts/logo-source.png').convert('RGB')
W, H = src.size
s = W / 1536  # the regions below are measured on a 1536 px wide source
px = src.load()

outside = Image.new('L', (W, H), 0)
out = outside.load()
queue = deque([(x, y) for x in range(W) for y in (0, H - 1)] + [(x, y) for y in range(H) for x in (0, W - 1)])
while queue:
    x, y = queue.popleft()
    if 0 <= x < W and 0 <= y < H and not out[x, y] and min(px[x, y]) > 215:
        out[x, y] = 255
        queue.extend(((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))
solid = outside.point(lambda v: 255 - v).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7)).load()

NAVY, GREY = (3, 76, 162), (82, 93, 108)


def build(word, tagline):
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    o = img.load()
    for y in range(H):
        for x in range(W):
            r, g, b = px[x, y]
            if 845 * s <= y:                          # tagline and its two rules
                a = min(255, max(0, (250 - r) * 255 // (250 - GREY[0])))
                o[x, y] = (*tagline, a if a > 6 else 0)
            elif 625 * s <= y and x < 946 * s:        # the word "mivoo"
                a = min(255, max(0, (250 - r) * 255 // (250 - 20)))
                o[x, y] = (*word, a if a > 6 else 0)
            else:                                     # bubble, strokes and ".me" pill
                o[x, y] = (r, g, b, solid[x, y])
    img = img.crop(img.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox())
    return img.resize((720, round(720 * img.height / img.width)), Image.LANCZOS)


light = build(NAVY, GREY)
dark = build((255, 255, 255), (190, 200, 214))
for folder in (ROOT / 'public/icons', ROOT / 'mobile_app/assets/images'):
    light.save(folder / 'logo.png', optimize=True)
    dark.save(folder / 'logo-dark.png', optimize=True)
# Launch screen: drawn pixel for pixel on a white window.
splash = light.resize((600, round(600 * light.height / light.width)), Image.LANCZOS)
splash.save(ROOT / 'mobile_app/android/app/src/main/res/drawable-nodpi/launch_logo.png', optimize=True)
print('logo', light.size)
