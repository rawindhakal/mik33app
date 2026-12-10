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


def mix(*parts):
    out = [0.0] * max(len(p) for p in parts)
    for part in parts:
        for i, v in enumerate(part):
            out[i] += v
    return out


SOUNDS = {
    'card': card_turn(),
    'win': coin_shower(),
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
