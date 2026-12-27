"""The music and voices of The Heist and The Storm, from maths like all the others. Same speed and length as the castle's,
so the game can treat them alike.
Run: python3 scripts/sounds_more.py [heist] [storm]"""
import sys
from pathlib import Path
import numpy as np
import sounds
from scipy.signal import lfilter
from sounds import BARS, SR, STEP, Stem, band, drive, env, fade, formants, glide, hall, hz, noise, norm, rng, saw, sine, thump, voice, wide, add, people, shout

LEVELS = {'heist': {'drums': -17, 'bass': -19, 'hats': -29, 'lead': -22.5, 'hype': -23}, 'storm': {'drums': -16, 'bass': -20.5, 'hats': -29, 'lead': -19, 'hype': -23.5}}
DUCK = {'heist': .3, 'storm': .6}
# A gate breaks every second or two, so it has to stay behind the music. Everything else is as loud as it can be.
SOFT = {'rip-1': .3, 'rip-2': .3, 'rip-3': .3}


# ------------------------------------------------------------------ The Heist: a swing band running for its life
def late(st):
    """Swing: every second eighth note comes late."""
    return st + (.62 if st % 4 == 2 else .3 if st % 2 else 0)
def lined(x, wet=.25, secs=.6):
    return hall(norm(x), secs, wet)
SNEAK = [(48, (60, 63, 67, 69)), (48, (60, 63, 67, 70)), (53, (60, 63, 65, 68)), (48, (60, 63, 67, 69)), (44, (60, 63, 66, 68)), (44, (60, 63, 66, 68)), (43, (59, 62, 65, 68)), (43, (59, 62, 65, 69))]
def snap():
    n = int(.14 * SR); x = band(noise(n), 1500, 5200) * env(n, .0004, .013) + sine(glide(2300, 1700, n)) * env(n, .0004, .012) * .5
    return lined(x, .3, .45)
def heist_drums():
    """A dance floor kick under a jazz drummer."""
    s = Stem(); m = int(.3 * SR); kick = drive(thump(185, 48, .3, 9) + band(noise(m), 2200) * env(m, .0004, .003) * .5, 2.1); click = snap()
    n = int(.2 * SR); clap = sum(np.roll(band(noise(n), 900, 5600) * env(n, .001, .04), int(k * .011 * SR)) for k in range(3)); snare = wide(norm(clap + thump(240, 170, .2) * 1.3)); ghost = wide(norm(band(noise(n), 1400, 6500) * env(n, .001, .02) + thump(260, 190, .2) * .4))
    for bar in range(BARS):
        for st in (0, 4, 8, 12): s.put(kick, bar * 16 + st, .95)
        if bar % 4 == 1: s.put(kick, bar * 16 + late(10), .6)
        for st in (4, 12): s.put(snare, bar * 16 + st, .55); s.put(click, bar * 16 + st, .5)
        for st in ((2, 7, 10, 14) if bar % 2 else (2, 10, 15)): s.put(ghost, bar * 16 + late(st), .2)
        if bar % 4 == 3:
            for k, st in enumerate((8, 9, 10, 12, 13, 14, 15)): s.put(wide(norm(thump(250 - k * 20, 130 - k * 9, .2))), bar * 16 + late(st), .3 + k * .05)
    return s.b
def heist_hats():
    """Ride cymbal, and an open hat on every off beat to keep the feet moving."""
    s = Stem()
    for bar in range(BARS):
        for st in range(0, 16, 2):
            off = st % 4 == 2; n = int((.18 if off else .1) * SR); ring = sum(sine(np.full(n, f)) for f in (3170, 4310, 5630, 7210)) * .1
            s.put(wide(norm(band(noise(n), 6800) + ring) * env(n, .0006, n / SR / 3)), bar * 16 + late(st), .44 if off else .26)
        for st in (3, 7, 11, 15): n = int(.04 * SR); s.put(wide(norm(band(noise(n), 5200, 11000)) * np.hanning(n)), bar * 16 + late(st), .17)
    return s.b
def heist_bass():
    """A plucked double bass with an engine under it."""
    s = Stem(); steps = (0, 2, 4, 6, 8, 10, 12, 14); walk = [(0, 12, 7, 12, 0, 12, 3, 4), (0, 12, 7, 10, 0, 12, 10, 7)]
    for bar, (root, _) in enumerate(SNEAK):
        up = {3: (0, 12, 7, 5, 3, 0, -2, -3), 7: (0, 4, 7, 10, 12, 10, 7, 4)}.get(bar, walk[bar % 2])
        for st, iv in zip(steps, up):
            n = int(.3 * SR); t = np.arange(n) / SR; f = hz(root - 12 + iv) * (1 + .02 * np.exp(-t / .015))
            x = sum(g * sine(f * h) * np.exp(-t / d) for h, g, d in ((1, 1, .2), (2, .6, .12), (3, .34, .08), (4, .18, .05))); grit = band(saw(f) + saw(f * 1.006) * .7, 120, 1800) * np.exp(-t / .07)
            pluck = band(noise(n), 700, 2800) * env(n, .0005, .006) * .5
            s.put(fade(drive(norm(x) + norm(grit) * .5 + pluck, 1.8) * np.minimum(1, t / .003), .02), bar * 16 + late(st), .62 if st % 4 == 0 else .46)
    return s.b
def wah(nn, secs, open_=1.0):
    """A trumpet with a plunger over the bell: closed, open, closed."""
    n = int(secs * SR); t = np.arange(n) / SR; f = hz(nn) * (1 - .045 * np.exp(-t / .022)) * (1 + .007 * np.sin(2 * np.pi * 6 * t) * np.minimum(1, t / .15))
    src = sum(saw(f * (1 + d)) for d in (-.0035, .0035)); shape = np.sin(np.pi * np.minimum(1, t / secs) ** .7)
    y = band(src, 250, 1200) * .8 + band(src, 1100, 2600) * shape * 1.3 * open_ + band(src, 2600, 6500) * shape ** 2 * .7 * open_
    return norm(drive(norm(y), 1.9) * np.minimum(1, t / .007) * np.minimum(1, (secs - t) / .03) * (.55 + .45 * np.exp(-t / .12)))
def heist_lead():
    """The tune: a cheeky trumpet, with plucked strings running under it."""
    ask, reply = [(0, 72, 2), (2, 75, 2), (4, 79, 3), (8, 78, 2), (10, 77, 2), (12, 75, 2), (14, 72, 2)], [(2, 70, 2), (4, 72, 4), (10, 67, 2), (12, 70, 1), (14, 72, 2)]
    tune = [ask, reply, [(0, 72, 2), (2, 77, 2), (4, 80, 3), (8, 79, 2), (10, 77, 2), (12, 75, 2), (14, 77, 2)], [(2, 75, 2), (4, 72, 4), (10, 79, 1), (12, 78, 2), (14, 77, 2)],
            [(0, 75, 2), (2, 72, 2), (4, 80, 3), (8, 78, 2), (10, 75, 2), (12, 72, 2), (14, 75, 2)], [(2, 72, 2), (4, 75, 4), (10, 72, 2), (12, 75, 1), (14, 78, 2)],
            [(0, 79, 2), (2, 77, 2), (4, 74, 3), (8, 77, 2), (10, 74, 2), (12, 71, 2), (14, 74, 2)], [(0, 71, 2), (2, 74, 2), (4, 77, 2), (6, 80, 2), (8, 79, 6)]]
    s = Stem()
    for bar, line in enumerate(tune):
        for st, nn, long in line:
            x = wah(nn, long * STEP * .92, 1.0); s.put(hall(x, .45, .22)[:, :int((long * STEP + .4) * SR)], bar * 16 + late(st), .34); s.put(wide(x, .02), bar * 16 + late(st) + 3, .06)
        ch = SNEAK[bar][1]
        for st in range(0, 16, 2):
            n = int(.2 * SR); t = np.arange(n) / SR; f = np.full(n, hz(ch[(st // 2) % 4] + (12 if st % 8 == 6 else 0))); p = band(saw(f) + saw(f * 1.004), 350, 4200) * np.exp(-t / .035)
            s.put(wide(norm(p) * np.minimum(1, t / .002)), bar * 16 + late(st), .15)
    return s.b
def heist_hype():
    """The big band, all at once, and the whole street shouting along."""
    s = Stem(); hits = [(0, 6), (3, 10), (0, 6), (6, 8, 14), (0, 6), (3, 10), (0, 3, 6), (0, 4, 8, 12)]
    hey = hall(norm(people(34, .26, shout([1.1, 1.2, .9], [(0, 'e'), (.14, 'e'), (.26, 'i')], .26), .035)), .7, .3)
    for bar, (_, ch) in enumerate(SNEAK):
        for st in hits[bar]:
            n = int((.13 if st % 4 else .24) * SR); t = np.arange(n) / SR
            x = sum(saw(np.full(n, hz(c + 12 * o) * (1 + d)) * (1 - .05 * np.exp(-t / .02))) for c in ch for o in (0, 1) for d in (-.005, .004))
            bright = band(x, 250, 1600) + band(x, 1600, 6500) * np.minimum(1, t / .02)
            s.put(hall(norm(drive(norm(bright) * env(n, .005, .16), 1.8)), .6, .22)[:, :int(.6 * SR)], bar * 16 + late(st), .36)
        for st in (4, 12): s.put(hey, bar * 16 + st, .4)
    return s.b
def whistle(secs):
    """A pea rattles in it."""
    n = int(secs * SR); t = np.arange(n) / SR; rattle = .62 + .38 * np.sign(np.sin(2 * np.pi * 34 * t + np.sin(t * 40)))
    x = sum(sine(f * (1 + .012 * np.sin(2 * np.pi * 34 * t))) for f in (2480, 2790)) * rattle + band(noise(n), 2000, 5000) * .25
    return x * np.minimum(1, t / .015) * np.minimum(1, (secs - t) / .04)
def heist_roar():
    """Oi! And the whistle."""
    n = int(.6 * SR); x = voice(np.interp(np.arange(n), [0, n * .22, n], [115, 235, 165]), [(0, 'o'), (.16, 'o'), (.24, 'i'), (.6, 'i')], .8, .16, .6) * env(n, .012, .4)
    y = np.zeros(int(.8 * SR)); add(y, norm(x), 0, .95); add(y, whistle(.16), .04, .1); add(y, whistle(.4), .3, .17); return hall(drive(y, 2.4), .8, .25)
def heist_laugh():
    """Ho, ho, ho: slow and pleased with himself."""
    x = np.zeros(int(1.35 * SR))
    for i, (at, f) in enumerate([(0, 150), (.22, 138), (.44, 126), (.68, 110)]):
        n = int((.2 if i < 3 else .34) * SR); puff = formants(noise(int(.05 * SR)) * np.hanning(int(.1 * SR))[:int(.05 * SR)], 'o', .8) * .8
        add(x, np.concatenate([puff, norm(voice(np.linspace(f * 1.12, f * .8, n), [(0, 'o'), (.2, 'uh')], .78, .06, .35)) * env(n, .012, .13)]), at, 1 - i * .06)
    return hall(drive(norm(x), 2), .9, .25)
def heist_huh():
    n = int(.42 * SR); f = np.interp(np.arange(n), [0, n * .35, n], [130, 118, 290]); x = voice(f, [(0, 'e'), (.18, 'e'), (.42, 'uh')], .84, .06, .25) * np.minimum(1, np.linspace(6, 0, n)) * np.minimum(1, np.linspace(0, 30, n))
    return hall(drive(norm(x), 1.8), .6, .2)
def heist_nooo():
    """Come back here! without the words: two short barks and a long one."""
    x = np.zeros(int(1.2 * SR))
    for at, secs, f0, f1, v in ((0, .15, 190, 170, 'uh'), (.19, .15, 200, 185, 'a'), (.38, .75, 270, 105, 'i')):
        n = int(secs * SR); add(x, norm(voice(np.linspace(f0, f1, n), [(0, v), (secs * .5, 'e' if v == 'i' else v), (secs, 'uh')], .82, .08, .45)) * np.minimum(1, np.linspace(0, 20, n)) * np.minimum(1, np.linspace(5, 0, n)), at, 1)
    return hall(drive(norm(x), 2), .9, .28)
def glass(secs, count, low=1800, high=7200):
    """Many small pieces, most of them at the start."""
    x = np.zeros(int(secs * SR))
    for _ in range(count):
        m = int(rng.uniform(.03, .13) * SR); f = rng.uniform(low, high); at = min(secs - .14, abs(rng.normal(0, secs * .3)))
        add(x, (sine(np.full(m, f)) + .6 * sine(np.full(m, f * 2.32)) + .3 * sine(np.full(m, f * 3.9))) * env(m, .0003, rng.uniform(.008, .035)), at, rng.uniform(.15, .8))
    return norm(x)
def snapwood(secs=.12):
    n = int(secs * SR); return norm(band(noise(n), 350, 3000) * env(n, .0004, .012) + sine(glide(720, 380, n)) * env(n, .0005, .016))
def pane(count, low, tone):
    """A window: the frame goes, then the glass."""
    x = np.zeros(int(.5 * SR)); n = int(.12 * SR); add(x, snapwood(), 0, .8); add(x, thump(170 * tone, 70, .14), 0, .7); add(x, norm(band(noise(n), 3200, 12000) * env(n, .0004, .02)), .004, .6); add(x, glass(.48, count, low), .008, .75)
    return drive(x, 1.5)
def heist_punch():
    """A white glove the size of a cart bursts out of the wall."""
    x = np.zeros(int(.95 * SR)); add(x, thump(200, 34, .7), 0, 1.1); add(x, band(noise(9000), 90, 800) * env(9000, .001, .07), 0, 1.3); add(x, sounds.whoosh(.3, 250, 2600), .01, .5); add(x, glass(.8, 34, 1500), .015, .5)
    for at in (.03, .11, .2): add(x, snapwood(), at, .4)
    return hall(drive(x, 1.7), .7, .2)
def heist_slam():
    """Caught: the glove shuts, and a cell door with it."""
    x = np.zeros(int(1.25 * SR)); n = int(1.0 * SR); t = np.arange(n) / SR; add(x, thump(150, 28, .95, 6), 0, 1.2); add(x, band(noise(13000), 60, 900) * env(13000, .001, .08), 0, 1.4)
    bars = sum(g * sine(np.full(n, f)) * np.exp(-t / d) for f, g, d in ((187, 1, .3), (412, .8, .26), (693, .7, .2), (1130, .5, .14), (1874, .35, .1))) + band(noise(n), 1500, 6000) * env(n, .0004, .015) * 2
    add(x, norm(bars), .1, .75)
    for i in range(5): add(x, norm(band(noise(700), 2200, 8000) * env(700, .0003, .004)), .34 + i * .045, .35)  # a lock
    return hall(drive(x, 2), .9, .25)
def heist_slip():
    """Gone, up the scale and away."""
    x = np.zeros(int(1.4 * SR)); add(x, sounds.whoosh(.34, 500, 7500), 0, .85); add(x, thump(130, 34, .5), .02, .9); add(x, sounds.crash(1.2, 1.1), .03, .4); m = int(.24 * SR); add(x, sine(np.geomspace(420, 1900, m)) * np.hanning(m), .02, .3); add(x, glass(.7, 16, 2600), .08, .3)
    return hall(drive(x, 1.4), .9, .22)
def heist_stab():
    """The band agrees. Tuned to C like the castle's, so it can climb with the streak."""
    n = int(.6 * SR); t = np.arange(n) / SR; x = np.zeros(n)
    for nn in (48, 60, 64, 67, 69, 74, 76):
        for d in (-.06, .05): x += saw(np.full(n, hz(nn + d)) * (1 - .06 * np.exp(-t / .02)))
    y = band(x, 200, 1500) + band(x, 1500, 7000) * np.minimum(1, t / .02) * np.exp(-t / .16) * 1.2
    return hall(drive(norm(y) * env(n, .005, .24), 1.8), .8, .25)
def heist_horn():
    """Time: the town clock."""
    n = int(1.7 * SR); t = np.arange(n) / SR; one = sum(g * sine(np.full(n, 262 * r)) * np.exp(-t / d) for r, g, d in ((.5, .8, .9), (1, 1, .7), (1.19, .6, .5), (1.5, .4, .4), (2, .6, .35), (2.74, .35, .2), (4.1, .2, .1))) + band(noise(n), 1500, 6000) * env(n, .0004, .01) * .6
    x = np.zeros(int(2.0 * SR)); add(x, norm(one), 0, 1); add(x, norm(one) * .8, .43, 1); return hall(drive(x, 1.4), 1.3, .3)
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
    town = sounds.murmur(7.0); wet = smooth(rain(7.3, 500, 6000, 700)); return town / np.abs(town).max() * .75 + wet / np.abs(wet).max() * .4


# ------------------------------------------------------------------ The Storm: war drums, heavy guitars, horns and a choir
DOOM = [(36, (60, 63, 67)), (36, (60, 63, 67)), (44, (60, 63, 68)), (44, (60, 63, 68)), (41, (60, 65, 68)), (41, (60, 65, 68)), (43, (59, 62, 67)), (43, (59, 62, 67))]
def skin(f0, f1, secs, tone=1.0):
    """A drum as wide as a table."""
    n = int(secs * SR); x = sine(glide(f0, f1, n, 8)) * env(n, .001, secs / 3) + .4 * sine(glide(f0 * 1.6, f1 * 1.55, n, 9)) * env(n, .001, secs / 6) + band(noise(n), 200, 2800) * env(n, .0006, .02) * .8 * tone
    return hall(drive(norm(x), 2.4), .8, .22)
def storm_drums():
    """Two feet, two arms and six people on the big drums behind."""
    s = Stem(); m = int(.24 * SR); foot = drive(thump(170, 46, .24, 10) + band(noise(m), 2500, 9000) * env(m, .0003, .004) * .7, 2.3); low, high = skin(130, 44, .5), skin(270, 130, .22)
    n = int(.3 * SR); snare = hall(norm(band(noise(n), 700, 7500) * env(n, .0008, .06) + thump(230, 165, .3) * 1.3), .7, .3)
    for bar in range(BARS):
        end = bar % 4 == 3
        for st in ((0, 2, 3, 6, 7, 8, 10, 11, 14, 15) if not end else (0, 2, 3, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15)): s.put(foot, bar * 16 + st, .85 if st % 8 == 0 else .55)
        for st in (0, 8): s.put(low, bar * 16 + st, .75)
        for st in (4, 12): s.put(snare, bar * 16 + st, .72)
        for st in ((5, 13) if bar % 2 == 0 else (5, 7, 13, 15)): s.put(high, bar * 16 + st, .25)
        if end:
            for k, st in enumerate((8, 9, 10, 11, 13, 14, 15)): s.put(skin(300 - k * 24, 140 - k * 11, .24), bar * 16 + st, .25 + k * .05)
    return s.b
def storm_hats():
    """Iron: a cymbal on every beat, and an anvil that answers the drum."""
    s = Stem(); n = int(.4 * SR); t = np.arange(n) / SR; anvil = sum(g * sine(np.full(n, f)) * np.exp(-t / d) for f, g, d in ((1180, 1, .12), (1873, .7, .08), (2960, .6, .1), (4410, .4, .05))) + band(noise(n), 3000) * env(n, .0004, .008)
    for bar in range(BARS):
        for st in range(0, 16, 2):
            m = int((.2 if st % 4 == 0 else .07) * SR); s.put(wide(norm(band(noise(m), 5200) * env(m, .0008, m / SR / 3))), bar * 16 + st, .42 if st % 4 == 0 else .26)
        for st in (6, 14): s.put(wide(norm(anvil)), bar * 16 + st, .2)
        if bar % 4 == 0: s.put(wide(sounds.crash(1.6)), bar * 16, .7)
    return s.b
def string(f, secs, ring, muted):
    """A plucked steel string: a burst of noise goes round and round and loses its edge each time."""
    n = int(secs * SR); size = max(2, int(round(SR / f - .5))); start = np.zeros(n); start[:size] = band(noise(size * 3), 80, 1900 if muted else 5200)[size:size * 2]
    loss = .5 ** (1 / max(1, ring * f)) * .5; feed = np.zeros(size + 2); feed[0], feed[size], feed[size + 1] = 1, -loss, -loss
    return lfilter([1], feed, start)
def riff(notes, secs, ring, muted):
    """The same string through an amplifier that is far too small for it."""
    x = norm(sum(string(hz(nn), secs, ring, muted) * g for nn, g in notes)); y = np.tanh(band(x, 85) * (16 if muted else 22) + .12)
    y = band(y, 95, 4300, 3); y = y + band(y, 90, 180) * .9 - band(y, 420, 1500) * .6; t = np.arange(len(x)) / SR
    return fade(norm(y * np.minimum(1, (secs - t) / .02) * (np.exp(-t / .055) if muted else 1)), .008)
def storm_bass():
    """Guitars on both sides, and a bass that holds the floor."""
    s = Stem()
    for bar, (root, _) in enumerate(DOOM):
        low = root
        for side in (0, 1):
            for st, long in (((0, 2), (6, 2), (11, 3)) if bar % 2 == 0 else ((0, 2), (6, 2), (10, 2), (12, 4))):
                x = riff(((low, 1), (low + 7, .9), (low + 12, .8)), long * STEP * .8, .5, False); two = np.zeros((2, len(x))); two[side] = x; two[1 - side] = x * .12; s.put(two, bar * 16 + st + side * .05, .3)
            for st in ((2, 3, 8, 9, 10, 14, 15) if bar % 2 == 0 else (2, 3, 8, 9)):
                x = riff(((low, 1), (low + 7, .7)), STEP * .95, .12, True); two = np.zeros((2, len(x))); two[side] = x; two[1 - side] = x * .12; s.put(two, bar * 16 + st + side * .05, .3 if st % 4 == 0 else .24)
        for st in range(16):
            n = int(STEP * SR); f = np.full(n, hz(low)); s.put(fade(drive(sine(f) * 1.3 + band(saw(f), None, 420) * .7, 1.6) * env(n, .004, .09), .008), bar * 16 + st, .5 if st % 4 == 0 else .34)
    return s.b
def storm_lead():
    """Horns with something to say, and strings that never stop sawing under them."""
    calls = [[(0, 67, 3), (3, 72, 3), (6, 74, 2), (8, 75, 6), (14, 74, 2)], [(0, 72, 4), (4, 70, 2), (6, 67, 10)], [(0, 68, 3), (3, 72, 3), (6, 75, 2), (8, 80, 6), (14, 79, 2)], [(0, 75, 4), (4, 74, 2), (6, 72, 10)],
             [(0, 72, 3), (3, 77, 3), (6, 79, 2), (8, 80, 6), (14, 79, 2)], [(0, 77, 4), (4, 75, 2), (6, 72, 2), (8, 77, 8)], [(0, 74, 3), (3, 79, 3), (6, 77, 2), (8, 74, 6), (14, 71, 2)], [(0, 74, 4), (4, 77, 4), (8, 79, 8)]]
    s = Stem()
    for bar, call in enumerate(calls):
        for st, nn, long in call:
            secs = long * STEP + .06; n = int(secs * SR); t = np.arange(n) / SR; e = np.minimum(1, t / .022) * np.minimum(1, (secs - t) / .06); f = hz(nn - 12) * (1 - .03 * np.exp(-t / .025)) * (1 + .004 * np.sin(2 * np.pi * 5 * t))
            x = sum(saw(f * (1 + d) * o) * g for d in (-.006, 0, .005) for o, g in ((1, 1), (2, .55), (.5, .4))); y = band(x, 110, 1100) + band(x, 1100, 5200) * (.45 + .55 * np.exp(-t / .12))
            s.put(hall(drive(norm(y) * e, 1.9), 1.1, .3)[:, :int((secs + .6) * SR)], bar * 16 + st, .34)
        ch = DOOM[bar][1]
        for st in range(16):
            n = int(STEP * .9 * SR); f = np.full(n, hz((ch[0], ch[2], ch[1] + 12, ch[2])[st % 4])); x = sum(saw(f * (1 + d)) for d in (-.006, .002, .007)); s.put(wide(norm(band(x, 260, 4600) * env(n, .008, .05))), bar * 16 + st, .13 if st % 4 == 0 else .08)
    return s.b
def storm_hype():
    """A choir: they hold the chord, and hit the beat like an army."""
    s = Stem()
    def sing(notes, secs, v, sharp):
        n = int(secs * SR); t = np.arange(n) / SR; e = np.minimum(1, t / (.012 if sharp else .05)) * np.minimum(1, (secs - t) / .05) * (np.exp(-t / .12) if sharp else 1); buf = np.zeros((2, n))
        for nn in notes:
            for _ in range(3):
                f = hz(nn) * (1 + rng.normal(0, .005)) * (1 + .009 * np.sin(2 * np.pi * rng.uniform(4.6, 5.8) * t + rng.uniform(0, 6))); pan = rng.uniform(.15, .85)
                x = norm(voice(f, [(0, v), (secs, v)], .96 if nn < 60 else 1.14, .07)) * rng.uniform(.6, 1); buf[0] += x * pan; buf[1] += x * (1 - pan)
        return hall(norm(buf * e), 1.1, .35)
    hoh = hall(norm(people(30, .24, shout([1.15, 1, .7], [(0, 'o'), (.24, 'uh')], .24), .03)), .8, .3)
    for bar, (root, ch) in enumerate(DOOM):
        notes = (root + 12 if root < 40 else root, *(c - 12 for c in ch), *ch, ch[0] + 12)
        s.put(sing(notes, 15.5 * STEP, 'a' if bar % 4 < 2 else 'o', False)[:, :int((15.5 * STEP + .5) * SR)], bar * 16, .2)
        for st in ((0, 6, 11) if bar % 2 == 0 else (0, 6, 10, 12)): s.put(sing(notes, .2, 'a', True)[:, :int(.7 * SR)], bar * 16 + st, .34)
        for st in (4, 12): s.put(hoh, bar * 16 + st, .4)
    return s.b
def crackle(secs, count):
    """Ice under too much weight."""
    n = int(secs * SR); x = np.zeros(n)
    for _ in range(count):
        m = int(rng.uniform(.01, .07) * SR); add(x, norm(band(noise(m), rng.uniform(500, 2500), rng.uniform(4000, 9000)) * env(m, .0003, .006) + sine(glide(rng.uniform(1500, 3800), rng.uniform(500, 1200), m)) * env(m, .0004, .008)), rng.uniform(0, secs - .08), rng.uniform(.2, .8))
    return x
def storm_roar():
    n = int(.95 * SR); x = voice(np.interp(np.arange(n), [0, n * .2, n], [66, 132, 70]), [(0, 'uh'), (.16, 'a'), (.95, 'o')], .64, .45, 1.1) * env(n, .015, .5) + thump(75, 32, .95) * .5
    return hall(drive(norm(x) + crackle(.95, 20) * .35, 3.2), 1.2, .3)
def storm_laugh():
    x = np.zeros(int(1.7 * SR))
    for i, (at, f) in enumerate([(0, 104), (.25, 96), (.5, 88), (.77, 74)]):
        n = int((.23 if i < 3 else .6) * SR); add(x, norm(voice(np.linspace(f, f * .74, n), [(0, 'a'), (.3, 'o')], .64, .16, .7) * env(n, .012, .2)), at, 1 - i * .05)
    return hall(drive(norm(x) + crackle(1.7, 12) * .2, 2.4), 1.3, .3)
def storm_huh():
    n = int(.5 * SR); f = np.interp(np.arange(n), [0, n * .35, n], [84, 76, 168]); x = voice(f, [(0, 'uh'), (.5, 'a')], .64, .14, .6) * np.minimum(1, np.linspace(6, 0, n)) * np.minimum(1, np.linspace(0, 25, n))
    return hall(drive(norm(x) + crackle(.5, 8) * .3, 2), 1.0, .28)
def storm_nooo():
    n = int(1.2 * SR); f = np.interp(np.arange(n), [0, n * .16, n * .4, n], [84, 148, 126, 46]); x = voice(f, [(0, 'n'), (.1, 'n'), (.22, 'o'), (.7, 'o'), (1.2, 'u')], .64, .2, .8) * np.minimum(1, np.linspace(0, 25, n)) * np.linspace(1, .2, n)
    return hall(drive(norm(x) + crackle(1.2, 26) * np.linspace(.1, .6, n), 2.2), 1.3, .32)
def thunder(secs, near):
    """A crack close by, then the same crack coming back from every cliff."""
    n = int(secs * SR); t = np.arange(n) / SR; x = np.zeros((2, n))
    for c in (0, 1):
        at = np.arange(0, secs + .09, .09); roll = np.interp(t, at, rng.uniform(.25, 1, len(at)))
        x[c] = band(noise(n), 28, 210) * roll * np.exp(-t / (secs * .34)) * 3 + band(noise(n), 200, 900) * roll ** 2 * np.exp(-t / (secs * .16)) * .5
        for _ in range(7): add(x[c], band(noise(int(.05 * SR)), 900, 7000) * env(int(.05 * SR), .0004, .009), rng.uniform(0, .13), near * rng.uniform(.3, .9))
    return x * np.minimum(1, t / .004)
def ice(secs, count, low=900, high=5200):
    """Thick ice going to pieces: lower and duller than glass, and it splits before it falls."""
    x = np.zeros(int(secs * SR))
    for _ in range(count):
        m = int(rng.uniform(.03, .11) * SR); f = rng.uniform(low, high); add(x, (sine(glide(f * 1.12, f, m)) + .5 * sine(np.full(m, f * 1.71))) * env(m, .0003, rng.uniform(.006, .022)) + band(noise(m), f, min(15000, f * 3)) * env(m, .0003, .006), min(secs - .12, abs(rng.normal(0, secs * .28))), rng.uniform(.2, .9))
    return norm(x)
def shard(count, low, tone):
    x = np.zeros(int(.52 * SR)); add(x, thump(140 * tone, 48, .22), 0, .9); add(x, norm(band(noise(5000), 500, 6000) * env(5000, .0004, .018)), 0, .8); add(x, ice(.5, count, low), .004, .85); return drive(x, 1.8)
def storm_punch():
    x = np.zeros(int(1.1 * SR)); add(x, thump(180, 28, .95, 6), 0, 1.3); add(x, band(noise(12000), 60, 900) * env(12000, .001, .09), 0, 1.4); add(x, ice(1.0, 40, 700), .01, .7); add(x, sounds.whoosh(.35, 160, 1800), .01, .5)
    return hall(drive(x, 2), 1.0, .25)
def storm_slam():
    """The end. The fist closes, the bridge feels it, the mountain answers."""
    x = np.zeros(int(1.7 * SR)); add(x, thump(130, 24, 1.4, 5), 0, 1.4); add(x, band(noise(16000), 50, 800) * env(16000, .001, .12), 0, 1.6); add(x, ice(1.5, 60, 500, 4200), .03, .6); y = hall(drive(x, 2.4), 1.4, .3); add(y[0], norm(thunder(1.6, .5))[0], .12, .4); add(y[1], norm(thunder(1.6, .5))[1], .12, .4); return y
def storm_slip():
    x = np.zeros(int(1.6 * SR)); add(x, sounds.whoosh(.42, 240, 5200), 0, 1); add(x, thump(140, 28, .7), .02, 1.1); add(x, sounds.crash(1.5, .8), .03, .45); add(x, ice(.8, 22, 1200), .07, .4); return hall(drive(x, 1.6), 1.1, .25)
def storm_stab():
    """Horns, guitar and choir on one chord. Tuned to C, so it can climb with the streak."""
    secs = .8; n = int(secs * SR); t = np.arange(n) / SR; x = np.zeros(n)
    for nn in (36, 48, 55, 60, 64, 67, 72):
        for d in (-.07, .06): x += saw(np.full(n, hz(nn + d)) * (1 - .03 * np.exp(-t / .02)))
    y = norm(band(x, 60, 1200) + band(x, 1200, 5600) * np.exp(-t / .14) * 1.2) * env(n, .005, .3) + riff(((48, 1), (55, .9), (60, .8)), secs, .9, False)[:n] * .4 * np.exp(-t / .25)
    return hall(drive(norm(y), 2) + 0, 1.2, .3)
def storm_cheer():
    """Nobody watches on the bridge. The sky answers instead, and two horns from the far side."""
    x = norm(thunder(2.0, 1.1)); call = np.zeros(int(1.5 * SR)); n = int(1.0 * SR); t = np.arange(n) / SR
    for at, nn in ((.02, 60), (.2, 67)): add(call, norm(band(sum(saw(np.full(n, hz(nn) * o * (1 + d))) for o in (.5, 1) for d in (-.005, .005)), 90, 2600)) * np.minimum(1, t / .03) * np.exp(-t / .4), at, .5)
    y = hall(drive(norm(call), 1.6), 1.3, .35); m = min(y.shape[1], x.shape[1]); x[:, :m] += y[:, :m] * .7
    return x
def storm_gasp():
    n = int(.8 * SR); t = np.arange(n) / SR; gust = np.stack([band(noise(n), 300, 1800) for _ in 'lr']) * np.sin(np.pi * t / .8) ** 2
    return hall(norm(gust) * .6 + crackle(.8, 16) * .7, 1.2, .35)
def storm_groan():
    n = int(1.3 * SR); f = np.interp(np.arange(n), [0, n * .3, n], [96, 74, 40]); x = drive(saw(f) * .5 + sine(f * .5), 2) * np.interp(np.arange(n), [0, n * .1, n], [0, 1, 0])
    return hall(norm(band(x, 30, 700)) + crackle(1.3, 22) * .4, 1.5, .4)
def storm_horn():
    """One long call on a war horn."""
    secs = 1.7; n = int(secs * SR); t = np.arange(n) / SR; f = np.interp(t, [0, .12, 1.2, secs], [104, 131, 131, 122]); x = sum(saw(f * o * (1 + d)) * g for o, g in ((1, 1), (1.5, .6), (2, .5)) for d in (-.004, .004)); e = np.minimum(1, t / .05) * np.minimum(1, (secs - t) / .3)
    return hall(drive(norm(band(x, 80, 2400)) * e, 2.6), 1.6, .35)
def storm_heart():
    x = np.zeros(int(.5 * SR)); add(x, thump(92, 34, .3), 0, 1); add(x, thump(74, 30, .28), .16, .75); return drive(x, 2.2)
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
    # Everything but the drums ducks on each beat, so the drums hit through it and the music breathes.
    beat = 4 * STEP * SR; t = (np.arange(int(sounds.LOOP * SR)) % beat) / SR; dip = 1 - DUCK[folder] * np.exp(-t / .1) * np.minimum(1, (beat / SR - t) / .012)
    for name in ('bass', 'lead', 'hype'): stems[name] = stems[name] * dip
    for name, x in stems.items(): stems[name] = x * 10 ** (LEVELS[folder][name] / 20) / np.sqrt((x ** 2).mean())
    # As loud as the castle, about -16.8 dB, so nobody reaches for the volume between two games. The few peaks above that are rounded off.
    k = 10 ** (loud / 20) / np.sqrt((sum(stems.values()) ** 2).mean()); mix = sum(stems.values()) * k; over = np.abs(mix).max(0)
    ease = np.minimum(1, .9 / np.maximum(over, 1e-6)); n = int(.012 * SR); ease = np.minimum.reduce([np.roll(ease, d) for d in range(-n, n, 44)]); ease = np.convolve(np.concatenate([ease[-n:], ease, ease[:n]]), np.ones(2 * n + 1) / (2 * n + 1), 'valid')
    for name, x in stems.items(): sounds.save(name, x * k * ease, 1, 96, True)
    for name, f in others.items(): sounds.save(name, f(), SOFT.get(name, .9), 80)
    m = murmur(); sounds.save('murmur', m / np.abs(m).max(), .8, 72, True)
    print(folder, sum(f.stat().st_size for f in sounds.OUT.glob('*.mp3')) // 1024, 'KB')


HEIST = {'roar': heist_roar, 'laugh': heist_laugh, 'huh': heist_huh, 'nooo': heist_nooo, 'punch': heist_punch, 'slam': heist_slam, 'slip': heist_slip, 'stab': heist_stab, 'horn': heist_horn,
         'rip-1': lambda: pane(16, 2100, 1), 'rip-2': lambda: pane(13, 2600, 1.15), 'rip-3': lambda: pane(20, 1700, .9)}
STORM = {'roar': storm_roar, 'laugh': storm_laugh, 'huh': storm_huh, 'nooo': storm_nooo, 'cheer': storm_cheer, 'gasp': storm_gasp, 'groan': storm_groan, 'punch': storm_punch, 'slam': storm_slam, 'slip': storm_slip, 'stab': storm_stab, 'horn': storm_horn, 'heart': storm_heart,
         'rip-1': lambda: shard(18, 1100, 1), 'rip-2': lambda: shard(14, 1500, 1.15), 'rip-3': lambda: shard(22, 850, .88)}
if __name__ == '__main__':
    wanted = sys.argv[1:] or ['heist', 'storm']
    if 'heist' in wanted: make('heist', {'drums': heist_drums, 'hats': heist_hats, 'bass': heist_bass, 'lead': heist_lead, 'hype': heist_hype}, HEIST, heist_murmur, -16.8)
    if 'storm' in wanted: make('storm', {'drums': storm_drums, 'hats': storm_hats, 'bass': storm_bass, 'lead': storm_lead, 'hype': storm_hype}, STORM, storm_murmur, -16.8)
