"""The music and voices of The Heist and The Storm, from maths like all the others. Same speed and length as the castle's,
so the game can treat them alike.
Run: python3 scripts/sounds_more.py [heist] [storm]"""
import sys
from pathlib import Path
import numpy as np
import sounds
from sounds import BARS, SR, STEP, Stem, band, drive, env, fade, glide, hall, hz, noise, norm, rng, saw, sine, thump, voice, wide, add, people, shout

LEVELS = {'drums': -17, 'bass': -19, 'hats': -29, 'lead': -22.5, 'hype': -23}


# ------------------------------------------------------------------ The Heist: a small band on tiptoe
def late(st):
    """Swing: every second eighth note comes late."""
    return st + (.62 if st % 4 == 2 else .3 if st % 2 else 0)
SNEAK = [(48, (60, 63, 67, 69)), (48, (60, 63, 67, 69)), (53, (60, 63, 65, 68)), (48, (60, 63, 67, 69)), (44, (60, 63, 66, 68)), (43, (59, 62, 65, 68)), (48, (60, 63, 67, 69)), (43, (59, 62, 65, 68))]
def snap():
    n = int(.12 * SR); x = band(noise(n), 1500, 4200) * env(n, .0004, .011) + sine(glide(2300, 1700, n)) * env(n, .0004, .012) * .6
    return hall(norm(x), .5, .3)
def heist_drums():
    s = Stem(); click = snap(); n = int(.24 * SR); foot = drive(thump(120, 50, .24, 9), 1.4); brush = norm(band(noise(n), 1800, 7000) * np.hanning(n))
    for bar in range(BARS):
        for st in (0, 8): s.put(foot, bar * 16 + st, .8)
        if bar % 2: s.put(foot, bar * 16 + late(6), .5)
        for st in (4, 12): s.put(click, bar * 16 + st, .8); s.put(wide(brush), bar * 16 + st - .4, .2)
        if bar == 7:
            for k, st in enumerate((9, 10, 11, 13, 14, 15)): s.put(wide(norm(thump(210 - k * 14, 120 - k * 8, .16))), bar * 16 + late(st), .35)
    return s.b
def heist_hats():
    s = Stem()
    for bar in range(BARS):
        for st in (0, 4, 6, 8, 12, 14):
            n = int(.22 * SR); ring = sum(sine(np.full(n, f)) for f in (3170, 4310, 5630, 7210)) * .12
            s.put(wide(norm(band(noise(n), 6000) + ring) * env(n, .0006, .05)), bar * 16 + late(st), .32 if st % 4 else .42)
    return s.b
def heist_bass():
    """A double bass, plucked, walking."""
    s = Stem(); walk = [(0, 3, 7, 9), (12, 10, 9, 7), (0, 3, 5, 6), (7, 3, 2, -1), (0, 4, 7, 10), (0, 4, 7, 11), (0, 3, 7, 10), (12, 11, 5, 2)]
    for bar, (root, _) in enumerate(SNEAK):
        for k, iv in enumerate(walk[bar]):
            n = int(.42 * SR); f = hz(root - 12 + iv) * (1 + .02 * np.exp(-np.arange(n) / SR / .015))
            x = sum(g * sine(f * h) * np.exp(-np.arange(n) / SR / d) for h, g, d in ((1, 1, .22), (2, .55, .13), (3, .3, .08), (4, .16, .05)))
            pluck = band(noise(n), 700, 2600) * env(n, .0005, .006) * .5
            s.put(fade(drive(norm(x) + pluck, 1.5) * np.minimum(1, np.linspace(0, 90, n)), .02), bar * 16 + k * 4, .6)
            if k == 3 and bar % 2 == 0: s.put(fade(norm(x) * .5, .02)[:int(.12 * SR)], bar * 16 + late(14), .6)
    return s.b
def heist_lead():
    """Tiptoe: a vibraphone and plucked strings, never two steps the same."""
    s = Stem(); tunes = [{0: 72, 3: 75, 4: 74, 6: 75, 10: 67}, {2: 72, 4: 70, 6: 69, 7: 68, 8: 67}, {0: 72, 3: 77, 4: 75, 6: 77, 10: 68}, {2: 75, 4: 74, 6: 72, 8: 67, 12: 66, 14: 67}]
    for bar in range(BARS):
        for st, nn in tunes[bar % 4].items():
            if bar in (4, 5) and nn == 67: nn = 68 if bar == 4 else 65
            n = int(.7 * SR); t = np.arange(n) / SR; shake = 1 + .35 * np.sin(2 * np.pi * 5.5 * t)
            x = (sine(np.full(n, hz(nn))) * np.exp(-t / .28) + .3 * sine(np.full(n, hz(nn) * 4)) * np.exp(-t / .07)) * shake
            p = band(saw(np.full(n, hz(nn - 12))), 200, 2600) * np.exp(-t / .05)
            s.put(hall(norm(x) * np.minimum(1, t * 900) + norm(p) * .35, .7, .3)[:, :int(1.1 * SR)], bar * 16 + late(st), .34)
    return s.b
def heist_hype():
    """The big band, all at once."""
    s = Stem(); hits = [(0, 6), (3, 10), (0, 6), (6, 8, 14), (0, 6), (3, 10), (0, 3, 6), (0, 4, 8, 12)]
    for bar, (_, ch) in enumerate(SNEAK):
        for st in hits[bar]:
            n = int((.13 if st % 4 else .24) * SR); t = np.arange(n) / SR
            x = sum(saw(np.full(n, hz(c + 12 * o) * (1 + d)) * (1 - .05 * np.exp(-t / .02))) for c in ch for o in (0, 1) for d in (-.005, .004))
            bright = band(x, 250, 1600) + band(x, 1600, 6500) * np.minimum(1, t / .03)
            s.put(hall(norm(drive(norm(bright) * env(n, .008, .16), 1.8)), .6, .22)[:, :int(.6 * SR)], bar * 16 + late(st), .34)
    return s.b
def whistle(secs):
    """A pea rattles in it."""
    n = int(secs * SR); t = np.arange(n) / SR; rattle = .62 + .38 * np.sign(np.sin(2 * np.pi * 34 * t + np.sin(t * 40)))
    x = sum(sine(f * (1 + .012 * np.sin(2 * np.pi * 34 * t))) for f in (2480, 2790)) * rattle + band(noise(n), 2000, 5000) * .25
    return x * np.minimum(1, t / .015) * np.minimum(1, (secs - t) / .04)
def heist_roar():
    n = int(.62 * SR); x = voice(np.interp(np.arange(n), [0, n * .2, n], [120, 215, 150]), [(0, 'o'), (.14, 'a'), (.62, 'a')], .84, .2, .7) * env(n, .02, .4)
    y = np.zeros(int(.8 * SR)); add(y, norm(x), 0, .75); add(y, whistle(.2), .02, .16); add(y, whistle(.42), .28, .2); return hall(drive(y, 1.8), .8, .25)
def heist_laugh():
    """Ho, ho, ho: slow, through the nose, with springs in it."""
    x = np.zeros(int(1.3 * SR))
    for i, (at, f) in enumerate([(0, 128), (.24, 122), (.48, 117), (.72, 108)]):
        n = int(.21 * SR); add(x, norm(voice(np.linspace(f * 1.1, f * .8, n), [(0, 'o'), (.2, 'uh')], .82, .06, .3) * env(n, .012, .12)), at, 1 - i * .07)
        m = int(.12 * SR); add(x, sine(glide(900 + i * 60, 620, m)) * env(m, .001, .03), at + .02, .12)
    return hall(drive(norm(x), 1.8), .9, .25)
def rain(secs, lo, hi, drops):
    n = int(secs * SR); buf = np.stack([band(noise(n), lo, hi) for _ in 'lr']) * .25
    for _ in range(drops):
        m = int(rng.uniform(.006, .03) * SR); at = (np.arange(m) + rng.integers(n)) % n; pan = rng.uniform(.1, .9)
        d = sine(glide(rng.uniform(1500, 4200), rng.uniform(900, 2000), m)) * np.hanning(m) * rng.uniform(.1, .7)
        np.add.at(buf[0], at, d * (1 - pan)); np.add.at(buf[1], at, d * pan)
    return buf
def smooth(buf, secs=.3):
    """Joins the end of a noisy loop to its start."""
    k = int(secs * SR); ramp = np.linspace(0, 1, k); out = buf[:, :-k].copy(); out[:, :k] = out[:, :k] * ramp + buf[:, -k:] * (1 - ramp); return out
def heist_murmur():
    town = sounds.murmur(7.0); wet = smooth(rain(7.3, 500, 6000, 900)); return town / np.abs(town).max() * .6 + wet / np.abs(wet).max() * .7


# ------------------------------------------------------------------ The Storm: war drums, iron and a choir
DOOM = [(48, (60, 63, 67)), (48, (60, 63, 67)), (44, (60, 63, 68)), (44, (60, 63, 68)), (41, (60, 65, 68)), (41, (60, 65, 68)), (43, (59, 62, 67)), (43, (59, 62, 67))]
def skin(f0, f1, secs, tone=1.0):
    """A drum as wide as a table."""
    n = int(secs * SR); x = sine(glide(f0, f1, n, 8)) * env(n, .001, secs / 3) + .4 * sine(glide(f0 * 1.6, f1 * 1.55, n, 9)) * env(n, .001, secs / 6) + band(noise(n), 200, 2400) * env(n, .0006, .02) * .7 * tone
    return hall(drive(norm(x), 2.2), 1.0, .25)
def storm_drums():
    s = Stem(); low, mid, high = skin(130, 44, .6), skin(190, 82, .36), skin(270, 130, .24)
    for bar in range(BARS):
        for st in (0, 6, 8): s.put(low, bar * 16 + st, .95 if st == 0 else .7)
        for st in (4, 12): s.put(mid, bar * 16 + st, .6)
        for st in ((3, 10, 11, 14) if bar % 2 == 0 else (2, 3, 7, 10, 13, 14, 15)): s.put(high, bar * 16 + st, .22 + .03 * (st % 4))
        if bar % 4 == 3:
            for st in (8, 9, 10, 11, 12, 13, 14, 15): s.put(mid, bar * 16 + st, .15 + (st - 8) * .055)
    return s.b
def storm_hats():
    """Iron: an anvil on the off beats and chains in between."""
    s = Stem(); n = int(.5 * SR); t = np.arange(n) / SR; anvil = sum(g * sine(np.full(n, f)) * np.exp(-t / d) for f, g, d in ((1180, 1, .16), (1873, .7, .1), (2960, .6, .12), (4410, .4, .06))) + band(noise(n), 3000) * env(n, .0004, .008)
    for bar in range(BARS):
        for st in (4, 12): s.put(wide(norm(anvil)), bar * 16 + st, .3)
        for st in range(0, 16, 2):
            m = int(.06 * SR); s.put(wide(norm(band(noise(m), 4200, 9500) * env(m, .002, .014))), bar * 16 + st, .3 if st % 4 else .42)
    return s.b
def storm_bass():
    """Low strings that saw away at one note and will not let go."""
    s = Stem(); line = [0, 0, 12, 0, 0, 10, 0, 0, 0, 0, 12, 0, 13, 12, 7, 3]
    for bar, (root, _) in enumerate(DOOM):
        for st, iv in enumerate(line):
            n = int(STEP * 1.15 * SR); f = np.full(n, hz(root - 12 + iv)); x = saw(f) + saw(f * 1.007) + saw(f * .5) * .8; bite = band(noise(n), 900, 3000) * env(n, .001, .012) * .5
            s.put(fade(drive(norm(band(x, None, 900) + band(x, 900, 3200) * .35) + bite, 1.7) * env(n, .006, .12), .01), bar * 16 + st, .55 if st % 4 == 0 else .38)
        n = int(16 * STEP * SR); s.put(fade(sine(np.full(n, hz(root - 12))) * np.minimum(1, np.linspace(0, 30, n)), .05), bar * 16, .25)
    return s.b
def storm_lead():
    """Horns calling across a valley."""
    s = Stem(); calls = [{0: (60, 6), 6: (67, 2), 8: (63, 8)}, {0: (62, 4), 4: (60, 4), 8: (55, 8)}, {0: (60, 6), 6: (68, 2), 8: (67, 8)}, {0: (63, 4), 4: (65, 4), 8: (63, 8)}, {0: (65, 6), 6: (68, 2), 8: (72, 8)}, {0: (68, 4), 4: (67, 4), 8: (65, 8)}, {0: (67, 6), 6: (71, 2), 8: (74, 8)}, {0: (74, 3), 3: (72, 3), 6: (71, 2), 8: (67, 8)}]
    for bar, call in enumerate(calls):
        for st, (nn, long) in call.items():
            n = int((long * STEP + .12) * SR); t = np.arange(n) / SR; e = np.minimum(1, t / .05) * np.minimum(1, (n / SR - t) / .1); f = hz(nn) * (1 - .03 * np.exp(-t / .03)) * (1 + .004 * np.sin(2 * np.pi * 5 * t))
            x = sum(saw(f * (1 + d) * o) * g for d in (-.006, .005) for o, g in ((1, 1), (.5, .8))); y = band(x, 90, 900) + band(x, 900, 2800) * e ** 2 * .5
            s.put(hall(drive(norm(y) * e, 1.5), 1.6, .4)[:, :int((long * STEP + 1.0) * SR)], bar * 16 + st, .3)
    return s.b
def storm_hype():
    """A choir of men, and women above them."""
    s = Stem()
    for bar, (root, ch) in enumerate(DOOM):
        for at, long, v in (((0, 7.4, 'a'), (8, 3.4, 'o'), (12, 3.6, 'a')) if bar % 2 else ((0, 15, 'a'),)):
            n = int(long * STEP * SR); t = np.arange(n) / SR; e = np.minimum(1, t / .05) * np.minimum(1, (n / SR - t) / .09); buf = np.zeros((2, n))
            for nn in (root, *(c - 12 for c in ch), *ch, ch[0] + 12):
                for _ in range(3):
                    f = hz(nn) * (1 + rng.normal(0, .005)) * (1 + .01 * np.sin(2 * np.pi * rng.uniform(4.6, 5.8) * t + rng.uniform(0, 6))); pan = rng.uniform(.15, .85)
                    x = norm(voice(f, [(0, v), (long * STEP, v)], .96 if nn < 60 else 1.14, .05)) * rng.uniform(.6, 1); buf[0] += x * pan; buf[1] += x * (1 - pan)
            s.put(hall(norm(buf * e), 1.4, .4)[:, :int((long * STEP + .8) * SR)], bar * 16 + at, .32)
    return s.b
def crackle(secs, count):
    """Ice under too much weight."""
    n = int(secs * SR); x = np.zeros(n)
    for _ in range(count):
        m = int(rng.uniform(.01, .07) * SR); add(x, norm(band(noise(m), rng.uniform(500, 2500), rng.uniform(4000, 9000)) * env(m, .0003, .006) + sine(glide(rng.uniform(1500, 3800), rng.uniform(500, 1200), m)) * env(m, .0004, .008)), rng.uniform(0, secs - .08) ** 1.0, rng.uniform(.2, .8))
    return x
def storm_roar():
    n = int(.95 * SR); x = voice(np.interp(np.arange(n), [0, n * .25, n], [58, 118, 62]), [(0, 'o'), (.2, 'a'), (.95, 'o')], .6, .5, 1.2) * env(n, .03, .5) + thump(70, 32, .95) * .6
    return hall(drive(norm(x) + crackle(.95, 24) * .4, 3), 1.4, .35)
def storm_laugh():
    x = np.zeros(int(1.7 * SR))
    for i, (at, f) in enumerate([(0, 92), (.27, 86), (.54, 80), (.81, 70)]):
        n = int((.25 if i < 3 else .6) * SR); add(x, norm(voice(np.linspace(f, f * .74, n), [(0, 'a'), (.3, 'o')], .6, .2, .8) * env(n, .014, .2)), at, 1 - i * .05)
    return hall(drive(norm(x) + crackle(1.7, 14) * .25, 2.2), 1.5, .35)
def thunder(secs, near):
    """A crack close by, then the same crack coming back from every cliff."""
    n = int(secs * SR); t = np.arange(n) / SR; x = np.zeros((2, n))
    for c in (0, 1):
        roll = np.interp(t, np.arange(0, secs + .09, .09), rng.uniform(.25, 1, int(secs / .09) + 2)[:len(np.arange(0, secs + .09, .09))])
        x[c] = band(noise(n), 28, 210) * roll * np.exp(-t / (secs * .34)) * 3 + band(noise(n), 200, 900) * roll ** 2 * np.exp(-t / (secs * .16)) * .5
        for _ in range(7): add(x[c], band(noise(int(.05 * SR)), 900, 7000) * env(int(.05 * SR), .0004, .009), rng.uniform(0, .13), near * rng.uniform(.3, .9))
    return x * np.minimum(1, t / .004)
def storm_cheer():
    """Nobody watches on the bridge. The sky answers instead, and two horns from the far side."""
    x = norm(thunder(2.0, 1.1)); n = int(1.0 * SR); t = np.arange(n) / SR; call = np.zeros(int(1.5 * SR))
    for at, nn in ((.02, 60), (.2, 67)): add(call, norm(band(sum(saw(np.full(n, hz(nn) * o * (1 + d))) for o in (.5, 1) for d in (-.005, .005)), 90, 1500)) * np.minimum(1, t / .05) * np.exp(-t / .4), at, .5)
    y = hall(drive(norm(call), 1.4), 1.5, .4); m = min(y.shape[1], x.shape[1]); x[:, :m] += y[:, :m] * .55
    return x
def storm_gasp():
    n = int(.8 * SR); t = np.arange(n) / SR; gust = np.stack([band(noise(n), 300, 1500) for _ in 'lr']) * np.sin(np.pi * t / .8) ** 2
    return hall(norm(gust) * .6 + crackle(.8, 16) * .7, 1.2, .35)
def storm_groan():
    n = int(1.3 * SR); f = np.interp(np.arange(n), [0, n * .3, n], [96, 74, 40]); x = drive(saw(f) * .5 + sine(f * .5), 2) * np.interp(np.arange(n), [0, n * .1, n], [0, 1, 0])
    return hall(norm(band(x, 30, 700)) + crackle(1.3, 22) * .4, 1.5, .4)
def storm_murmur():
    secs = 7.3; n = int(secs * SR); t = np.arange(n) / SR; out = rain(secs, 700, 7000, 500) * .8
    for c in (0, 1):
        for f, w, g in ((320, .37, .9), (560, .53, .55), (900, .8, .3)):
            gust = .5 + .5 * np.sin(2 * np.pi * t / secs * round(w * secs) + c * 1.4 + f); out[c] += band(noise(n), f * .8, f * 1.25) * gust ** 2 * g
    out += np.stack([band(noise(n), 25, 90)] * 2) * (np.sin(np.pi * t / secs) ** 4) * 3
    return smooth(out)


def make(folder, songs, others, murmur, loud):
    sounds.OUT = Path('public/sound') / folder
    sounds.OUT.mkdir(parents=True, exist_ok=True)
    stems = {name: f() for name, f in songs.items()}
    for name, x in stems.items(): stems[name] = x * 10 ** (LEVELS[name] / 20) / np.sqrt((x ** 2).mean())
    # As loud as the castle, about -16.8 dB, so nobody reaches for the volume between two games. The few peaks above that are rounded off.
    k = 10 ** (loud / 20) / np.sqrt((sum(stems.values()) ** 2).mean()); mix = sum(stems.values()) * k; over = np.abs(mix).max(0)
    ease = np.minimum(1, .9 / np.maximum(over, 1e-6)); n = int(.012 * SR); ease = np.minimum.reduce([np.roll(ease, d) for d in range(-n, n, 44)]); ease = np.convolve(np.concatenate([ease[-n:], ease, ease[:n]]), np.ones(2 * n + 1) / (2 * n + 1), 'valid')
    for name, x in stems.items(): sounds.save(name, x * k * ease, 1, 96, True)
    for name, f in others.items(): sounds.save(name, f(), kbps=80)
    m = murmur(); sounds.save('murmur', m / np.abs(m).max(), .8, 72, True)
    print(folder, sum(f.stat().st_size for f in sounds.OUT.glob('*.mp3')) // 1024, 'KB')


if __name__ == '__main__':
    wanted = sys.argv[1:] or ['heist', 'storm']
    if 'heist' in wanted: make('heist', {'drums': heist_drums, 'hats': heist_hats, 'bass': heist_bass, 'lead': heist_lead, 'hype': heist_hype}, {'roar': heist_roar, 'laugh': heist_laugh}, heist_murmur, -16.8)
    if 'storm' in wanted: make('storm', {'drums': storm_drums, 'hats': storm_hats, 'bass': storm_bass, 'lead': storm_lead, 'hype': storm_hype}, {'roar': storm_roar, 'laugh': storm_laugh, 'cheer': storm_cheer, 'gasp': storm_gasp, 'groan': storm_groan}, storm_murmur, -16.8)
