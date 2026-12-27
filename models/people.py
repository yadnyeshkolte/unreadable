"""The audience: six people who came to watch. They face +Z, and the floor they sit or stand on is at 0.

They are as tall as the ninja would be next to them, and light enough to fill a gallery: about a thousand triangles each.
"""
from kit import *

# What each part is painted with. `src/game/world.ts` has the colours in the same order.
ROBE, DARK, SKIN, LINEN, STRAW, GLOW, STEEL, HAIR, GREY = range(9)
UPPER, FORE = 0.52, 0.47


def unit(v):
    return A(v, float) / np.linalg.norm(v)


def elbow(s, w, out):
    """Where the elbow goes when the hand is at `w`: bent towards `out`."""
    way = w - s
    d = min(np.linalg.norm(way), (UPPER + FORE) * 0.995)
    way = unit(way)
    along = (UPPER ** 2 - FORE ** 2 + d * d) / (2 * d)
    side = unit(A(out, float) - way * (way @ A(out, float)))
    return s + way * along + side * np.sqrt(max(0.0, UPPER ** 2 - along ** 2))


class Person:
    """`lean` tips the back forwards. `hands` are places relative to the hips: right (+X) first, then left."""

    def __init__(self, name, sit, hands, lean=0.1, turn=0.0, nod=0.0, out=((1, -0.7, -0.4), (-1, -0.7, -0.4)), stout=1.0):
        self.fig, self.sit, self.stout = Figure(name, 0.55), sit, stout
        self.hip = A([0, {'heels': 0.4, 'crossed': 0.27, 'stand': 1.66}[sit], 0.0])
        self.tip = spin('x', lean)
        self.head, self.look = self.up(0, 1.4, 0.05), spin('y', turn) @ spin('x', nod)
        self.shoulders = [self.up(s * 0.33 * (0.5 + stout / 2), 0.95, 0) for s in (1, -1)]
        self.hands = [self.hip + A(h, float) for h in hands]
        # The game needs to know what the arms and the back turn about.
        self.fig.bones = [(-1, tuple(self.hip), (1, 0, 0), 0), (0, tuple(self.shoulders[0]), (1, 0, 0), 0)]
        self.elbows = [elbow(s, w, o) for s, w, o in zip(self.shoulders, self.hands, out)]

    def up(self, x, y, z):
        """A place on the leaning back."""
        return self.hip + self.tip @ A([x, y, z], float)

    def add(self, ink, shape, lift=0.0, side=1, **k):
        """`lift` is how much of an arm a place is, 0 to 1, and `side` is which arm. Half way between the two is the body."""
        tag = (lambda p: 0.502 + 0.498 * side * lift(p)) if callable(lift) else 0.502 + 0.498 * side * lift
        self.fig.add('all', 'crowd', shape, tag=tag, ink=ink, wear=0, **{'angle': 180, **k})

    def clay(self, ink, f, lo, hi, step, tris, lift=0.0, **k):
        self.add(ink, mould(f, lo, hi, step), lift, tris=tris, **k)

    # ------------------------------------------------------------ the robe

    def trunk(self, p, grow=0.0):
        """The body in its robe, without arms and legs."""
        q, w = (p - self.hip) @ self.tip, self.stout
        return melt(0.12, ball((0, 0.66, -0.01), (0.315 * w, 0.34, 0.205 * w)), ball((0, 0.24, 0.01), (0.27 * w, 0.32, 0.215 * w)),
                    rod((-0.27 * w, 0.95, -0.02), (0.27 * w, 0.95, -0.02), 0.115), rod((0, 0.95, -0.02), (0, 1.13, 0.01), 0.13, 0.1))(q) - grow

    def legs(self):
        h = self.hip
        if self.sit == 'heels':
            parts = [f for s in (1, -1) for f in (rod(h + A([s * 0.13, 0, 0.02]), (s * 0.21, 0.24, 0.66), 0.21, 0.165), rod((s * 0.21, 0.13, 0.66), (s * 0.14, 0.11, -0.28), 0.13, 0.12))]
            return melt(0.12, *parts, ball(h + A([0, -0.06, -0.1]), (0.32, 0.27, 0.27)))
        if self.sit == 'crossed':
            parts = [f for s in (1, -1) for f in (rod(h + A([s * 0.12, 0, 0]), (s * 0.6, 0.2, 0.34), 0.2, 0.15), rod((s * 0.6, 0.17, 0.34), (-s * 0.12, 0.12, 0.56), 0.145, 0.1))]
            return melt(0.13, *parts, ball(h + A([0, -0.04, -0.04]), (0.33, 0.25, 0.27)), ball((0, 0.1, 0.34), (0.4, 0.1, 0.26)))
        parts = [melt(0.06, rod(h + A([s * 0.13, 0, 0]), (s * 0.2, 0.9, 0.05), 0.2, 0.2), rod((s * 0.2, 0.9, 0.05), (s * 0.24, 0.24, 0.02), 0.2, 0.235)) for s in (1, -1)]
        return melt(0.05, *parts, ball(h, (0.29, 0.22, 0.23)))

    def robe(self, tris, below=None):
        """`below` is the colour of wide trousers, for those who wear them."""
        legs, h = self.legs(), self.hip

        def folds(p):
            q = (p - h) @ self.tip
            # Cloth pulled across the chest to the belt, and falling in deep folds from the belt and off the knees.
            chest = np.sin((q[:, 1] * 0.8 + np.abs(q[:, 0]) * 1.5) * 19) * 0.014 * ease(0.25, 0.45, q[:, 1])
            if self.sit == 'stand':
                lap = np.sin(np.arctan2(p[:, 0], p[:, 2]) * 10 + p[:, 1] * 0.6) * 0.04 * ease(1.6, 0.9, p[:, 1])
            else:
                lap = np.sin(np.arctan2(p[:, 0], p[:, 2] + 0.25) * 12 + p[:, 1] * 5) * 0.028 * ease(0.1, 0.4, np.hypot(p[:, 0], p[:, 2]))
            return chest + lap + ripple(p, 0.13) * 0.007
        # It lies on the floor instead of sinking into it.
        floor = 0.13 if self.sit == 'stand' else 0.05
        lo, hi = (-0.95, 0, -0.6), (0.95, self.hip[1] + 1.25, 1.0)
        above = lambda p: ((p - h) @ self.tip)[:, 1]
        if below is None:
            self.clay(ROBE, carve(0.05, creased(melt(0.13, self.trunk, legs), folds), lambda p: p[:, 1] - floor), lo, hi, 0.045, tris)
        else:
            self.clay(ROBE, carve(0.02, creased(self.trunk, folds), lambda p: above(p) - 0.1), lo, hi, 0.045, int(tris * 0.4))
            waist = melt(0.13, legs, lambda p: np.maximum(self.trunk(p, 0.02), above(p) - 0.17))
            self.clay(below, carve(0.05, creased(waist, folds), lambda p: p[:, 1] - floor), lo, hi, 0.045, int(tris * 0.65))

    def belt(self, ink=DARK, wide=0.13, at=0.2):
        fold = lambda u, v: self.hip + self.tip @ hug(lambda p: self.trunk(p @ self.tip.T + self.hip), at + (v - 0.5) * wide, u * TAU, 0.045 + 0.012 * np.sin(np.pi * v), far=0.7)
        self.add(ink, sheet(fold, 14, 2, round_u=True))

    def collar(self, ink=LINEN):
        """Two flat bands, left over right: one runs down to the belt and hides the end of the other."""
        def on(x, y, lift):
            z = 0.6
            for _ in range(16):
                z -= float(self.trunk((self.up(x, y, z))[None])[0]) * 0.7
            return A([x, y, z + lift])
        for s, lift, far in ((1, 0.02, 1.0), (-1, 0.008, 0.5)):
            # Down the side of the neck, then slanting over the chest.
            mid = [A([s * 0.1, 1.17, -0.08]), A([s * 0.135, 1.1, 0.06])] + [on(s * (0.135 - 0.27 * k), 1.0 - 0.7 * k, lift) for k in np.array([0.08, 0.36, 0.7, 1.0]) * far]
            band = []
            for k, m in enumerate(mid):
                way = unit(mid[min(k + 1, len(mid) - 1)] - mid[max(k - 1, 0)])
                wide = unit(np.cross(way, [s * 0.4, 0.35, 1.0]))
                band.append([self.up(*(m + wide * w)) for w in (-0.052, 0.052)])
            self.add(ink, sheet(lambda u, v: band[round(u * (len(band) - 1))][round(v)], len(band) - 1, 1), thick=0.022, angle=70)

    def vest(self):
        """The stiff winged shoulders of somebody in the castle's service."""
        for s in (1, -1):
            wing = lambda u, v, s=s: self.up(s * (0.12 + v * 0.44), 1.09 - v * 0.03 - 0.09 * (2 * u - 1) ** 2, (u - 0.5) * (0.44 - 0.14 * v))
            front = lambda u, v, s=s: self.up(s * (0.13 + u * 0.13 - v * 0.05), 1.07 - v * 0.78, 0.2 + 0.055 * np.sin(v * 2.7) - u * 0.05)
            self.add(DARK, sheet(wing, 2, 2), thick=0.02, angle=50)
            self.add(DARK, sheet(front, 1, 3), thick=0.018, angle=50)

    def arm(self, i, lift=0.0, grip=False):
        """A wide sleeve that hangs from the forearm, and a hand. `lift` is how much of a cheer reaches this arm."""
        s, e, w = self.shoulders[i], self.elbows[i], self.hands[i]
        way, down = unit(w - e), A([0, -1.0, 0])
        end = e + (w - e) * 0.72
        hang = unit(down - way * (way @ down) + A([0, -0.25, 0]))
        sleeve = melt(0.09, rod(s, e, 0.13, 0.135), rod(e, end, 0.135, 0.125), rod(e + (end - e) * 0.35 + hang * 0.09, end + hang * 0.2, 0.09, 0.075))
        # Open at the wrist, so there is an arm inside it and not a stump.
        sleeve = creased(sleeve, lambda p: np.sin(((p - e) @ unit(way + (e - s) * 1.2)) * 34) * 0.012 * ease(0.34, 0.1, np.linalg.norm(p - e, axis=1)) + ripple(p, 0.1, i) * 0.007)
        sleeve = carve(0.03, sleeve, lambda p: (end - p) @ way + 0.02)
        pull = lambda p: lift * ease(0.04, 0.34, (p - s) @ unit((e - s) + (w - e) * 0.3))
        lo, hi = np.min([s, e, w], 0) - 0.38, np.max([s, e, w], 0) + 0.3
        self.clay(ROBE, sleeve, lo, hi, 0.05, 80, pull, side=1 - 2 * i)
        self.add(SKIN, tube([e + (w - e) * 0.62, w], [0.055, 0.045], 5), lift, side=1 - 2 * i)
        # A mitten with a thumb: fingers together, a little bent.
        side = unit(np.cross(way, A([0, 0, 1.0]) if abs(way[2]) < 0.8 else A([0, 1.0, 0])))
        palm = np.cross(side, way)
        bend = 0.05 if grip else 0.1
        hand = melt(0.03, oval_(w + way * 0.06, (side, way, palm), (0.062, 0.085, 0.036)), rod(w + way * 0.1, w + way * (0.1 + bend) + palm * (0.09 if grip else 0.03), 0.045, 0.034), rod(w + way * 0.02 + side * 0.04, w + way * 0.1 + side * 0.075 + palm * 0.04, 0.026, 0.02))
        self.clay(SKIN, hand, w - 0.26, w + 0.26, 0.026, 44, lift, side=1 - 2 * i)

    # ------------------------------------------------------------ the head

    def on_head(self, shape):
        return shape[0] @ self.look.T + self.head, shape[1]

    def face(self, brow=0.0, smile=1.0, age=0.0):
        """Forehead, brow, nose, cheeks and chin are one piece of clay, so the light does the drawing."""
        f = melt(0.05, ball((0, 0.05, -0.02), (0.172, 0.2, 0.195)), ball((0, -0.09, 0.045), (0.125, 0.125, 0.13)), ball((0, -0.175, 0.095), (0.055, 0.045, 0.05)))
        f = melt(0.03, f, rod((-0.085, 0.045, 0.145), (0.085, 0.045, 0.145), 0.026), *[ball((s * 0.075, -0.045, 0.118), (0.05, 0.04, 0.045)) for s in (1, -1)])
        f = melt(0.018, f, rod((0, 0.03, 0.17), (0, -0.045, 0.212), 0.013, 0.024), *[ball((s * 0.18, -0.01, -0.02), (0.022, 0.05, 0.035)) for s in (1, -1)])
        f = carve(0.02, f, *[ball((s * 0.066, 0.008, 0.205), (0.034, 0.02, 0.03)) for s in (1, -1)])
        f = melt(0.05, f, rod((0, -0.12, -0.03), (0, -0.36, -0.07), 0.088, 0.1))
        self.add(SKIN, self.on_head(mould(f, (-0.26, -0.36, -0.28), (0.26, 0.3, 0.3), 0.026)), tris=230)
        for s in (1, -1):
            self.add(HAIR, self.on_head(tube([(s * 0.042, 0.006, 0.174), (s * 0.068, 0.013, 0.172), (s * 0.095, 0.003, 0.158)], [0.007, 0.013, 0.006], 4)))
            self.add(GREY if age else HAIR, self.on_head(tube([(s * 0.03, 0.058 - brow, 0.176), (s * 0.075, 0.075, 0.168), (s * 0.12, 0.055, 0.135)], [0.008, 0.012, 0.005], 3)))
        if smile:
            self.add(DARK, self.on_head(tube([(x, -0.112 + abs(x) * 0.28 * smile, 0.178 - abs(x) * 0.45) for x in (-0.045, 0, 0.045)], [0.004, 0.011, 0.004], 4)))

    def hair(self, style, ink=HAIR):
        cap = carve(0.02, ball((0, 0.065, -0.035), (0.197, 0.212, 0.212)), slab((0, -0.06, 0.2), (0.3, 0.2 if style != 'shaved' else 0.42, 0.16), 0.05), lambda p: p[:, 1] + 0.13)
        parts = [cap]
        if style == 'bun':
            parts += [ball((0, 0.2, -0.17), (0.1, 0.09, 0.1)), ball((0, -0.06, -0.15), (0.13, 0.1, 0.1))]
        elif style in ('knot', 'shaved'):
            parts += [rod((0, 0.24, -0.15), (0, 0.31, -0.1), 0.045, 0.04), rod((0, 0.31, -0.1), (0, 0.295, 0.04), 0.036, 0.026)]
        elif style == 'long':
            parts += [rod((0, -0.02, -0.17), (0, -0.42, -0.2), 0.13, 0.07)]
        self.add(ink, self.on_head(mould(melt(0.03, *parts), (-0.27, -0.55, -0.34), (0.27, 0.42, 0.28), 0.034)), tris=96)

    def hat(self, ink, profile, at=(0, 0.17, 0), sides=14, tip=0.1):
        self.add(ink, self.on_head(moved(lathe(profile, sides), at, [('x', tip)])), angle=50)

    def cushion(self, ink=DARK):
        pad = lambda p: slab((0, 0.045, 0.14), (0.68, 0.05, 0.62), 0.045)(p) - 0.02 * np.cos(p[:, 0] * 2.2) * np.cos((p[:, 2] - 0.14) * 2.4)
        self.clay(ink, pad, (-0.8, -0.05, -0.6), (0.8, 0.16, 0.9), 0.06, 40)


def oval_(c, axes, r):
    m, f = np.stack(axes), ball((0, 0, 0), r)
    return lambda p: f((p - c) @ m.T)


HAT = [(0.001, 0.03), (0.2, 0.0), (0.47, -0.13), (0.475, -0.115), (0.2, 0.09), (0.05, 0.17), (0.001, 0.175)]
HELMET = [(0.29, -0.06), (0.245, -0.02), (0.225, 0.04), (0.18, 0.12), (0.08, 0.17), (0.001, 0.18)]


def person(kind):
    if kind == 0:  # A farmer in a straw hat, cross-legged, leaning in with both hands on the knees.
        who = Person('guest0', 'crossed', ((0.52, 0.12, 0.36), (-0.52, 0.12, 0.36)), lean=0.24, turn=0.1, nod=-0.14, stout=1.08)
        who.robe(280), who.belt(), who.collar(), who.face(), who.hair('plain'), who.cushion()
        who.hat(STRAW, HAT, (0, 0.15, -0.01), 16)
        who.arm(0, 0.35), who.arm(1, 0.35)
    elif kind == 1:  # Somebody with their hair up, on their heels, clapping.
        who = Person('guest1', 'heels', ((0.17, 0.72, 0.47), (-0.17, 0.7, 0.47)), lean=0.08, turn=-0.12, nod=0.04, stout=0.86)
        who.robe(290), who.belt(LINEN, 0.24, 0.32), who.collar(), who.face(smile=1.3), who.hair('bun'), who.cushion()
        who.add(STRAW, who.on_head(tube([(-0.17, 0.25, -0.17), (0.17, 0.2, -0.17)], 0.011, 4)))
        who.arm(0, 1), who.arm(1, 1)
    elif kind == 2:  # The loud one: up on the knees, one fist in the air.
        who = Person('guest2', 'heels', ((0.5, 1.6, 0.22), (-0.42, 0.14, 0.42)), lean=0.02, turn=0.16, nod=-0.1, out=((1, -0.2, -0.1), (-1, -0.3, -0.6)))
        who.robe(280), who.belt(), who.collar(DARK), who.face(brow=0.012, smile=1.6), who.hair('knot'), who.cushion()
        band = [(np.sin(a) * 0.195, 0.125 + 0.012 * np.cos(a), np.cos(a) * 0.203 - 0.022) for a in np.arange(10) / 10 * TAU]
        who.add(LINEN, who.on_head(tube(band, 0.022, 4, closed=True, flat=0.6)))
        who.arm(0, 1, True), who.arm(1, 0.1)
    elif kind == 3:  # An old man with a white beard and a paper fan.
        who = Person('guest3', 'crossed', ((0.34, 0.86, 0.44), (-0.46, 0.13, 0.4)), lean=0.17, turn=-0.05, nod=0.0, out=((1, -1, -0.1), (-1, -0.5, -0.5)), stout=0.95)
        who.robe(280, DARK), who.belt(), who.collar(), who.vest(), who.face(age=1, smile=0), who.hair('shaved', GREY), who.cushion()
        beard = melt(0.03, rod((0, -0.16, 0.12), (0, -0.33, 0.13), 0.055, 0.02), rod((-0.06, -0.085, 0.165), (0.06, -0.085, 0.165), 0.018))
        who.add(GREY, who.on_head(mould(beard, (-0.14, -0.4, 0.0), (0.14, 0.0, 0.26), 0.026)), tris=60)
        who.arm(0, 1, True), who.arm(1, 0.1)
        w = who.hands[0]
        way = unit((0.1, 1, 0.12))
        ribs = lambda u, v: w + way * 0.02 + spin('z', (u - 0.5) * -1.9) @ way * (0.06 + v * 0.36) + A([0, 0, 0.05 + 0.012 * (round(u * 8) % 2)])
        who.add(LINEN, sheet(ribs, 8, 1), 1, thick=0.008, angle=20)
    elif kind == 4:  # A guard on duty, who is not supposed to cheer.
        who = Person('guest4', 'stand', ((0.44, 0.66, 0.34), (-0.36, 0.1, 0.22)), lean=0.0, turn=0.0, out=((1, -1, -0.2), (-1, -0.2, -0.5)), stout=1.05)
        who.robe(280, DARK), who.belt(LINEN, 0.09), who.collar(), who.vest(), who.face(brow=0.014, smile=0), who.hair('plain')
        who.hat(STEEL, HELMET, (0, 0.13, -0.02), 12, 0.02)
        who.add(DARK, sheet(lambda u, v: who.head + who.look @ A([np.sin((u - 0.5) * 4) * (0.22 + v * 0.06), 0.09 - v * 0.24, -np.cos((u - 0.5) * 4) * (0.22 + v * 0.06) - 0.02]), 8, 1), thick=0.02, angle=50)
        who.arm(0, 0, True), who.arm(1, 0)
        x, z = who.hands[0][0] - 0.01, who.hands[0][2] + 0.08
        who.add(STRAW, tube([(x, 0.02, z), (x, 3.4, z)], 0.026, 5), angle=60)
        who.add(STEEL, tube([(x, 3.36, z), (x, 3.46, z), (x, 3.85, z)], [0.03, 0.06, 0.004], 4, flat=0.5), angle=40)
        feet(who)
    else:  # A servant with a lantern on a stick.
        who = Person('guest5', 'stand', ((0.42, 1.12, 0.42), (-0.3, 0.42, 0.34)), lean=0.05, turn=0.12, nod=0.02, out=((1, -0.8, -0.1), (-1, -0.7, -0.3)), stout=0.92)
        who.robe(270), who.belt(LINEN), who.collar(DARK), who.face(), who.hair('knot')
        who.arm(0, 0.45, True), who.arm(1, 0.3)
        w = who.hands[0]
        who.add(STRAW, tube([w + A([0, -0.25, 0.02]), w + A([0.02, 0.75, 0.12]), w + A([0.03, 0.86, 0.3])], 0.018, 5), 0.45)
        at = w + A([0.03, 0.52, 0.3])
        who.add(GLOW, moved(lathe([(0.07, 0.24), (0.165, 0.18), (0.205, 0.0), (0.165, -0.18), (0.07, -0.24)], 10), at), 0.45)
        who.add(DARK, [moved(lathe([(0.08, y), (0.085, y + 0.03), (0.001, y + 0.03)], 8), at) for y in (0.235, -0.265)], 0.45, angle=50)
        feet(who)
    return who.fig


def feet(who):
    for s in (1, -1):
        who.add(DARK, bead((s * 0.24, 0.07, 0.14), (0.1, 0.075, 0.22), 7))
