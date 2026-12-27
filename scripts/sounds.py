"""Builds every sound in the game from maths. No samples, no recordings, no AI service.
Run: python3 scripts/sounds.py [output folder]"""
import subprocess, sys
from pathlib import Path
import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt

SR = 44100
OUT = Path(sys.argv[1] if __name__ == '__main__' and len(sys.argv) > 1 else 'public/sound')
rng = np.random.default_rng(281)
hz = lambda n: 440 * 2 ** ((n - 69) / 12)
T = lambda s: np.arange(int(s * SR)) / SR
noise = lambda n: rng.uniform(-1, 1, n)

def band(x, lo=None, hi=None, order=2):
    if lo and hi: s = butter(order, [lo, hi], 'band', fs=SR, output='sos')
    elif lo: s = butter(order, lo, 'high', fs=SR, output='sos')
    else: s = butter(order, hi, 'low', fs=SR, output='sos')
    return sosfilt(s, x)
def phase(f): return np.cumsum(f) / SR
def saw(f): p = phase(f); return 2 * (p % 1) - 1
def sine(f): return np.sin(2 * np.pi * phase(f))
def glide(a, b, n, k=5): return b + (a - b) * np.exp(-k * np.linspace(0, 1, n))
def env(n, attack, decay): t = np.arange(n) / SR; return np.minimum(1, t / max(attack, 1e-4)) * np.exp(-t / decay)
def drive(x, k): return np.tanh(x * k) / np.tanh(k)
def norm(x, peak=0.9): return x * peak / max(1e-9, np.abs(x).max())
def add(buf, x, at, g=1.0):
    i = int(at * SR); n = min(len(x), len(buf) - i)
    if n > 0: buf[i:i + n] += x[:n] * g
def wide(x, d=0.011):
    k = int(d * SR); r = np.concatenate([np.zeros(k), x])[:len(x)]
    return np.stack([x * 0.8 + r * 0.35, x * 0.55 + r * 0.6])
def hall(x, secs=1.1, wet=0.3):
    """A big room, from decaying noise."""
    x = np.atleast_2d(x); x = np.repeat(x, 2, 0) if len(x) == 1 else x
    x = fade(x, .03)  # a sound that is cut off clicks
    n = int(secs * SR)
    out = []
    for ch in x:
        ir = band(noise(n) * np.exp(-np.arange(n) / SR / (secs / 5)), 180, 6500); ir[0:int(.012 * SR)] = 0
        w = np.append(fftconvolve(ch, ir), 0.0); w *= np.abs(ch).max() / max(1e-9, np.abs(w).max())
        out.append(np.pad(ch, (0, n)) + w * wet)
    return np.stack(out)
def ends(x):
    return fade(x, .06)
def fade(x, s=0.02):
    n = int(s * SR); x = x.copy(); x[..., -n:] *= np.linspace(1, 0, n); return x

# ------------------------------------------------------------------ voices
VOWEL = {'a': (760, 1150, 2500), 'o': (520, 830, 2400), 'u': (320, 800, 2250), 'e': (540, 1850, 2550), 'uh': (640, 1200, 2400), 'n': (240, 950, 2100), 'i': (290, 2250, 3000)}
def formants(src, v, size):
    y = np.zeros(len(src))
    for f, g, bw in zip(VOWEL[v], (1, .62, .28), (85, 110, 170)):
        f *= size; r = np.exp(-np.pi * bw / SR)
        y += g * lfilter([1 - r], [1, -2 * r * np.cos(2 * np.pi * f / SR), r * r], src)
    return y
def voice(f0, path, size=1.0, breath=0.05, rough=0.0):
    """`path` is [(second, vowel)]. The mouth slides from one shape to the next."""
    n = len(f0); t = np.arange(n) / SR
    wob = 1 + 0.012 * np.interp(t, np.arange(0, n / SR + .05, .05), rng.normal(size=int(n / SR / .05) + 2)[:len(np.arange(0, n / SR + .05, .05))])
    p = phase(f0 * wob) % 1
    src = np.where(p < .6, np.sin(np.pi * p / .6) ** 2, 0); src = np.diff(src, prepend=0) * 22
    if rough: src *= 1 + rough * np.sign(np.sin(2 * np.pi * phase(f0 / 2))) * .5 + rough * .5 * band(noise(n), None, 60) * 8
    src += noise(n) * breath
    y = np.zeros(n)
    times = [s for s, _ in path]
    for i, (_, v) in enumerate(path):
        w = np.interp(t, times, [1.0 if j == i else 0.0 for j in range(len(path))])
        y += formants(src, v, size) * w
    return y + 1.7 * band(y, 1100) + 1.5 * band(y, 2400)  # presence, so a voice cuts through music
def ha(f, secs=.2, v='a', size=.8, up=0.0):
    n = int(secs * SR); h = int(.05 * SR)
    puff = formants(noise(h) * np.hanning(h * 2)[:h], v, size) * .8
    body = voice(np.linspace(f, f * (1 + up) if up else f * .8, n), [(0, v)], size, .06, .35) * env(n, .012, secs * .55)
    return np.concatenate([puff, body])

def laugh():
    x = np.zeros(int(1.25 * SR))
    for i, (at, f) in enumerate([(0, 150), (.2, 138), (.4, 126), (.6, 112), (.8, 96)]): add(x, ha(f, .19 if i < 4 else .32), at, 1 - i * .05)
    return hall(drive(norm(x), 1.8), .9, .25)
def roar():
    n = int(.62 * SR)
    x = voice(np.interp(np.arange(n), [0, n * .25, n], [95, 185, 120]), [(0, 'uh'), (.12, 'a'), (.62, 'o')], .74, .3, .9)
    return hall(drive(norm(x * env(n, .03, .4)), 3), .8, .25)
def huh():
    n = int(.36 * SR); f = np.interp(np.arange(n), [0, n * .3, n], [105, 120, 260])
    x = np.concatenate([formants(noise(1800), 'uh', .8) * .5, voice(f, [(0, 'uh')], .8, .06, .2) * np.minimum(1, np.linspace(6, 0, n)) * np.minimum(1, np.linspace(0, 30, n))])
    return hall(drive(norm(x), 1.6), .6, .2)
def nooo():
    n = int(1.05 * SR); f = np.interp(np.arange(n), [0, n * .18, n * .4, n], [120, 200, 175, 72])
    x = voice(f, [(0, 'n'), (.09, 'n'), (.19, 'o'), (.6, 'o'), (1.05, 'u')], .78, .05, .45) * np.minimum(1, np.linspace(0, 25, n)) * np.linspace(1, .15, n)
    return hall(drive(norm(x), 1.8), 1.0, .3)

def people(count, secs, make, spread):
    n = int((secs + spread + .1) * SR); buf = np.zeros((2, n))
    for _ in range(count):
        v = make(); pan = rng.uniform(.12, .88); at = abs(rng.normal(0, spread / 2.2)); g = rng.uniform(.4, 1)
        i = int(min(at, spread) * SR); m = min(len(v), n - i)
        buf[0, i:i + m] += v[:m] * g * np.sqrt(1 - pan); buf[1, i:i + m] += v[:m] * g * np.sqrt(pan)
    return buf
def shout(shape, path, secs):
    def make():
        n = int(secs * rng.uniform(.8, 1.1) * SR); base = rng.choice([rng.uniform(130, 210), rng.uniform(230, 380)])
        f = base * np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(shape)), shape)
        e = np.minimum(1, np.linspace(0, 1, n) * rng.uniform(9, 18)) * np.minimum(1, np.linspace(1, 0, n) * 3)
        return voice(f, path, 1.02 if base < 220 else 1.17, .07, .15) * e
    return make
def cheer():
    a = people(70, 1.5, shout([1, 1.35, 1.3, 1.05], [(0, 'i'), (.12, 'e'), (.5, 'a'), (1.5, 'a')], 1.5), .22)
    n = a.shape[1]; hiss = np.stack([band(noise(n), 900, 5200) for _ in 'lr']) * np.interp(np.arange(n), [0, n * .15, n * .4, n], [0, 1, .8, 0])
    whistle = np.zeros(n)
    for at, f in [(.22, 2100), (.5, 2500), (.8, 1900)]:
        m = int(.3 * SR); add(whistle, sine(np.interp(np.arange(m), [0, m * .4, m], [f * .75, f, f * .8])) * np.hanning(m), at, .05)
    return hall(norm(a) + norm(hiss) * .22 + whistle, 1.3, .35)
def gasp():
    a = people(50, .55, shout([.8, 1.25, 1.2], [(0, 'uh'), (.1, 'o'), (.55, 'o')], .55), .07)
    n = a.shape[1]; air = np.stack([formants(noise(n), 'a', 1.1) for _ in 'lr']) * np.interp(np.arange(n), [0, n * .12, n * .4, n], [0, 1, .3, 0])
    return hall(norm(a) * .8 + norm(air) * .5, 1.0, .3)
def groan():
    return hall(norm(people(60, 1.1, shout([1.15, 1.1, .78], [(0, 'a'), (.25, 'o'), (1.1, 'o')], 1.1), .14)), 1.2, .35)
def murmur(secs=7.0):
    """Loops: whatever runs off the end is folded back to the start."""
    n = int(secs * SR); buf = np.zeros((2, n))
    for _ in range(420):
        m = int(rng.uniform(.12, .38) * SR); base = rng.choice([rng.uniform(95, 170), rng.uniform(180, 290)])
        v = voice(np.linspace(base * rng.uniform(.9, 1.2), base, m), [(0, rng.choice(['a', 'e', 'o', 'uh'])), (m / SR, rng.choice(['i', 'o', 'uh', 'u']))], rng.uniform(.95, 1.2), .08) * np.hanning(m)
        at = np.arange(m) + rng.integers(n); pan = rng.uniform(.1, .9); g = rng.uniform(.2, 1)
        np.add.at(buf[0], at % n, v * g * (1 - pan)); np.add.at(buf[1], at % n, v * g * pan)
    return band(buf, 150, 3400)

# ------------------------------------------------------------------ hits and paper
def thump(f0, f1, secs, k=7): n = int(secs * SR); return ends(sine(glide(f0, f1, n, k)) * env(n, .001, secs / 3.2))
def rip(secs, bright, seed_rate=520):
    n = int(secs * SR); grains = (rng.uniform(size=n) < seed_rate / SR) * noise(n) * 6
    body = band(noise(n) * .5 + fftconvolve(grains, np.exp(-np.arange(260) / 40))[:n], bright * .45, min(15000, bright * 3.2))
    flutter = .55 + .45 * np.abs(band(noise(n), None, 45)) / .05
    return norm(body * np.minimum(2, flutter) * env(n, .003, secs / 2.6))
def crash(secs, tone=1.0):
    n = int(secs * SR); x = band(noise(n), 3000)
    for f in (3170, 4230, 5410, 6770, 8110): x += .22 * sine(np.full(n, f * tone)) * noise(n)
    return norm(x * env(n, .001, secs / 4))
def whoosh(secs, lo, hi, top=.4):
    n = int(secs * SR); t = np.linspace(0, 1, n); x = noise(n); y = np.zeros(n)
    for i, c in enumerate(np.geomspace(lo, hi, 6)):
        y += band(x, c * .75, c * 1.33) * np.exp(-((t - (i / 5) * top * 1.6) / .2) ** 2)
    return norm(y)
def punch():
    x = np.zeros(int(.9 * SR)); add(x, thump(210, 34, .7), 0, 1); add(x, rip(.4, 2200, 900), .005, .7); add(x, band(noise(9000), 90, 700) * env(9000, .001, .07), 0, 1.3)
    for i in range(5): add(x, rip(.09, rng.uniform(2500, 5000)), .1 + i * .07, .16)
    return hall(drive(x, 1.6), .7, .2)
def slam():
    x = np.zeros(int(1.0 * SR)); add(x, thump(150, 27, .95, 6), 0, 1.2); add(x, band(noise(13000), 60, 900) * env(13000, .001, .09), 0, 1.6)
    for at in (.09, .17, .25, .33): add(x, band(noise(2600), 250, 1500) * env(2600, .004, .02), at, .8)  # knuckles
    return hall(drive(x, 2.2), .8, .22)
def slipped():
    x = np.zeros(int(1.5 * SR)); add(x, whoosh(.34, 500, 7000), 0, .8); add(x, thump(130, 32, .6), .02, 1); add(x, crash(1.4), .03, .5); add(x, rip(.3, 3200, 800), .08, .5)
    return hall(drive(x, 1.4), 1, .22)
def miss():
    x = np.zeros(int(.5 * SR)); add(x, whoosh(.3, 260, 2400), 0, 1); add(x, thump(90, 45, .2), .13, .5); return drive(x, 1.3)
def clang():
    n = int(.3 * SR); x = sum(g * sine(np.full(n, f)) * np.exp(-np.arange(n) / SR / d) for f, g, d in [(310, 1, .05), (742, .7, .04), (1290, .5, .05), (2140, .4, .03)])
    return norm(x + band(noise(n), 1500, 7000) * env(n, .001, .02) * 2)
def stab(root, minor=False):
    """A brass-like hit, tuned to C so the game can lift it as the streak grows."""
    n = int(.62 * SR); x = np.zeros(n)
    for iv in (0, 3 if minor else 4, 7, 12, 16):
        for d in (-.07, 0, .06): x += saw(np.full(n, hz(root + iv + d)) * (1 + .03 * np.exp(-np.arange(n) / SR / .02)))
    lo = band(x, None, 1300); hi = band(x, 1300, 7000)
    return hall(drive(norm(lo + hi * np.exp(-np.arange(n) / SR / .11) * 1.3) * env(n, .006, .24), 1.6), .9, .25)
def coin(big):
    x = np.zeros(int((.75 if big else .42) * SR))
    for i, nn in enumerate((76, 81, 85, 88, 93) if big else (83, 88)):
        n = int(.34 * SR); add(x, (sine(np.full(n, hz(nn))) + .35 * sine(np.full(n, hz(nn) * 2.76)) + .2 * sine(np.full(n, hz(nn) * 5.4))) * env(n, .001, .09), i * .062)
    return hall(norm(x), .5, .18)
def heart():
    x = np.zeros(int(.42 * SR)); add(x, thump(74, 40, .2), 0, 1); add(x, thump(62, 36, .2), .15, .7); return drive(x, 1.8)
def tick():
    n = int(.09 * SR); return norm(band(noise(n), 1800, 6000) * env(n, .0005, .008) + sine(np.full(n, 1480.)) * env(n, .001, .02))
def horn():
    n = int(1.35 * SR); x = sum(saw(np.full(n, f * (1 + d))) for f in (233, 294, 349) for d in (-.004, .004)); e = np.minimum(1, np.linspace(0, 40, n)) * np.minimum(1, np.linspace(9, 0, n))
    return hall(drive(norm(band(x, 180, 3600)) * e, 2.4), 1.2, .3)

# ------------------------------------------------------------------ music: eight bars, five stems, all the same length
BPM = 140; STEP = 60 / BPM / 4; BARS = 8; LOOP = BARS * 16 * STEP; LEAD_IN = .5
CHORDS = [(48, (60, 63, 67)), (48, (60, 63, 67)), (44, (60, 63, 68)), (44, (60, 63, 68)), (46, (58, 62, 65)), (46, (58, 62, 65)), (43, (58, 62, 67)), (43, (59, 62, 67))]
class Stem:
    def __init__(self): self.b = np.zeros((2, int(LOOP * SR)))
    def put(self, x, step, g=1.0):
        x = np.atleast_2d(x); x = np.repeat(x, 2, 0) if len(x) == 1 else x
        at = (np.arange(x.shape[1]) + int(step * STEP * SR)) % self.b.shape[1]
        for c in (0, 1): np.add.at(self.b[c], at, x[c] * g)
def drums():
    s = Stem(); kick = drive(thump(175, 46, .3, 9) + band(noise(int(.3 * SR)), 2000) * env(int(.3 * SR), .0004, .003) * .5, 2)
    m = int(.2 * SR); clap = sum(np.roll(band(noise(m), 900, 5200) * env(m, .001, .045), int(k * .011 * SR)) for k in range(3)); snare = wide(norm(clap + thump(230, 160, .2) * 1.4))
    for bar in range(BARS):
        for st in ((0, 4, 8, 12) if bar % 4 != 3 else (0, 4, 8, 11, 12, 14)): s.put(kick, bar * 16 + st, .95)
        for st in (4, 12): s.put(snare, bar * 16 + st, .55)
        if bar % 4 == 3:
            for st in (13, 14, 15): s.put(snare, bar * 16 + st, .2 + (st - 12) * .1)
    return s.b
def hats():
    s = Stem()
    for st in range(BARS * 16):
        n = int((.16 if st % 4 == 2 else .035) * SR); s.put(wide(band(noise(n), 7500) * env(n, .0006, n / SR / 3)), st, .42 if st % 4 == 2 else .2 if st % 2 else .27)
        if st % 8 in (3, 6): n = int(.05 * SR); s.put(wide(norm(sine(np.full(n, 830.)) * env(n, .001, .012))), st, .13)
    return s.b
def bass():
    s = Stem(); line = [0, None, 0, 12, None, 0, None, 3, 0, None, 0, 12, None, 10, 7, None]
    for bar, (root, _) in enumerate(CHORDS):
        for st, iv in enumerate(line):
            if iv is None: continue
            n = int(STEP * 1.25 * SR); f = np.full(n, hz(root - 12 + iv)); x = saw(f) + saw(f * 1.006) * .7 + sine(f) * 1.2
            lo, hi = band(x, None, 420), band(x, 420, 2600)
            s.put(fade(drive(lo + hi * np.exp(-np.arange(n) / SR / .035), 1.5) * env(n, .003, .16), .008), bar * 16 + st, .5)
    return s.b
def lead():
    s = Stem(); tune = {0: 72, 3: 75, 6: 79, 8: 77, 10: 75, 12: 74, 14: 75}; tune2 = {0: 72, 3: 72, 6: 75, 8: 79, 11: 82, 14: 80}
    for bar in range(BARS):
        for st, nn in (tune if bar % 2 == 0 else tune2).items():
            nn += {2: 0, 3: 0, 4: -2, 5: -2, 6: -1, 7: -1}.get(bar, 0) if nn in (75, 80) else 0
            n = int(.24 * SR); f = np.full(n, hz(nn)); x = sum(saw(f * (1 + d)) for d in (-.008, -.003, .003, .008))
            y = band(x, 300, 5200) * env(n, .004, .085); s.put(hall(norm(y), .35, .25)[:, :int(.5 * SR)], bar * 16 + st, .3); s.put(wide(norm(y), .02), bar * 16 + st + 3, .08)
    return s.b
def hype():
    s = Stem()
    hey = hall(norm(people(34, .26, shout([1.1, 1.2, .9], [(0, 'e'), (.14, 'e'), (.26, 'i')], .26), .035)), .7, .3)
    for bar, (_, ch) in enumerate(CHORDS):
        for st in (0, 3, 6) if bar % 2 == 0 else (0, 3, 6, 10, 12):
            n = int(.2 * SR); x = sum(saw(np.full(n, hz(c + 12 * o) * (1 + d))) for c in ch for o in (0, 1) for d in (-.005, .005))
            s.put(wide(norm(band(x, 220, 4600) * env(n, .005, .07))), bar * 16 + st, .3)
        for st in (4, 12): s.put(hey, bar * 16 + st, .42)
    return s.b

def save(name, x, peak=.9, kbps=96, loop=False):
    x = np.atleast_2d(x); x = np.repeat(x, 2, 0) if len(x) == 1 else x
    x = x * peak if loop else fade(norm(x, peak), .03)
    if loop: x = np.concatenate([x, x[:, :int(LEAD_IN * SR)], ], 1)  # MP3 adds silence at the ends, so the game loops inside the file
    pcm = (np.clip(x, -1, 1).T * 32767).astype('<i2').tobytes()
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1', '-b:a', f'{kbps}k', str(OUT / f'{name}.mp3')], input=pcm, check=True)
    return x

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    one = {'laugh': laugh, 'roar': roar, 'huh': huh, 'nooo': nooo, 'cheer': cheer, 'gasp': gasp, 'groan': groan, 'punch': punch, 'slam': slam, 'slip': slipped, 'miss': miss, 'clang': clang,
           'stab': lambda: stab(60), 'coin': lambda: coin(False), 'big-coin': lambda: coin(True), 'heart': heart, 'tick': tick, 'horn': horn, 'rip-1': lambda: rip(.3, 2600), 'rip-2': lambda: rip(.26, 3300, 700), 'rip-3': lambda: rip(.34, 2100, 420)}
    for name, make in one.items(): save(name, make(), kbps=80)
    m = murmur(); save('murmur', m / np.abs(m).max(), .8, 72, True)
    stems = {'drums': drums(), 'hats': hats(), 'bass': bass(), 'lead': lead(), 'hype': hype()}
    # Set each instrument by its average level in dB, then scale all of them together so the full mix just fits.
    for name, db in {'drums': -17, 'bass': -19.5, 'hats': -29, 'lead': -23, 'hype': -23.5}.items(): stems[name] *= 10 ** (db / 20) / np.sqrt((stems[name] ** 2).mean())
    top = np.abs(sum(stems.values())).max()
    for name, x in stems.items(): save(name, x / top, .95, 96, True)
    print('loop', round(LOOP, 4), 'files', len(list(OUT.glob('*.mp3'))), 'KB', sum(f.stat().st_size for f in OUT.glob('*.mp3')) // 1024)
