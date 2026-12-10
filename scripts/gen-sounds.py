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
RATE = 22050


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


def swish(ms, vol=0.35, delay=0):
    """Filtered noise: a card sliding on felt."""
    rnd = random.Random(7)
    n = int(RATE * ms / 1000)
    out = [0.0] * int(RATE * delay / 1000)
    low = 0.0
    for i in range(n):
        t = i / n
        low += (rnd.uniform(-1, 1) - low) * 0.45
        out.append(vol * low * math.sin(math.pi * t) ** 2)
    return out


def mix(*parts):
    out = [0.0] * max(len(p) for p in parts)
    for part in parts:
        for i, v in enumerate(part):
            out[i] += v
    return out


SOUNDS = {
    'bet': mix(tone(1180, 90, 0.45), tone(1760, 110, 0.35, delay=45)),
    'card': mix(swish(140), tone(320, 60, 0.18, delay=95)),
    'start': mix(tone(523, 160, 0.4), tone(784, 220, 0.4, delay=110)),
    'turn': mix(tone(880, 140, 0.45), tone(880, 200, 0.45, delay=170)),
    'tick': tone(1400, 50, 0.3, decay=7),
    'win': mix(tone(523, 150), tone(659, 150, delay=100), tone(784, 150, delay=200), tone(1047, 450, delay=300, decay=3.5)),
    'lose': mix(tone(392, 220, 0.4, bend=-0.06), tone(294, 380, 0.4, delay=190, bend=-0.12)),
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
