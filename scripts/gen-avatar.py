#!/usr/bin/env python3
"""Single source for mig33's avatar art. Writes the same vector parts for web and Android.

A layer is [path, fill, stroke, strokeWidth, opacity] on a 100x100 portrait. Colours are
either '#rrggbb' or a token the renderer swaps in: skin, shade, hair, top, topDark.
Paths use only absolute M L H V C Q Z, which the Android painter understands.
"""
import json
import os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
K = 0.5523
INK = '#1f2430'
WHITE = '#ffffff'
LIP = '#8c3b3b'
GOLD = '#f5b82e'


def f(path, fill, opacity=1):
    return [path, fill, '', 0, opacity]


def s(path, stroke, width=1.8, opacity=1):
    return [path, '', stroke, width, opacity]


def n(v):
    return ('%.2f' % v).rstrip('0').rstrip('.')


def ellipse(cx, cy, rx, ry):
    kx, ky = rx * K, ry * K
    pts = [(cx, cy - ry), (cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy),
           (cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry),
           (cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy),
           (cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry)]
    return 'M' + ' '.join(map(n, pts[0])) + ''.join(' C' + ' '.join(map(n, p)) for p in pts[1:]) + ' Z'


def dot(cx, cy, r):
    return ellipse(cx, cy, r, r)


def star(cx, cy, r):
    q = r * 0.28
    return ('M%s %s Q%s %s %s %s Q%s %s %s %s Q%s %s %s %s Q%s %s %s %s Z' % tuple(map(n, (
        cx, cy - r, cx + q, cy - q, cx + r, cy, cx + q, cy + q, cx, cy + r,
        cx - q, cy + q, cx - r, cy, cx - q, cy - q, cx, cy - r))))


FULL = 'M0 0 H100 V100 H0 Z'
SHOULDERS = 'M13 100 C13 83 27 75 42 73 C44 80 56 80 58 73 C73 75 87 83 87 100 Z'


def option(oid, label, layers, back=(), store=''):
    o = {'id': oid, 'label': label, 'layers': list(layers)}
    if back:
        o['back'] = list(back)
    if store:
        o['store'] = store
    return o


def backdrop(oid, label, base, glow, extra=(), store=''):
    return option(oid, label, [f(FULL, base), f(dot(50, 52, 40), glow, 0.55)] + list(extra), store=store)


PARTS = {}

PARTS['bg'] = [
    backdrop('sky', 'Sky', '#38bdf8', '#bae6fd'),
    backdrop('sunset', 'Sunset', '#fb7a3c', '#ffd08a'),
    backdrop('mint', 'Mint', '#34c79a', '#c4f5e3'),
    backdrop('grape', 'Grape', '#7c5cff', '#cfc2ff'),
    backdrop('rose', 'Rose', '#f4648c', '#ffc9d8'),
    backdrop('slate', 'Slate', '#475569', '#94a3b8'),
    backdrop('lemon', 'Lemon', '#f2c12e', '#fff0b3'),
    backdrop('sakura', 'Sakura', '#ffd3e4', '#fff0f6',
             [f(star(x, y, r), '#ff7fae') for x, y, r in ((14, 18, 6), (84, 24, 5), (12, 58, 4), (90, 62, 5), (74, 9, 3))],
             'bg:sakura'),
    backdrop('night', 'Night', '#101c3a', '#27407a',
             [f(dot(82, 18, 9), '#fff2a8'), f(dot(86, 15, 8), '#101c3a')]
             + [f(star(x, y, r), WHITE) for x, y, r in ((16, 16, 3), (30, 8, 2), (12, 44, 2), (90, 46, 2.5), (66, 7, 2))],
             'bg:night'),
]

PARTS['face'] = [
    option('oval', 'Oval', [f('M50 20 C62 20 69 29 69 43 C69 59 60 70 50 70 C40 70 31 59 31 43 C31 29 38 20 50 20 Z', 'skin')]),
    option('round', 'Round', [f('M50 21 C63 21 70 31 70 45 C70 60 61 68 50 68 C39 68 30 60 30 45 C30 31 37 21 50 21 Z', 'skin')]),
    option('square', 'Square', [f('M50 20 C63 20 69 27 69 40 L69 53 C69 63 61 69 50 69 C39 69 31 63 31 53 L31 40 C31 27 37 20 50 20 Z', 'skin')]),
    option('heart', 'Heart', [f('M50 20 C63 20 70 28 70 41 C70 55 57 71 50 71 C43 71 30 55 30 41 C30 28 37 20 50 20 Z', 'skin')]),
]

PARTS['eyes'] = [
    option('round', 'Bright', [f(dot(42, 45, 2.8), INK), f(dot(58, 45, 2.8), INK), f(dot(43, 44, 0.9), WHITE), f(dot(59, 44, 0.9), WHITE)]),
    option('wide', 'Wide', [f(ellipse(42, 45, 4.2, 3.8), WHITE), f(ellipse(58, 45, 4.2, 3.8), WHITE), f(dot(42, 45.4, 2.3), INK), f(dot(58, 45.4, 2.3), INK), f(dot(43, 44.4, 0.8), WHITE), f(dot(59, 44.4, 0.8), WHITE)]),
    option('happy', 'Happy', [s('M38 46 Q42 41 46 46', INK, 2), s('M54 46 Q58 41 62 46', INK, 2)]),
    option('calm', 'Calm', [s('M38 44 Q42 48 46 44', INK, 2), s('M54 44 Q58 48 62 44', INK, 2)]),
    option('wink', 'Wink', [f(dot(42, 45, 2.8), INK), f(dot(43, 44, 0.9), WHITE), s('M54 45 Q58 42 62 45', INK, 2)]),
    option('sharp', 'Sharp', [f('M37 46 Q42 40 47 44 Q43 49 37 46 Z', INK), f('M63 46 Q58 40 53 44 Q57 49 63 46 Z', INK)]),
    option('stars', 'Starry', [f(star(42, 45, 4.4), '#f59e0b'), f(star(58, 45, 4.4), '#f59e0b')]),
]

PARTS['brows'] = [
    option('soft', 'Soft', [s('M37.5 39 Q42 36 46.5 38.5', 'hair', 1.6), s('M53.5 38.5 Q58 36 62.5 39', 'hair', 1.6)]),
    option('straight', 'Straight', [s('M37.5 38 L46.5 38', 'hair', 2), s('M53.5 38 L62.5 38', 'hair', 2)]),
    option('bold', 'Bold', [s('M37 38.5 Q42 36.5 47 38', 'hair', 3.2), s('M53 38 Q58 36.5 63 38.5', 'hair', 3.2)]),
    option('raised', 'Raised', [s('M37.5 36 Q42 32.5 46.5 36', 'hair', 1.8), s('M53.5 39 L62.5 39', 'hair', 1.8)]),
    option('serious', 'Serious', [s('M37.5 36 L46.5 39.5', 'hair', 2.4), s('M62.5 36 L53.5 39.5', 'hair', 2.4)]),
]

PARTS['mouth'] = [
    option('smile', 'Smile', [s('M43 59 Q50 65 57 59', LIP, 2.2)]),
    option('grin', 'Grin', [f('M42 58 Q50 70 58 58 Z', WHITE), s('M42 58 Q50 70 58 58 Z', LIP, 1.4)]),
    option('laugh', 'Laugh', [f('M42 57 Q50 72 58 57 Z', '#5b1f27'), f('M45 63 Q50 60 55 63 Q50 67 45 63 Z', '#f0788c')]),
    option('smirk', 'Smirk', [s('M44 62 Q53 63 57 57', LIP, 2.2)]),
    option('cool', 'Cool', [s('M44 60.5 L56 60.5', LIP, 2.2)]),
    option('oh', 'Wow', [f(ellipse(50, 61, 3.2, 4), '#5b1f27')]),
    option('tongue', 'Cheeky', [f('M46 60 C46 70 54 70 54 60 Z', '#f0788c'), s('M43 59 Q50 63 57 59', LIP, 2.2)]),
]

PARTS['beard'] = [
    option('none', 'Clean', []),
    option('stubble', 'Stubble', [f('M31 47 C31 62 40 70 50 70 C60 70 69 62 69 47 C65 57 58 55 50 55 C42 55 35 57 31 47 Z', 'hair', 0.22)]),
    option('mustache', 'Moustache', [f('M41 57 Q45 52.5 50 55 Q55 52.5 59 57 Q54 57.5 50 56.5 Q46 57.5 41 57 Z', 'hair')]),
    option('goatee', 'Goatee', [f('M45 65 Q50 68 55 65 Q57 73 50 74 Q43 73 45 65 Z', 'hair')]),
    option('full', 'Full beard', [f('M31 45 C30 63 39 75 50 75 C61 75 70 63 69 45 C66 55 63 56 59 55 C55 52 45 52 41 55 C37 56 34 55 31 45 Z', 'hair')]),
]

CAP_TOP = 'M31 40 C30 24 39 17 50 17 C61 17 70 24 69 40 C66 31 61 28 50 28 C39 28 34 31 31 40 Z'
PARTS['hair'] = [
    option('crop', 'Crop', [f(CAP_TOP, 'hair')]),
    option('quiff', 'Quiff', [f('M31 41 C28 23 39 15 51 13 C66 10 74 22 69 41 C68 33 65 29 60 27 C50 32 38 27 34 33 Z', 'hair')]),
    option('side', 'Side part', [f('M30 43 C28 23 40 16 52 17 C65 17 72 27 70 44 C66 35 62 31 57 25 C50 32 40 33 33 33 Z', 'hair')]),
    option('curls', 'Curls', [f(dot(x, y, r), 'hair') for x, y, r in ((33, 33, 7), (37, 24, 8), (47, 19, 8.5), (58, 20, 8.5), (65, 26, 7.5), (68, 35, 6))]),
    option('afro', 'Afro', [f('M31 41 C31 27 40 23 50 23 C60 23 69 27 69 41 C73 31 70 20 50 18 C30 20 27 31 31 41 Z', 'hair')], back=[f(dot(50, 34, 26), 'hair')]),
    option('long', 'Long', [f('M31 44 C30 24 40 17 50 17 C60 17 70 24 69 44 C64 34 58 28 52 24 C48 32 38 36 31 44 Z', 'hair')],
           back=[f('M28 40 C27 19 40 13 50 13 C60 13 73 19 72 40 L77 75 C69 82 61 78 58 70 L42 70 C39 78 31 82 23 75 Z', 'hair')]),
    option('bob', 'Bob', [f('M31 39 C31 24 40 18 50 18 C60 18 69 24 69 39 C60 33 40 33 31 39 Z', 'hair')],
           back=[f('M27 43 C25 20 39 14 50 14 C61 14 75 20 73 43 L74 63 C68 69 61 67 60 62 L40 62 C39 67 32 69 26 63 Z', 'hair')]),
    option('bun', 'Top bun', [f(CAP_TOP, 'hair'), f(dot(50, 13.5, 8), 'hair')]),
    option('pony', 'Ponytail', [f(CAP_TOP, 'hair')], back=[f('M64 24 C84 24 85 50 75 69 C75 53 71 43 62 36 Z', 'hair')]),
    option('braids', 'Braids', [f(CAP_TOP, 'hair')] + [f(dot(x, y, 4.2), 'hair') for x in (29.5, 70.5) for y in (42, 49, 56, 63, 70)]),
    option('mohawk', 'Mohawk', [f(CAP_TOP, 'hair', 0.3), f('M43 27 C39 12 50 5 60 8 C56 12 63 17 57 27 Z', 'hair')]),
    option('none', 'Bald', []),
]

PARTS['glasses'] = [
    option('none', 'None', []),
    option('round', 'Round', [f(dot(42, 45, 6.5), WHITE, 0.18), f(dot(58, 45, 6.5), WHITE, 0.18), s(dot(42, 45, 6.5), INK, 1.5), s(dot(58, 45, 6.5), INK, 1.5), s('M48.5 44 Q50 42.5 51.5 44', INK, 1.5), s('M35.5 44 L31 43', INK, 1.5), s('M64.5 44 L69 43', INK, 1.5)]),
    option('square', 'Square', [s('M35 40 H48 V50 H35 Z', INK, 1.8), s('M52 40 H65 V50 H52 Z', INK, 1.8), s('M48 43 L52 43', INK, 1.8), s('M35 43 L31 43', INK, 1.8), s('M65 43 L69 43', INK, 1.8)]),
    option('shades', 'Gold shades', [f('M34 40 H48 C48 52 36 53 34 40 Z', '#141821'), f('M52 40 H66 C64 53 52 52 52 40 Z', '#141821'), s('M31 40.5 L69 40.5', GOLD, 2), s('M37 43 L40 47', WHITE, 1.2, 0.6), s('M55 43 L58 47', WHITE, 1.2, 0.6)], store='acc:sunglasses'),
]

PARTS['hat'] = [
    option('none', 'None', []),
    option('cap', 'Cap', [f('M30 33 C30 10 70 10 70 33 Z', 'top'), f('M29 30 H71 C80 30 82 36 80 37 C70 34 60 34 29 35 Z', 'topDark'), f(dot(50, 22, 4), WHITE, 0.9)]),
    option('beanie', 'Beanie', [f('M29 35 C28 8 72 8 71 35 Z', 'top'), f('M28 28 H72 V36 H28 Z', 'topDark'), f(dot(50, 11, 5), 'topDark')]),
    option('headphones', 'DJ phones', [s('M28 46 C24 8 76 8 72 46', INK, 4), f(ellipse(29, 47, 5.5, 8.5), '#f97316'), f(ellipse(71, 47, 5.5, 8.5), '#f97316')], store='hair:headphones'),
    option('crown', 'Crown', [f('M35 27 L33 7 L42 17 L50 3 L58 17 L67 7 L65 27 Z', GOLD), f('M35 23 H65 V28 H35 Z', '#d98e0b'), f(dot(50, 18, 2.4), '#e5484d'), f(dot(40, 20, 1.6), '#38bdf8'), f(dot(60, 20, 1.6), '#38bdf8')], store='hair:crown'),
]

BASE = f(SHOULDERS, 'top')
PARTS['top'] = [
    option('tee', 'Tee', [BASE, s('M42 74 C44 81 56 81 58 74', 'topDark', 2.4)]),
    option('hoodie', 'Hoodie', [BASE, f('M32 78 C36 71 42 71 42 73 C43 83 57 83 58 73 C58 71 64 71 68 78 C62 90 38 90 32 78 Z', 'topDark'), s('M45 85 L44 95', WHITE, 1.6), s('M55 85 L56 95', WHITE, 1.6)]),
    option('shirt', 'Shirt', [BASE, f('M42 73 L50 82 L43 87 L37 76 Z', WHITE), f('M58 73 L50 82 L57 87 L63 76 Z', WHITE), s('M50 83 L50 100', 'topDark', 1.4), f(dot(50, 89, 1.2), WHITE), f(dot(50, 96, 1.2), WHITE)]),
    option('vneck', 'V-neck', [BASE, f('M42 73 L50 87 L58 73 C56 80 44 80 42 73 Z', 'shade'), s('M41 73.5 L50 88 L59 73.5', 'topDark', 2.2)]),
    option('jacket', 'Jacket', [BASE, f('M41 74 L50 100 L59 74 C56 80 44 80 41 74 Z', WHITE), s('M41 74 L50 100 L59 74', 'topDark', 2.6)]),
    option('stripes', 'Stripes', [BASE, s('M23 84 Q50 92 77 84', WHITE, 3.5, 0.85), s('M17 93 Q50 101 83 93', WHITE, 3.5, 0.85)]),
    option('turtle', 'Turtleneck', [BASE, f('M40 66 C44 71 56 71 60 66 L60 76 C56 81 44 81 40 76 Z', 'topDark')]),
    option('suit', 'Executive suit', [f(SHOULDERS, '#1f2937'), f('M41 73 L50 96 L59 73 C56 80 44 80 41 73 Z', WHITE), f('M48 80 H52 L53.5 92 L50 97 L46.5 92 Z', '#e5484d'), s('M41 73 L36 84 L50 99 L64 84 L59 73', '#111827', 2)], store='outfit:suit_black'),
    option('trench', 'Trench coat', [f(SHOULDERS, '#b08968'), f('M42 73 L50 90 L58 73 C56 80 44 80 42 73 Z', '#3b2f2a'), f('M42 73 L29 79 L50 93 Z', '#c9a483'), f('M58 73 L71 79 L50 93 Z', '#c9a483'), s('M16 94 L84 94', '#6f4e37', 3.5), f(dot(50, 94, 2.6), GOLD)], store='outfit:trench'),
    option('hero', 'Hero cape', [f(SHOULDERS, '#2563eb'), f(star(50, 90, 8), GOLD), f(dot(31, 80, 3), GOLD), f(dot(69, 80, 3), GOLD)],
           back=[f('M26 70 L4 100 L96 100 L74 70 Z', '#dc2626')], store='outfit:superhero'),
]

PARTS['pal'] = [
    option('none', 'None', []),
    option('cat', 'Lucky cat', [f('M68 81 L69 68 L76 75 Z', '#f59e0b'), f('M94 81 L93 68 L86 75 Z', '#f59e0b'), f(dot(81, 86, 13), '#fbbf24'), f(dot(76, 84, 1.8), INK), f(dot(86, 84, 1.8), INK), f('M79 89 H83 L81 91 Z', LIP), s('M70 89 L76 90', INK, 0.8), s('M92 89 L86 90', INK, 0.8)], store='acc:cat'),
    option('dragon', 'Baby dragon', [f('M71 77 L65 66 L77 72 Z', '#b91c1c'), f('M91 77 L97 66 L85 72 Z', '#b91c1c'), f(dot(81, 85, 13), '#ef4444'), f(ellipse(81, 91, 8, 5.5), '#fca5a5'), f(dot(76, 82, 2.6), WHITE), f(dot(86, 82, 2.6), WHITE), f(dot(76, 82.4, 1.4), INK), f(dot(86, 82.4, 1.4), INK), f(dot(78, 90, 0.9), INK), f(dot(84, 90, 0.9), INK)], store='acc:dragon'),
    option('guitar', 'Rock guitar', [s('M82 84 L95 58', '#7c4a21', 4), f('M93 56 L99 59 L97 63 L91 60 Z', INK), f(dot(79, 89, 10), '#e5484d'), f(dot(84, 79, 7), '#e5484d'), f(dot(80, 86, 3.4), INK), s('M75 93 L90 66', WHITE, 0.7)], store='acc:guitar'),
    option('car', 'Sports car', [f('M64 90 C66 82 72 82 76 82 C80 75 90 75 93 83 C98 84 99 87 98 92 H64 Z', '#22c55e'), f('M79 81 C82 77 89 77 90 82 Z', '#dbeafe'), f(dot(72, 93, 4.6), INK), f(dot(90, 93, 4.6), INK), f(dot(72, 93, 1.8), WHITE), f(dot(90, 93, 1.8), WHITE)], store='acc:car'),
]

COLORS = {
    'skin': [['s1', '#ffe0c7', '#efbf9f'], ['s2', '#f6c9a0', '#dca576'], ['s3', '#e3a877', '#c4875a'],
             ['s4', '#bd7f4f', '#9c6238'], ['s5', '#8d5636', '#6e4027'], ['s6', '#5d3824', '#442718']],
    'hairColor': [['black', '#1d1b22'], ['brown', '#5b3a24'], ['chestnut', '#8c4a2b'], ['blonde', '#e8b54b'],
                  ['red', '#c2412d'], ['silver', '#c3ccd6'], ['blue', '#2f7de1'], ['pink', '#ec5f9d'], ['purple', '#7c4dcc']],
    'topColor': [['azure', '#0ea5e9'], ['orange', '#f97316'], ['green', '#16a34a'], ['red', '#e5484d'],
                 ['violet', '#7c5cff'], ['black', '#262b36'], ['cream', '#e9dcc3'], ['pink', '#ec5f9d']],
}

# The order of the maker's tabs. Keys are the fields stored in the avatar.
CATEGORIES = [['skin', 'Skin'], ['face', 'Face'], ['hair', 'Hair'], ['hairColor', 'Hair colour'], ['eyes', 'Eyes'],
              ['brows', 'Brows'], ['mouth', 'Mouth'], ['beard', 'Beard'], ['glasses', 'Glasses'], ['hat', 'Headwear'],
              ['top', 'Outfit'], ['topColor', 'Outfit colour'], ['pal', 'Companion'], ['bg', 'Backdrop']]

DEFAULT = {'type': 'persona', 'skin': 's2', 'face': 'oval', 'hair': 'quiff', 'hairColor': 'brown', 'eyes': 'round',
           'brows': 'soft', 'mouth': 'smile', 'beard': 'none', 'glasses': 'none', 'hat': 'none', 'top': 'hoodie',
           'topColor': 'azure', 'pal': 'none', 'bg': 'sky'}

# Fixed pieces of every portrait.
BODY = {
    'neck': [f('M42 60 H58 V76 C56 81 44 81 42 76 Z', 'shade')],
    'ears': [f(dot(31, 46, 4.8), 'skin'), f(dot(69, 46, 4.8), 'skin'), f(dot(31, 46, 2), 'shade'), f(dot(69, 46, 2), 'shade')],
    'nose': [s('M50 47 Q47.5 53 51.5 53.5', 'shade', 1.6)],
    'blush': [f(ellipse(37.5, 54, 3.6, 2.2), '#ff6f8b', 0.22), f(ellipse(62.5, 54, 3.6, 2.2), '#ff6f8b', 0.22)],
}

DATA = {'parts': PARTS, 'colors': COLORS, 'categories': CATEGORIES, 'defaults': DEFAULT, 'body': BODY}
BLOB = json.dumps(DATA, separators=(',', ':'))
HEADER = '// Generated by scripts/gen-avatar.py. Edit the script, not this file.\n'

with open(os.path.join(ROOT, 'public', 'js', 'avatar-parts.js'), 'w') as out:
    out.write(HEADER + 'export const AVATAR = ' + BLOB + ';\n')
with open(os.path.join(ROOT, 'mobile_app', 'lib', 'widgets', 'avatar_parts.dart'), 'w') as out:
    out.write(HEADER + "const String kAvatarData = r'''" + BLOB + "''';\n")
print('Wrote %d options in %d categories' % (sum(map(len, PARTS.values())), len(CATEGORIES)))
