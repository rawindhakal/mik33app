#!/usr/bin/env python3
"""Draws mig33's small inline emojis: 20 characters, each in 10 moods (all original art).

Output: public/emojis/<pack>_<mood>.png, the same files in mobile_app/assets/emojis/,
and the list both apps read (public/js/emoji-index.js, mobile_app/lib/core/emoji_index.dart).
A message holds `:pack_mood:`, e.g. `:momo_love:`.
"""
import importlib.util
import json
import math
import os

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
SIZE = 72

spec = importlib.util.spec_from_file_location('stickers', os.path.join(HERE, 'gen-stickers.py'))
art = importlib.util.module_from_spec(spec)
spec.loader.exec_module(art)
Pen, INK, WHITE, RED, GOLD = art.Pen, art.INK, art.WHITE, art.RED, art.GOLD

MOODS = ['happy', 'laugh', 'love', 'wink', 'cool', 'sad', 'cry', 'angry', 'shock', 'sleepy']

_face = art.face


def face(p, cx, cy, k, mood, shades=False):
    """The sticker face, with the extra marks that make a mood readable when tiny."""
    k *= 1.2
    _face(p, cx, cy, k, mood, shades or mood == 'cool')
    if mood == 'cry':
        for side in (-1, 1):
            p.oval(cx + side * 17 * k, cy + 9 * k, 5 * k, 9 * k, '#4aa8ff', '#1d4ed8', 1.5)
    elif mood == 'sleepy':
        x, y = cx + 24 * k, cy - 26 * k
        p.line([(x, y), (x + 14 * k, y), (x, y + 13 * k), (x + 14 * k, y + 13 * k)], '#2563eb', 4 * k)


art.face = face  # the sticker characters pick this up too


def round_head(p, mood, fill, outline=INK, r=62):
    p.oval(80, 80, r, r, fill, outline, 4)


def smile(p, mood):
    round_head(p, mood, '#ff6b5b' if mood == 'angry' else '#ffd23f')
    p.arc(80, 80, 50, 50, 210, 250, '#ffec99', 6)
    face(p, 80, 80, 1.9, mood)


def devil(p, mood):
    for side in (-1, 1):
        p.poly([(80 + side * 22, 34), (80 + side * 60, 6), (80 + side * 54, 52)], '#b91c1c', INK, 3)
    round_head(p, mood, '#a855f7', r=56)
    face(p, 80, 84, 1.7, mood)


def angel(p, mood):
    p.arc(80, 20, 36, 11, 0, 360, GOLD, 7)
    round_head(p, mood, '#fde4c8', r=54)
    face(p, 80, 86, 1.65, mood)


def cat(p, mood):
    for side in (-1, 1):
        p.poly([(80 + side * 12, 40), (80 + side * 58, 8), (80 + side * 58, 70)], '#fb923c', INK, 3)
    round_head(p, mood, '#fb923c', r=56)
    for side in (-1, 1):
        for y in (92, 104):
            p.line([(80 + side * 36, y), (80 + side * 68, y - 4)], INK, 2.5)
    face(p, 80, 84, 1.65, mood)


def dog(p, mood):
    round_head(p, mood, '#e8b887', r=56)
    for side in (-1, 1):
        p.oval(80 + side * 54, 66, 17, 36, '#92561f', INK, 3)
    p.oval(80, 100, 12, 8, INK)
    face(p, 80, 76, 1.6, mood)


def panda(p, mood):
    for side in (-1, 1):
        p.oval(80 + side * 44, 34, 22, 22, INK)
    round_head(p, mood, '#ffffff', r=58)
    for side in (-1, 1):
        p.oval(80 + side * 25, 74, 19, 21, '#c9ced8')
    face(p, 80, 82, 1.65, mood)


def monkey(p, mood):
    for side in (-1, 1):
        p.oval(80 + side * 60, 76, 18, 20, '#e8b887', '#7c4a21', 5)
    round_head(p, mood, '#8b5a2b', r=56)
    p.oval(64, 72, 24, 24, '#f3cfa2')
    p.oval(96, 72, 24, 24, '#f3cfa2')
    p.oval(80, 100, 38, 30, '#f3cfa2')
    face(p, 80, 82, 1.55, mood)


def frog(p, mood):
    for side in (-1, 1):
        p.oval(80 + side * 34, 42, 24, 24, '#4ade80', INK, 4)
    p.oval(80, 92, 66, 52, '#4ade80', INK, 4)
    face(p, 80, 82, 1.9, mood)


def bum(p, mood):
    """A cheeky cartoon bottom with a face. Silly, not rude."""
    peach, edge = '#ffb088', '#b45309'
    for side in (-1, 1):
        p.oval(80 + side * 26, 82, 46, 56, peach, edge, 4)
    p.rect(54, 40, 106, 124, peach)
    p.arc(80, 138, 12, 44, 255, 285, edge, 4)
    p.line([(80, 112), (80, 138)], edge, 4)
    for side in (-1, 1):
        p.oval(80 + side * 46, 94, 10, 7, '#f87171')
    face(p, 80, 66, 1.65, mood)


def star(p, mood):
    p.poly(art.star_pts(80, 86, 76, .55), '#facc15', INK, 4)
    face(p, 80, 88, 1.3, mood)


def ghost(p, mood):
    p.d.chord(p.box(24, 14, 136, 130), 180, 360, fill='#eef2ff', outline=INK, width=4 * art.S)
    p.rect(24, 70, 136, 124, '#eef2ff')
    for x in (38, 66, 94, 122):
        p.oval(x, 124, 14, 16, '#eef2ff')
    p.line([(24, 72), (24, 126)], INK, 4)
    p.line([(136, 72), (136, 126)], INK, 4)
    face(p, 80, 72, 1.7, mood)


def topi(p, mood):
    round_head(p, mood, art.SKIN, r=52)
    p.poly([(30, 62), (42, 12), (112, 8), (132, 58)], '#c2334d', INK, 3)
    for x in range(46, 112, 18):
        p.poly([(x, 36), (x + 8, 26), (x + 16, 36), (x + 8, 46)], '#fde68a')
    p.line([(32, 60), (132, 55)], '#1f2937', 6)
    face(p, 80, 92, 1.5, mood)


def sticker_character(name):
    return lambda p, mood: art.SUBJECTS[name](p, mood)


PACKS = [
    ('smile', 'Smileys', smile), ('ass', 'Cheeky Bum', bum), ('momo', 'Momo', sticker_character('momo')),
    ('chiya', 'Chiya', sticker_character('chiya')), ('mirchi', 'Khursani', sticker_character('khursani')),
    ('dil', 'Dil', sticker_character('dil')), ('haga', 'Haga', sticker_character('haga')),
    ('yeti', 'Yeti', sticker_character('yeti')), ('gaida', 'Gaida', sticker_character('gaida')),
    ('himal', 'Himal', sticker_character('himal')), ('devil', 'Devil', devil), ('angel', 'Angel', angel),
    ('cat', 'Biralo', cat), ('dog', 'Kukur', dog), ('panda', 'Panda', panda), ('monkey', 'Bandar', monkey),
    ('frog', 'Bhyaguto', frog), ('star', 'Tara', star), ('ghost', 'Bhoot', ghost), ('topi', 'Topi Dai', topi),
]


def render(draw, mood):
    p = Pen()
    draw(p, mood)
    box = p.im.getbbox()
    cut = p.im.crop(box)
    side = max(cut.size)
    square = Image.new('RGBA', (side, side))
    square.paste(cut, ((side - cut.width) // 2, (side - cut.height) // 2), cut)
    small = square.resize((SIZE, SIZE), Image.LANCZOS)
    return small.quantize(colors=96, method=Image.FASTOCTREE)


def main():
    web = os.path.join(ROOT, 'public', 'emojis')
    app = os.path.join(ROOT, 'mobile_app', 'assets', 'emojis')
    os.makedirs(web, exist_ok=True)
    os.makedirs(app, exist_ok=True)
    for pack, _name, draw in PACKS:
        for mood in MOODS:
            image = render(draw, mood)
            for folder in (web, app):
                image.save(os.path.join(folder, '%s_%s.png' % (pack, mood)), optimize=True)

    packs = [[pack, name] for pack, name, _ in PACKS]
    note = 'Written by scripts/gen-emojis.py'
    with open(os.path.join(ROOT, 'public', 'js', 'emoji-index.js'), 'w') as out:
        out.write('// %s\nexport const EMOJI_MOODS = %s;\nexport const EMOJI_PACKS = %s;\n' % (
            note, json.dumps(MOODS), json.dumps(packs)))
    with open(os.path.join(ROOT, 'mobile_app', 'lib', 'core', 'emoji_index.dart'), 'w') as out:
        out.write('// %s\nconst emojiMoods = <String>[%s];\nconst emojiPacks = <(String, String)>[\n%s\n];\n' % (
            note, ', '.join("'%s'" % m for m in MOODS), '\n'.join("  ('%s', '%s')," % (a, b) for a, b in packs)))
    print('Drew %d emojis in %d packs' % (len(PACKS) * len(MOODS), len(PACKS)))


if __name__ == '__main__':
    main()
