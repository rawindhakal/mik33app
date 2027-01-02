#!/usr/bin/env python3
"""Build every app icon (Android, PWA, favicon, notification) from scripts/app-icon-source.png.

The source has a white surround. It is flood-filled away from the edges; icons that must be
full squares (adaptive, maskable, iOS) continue the artwork's own colours outwards instead.
Needs Pillow. Run from anywhere: python3 scripts/gen-icons.py
"""
from collections import deque
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / 'mobile_app/android/app/src/main/res'
WEB = ROOT / 'public/icons'

src = Image.open(ROOT / 'scripts/app-icon-source.png').convert('RGB')
W, H = src.size
red = src.getchannel('R').load()

# 1. Everything pale that touches the border is surround, not icon.
outside = Image.new('L', (W, H), 0)
out = outside.load()
queue = deque([(x, y) for x in range(W) for y in (0, H - 1)] + [(x, y) for y in range(H) for x in (0, W - 1)])
while queue:
    x, y = queue.popleft()
    if 0 <= x < W and 0 <= y < H and not out[x, y] and red[x, y] > 90:
        out[x, y] = 255
        queue.extend(((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))
mask = ImageChops.invert(outside).filter(ImageFilter.MinFilter(9))  # drop the pale fringe
box = mask.getbbox()
art, mask = src.crop(box), mask.crop(box)
side = max(art.size)
art, mask = art.resize((side, side), Image.LANCZOS), mask.resize((side, side), Image.LANCZOS)

# The icon with its own rounded shape and a transparent surround.
rounded = art.convert('RGBA')
rounded.putalpha(mask.filter(ImageFilter.GaussianBlur(0.8)))


def full_square(canvas):
    """The artwork centred on a `canvas` px square, colours continued into every empty pixel."""
    off = (canvas - side) // 2
    a, m = art.load(), mask.load()
    mid = side / 2
    # Distance from the centre to the edge of the shape, found per pixel by stepping inwards.
    result = Image.new('RGB', (canvas, canvas))
    px = result.load()
    for cy in range(canvas):
        for cx in range(canvas):
            x, y = cx - off, cy - off
            if 0 <= x < side and 0 <= y < side and m[x, y] >= 250:
                px[cx, cy] = a[x, y]
                continue
            lo, hi = 0.0, 1.0  # fraction of the way from the centre to this pixel
            for _ in range(11):
                t = (lo + hi) / 2
                sx, sy = int(mid + (x - mid) * t), int(mid + (y - mid) * t)
                if 0 <= sx < side and 0 <= sy < side and m[sx, sy] >= 250:
                    lo = t
                else:
                    hi = t
            lo *= 0.992
            px[cx, cy] = a[int(mid + (x - mid) * lo), int(mid + (y - mid) * lo)]
    # Soften the continued area only, so it never shows streaks.
    keep = Image.new('L', (canvas, canvas), 0)
    keep.paste(mask.point(lambda v: 255 if v >= 250 else 0), (off, off))
    keep = keep.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(6))
    return Image.composite(result, result.filter(ImageFilter.GaussianBlur(34)), keep)


def save(img, path, size):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.resize((size, size), Image.LANCZOS).save(path, optimize=True)


# 2. Web / PWA
save(rounded, WEB / 'icon-512.png', 512)
save(rounded, WEB / 'icon-192.png', 192)
save(rounded, WEB / 'favicon-32.png', 32)
rounded.resize((48, 48), Image.LANCZOS).save(ROOT / 'public/favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
save(full_square(side), WEB / 'apple-touch-icon.png', 180)
# Maskable: launchers may crop to a circle 80% wide, so the bubble and strokes sit inside it.
save(full_square(round(side * 1.17)), WEB / 'icon-maskable-512.png', 512)

# 3. Android launcher. Adaptive layers are 108dp with 72dp visible: the artwork fills the visible part.
for density, scale in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    save(rounded, RES / f'mipmap-{density}/ic_launcher.png', round(48 * scale))
save(full_square(round(side * 1.5)), RES / 'drawable-nodpi/ic_launcher_foreground.png', 432)

# 4. One-colour mark (the "m" with two people) for status bars and themed icons.
whiteness = src.getchannel('R').point(lambda v: 0 if v < 120 else min(255, (v - 120) * 2))
region = Image.new('L', (W, H), 0)
ImageDraw.Draw(region).rectangle((300, 350, 930, 850), fill=255)
glyph = ImageChops.multiply(whiteness, region)


def large_blobs(img, least=5000):
    """Keep the m and the two heads; drop slivers of the bubble's highlight and the strokes."""
    px, seen, keep = img.load(), set(), Image.new('L', img.size, 0)
    for sx in range(300, 931, 4):
        for sy in range(350, 851, 4):
            if px[sx, sy] <= 128 or (sx, sy) in seen:
                continue
            blob, todo = [], [(sx, sy)]
            seen.add((sx, sy))
            while todo:
                x, y = todo.pop()
                blob.append((x, y))
                for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if n not in seen and px[n] > 128:
                        seen.add(n)
                        todo.append(n)
            if len(blob) >= least:
                for point in blob:
                    keep.putpixel(point, 255)
    return ImageChops.multiply(img, keep.filter(ImageFilter.MaxFilter(5)))


glyph = large_blobs(glyph)
glyph = glyph.crop(glyph.point(lambda v: 255 if v > 128 else 0).getbbox())


def mark(canvas, width):
    g = glyph.resize((width, round(width * glyph.height / glyph.width)), Image.LANCZOS)
    alpha = Image.new('L', (canvas, canvas), 0)
    alpha.paste(g, ((canvas - g.width) // 2, (canvas - g.height) // 2))
    img = Image.new('RGBA', (canvas, canvas), (255, 255, 255, 0))
    img.putalpha(alpha)
    return img


for density, scale in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    save(mark(192, 180), RES / f'drawable-{density}/ic_stat_mig33.png', round(24 * scale))
save(mark(432, 190), RES / 'drawable-nodpi/ic_launcher_monochrome.png', 432)
save(mark(192, 180), WEB / 'badge-96.png', 96)
print('icons written')
