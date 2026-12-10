#!/usr/bin/env python3
"""Draws mig33's animated sticker packs (all original art) and the catalogue the app sells.

Output: public/stickers/<pack>/<1-10>.webp and src/stickers.json.
Needs Pillow. Captions are in Roman Nepali, the way people type in chat.
"""
import json
import math
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'stickers')
SIZE, SS, FRAMES = 160, 3, 10
FONT = '/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf'
INK, WHITE, RED, GOLD, BLUE = '#22242d', '#ffffff', '#e5384f', '#f9b928', '#2f7de1'
SKIN, SKIN_D, HAIR = '#f0bd8c', '#d29666', '#26201f'
S = SS  # drawing unit


class Pen:
    """Draws on a supersampled layer using 160-unit coordinates."""

    def __init__(self):
        self.im = Image.new('RGBA', (SIZE * S, SIZE * S))
        self.d = ImageDraw.Draw(self.im)

    def box(self, x0, y0, x1, y1):
        return [x0 * S, y0 * S, x1 * S, y1 * S]

    def oval(self, cx, cy, rx, ry, fill, outline=None, w=2.5):
        self.d.ellipse(self.box(cx - rx, cy - ry, cx + rx, cy + ry), fill=fill, outline=outline, width=int(w * S))

    def rect(self, x0, y0, x1, y1, fill, r=0, outline=None, w=2.5):
        self.d.rounded_rectangle(self.box(x0, y0, x1, y1), radius=r * S, fill=fill, outline=outline, width=int(w * S))

    def poly(self, pts, fill, outline=None, w=2.5):
        p = [(x * S, y * S) for x, y in pts]
        self.d.polygon(p, fill=fill)
        if outline:
            self.line(pts + pts[:1], outline, w)

    def line(self, pts, fill, w=3):
        p = [(x * S, y * S) for x, y in pts]
        self.d.line(p, fill=fill, width=int(w * S), joint='curve')
        r = w * S / 2
        for x, y in (p[0], p[-1]):
            self.d.ellipse([x - r, y - r, x + r, y + r], fill=fill)

    def arc(self, cx, cy, rx, ry, a0, a1, fill, w=3):
        pts = [(cx + rx * math.cos(math.radians(a)), cy + ry * math.sin(math.radians(a)))
               for a in range(a0, a1 + 1, 8)]
        self.line(pts, fill, w)


def star_pts(cx, cy, r, inner=0.45, n=5, turn=-90):
    return [(cx + (r if i % 2 == 0 else r * inner) * math.cos(math.radians(turn + i * 180 / n)),
             cy + (r if i % 2 == 0 else r * inner) * math.sin(math.radians(turn + i * 180 / n))) for i in range(n * 2)]


def heart(p, cx, cy, r, fill=RED):
    p.oval(cx - r * .5, cy - r * .25, r * .55, r * .55, fill)
    p.oval(cx + r * .5, cy - r * .25, r * .55, r * .55, fill)
    p.poly([(cx - r * 1.02, cy - r * .1), (cx + r * 1.02, cy - r * .1), (cx, cy + r)], fill)


# ---------- faces ----------

def face(p, cx, cy, k, mood, shades=False):
    """Eyes, brows and mouth around (cx, cy); k scales the spacing."""
    ex, ey = 13 * k, cy - 4 * k
    for side in (-1, 1):
        x = cx + side * ex
        if shades:
            continue
        if mood in ('happy', 'laugh', 'smug') or (mood == 'wink' and side == 1):
            p.arc(x, ey + 2 * k, 6 * k, 6 * k, 200, 340, INK, 3 * k)
        elif mood == 'love':
            heart(p, x, ey, 7 * k)
        elif mood == 'sleepy':
            p.line([(x - 5 * k, ey), (x + 5 * k, ey)], INK, 3 * k)
        elif mood == 'dizzy':
            p.line([(x - 4 * k, ey - 4 * k), (x + 4 * k, ey + 4 * k)], INK, 3 * k)
            p.line([(x - 4 * k, ey + 4 * k), (x + 4 * k, ey - 4 * k)], INK, 3 * k)
        elif mood == 'shock':
            p.oval(x, ey, 7 * k, 8 * k, WHITE, INK, 2 * k)
            p.oval(x, ey, 2.5 * k, 2.5 * k, INK)
        else:
            p.oval(x, ey, 4 * k, 5 * k, INK)
            p.oval(x + 1.4 * k, ey - 1.8 * k, 1.4 * k, 1.4 * k, WHITE)
    if shades:
        for side in (-1, 1):
            x = cx + side * ex
            p.rect(x - 11 * k, ey - 6 * k, x + 11 * k, ey + 8 * k, '#101218', 5 * k, INK, 1.5 * k)
            p.line([(x - 6 * k, ey - 2 * k), (x - 2 * k, ey - 2 * k)], '#8fd3ff', 2 * k)
        p.line([(cx - 3 * k, ey - 2 * k), (cx + 3 * k, ey - 2 * k)], INK, 2.5 * k)
    if mood in ('angry', 'sad', 'cry', 'shock', 'smug'):
        for side in (-1, 1):
            inner, outer = {'angry': (-8, -15), 'smug': (-13, -16) if side < 0 else (-18, -17)}.get(mood, (-16, -11))
            p.line([(cx + side * (ex - 6 * k), cy + inner * k), (cx + side * (ex + 7 * k), cy + outer * k)], INK, 3 * k)
    my = cy + 13 * k
    if mood in ('laugh', 'love'):
        p.d.chord(p.box(cx - 12 * k, my - 12 * k, cx + 12 * k, my + 10 * k), 0, 180, fill='#6d1f2b', outline=INK,
                  width=int(2 * k * S))
        p.oval(cx, my + 6 * k, 6 * k, 3 * k, '#f2798d')
    elif mood in ('happy', 'wink', 'cool'):
        p.arc(cx, my - 5 * k, 11 * k, 9 * k, 25, 155, INK, 3 * k)
    elif mood in ('angry', 'sad'):
        p.arc(cx, my + 8 * k, 9 * k, 7 * k, 215, 325, INK, 3 * k)
    elif mood == 'cry':
        p.oval(cx, my + 2 * k, 8 * k, 7 * k, '#6d1f2b', INK, 2 * k)
    elif mood == 'shock':
        p.oval(cx, my + 2 * k, 5 * k, 8 * k, '#6d1f2b', INK, 2 * k)
    elif mood == 'smug':
        p.line([(cx - 8 * k, my + 2 * k), (cx + 2 * k, my + 2 * k), (cx + 10 * k, my - 4 * k)], INK, 3 * k)
    else:
        p.line([(cx - 6 * k, my), (cx + 6 * k, my)], INK, 3 * k)


# ---------- characters ----------

def head(p, skin=SKIN):
    for x in (48, 112):
        p.oval(x, 68, 8, 10, skin, INK, 2)
    p.oval(80, 64, 33, 37, skin, INK)


def shoulders(p, fill):
    p.d.chord(p.box(28, 94, 132, 190), 180, 360, fill=fill, outline=INK, width=int(2.5 * S))
    p.rect(70, 92, 90, 106, SKIN_D, 6)


def balen(p, mood):
    shoulders(p, '#171a22')
    p.poly([(68, 102), (80, 122), (92, 102)], WHITE)
    p.poly([(77, 108), (83, 108), (85, 128), (80, 134), (75, 128)], '#111111')
    head(p)
    p.d.chord(p.box(47, 62, 113, 104), 10, 170, fill='#b98d6b')  # trimmed beard
    p.oval(80, 80, 24, 17, SKIN)
    p.poly([(47, 60), (46, 36), (60, 22), (92, 20), (112, 34), (113, 60), (104, 42), (84, 38), (62, 42)], HAIR)
    face(p, 80, 66, 1.05, mood, shades=True)


def neta(p, mood):
    shoulders(p, '#6b7280')
    p.line([(80, 104), (96, 150)], '#4b5563', 2)
    for i, a in enumerate(range(20, 165, 13)):
        x, y = 80 + 34 * math.cos(math.radians(a)), 100 + 36 * math.sin(math.radians(a))
        p.oval(x, y, 6.5, 6.5, '#f59e0b' if i % 2 else '#fbbf24', '#b45309', 1.2)
    head(p)
    p.poly([(46, 44), (54, 12), (104, 8), (114, 40)], '#c2334d', INK)  # dhaka topi
    for x in range(56, 106, 12):
        p.poly([(x, 24), (x + 5, 17), (x + 10, 24), (x + 5, 31)], '#fde68a')
    p.line([(48, 41), (113, 37)], '#1f2937', 4)
    face(p, 80, 66, 1, mood)
    p.poly([(62, 79), (72, 72), (80, 76), (88, 72), (98, 79), (86, 80), (80, 78), (74, 80)], HAIR)


def sathi(p, mood, shirt=BLUE):
    shoulders(p, shirt)
    head(p)
    p.poly([(46, 58), (44, 34), (62, 18), (80, 24), (98, 14), (116, 36), (113, 58), (100, 40), (78, 44), (58, 38)], HAIR)
    face(p, 80, 66, 1, mood)


def didi(p, mood):
    p.rect(40, 30, 120, 122, HAIR, 36)
    shoulders(p, '#db2777')
    head(p)
    p.d.chord(p.box(46, 22, 114, 74), 180, 360, fill=HAIR)
    p.oval(80, 40, 3.5, 3.5, RED)
    for x in (47, 113):
        p.oval(x, 80, 4, 4, GOLD, INK, 1)
    face(p, 80, 68, 1, mood)


def bhai(p, mood):
    sathi(p, mood, '#f97316')
    p.line([(66, 106), (80, 124), (94, 106)], WHITE, 3)


def dozer(p, mood):
    p.rect(18, 108, 132, 136, '#2b2f38', 14, INK)
    for x in (34, 58, 82, 106):
        p.oval(x, 122, 9, 9, '#6b7280', INK, 2)
    p.rect(32, 70, 124, 110, '#facc15', 10, INK)
    p.rect(66, 28, 118, 72, '#facc15', 8, INK)
    p.rect(74, 36, 110, 64, '#bfe6ff', 5, INK, 2)
    p.line([(34, 84), (16, 96)], INK, 6)
    p.poly([(6, 78), (22, 84), (22, 126), (4, 132)], '#9ca3af', INK)
    p.oval(122, 24, 5, 5, '#f97316')
    face(p, 80, 88, .9, mood)


def kursi(p, mood):
    p.rect(46, 18, 114, 96, '#b91c1c', 16, INK)
    p.rect(55, 27, 105, 88, '#dc2626', 12, GOLD, 3)
    p.rect(36, 90, 124, 110, '#b91c1c', 9, INK)
    for x in (30, 118):
        p.rect(x, 68, x + 12, 108, GOLD, 5, INK, 2)
    for x in (44, 108):
        p.rect(x, 108, x + 8, 138, '#92400e', 3, INK, 2)
    p.poly(star_pts(80, 16, 10), GOLD, INK, 2)
    face(p, 80, 58, 1, mood)


def matpeti(p, mood):
    p.poly([(60, 14), (100, 8), (108, 52), (68, 58)], WHITE, INK)
    p.line([(74, 26), (92, 40)], RED, 4)
    p.line([(92, 26), (74, 40)], RED, 4)
    p.rect(34, 54, 126, 134, BLUE, 12, INK)
    p.rect(28, 46, 132, 64, '#1d4ed8', 7, INK)
    p.rect(56, 52, 104, 58, INK, 2)
    face(p, 80, 96, 1.05, mood)


def himal(p, mood):
    p.poly([(8, 132), (58, 42), (78, 70), (102, 26), (152, 132)], '#5b7fb4', INK)
    p.poly([(102, 26), (84, 58), (96, 54), (104, 66), (112, 54), (122, 62)], WHITE, INK, 2)
    p.poly([(58, 42), (45, 66), (56, 62), (63, 72), (71, 60)], WHITE, INK, 2)
    face(p, 84, 100, 1.15, mood)


def chiya(p, mood):
    p.poly([(48, 44), (112, 44), (102, 134), (58, 134)], '#e8f4fb', INK)
    p.poly([(52, 60), (108, 60), (101, 130), (59, 130)], '#c07c45')
    p.oval(80, 60, 28, 5, '#e0a974')
    p.line([(56, 52), (66, 126)], '#ffffffaa', 4)
    face(p, 80, 92, 1.05, mood)


def momo(p, mood):
    p.d.chord(p.box(16, 40, 144, 172), 180, 360, fill='#f7e7c6', outline=INK, width=int(2.5 * S))
    p.rect(16, 104, 144, 118, '#f7e7c6', 7, INK)
    for x in (48, 64, 80, 96, 112):
        p.line([(80, 36), (x, 58)], '#cdae78', 2.5)
    p.poly([(70, 42), (80, 28), (90, 42), (80, 38)], '#f7e7c6', INK, 2)
    for x in (44, 116):
        p.oval(x, 100, 7, 4.5, '#f6a5a5')
    face(p, 80, 84, 1.15, mood)


def diyo(p, mood):
    p.poly([(80, 8), (98, 40), (92, 60), (68, 60), (62, 40)], '#fb923c', INK, 2)
    p.poly([(80, 26), (89, 46), (80, 58), (71, 46)], '#fde047')
    p.d.chord(p.box(24, 28, 136, 136), 0, 180, fill='#c2603a', outline=INK, width=int(2.5 * S))
    p.rect(22, 76, 138, 88, '#e07a4f', 6, INK)
    for x in range(40, 130, 18):
        p.oval(x, 126 - abs(x - 76) * .35, 3.5, 3.5, GOLD)
    face(p, 80, 104, .95, mood)


def yeti(p, mood):
    for a in range(0, 360, 24):
        p.oval(80 + 44 * math.cos(math.radians(a)), 80 + 46 * math.sin(math.radians(a)), 14, 14, '#eef6ff', '#a8bdd8', 1.5)
    p.oval(80, 80, 48, 50, '#eef6ff')
    p.oval(80, 80, 32, 33, '#9cc9ee', INK)
    for side in (-1, 1):
        p.poly([(80 + side * 22, 34), (80 + side * 40, 12), (80 + side * 38, 42)], '#cbd5e1', INK, 2)
    face(p, 80, 78, 1.05, mood)


def gaida(p, mood):
    for side in (-1, 1):
        p.poly([(80 + side * 28, 40), (80 + side * 48, 14), (80 + side * 50, 50)], '#8b93a3', INK)
    p.oval(80, 80, 46, 50, '#a7afbd', INK)
    p.oval(80, 112, 32, 24, '#bcc3d0', INK)
    p.poly([(70, 62), (80, 18), (91, 62)], '#f3e8d0', INK)
    for x in (68, 92):
        p.oval(x, 120, 3.5, 4.5, INK)
    face(p, 80, 82, 1.15, mood)


def microbus(p, mood):
    p.rect(14, 40, 146, 112, '#f8fafc', 20, INK)
    p.rect(14, 76, 146, 92, '#16a34a')
    for x in (26, 66, 106):
        p.rect(x, 50, x + 30, 74, '#bfe6ff', 6, INK, 2)
    for x in (44, 116):
        p.oval(x, 114, 16, 16, '#262b36', INK)
        p.oval(x, 114, 6, 6, '#cbd5e1')
    p.rect(66, 28, 100, 40, '#facc15', 4, INK, 2)
    face(p, 80, 92, .8, mood)


def plane(p, mood):
    p.poly([(60, 70), (24, 30), (46, 28), (96, 62)], '#93c5fd', INK)
    p.poly([(62, 92), (36, 132), (58, 134), (100, 96)], '#93c5fd', INK)
    p.poly([(22, 70), (10, 46), (28, 48), (46, 70)], '#ef4444', INK)
    p.rect(16, 62, 150, 102, '#f8fafc', 20, INK)
    for x in (44, 62, 80):
        p.oval(x, 76, 5, 5, '#38bdf8', INK, 1.5)
    face(p, 120, 82, .8, mood)


def ball(p, mood):
    p.oval(80, 78, 50, 50, '#c62f3b', INK)
    p.arc(80, 78, 50, 18, 185, 355, WHITE, 2.5)
    for x in range(40, 125, 12):
        y = 78 - 18 * math.sqrt(max(0, 1 - ((x - 80) / 50) ** 2))
        p.line([(x, y - 4), (x + 3, y + 4)], WHITE, 1.8)
    face(p, 80, 92, 1.1, mood)


def dil(p, mood):
    heart(p, 80, 72, 56, '#e5384f')
    p.oval(52, 46, 10, 7, '#ff8fa0')
    face(p, 80, 72, 1.1, mood)


def kitab(p, mood):
    p.rect(34, 26, 128, 134, '#7c3aed', 8, INK)
    p.rect(42, 30, 124, 126, '#fff7e6', 4, INK, 2)
    p.rect(30, 22, 112, 128, '#8b5cf6', 8, INK)
    p.rect(46, 36, 98, 52, WHITE, 4)
    face(p, 72, 88, 1, mood)


def mobile(p, mood):
    p.rect(44, 14, 116, 142, '#262b36', 14, INK)
    p.rect(51, 28, 109, 124, '#7dd3fc', 6)
    p.oval(80, 133, 5, 5, '#4b5563')
    p.rect(68, 18, 92, 23, '#4b5563', 2)
    face(p, 80, 74, 1, mood)


def khursani(p, mood):
    p.poly([(52, 34), (86, 26), (114, 42), (118, 74), (104, 108), (74, 134), (34, 146), (56, 120), (46, 84), (42, 52)], '#dc2626', INK)
    p.poly([(66, 30), (70, 10), (84, 6), (80, 28), (96, 36), (74, 40)], '#16a34a', INK)
    face(p, 82, 74, 1.05, mood)


def haga(p, mood):
    brown, dark = '#9a5b2f', '#5b3418'
    p.rect(28, 100, 132, 134, brown, 17, dark)
    p.rect(40, 72, 120, 106, brown, 17, dark)
    p.rect(54, 46, 106, 78, brown, 16, dark)
    p.poly([(64, 50), (82, 18), (98, 50)], brown, dark)
    face(p, 80, 90, 1.05, mood)


def selroti(p, mood):
    p.oval(80, 80, 58, 54, '#d9822b', INK)
    p.arc(80, 80, 47, 43, 200, 330, '#f2b45a', 6)
    p.oval(80, 80, 34, 31, '#fde7c0', INK)
    face(p, 80, 78, .95, mood)


SUBJECTS = {f.__name__: f for f in (balen, neta, sathi, didi, bhai, dozer, kursi, matpeti, himal, chiya, momo, diyo, yeti,
                                    gaida, microbus, plane, ball, dil, kitab, mobile, khursani, haga, selroti)}


# ---------- effects and motion ----------

def effect(p, kind, t):
    wave = math.sin(t * 2 * math.pi)
    if kind in ('hearts', 'money', 'notes', 'zzz', 'stink', 'steam'):
        for i, (x, base) in enumerate(((18, 92), (140, 74), (28, 44), (134, 112))):
            k = (t + i * .27) % 1
            y = base - 34 * k
            r = 4 + 5 * math.sin(math.pi * k)
            if kind == 'hearts':
                heart(p, x, y, r + 1)
            elif kind == 'money':
                p.rect(x - r - 3, y - r * .7, x + r + 3, y + r * .7, '#22c55e', 2, '#14532d', 1.2)
                p.oval(x, y, r * .35, r * .35, '#dcfce7')
            elif kind == 'notes':
                p.oval(x - 2, y + r * .6, r * .55, r * .45, '#7c3aed')
                p.line([(x + 1, y + r * .6), (x + 1, y - r), (x + 6, y - r * .6)], '#7c3aed', 2.2)
            elif kind == 'zzz':
                p.line([(x - r, y - r), (x + r, y - r), (x - r, y + r), (x + r, y + r)], '#3b82f6', 2.6)
            else:
                color = '#84cc16' if kind == 'stink' else '#cbd5e1'
                p.line([(x + 4 * math.sin(j * 1.6 + t * 6.28), y + 12 - j * 6) for j in range(5)], color, 3)
    elif kind in ('sparks', 'stars', 'confetti'):
        spots = ((18, 30), (140, 24), (12, 82), (148, 78), (34, 12), (124, 106))
        for i, (x, y) in enumerate(spots):
            r = 3 + 7 * abs(math.sin((t + i / 6) * math.pi))
            if kind == 'confetti':
                y = (y + 90 * t + i * 17) % 140 + 4
                color = (RED, GOLD, BLUE, '#22c55e', '#a855f7', '#f97316')[i]
                p.rect(x - 3, y - 5, x + 3, y + 5, color, 1)
            elif kind == 'stars':
                p.poly(star_pts(x, y, r + 1), GOLD, '#a16207', 1)
            else:
                p.poly(star_pts(x, y, r + 1, .25, 4), '#fde047', '#ca8a04', 1)
    elif kind == 'tears':
        for x in (54, 106):
            for i in range(2):
                y = 74 + 52 * ((t + i * .5) % 1)
                p.oval(x, y, 4.5, 6.5, '#60a5fa', '#1d4ed8', 1)
    elif kind == 'sweat':
        y = 28 + 14 * t
        p.poly([(126, y - 12), (134, y + 4), (118, y + 4)], '#7dd3fc')
        p.oval(126, y + 5, 8, 8, '#7dd3fc')
    elif kind == 'anger':
        r = 10 + 3 * wave
        for dx, dy in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            p.line([(134 + dx * r, 28 + dy * 3), (134 + dx * 3, 28 + dy * 3), (134 + dx * 3, 28 + dy * r)], RED, 3.5)


def motion(layer, kind, t):
    """Moves the drawn subject for frame time t (0..1)."""
    wave = math.sin(t * 2 * math.pi)
    centre = (SIZE * S / 2, SIZE * S * .7)
    if kind == 'bounce':
        return shift(layer, 0, -10 * abs(wave))
    if kind == 'shake':
        return shift(layer, 5 * math.sin(t * 8 * math.pi), 0)
    if kind == 'wiggle':
        return layer.rotate(7 * wave, resample=Image.BICUBIC, center=centre)
    if kind == 'float':
        return shift(layer, 4 * math.cos(t * 2 * math.pi), 5 * wave)
    if kind == 'pulse':
        k = 1 + .07 * wave
        w = int(SIZE * S * k)
        big = layer.resize((w, w), Image.BICUBIC)
        out = Image.new('RGBA', layer.size)
        out.paste(big, ((layer.width - w) // 2, int((layer.height - w) * .6)), big)
        return out
    if kind == 'nod':
        return shift(layer, 0, 6 * max(0, math.sin(t * 4 * math.pi)))
    if kind == 'slide':
        return shift(layer, 12 * wave, -3 * abs(wave))
    raise ValueError(kind)


def shift(layer, dx, dy):
    out = Image.new('RGBA', layer.size)
    out.paste(layer, (int(dx * S), int(dy * S)), layer)
    return out


def caption(text, color):
    """The words under a sticker, as large as fits, with a thick white edge."""
    size = 27
    while True:
        font = ImageFont.truetype(FONT, size * S)
        if font.getlength(text) <= 146 * S or size <= 13:
            break
        size -= 1
    p = Pen()
    p.d.text((80 * S, 144 * S), text, font=font, fill=color, anchor='mm', stroke_width=5 * S, stroke_fill=INK)
    p.d.text((80 * S, 144 * S), text, font=font, fill=color, anchor='mm', stroke_width=3 * S, stroke_fill=WHITE)
    return p.im


def render(path, text, subject, mood, move, fx, color):
    body = Pen()
    SUBJECTS[subject](body, mood)
    # Leave room for the words: shrink the subject towards the top.
    small = body.im.resize((int(SIZE * S * .86),) * 2, Image.LANCZOS)
    stage = Image.new('RGBA', body.im.size)
    stage.paste(small, (int(SIZE * S * .07), 0), small)
    words = caption(text, color)
    frames = []
    for i in range(FRAMES):
        t = i / FRAMES
        frame = motion(stage, move, t)
        extra = Pen()
        effect(extra, fx, t)
        frame.alpha_composite(extra.im)
        frame.alpha_composite(shift(words, 0, -2.5 * abs(math.sin(t * 2 * math.pi))))
        frames.append(frame.resize((SIZE, SIZE), Image.LANCZOS))
    frames[0].save(path, 'WEBP', save_all=True, append_images=frames[1:], duration=95, loop=0, quality=62, method=6)


# ---------- the packs ----------
# (id, name, price, caption colour, stickers). A sticker is "Caption|subject|mood|motion|effect".

PACKS = [
    ('balen', 'Balen Mode', 55_000_000, '#1f2937', [
        'Balen Dai!|balen|cool|bounce|sparks', 'Kaam kura|balen|smug|nod|stars', 'Swag nai arkai|balen|cool|slide|notes',
        'Dherai bhayo!|balen|angry|shake|anger', 'Namaste hai|balen|happy|nod|sparks', 'Hmm...|balen|smug|float|zzz',
        'Dami cha!|balen|happy|pulse|stars', 'Ktm ko maya|balen|happy|float|hearts', 'Hera hai ta|balen|shock|pulse|sweat',
        'Jitiyo!|balen|laugh|bounce|confetti']),
    ('dozer', 'Dozer Squad', 53_000_000, '#b45309', [
        'Dozer aayo!|dozer|angry|slide|anger', 'Saaf garau|dozer|smug|shake|sparks', 'Bhaag bhaag!|dozer|shock|shake|sweat',
        'Kina darayeu?|dozer|smug|nod|stars', 'Good morning|dozer|happy|bounce|sparks', 'Thakiyo yar|dozer|sleepy|float|zzz',
        'Maya garchu|dozer|love|pulse|hearts', 'Kaam suru!|dozer|cool|slide|stars', 'Sorry hai|dozer|sad|nod|tears',
        'Party time|dozer|laugh|wiggle|confetti']),
    ('netaji', 'Neta Ji', 54_000_000, '#b91c1c', [
        'Bholi huncha!|neta|happy|nod|sparks', 'Vote dinus!|neta|happy|bounce|stars', 'Aashwasan!|neta|laugh|pulse|confetti',
        'Bikas aaudaicha|neta|smug|float|zzz', 'Ma ta sewak|neta|wink|nod|hearts', 'Commission?|neta|smug|slide|money',
        'Bhashan time|neta|laugh|wiggle|notes', 'Ke bhaneko?|neta|shock|shake|sweat', 'Rail aaudaicha|neta|happy|slide|steam',
        'Maile garya ho|neta|cool|pulse|stars']),
    ('kursi', 'Kursi Khel', 53_000_000, '#9d174d', [
        'Kursi mero!|kursi|angry|shake|anger', 'Chhodinna!|kursi|smug|wiggle|sparks', 'Basnus na|kursi|happy|nod|stars',
        'Gathbandhan|kursi|wink|wiggle|hearts', 'Sarkar dhalyo|kursi|shock|shake|sweat', 'Naya sarkar|kursi|laugh|bounce|confetti',
        'Palo mero|kursi|cool|slide|sparks', 'Bhaag lagau|kursi|smug|float|money', 'Roi roi|kursi|cry|nod|tears',
        'Aram gardai|kursi|sleepy|float|zzz']),
    ('chunab', 'Chunab Fever', 53_000_000, '#1d4ed8', [
        'Vote halyau?|matpeti|happy|bounce|sparks', 'Mat mero hak|matpeti|cool|pulse|stars', 'Jitincha!|matpeti|laugh|bounce|confetti',
        'Haryo ni!|matpeti|cry|shake|tears', 'Ganti suru|matpeti|shock|pulse|sweat', 'Soch ra vote|matpeti|smug|nod|stars',
        'Paisa chaina|matpeti|angry|shake|anger', 'Naya anuhar|matpeti|love|float|hearts', 'Aajai ho?|matpeti|shock|wiggle|sweat',
        'Badhai cha!|matpeti|happy|wiggle|confetti']),
    ('himal', 'Himal Pride', 52_000_000, '#1e40af', [
        'Jay Nepal!|himal|happy|pulse|stars', 'Ramro desh|himal|love|float|hearts', 'Chiso cha|himal|dizzy|shake|sweat',
        'Aghi badhau|himal|cool|bounce|sparks', 'Ghar samjhe|himal|cry|float|tears', 'Shanti|himal|sleepy|float|notes',
        'Uthaan!|himal|angry|shake|anger', 'Good morning|himal|happy|bounce|sparks', 'Wah!|himal|shock|pulse|stars',
        'Hamro Nepal|himal|wink|nod|hearts']),
    ('chiya', 'Chiya Guff', 51_000_000, '#92400e', [
        'Chiya khau?|chiya|happy|wiggle|steam', 'Guff suru!|chiya|laugh|bounce|notes', 'Ek cup aru|chiya|wink|nod|steam',
        'Tato cha!|chiya|shock|shake|sweat', 'Paisa timro|chiya|smug|slide|money', 'Nidra bhagyo|chiya|cool|pulse|sparks',
        'Maya ko chiya|chiya|love|float|hearts', 'Chiso bhayo|chiya|sad|nod|tears', 'Tension free|chiya|sleepy|float|notes',
        'Aaija na|chiya|happy|bounce|stars']),
    ('momo', 'Momo Mania', 52_000_000, '#c2410c', [
        'Momo khane?|momo|happy|bounce|steam', 'Bhok lagyo!|momo|cry|shake|tears', 'Jhol ko maya|momo|love|pulse|hearts',
        'Piro bhayo!|momo|shock|shake|sweat', 'Ek plate aru|momo|wink|nod|steam', 'Treat deu na|momo|smug|wiggle|money',
        'Mitho cha!|momo|laugh|bounce|stars', 'Diet bholi|momo|smug|nod|sparks', 'Sakiyo ni|momo|sad|float|tears',
        'Momo is life|momo|cool|slide|confetti']),
    ('dashain', 'Dashain Tihar', 53_000_000, '#b91c1c', [
        'Shubha Dashain|diyo|happy|pulse|confetti', 'Happy Tihar|diyo|love|float|sparks', 'Dakshina deu|diyo|smug|wiggle|money',
        'Deusi re!|diyo|laugh|bounce|notes', 'Bhailo!|diyo|happy|wiggle|notes', 'Tika lagau|diyo|wink|nod|stars',
        'Ghar aaija|diyo|sad|float|tears', 'Ashirwad|diyo|happy|nod|hearts', 'Chhakka panja|diyo|cool|shake|money',
        'Khasi khana|diyo|laugh|bounce|steam']),
    ('yeti', 'Yeti Vibes', 52_000_000, '#0369a1', [
        'Namaste!|yeti|happy|bounce|sparks', 'Jado bhayo|yeti|dizzy|shake|sweat', 'Dherai thaye|yeti|sleepy|float|zzz',
        'Yeti hasyo|yeti|laugh|wiggle|stars', 'Rish uthyo|yeti|angry|shake|anger', 'Aww!|yeti|love|pulse|hearts',
        'K ho yo?|yeti|shock|pulse|sweat', 'Chill gara|yeti|cool|float|notes', 'Miss you|yeti|cry|nod|tears',
        'Hunchha ni|yeti|wink|nod|sparks']),
    ('gaida', 'Gaida Gang', 52_000_000, '#374151', [
        'Gaida aayo|gaida|cool|slide|sparks', 'Hat tyaha!|gaida|angry|shake|anger', 'Dami yar!|gaida|laugh|bounce|stars',
        'Ma busy chu|gaida|sleepy|float|zzz', 'Haina hola|gaida|smug|wiggle|sweat', 'Love you|gaida|love|pulse|hearts',
        'Maaf gara|gaida|sad|nod|tears', 'Ohho!|gaida|shock|pulse|sparks', 'Thikai cha|gaida|happy|nod|stars',
        'Chitwan chalau|gaida|wink|bounce|confetti']),
    ('kathmandu', 'Kathmandu Life', 53_000_000, '#15803d', [
        'Jam ma chu!|microbus|angry|shake|anger', 'Aaudai chu|microbus|wink|slide|steam', '5 min ma|microbus|smug|slide|sweat',
        'Seat chaina|microbus|shock|wiggle|sweat', 'Dhulo dhulo|microbus|dizzy|shake|stink', 'Pani aayena|microbus|cry|nod|tears',
        'Bholi bhetau|microbus|happy|bounce|sparks', 'Bhada tira|microbus|smug|nod|money', 'Ghumna jaau|microbus|laugh|slide|notes',
        'Sutna pugyo|microbus|sleepy|float|zzz']),
    ('bidesh', 'Bidesh Diary', 53_000_000, '#6d28d9', [
        'Visa aayo!|plane|laugh|bounce|confetti', 'Bidesh gaye|plane|sad|slide|tears', 'Ghar farkiye|plane|happy|slide|hearts',
        'Remit pathaye|plane|wink|float|money', 'Aama miss u|plane|cry|float|tears', 'Dubai bata|plane|cool|slide|sparks',
        'Duty ma chu|plane|sleepy|float|zzz', 'IELTS tension|plane|dizzy|shake|sweat', 'Chitti aayo|plane|shock|pulse|stars',
        'Pheri bhetum|plane|happy|wiggle|hearts']),
    ('cricket', 'Cricket Rhinos', 53_000_000, '#1d4ed8', [
        'Chhakka!|ball|laugh|bounce|confetti', 'Out bhayo!|ball|cry|shake|tears', 'Rhinos jindabad|ball|cool|pulse|stars',
        'Catch chhutyo|ball|shock|shake|sweat', 'Howzat!|ball|angry|pulse|anger', 'Last over!|ball|dizzy|shake|sweat',
        'Jityo Nepal!|ball|love|bounce|confetti', 'Chauka!|ball|happy|slide|sparks', 'Umpire ke ho|ball|angry|wiggle|anger',
        'Match herne?|ball|wink|bounce|stars']),
    ('dosti', 'Nepal India Dosti', 52_000_000, '#c2410c', [
        'Namaste bhai|bhai|happy|nod|sparks', 'Chai pi lo|bhai|wink|wiggle|steam', 'Kya baat hai!|bhai|laugh|bounce|stars',
        'Arre yaar|bhai|sad|shake|sweat', 'Mast hai|bhai|cool|slide|notes', 'Chalo ghumne|bhai|happy|slide|confetti',
        'Dosti pakki|bhai|love|pulse|hearts', 'Tension nako|bhai|smug|float|notes', 'Match dekhein?|bhai|shock|pulse|sparks',
        'Phir milenge|bhai|happy|wiggle|hearts']),
    ('filmy', 'Filmy Drama', 53_000_000, '#be185d', [
        'Nahiii!|didi|cry|shake|tears', 'Hawww!|didi|shock|pulse|sparks', 'Nakhra nagar|didi|smug|wiggle|stars',
        'Hero aayo|didi|love|bounce|hearts', 'Hmph!|didi|angry|nod|anger', 'Queen hu ma|didi|cool|float|sparks',
        'Gossip sunau|didi|wink|slide|notes', 'Laaj lagyo|didi|happy|wiggle|hearts', 'Dhoka diyo|didi|cry|float|tears',
        'Ghar ma sodha|didi|smug|nod|sweat']),
    ('maya', 'Maya Pirim', 52_000_000, '#be123c', [
        'Maya garchu|dil|love|pulse|hearts', 'Miss gareko|dil|sad|float|tears', 'Timi matra|dil|wink|bounce|sparks',
        'Rishayeu?|dil|sad|nod|sweat', 'Sorry kanchi|dil|cry|shake|tears', 'Bhetna aau|dil|happy|bounce|hearts',
        'Good night|dil|sleepy|float|zzz', 'Jaan!|dil|love|wiggle|stars', 'Breakup bhayo|dil|dizzy|shake|tears',
        'Single nai thik|dil|cool|float|notes']),
    ('padhai', 'Exam Tension', 52_000_000, '#6d28d9', [
        'Exam aayo!|kitab|shock|shake|sweat', 'Padhdai chu|kitab|sleepy|nod|zzz', 'Fail bhaiyo|kitab|cry|shake|tears',
        'Pass bhaye!|kitab|laugh|bounce|confetti', 'Chit cha?|kitab|smug|wiggle|sparks', 'Dimag gayo|kitab|dizzy|wiggle|sweat',
        'Bholi padhchu|kitab|wink|float|notes', 'Sir aaye!|kitab|shock|pulse|anger', 'Topper ho ma|kitab|cool|pulse|stars',
        'Note pathau|kitab|sad|nod|tears']),
    ('tikhoboli', 'Tikho Boli (cheeky)', 54_000_000, '#b91c1c', [
        'Gadha!|khursani|angry|shake|anger', 'Pagal ho?|khursani|dizzy|wiggle|sweat', 'Bhaag yaha!|khursani|angry|slide|anger',
        'Chup lag!|khursani|angry|pulse|anger', 'Khattam!|khursani|smug|nod|sparks', 'Bakwaas!|khursani|angry|shake|steam',
        'Hawa kura|khursani|smug|float|steam', 'Dimag nakha|khursani|angry|wiggle|anger', 'Ja na ja!|khursani|smug|slide|sweat',
        'Lattu!|khursani|laugh|bounce|stars']),
    ('gandha', 'Gandha Jokes', 53_000_000, '#7c4a21', [
        'Haga!|haga|laugh|bounce|stink', 'Chhyaa!|haga|shock|shake|stink', 'Kasle paadyo?|haga|smug|wiggle|stink',
        'Gandha manche|haga|angry|shake|stink', 'Toilet ma chu|haga|sleepy|float|zzz', 'Pet kharab|haga|cry|shake|sweat',
        'Nuhaunu parcha|haga|dizzy|float|stink', 'Ma haina!|haga|shock|nod|sweat', 'Thukka!|haga|sad|nod|tears',
        'Bhayankar!|haga|dizzy|pulse|stink']),
]


def main():
    catalog = []
    for pack_id, name, price, color, items in PACKS:
        assert len(items) == 10, pack_id
        os.makedirs(os.path.join(OUT, pack_id), exist_ok=True)
        stickers = []
        for number, spec in enumerate(items, 1):
            text, subject, mood, move, fx = spec.split('|')
            render(os.path.join(OUT, pack_id, '%d.webp' % number), text, subject, mood, move, fx, color)
            stickers.append({'id': '%s_%d' % (pack_id, number), 'label': text})
        catalog.append({'code': 'st_' + pack_id, 'pack': pack_id, 'name': name, 'price': price, 'items': stickers})
    with open(os.path.join(ROOT, 'src', 'stickers.json'), 'w') as out:
        json.dump(catalog, out, indent=1)
    print('Drew %d stickers in %d packs' % (sum(len(c['items']) for c in catalog), len(catalog)))


if __name__ == '__main__':
    main()
