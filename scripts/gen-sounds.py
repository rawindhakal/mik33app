#!/usr/bin/env python3
"""Single source for mig33's sounds: synthesizes short WAV files for the web app and Android."""
import math
import os
import random
import struct
import wave

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
TARGETS = [os.path.join(ROOT, 'public', 'sounds'),
           os.path.join(ROOT, 'mobile_app', 'android', 'app', 'src', 'main', 'res', 'raw')]
RATE = 44100


def tone(freq, ms, vol=0.5, delay=0, decay=5.0, bend=0.0):
    """A bell-like note. `delay` is its start in ms, `bend` the pitch change over its length."""
    n = int(RATE * ms / 1000)
    out = [0.0] * int(RATE * delay / 1000)
    phase = 0.0
    for i in range(n):
        t = i / n
        phase += 2 * math.pi * freq * (1 + bend * t) / RATE
        env = min(1.0, i / (RATE * 0.004)) * math.exp(-decay * t) * min(1.0, (n - i) / (RATE * 0.008))
        out.append(vol * env * (math.sin(phase) + 0.25 * math.sin(2 * phase)) / 1.25)
    return out


def noise(ms, vol, low_cut, high_cut, delay=0, attack=1.0, decay=5.0, seed=7):
    """Noise between two frequencies: paper, felt, a tap. `attack` is in ms."""
    rnd = random.Random(seed)
    n = int(RATE * ms / 1000)
    out = [0.0] * int(RATE * delay / 1000)
    a_high = 1 - math.exp(-2 * math.pi * high_cut / RATE)
    a_low = 1 - math.exp(-2 * math.pi * low_cut / RATE)
    smooth = floor = 0.0
    for i in range(n):
        smooth += (rnd.uniform(-1, 1) - smooth) * a_high
        floor += (smooth - floor) * a_low
        env = min(1.0, i / (RATE * attack / 1000)) * math.exp(-decay * i / n) * min(1.0, (n - i) / (RATE * 0.004))
        out.append(vol * env * (smooth - floor))
    return out


def card_turn():
    """A playing card turned over: it slides off, snaps and lands on the felt."""
    return mix(
        noise(75, 0.55, 900, 5200, attack=30, decay=1.5),
        noise(14, 1.5, 2200, 9000, delay=72, attack=0.3, decay=6, seed=11),
        noise(60, 0.55, 600, 3800, delay=84, decay=7, seed=3),
        noise(45, 1.2, 70, 420, delay=98, attack=2, decay=6, seed=5),
    )


def coin(freq, delay, vol):
    """A coin struck on other coins: a few ringing tones that do not line up."""
    parts = [noise(6, 0.35, 3000, 9000, delay=delay, attack=0.2, seed=delay)]
    for ratio, level, ms in ((1.0, 1.0, 260), (1.47, 0.7, 200), (2.09, 0.45, 140), (2.56, 0.3, 100)):
        parts.append(tone(freq * ratio, ms, vol * level, delay=delay, decay=6))
    return mix(*parts)


def coin_shower():
    rnd = random.Random(33)
    coins, at = [], 0
    for i in range(16):
        coins.append(coin(rnd.uniform(2100, 3300), at, 0.16 + 0.12 * math.sin(math.pi * i / 16)))
        at += int(rnd.uniform(35, 85))
    return mix(*coins, tone(1568, 600, 0.14, delay=120, decay=4), tone(2093, 650, 0.1, delay=300, decay=4))


def horn(freq, ms, vol, delay=0):
    """A brass-like note: several harmonics with a slow swell."""
    n = int(RATE * ms / 1000)
    out = [0.0] * int(RATE * delay / 1000)
    for i in range(n):
        t = i / RATE
        env = min(1.0, t / 0.03) * math.exp(-1.6 * i / n) * min(1.0, (n - i) / (RATE * 0.05))
        wobble = 1 + 0.004 * math.sin(2 * math.pi * 5.5 * t)
        out.append(vol * env * sum(math.sin(2 * math.pi * freq * h * wobble * t) / h for h in range(1, 6)) / 2.0)
    return out


def clack(delay, vol, pitch=1.0, seed=1):
    """Wood or plastic hitting something hard."""
    return mix(
        noise(14, vol * 2.4, 900 * pitch, 6500 * pitch, delay=delay, attack=0.2, decay=7, seed=seed),
        tone(430 * pitch, 70, vol * 0.5, delay=delay, decay=9),
        tone(1150 * pitch, 45, vol * 0.25, delay=delay, decay=9),
    )


def dice_roll():
    rnd = random.Random(9)
    hits, at = [], 0
    for i in range(11):
        hits.append(clack(at, 0.5 * (1 - i / 16), rnd.uniform(1.1, 1.9), seed=i + 20))
        at += int(rnd.uniform(28, 55) + i * 6)
    return mix(*hits)


def bat_crack(delay=0):
    return mix(clack(delay, 1.0, 0.85, seed=41), noise(90, 0.7, 150, 900, delay=delay, attack=0.5, decay=7, seed=42))


def crowd(ms, vol, delay):
    return mix(
        noise(ms, vol, 350, 2600, delay=delay, attack=ms * 0.3, decay=2.2, seed=51),
        noise(ms, vol * 0.6, 900, 4200, delay=delay + 60, attack=ms * 0.4, decay=2.5, seed=52),
    )


def fanfare():
    notes = [(523, 0, 160), (659, 140, 160), (784, 280, 160), (1047, 420, 700)]
    return mix(
        *[horn(f, ms, 0.28, delay=at) for f, at, ms in notes],
        horn(659, 700, 0.14, delay=420), horn(784, 700, 0.14, delay=420),
    )


def mix(*parts):
    out = [0.0] * max(len(p) for p in parts)
    for part in parts:
        for i, v in enumerate(part):
            out[i] += v
    return out


SOUNDS = {
    'card': card_turn(),
    'win': coin_shower(),
    'start': mix(tone(784, 160, 0.3, decay=5), tone(1175, 320, 0.3, delay=110, decay=5)),
    'turn': mix(tone(880, 120, 0.35, decay=6), tone(880, 200, 0.35, delay=150, decay=6)),
    'tick': mix(noise(8, 0.9, 1800, 7000, attack=0.2, decay=6, seed=61), tone(1900, 28, 0.2, decay=8)),
    'lose': mix(tone(392, 200, 0.3, decay=4), tone(311, 420, 0.3, delay=170, decay=4, bend=-0.06)),
    'dice': dice_roll(),
    'bat': bat_crack(),
    'six': mix(bat_crack(), crowd(1300, 0.9, 90)),
    'out': mix(clack(0, 0.9, 0.7, seed=71), clack(55, 0.6, 1.3, seed=72), clack(120, 0.5, 1.0, seed=73), tone(262, 450, 0.25, delay=180, decay=3, bend=-0.3)),
    'jackpot': mix(fanfare(), [0.0] * int(RATE * 0.55) + coin_shower(), crowd(1500, 0.5, 450)),
    'royal': mix(horn(392, 220, 0.3), horn(392, 220, 0.3, delay=200), horn(523, 900, 0.32, delay=400), horn(659, 900, 0.2, delay=400), horn(784, 900, 0.16, delay=400), tone(2093, 900, 0.08, delay=450, decay=3)),
    'message': tone(660, 130, 0.35, bend=0.35),
    'notify': mix(tone(988, 180, 0.5), tone(1319, 380, 0.5, delay=130, decay=4)),
}

for folder in TARGETS:
    os.makedirs(folder, exist_ok=True)
    for name, samples in SOUNDS.items():
        with wave.open(os.path.join(folder, 'mig_%s.wav' % name), 'wb') as f:
            f.setnchannels(1)
            f.setsampwidth(2)
            f.setframerate(RATE)
            f.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, s)) * 32767)) for s in samples))
print('Wrote %d sounds to %d folders' % (len(SOUNDS), len(TARGETS)))
