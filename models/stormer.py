"""The storm runner: hooded, in blue wool and pale fur, with an oval shield on the back and a copper lightning rod behind it.
The bones are the ninja's, so it runs the same way."""
from kit import *
from ninja import ANKLE, ELBOW, FORE, GEAR, HEAD, KNEE, SHOULDER, WRIST, body, bones, eyes, fist, fists, grime, leg, number, pull, smaller, socketed, stuck, trousers, unit, wound


def fur(f, long, size=0.075):
    """Fur as clay: locks that all fall the same way, sharp at the ends."""
    def folds(p):
        a = np.arctan2(p[:, 0], p[:, 2])
        row = p[:, 1] / size
        lock = np.abs(((a * 9 + np.floor(row) * 0.5 + 0.25 * np.sin(row * 1.7)) % 1) - 0.5) * 2
        fall = row % 1
        return long * ((1 - fall) * (1 - lock ** 2) - 0.35) + long * 0.3 * ripple(p, 0.03, 1.0)
    return creased(f, folds)


def coat(fig, base):
    arm = lambda s: melt(0.05, rod(SHOULDER(s), ELBOW(s), 0.152, 0.128), rod(ELBOW(s), ELBOW(s) + FORE(s) * 0.3, 0.13, 0.095))
    wool = melt(0.1, body(0.045), arm(1), arm(-1), ball((0, 2.12, 0.03), (0.285, 0.24, 0.2)))
    cuff = lambda s: ELBOW(s) + FORE(s) * 0.24
    shape = sliced(mould(wool, (-1.05, 1.7, -0.6), (1.05, 3.0, 0.5), 0.0225), ((0, 1.93, 0), (0, -1, 0), None), ((0, 2.95, 0.0), (0, 1, 0.12), None),
                   *[(cuff(s), tuple(FORE(s)), lambda c, s=s: c.x * s > 0.45) for s in (1, -1)])
    held = lambda p: np.maximum.reduce([ease(2.0, 1.95, p[:, 1]), ease(2.86, 2.92, p[:, 1]), *[ease(-0.045, -0.012, (p - cuff(s)) @ unit(FORE(s))) * (p[:, 0] * s > 0.45) for s in (1, -1)]])
    fig.add('skin', 'wool', drape(shape, base, held, slack=0.14, stiff=0.45), tris=5600, angle=180, wear=0, tag=grime, skin=pull)
    # Four tails of leather and wool over the thighs, each with a copper edge.
    hips = melt(0.1, body(0.06), leg(1), leg(-1))
    for k in range(6):
        a0 = (k + 0.08) / 6 * TAU + 0.52
        a1 = a0 + TAU / 6 * 0.9

        def tail(u, v, a0=a0, a1=a1, k=k):
            a = a0 + (a1 - a0) * u
            return hug(hips, 1.95 - v * (0.52 + 0.05 * (k % 2)) - 0.05 * np.sin(np.pi * u) * v, a, 0.02 + 0.055 * v, far=0.6)
        on = lambda p: pull(p, arms=False, legs=0.92)
        fig.add('skin', 'wool' if k % 2 else 'hide', sheet(tail, 7, 7), thick=0.018, tris=230, angle=180, wear=0.3, tag=grime if k % 2 else 0.0, skin=on)
        fig.add('skin', 'copper', tube([tail(u, 1.0) for u in np.linspace(0, 1, 9)], 0.012, 4), angle=180, wear=0, skin=on)
    belt = lambda u, v: hug(body(0.05), 1.87 + v * 0.115, u * TAU, 0.05 + 0.012 * np.sin(np.pi * v), far=0.6)
    fig.add('skin', 'hide', sheet(belt, 36, 3, round_u=True), angle=180, wear=0.6, skin=lambda p: pull(p, arms=False, legs=0))
    studs = [bead(belt((k + 0.5) / 14, 0.5), 0.022, 6) for k in range(14)]
    fig.add('skin', 'copper', studs, skin=stuck(0))


def mantle(fig):
    """Fur over the shoulders. Short at the back, so the shield lies flat."""
    collar = melt(0.1, *[rod((s * 0.04, 2.86, 0.03), SHOULDER(s) + A([s * 0.03, 0.05, 0.0]), 0.16, 0.17) for s in (1, -1)], ball((0, 2.79, 0.08), (0.34, 0.16, 0.2)), ball((0, 2.74, -0.1), (0.3, 0.15, 0.14)))
    collar = carve(0.03, collar, lambda p: p[:, 1] - 2.56 - 0.05 * np.cos(np.arctan2(p[:, 0], p[:, 2]) * 11), rod((0, 2.8, -0.02), (0, 3.2, 0.0), 0.12))

    def on(p):
        # Half follows each arm, or the fur would tear when the arms swing.
        w = np.zeros((len(p), 29))
        k = ease(0.2, 0.5, np.abs(p[:, 0])) * 0.6
        w[:, 2] = 1 - k
        for s, n in ((-1, 17), (1, 23)):
            w[:, n] += k * (p[:, 0] * s > 0)
        return w
    fig.add('skin', 'pelt', mould(fur(collar, 0.075), (-0.75, 2.45, -0.4), (0.75, 3.2, 0.5), 0.0175), tris=4200, angle=180, wear=0, skin=on)
    # Two copper clasps with a chain between them.
    clasp = [bead((s * 0.2, 2.7, -0.29), (0.05, 0.05, 0.022), 10) for s in (1, -1)]
    chain = [tube(through([(-0.2, 2.69, -0.3), (0, 2.6, -0.31), (0.2, 2.69, -0.3)], 14), 0.013, 5)]
    fig.add('skin', 'copper', clasp + chain, skin=stuck(2))


def head(fig):
    on = stuck(4)
    skull = melt(0.06, ball(HEAD, (0.2, 0.255, 0.235)), ball(HEAD + A([0, -0.13, -0.05]), (0.15, 0.15, 0.17)))
    # A deep hood with a tip that falls backwards.
    cloth = melt(0.09, lambda p: skull(p) - 0.055, ball(HEAD + A([0, 0.06, 0.09]), (0.235, 0.26, 0.24)), rod(HEAD + A([0, 0.22, 0.14]), HEAD + A([0, 0.13, 0.36]), 0.11, 0.035), rod((0, 2.86, 0.05), (0, 3.02, 0.02), 0.19, 0.2))
    cloth = creased(cloth, lambda p: 0.012 * np.sin(p[:, 1] * 30 + np.abs(p[:, 0]) * 22 - p[:, 2] * 18) * ease(-0.05, 0.15, p[:, 2]) + 0.006 * ripple(p, 0.07))
    mouth = ball(HEAD + A([0, -0.01, -0.33]), (0.165, 0.225, 0.25))
    hood = carve(0.03, cloth, mouth, lambda p: p[:, 1] - 2.84)
    fig.add('skin', 'wool', mould(hood, (-0.4, 2.75, -0.42), (0.4, 3.6, 0.62), 0.0165), tris=2200, angle=180, wear=0, skin=on)
    # Fur around the opening.
    ring = [HEAD + A([np.sin(a) * 0.185, -0.005 + np.cos(a) * 0.245, -0.2 + 0.035 * np.cos(a) - 0.02 * abs(np.sin(a))]) for a in np.linspace(0, TAU, 29)]
    trim = bent(ring, [0.043] * 29)
    trim = creased(trim, lambda p: 0.016 * np.sin(np.arctan2(p[:, 0], p[:, 1] - HEAD[1]) * 31) + 0.01 * ripple(p, 0.02))
    fig.add('skin', 'pelt', mould(trim, (-0.32, 2.8, -0.36), (0.32, 3.52, -0.06), 0.0145), tris=1100, angle=180, wear=0, skin=on)
    face = socketed(melt(0.02, skull, bent([HEAD + A([0, 0.05, -0.235]), HEAD + A([0, -0.05, -0.275])], [0.02, 0.034])))
    fig.add('skin', 'skin', mould(face, (-0.24, 2.95, -0.42), (0.24, 3.45, -0.02), 0.012), tris=1500, angle=180, wear=0, skin=on)
    # A scarf over the mouth, and two eyes.
    wrap = lambda u, v: hug(lambda p: skull(p + HEAD), -0.17 + v * 0.14, (u - 0.5) * 2.6 + np.pi, 0.02 + 0.01 * np.sin(v * 9 + u * 6), far=0.5) + HEAD
    fig.add('skin', 'gale', sheet(wrap, 16, 5), angle=180, wear=0, skin=on)
    eyes(fig)
    # The loose cloth is tied to this knot.
    knot = melt(0.015, ball((0, 3.215, 0.335), (0.04, 0.04, 0.035)), ball((0.055, 3.225, 0.33), (0.05, 0.032, 0.024)), ball((-0.055, 3.22, 0.33), (0.05, 0.032, 0.024)))
    fig.add('skin', 'gale', mould(knot, (-0.15, 3.13, 0.25), (0.15, 3.31, 0.41), 0.0115), tris=300, angle=180, wear=0, skin=on)


SHIELD = A([0.0, 2.33, 0.4])


def shield(fig):
    on = stuck(GEAR)
    lean = [('x', 0.07)]
    lay = lambda shape: moved(shape, SHIELD, lean)
    dish = lambda x, y: 0.075 * (1 - (x / 0.37) ** 2 - (y / 0.52) ** 2)

    def at(u, v):
        a, r = u * TAU, v
        x, y = np.sin(a) * 0.36 * r, np.cos(a) * 0.5 * r
        # Five planks, with a dark gap between them.
        gap = np.exp(-((((x + 0.36) / 0.144) % 1 - 0.5) ** 2) / 0.9) if r < 0.97 else 1
        return x, y, dish(x, y) + 0.004 * gap
    face = lay(sheet(at, 40, 9, round_u=True))
    fig.add('skin', 'oak', face, angle=60, wear=0.4, skin=on)
    fig.add('skin', 'hide', lay(sheet(lambda u, v: A(at(-u, v)) * A([1, 1, 0.2]) - A([0, 0, 0.03]), 30, 2, round_u=True)), angle=180, skin=on)
    rim = tube([A(at(k / 48, 1.0)) for k in range(48)], 0.03, 8, closed=True)
    inner = tube([A(at(k / 48, 0.8)) + A([0, 0, 0.004]) for k in range(48)], 0.011, 5, closed=True)
    studs = [bead(A(at((k + 0.5) / 16, 0.9)) + A([0, 0, 0.008]), 0.018, 6) for k in range(16)]
    fig.add('skin', 'copper', [lay(s) for s in (rim, inner, *studs)], angle=180, skin=on)
    seams = [tube([A([x, y, dish(x, y) + 0.001]) for y in np.linspace(-1, 1, 12) * 0.38 * np.sqrt(1 - (x / 0.37) ** 2)], 0.006, 4) for x in (-0.216, -0.072, 0.072, 0.216)]
    fig.add('skin', 'hide', [lay(s) for s in seams], angle=180, wear=0, skin=on)
    return face


def rod_(fig):
    """The lightning rod: a copper spike with a coil and a glass ball that never stops glowing."""
    on = stuck(2)
    lay = lambda shape: moved(shape, (0.02, 2.38, 0.285), [('z', -0.62)])
    pole = tube([(0, y, 0) for y in np.linspace(-0.95, 0.78, 14)], 0.024, 8)
    fig.add('skin', 'oak', lay(pole), angle=60, wear=0.3, skin=on)
    coil = tube([(np.cos(k * TAU * 9) * 0.047, 0.45 + 0.3 * k, np.sin(k * TAU * 9) * 0.047) for k in np.linspace(0, 1, 110)], 0.012, 5)
    cage = [tube(through([(0.0, 0.79, 0), (np.cos(a) * 0.1, 0.88, np.sin(a) * 0.1), (np.cos(a) * 0.085, 1.02, np.sin(a) * 0.085), (np.cos(a) * 0.012, 1.13, np.sin(a) * 0.012)], 9), 0.013, 5) for a in np.arange(4) / 4 * TAU]
    spike = tube([(0, 1.1, 0), (0, 1.16, 0), (0, 1.42, 0)], [0.03, 0.026, 0.002], 8)
    ends = [bead((0, 0.79, 0), (0.05, 0.03, 0.05), 10), bead((0, -0.96, 0), (0.036, 0.05, 0.036), 8), bead((0, 0.43, 0), (0.05, 0.02, 0.05), 10)]
    fig.add('skin', 'copper', [lay(s) for s in (coil, *cage, spike, *ends)], angle=60, wear=0.4, skin=on)
    fig.add('skin', 'spark', lay(bead((0, 0.945, 0), (0.07, 0.085, 0.07), 14)), angle=180, wear=0, skin=on)


def limbs(fig):
    shut = fists()
    for i, s in enumerate((-1, 1)):
        n, arm = 5 + i * 6, 17 + i * 6
        K, N, x = KNEE(s), ANKLE(s), s * 0.2
        shin = melt(0.05, rod(K + A([0, -0.1, 0.01]), N, 0.122, 0.098), ball((x, 0.64, 0.06), (0.118, 0.2, 0.115)))
        boot = melt(0.05, shin, ball((x, 0.105, 0.09), (0.084, 0.088, 0.095)), ball((x + s * 0.004, 0.1, -0.07), (0.092, 0.078, 0.165)), ball((x, 0.085, -0.2), (0.084, 0.062, 0.1)))
        boot = carve(0.012, creased(boot, lambda p: 0.007 * np.sin((p[:, 1] + p[:, 2] * 0.5) * 55) * ease(0.35, 0.1, p[:, 1])), above(0.7), lambda p: p[:, 1] - 0.03)
        fig.add('skin', 'hide', mould(boot, (x - 0.22, 0.0, -0.36), (x + 0.22, 0.95, 0.28), 0.0175), tris=1100, angle=70, wear=0.7, skin=pull)
        cuff = fur(melt(0.03, rod((x, 0.77, 0.0), (x, 0.66, 0.02), 0.125, 0.13)), 0.05, 0.06)
        fig.add('skin', 'pelt', mould(cuff, (x - 0.22, 0.5, -0.22), (x + 0.22, 0.95, 0.24), 0.0165), tris=800, angle=180, wear=0, skin=stuck(n + 3))
        straps = [tube([K + (N - K) * t + A([np.sin(a) * r, 0.02 * np.sin(a), np.cos(a) * r + 0.02]) for a in np.arange(14) / 14 * TAU], 0.013, 4, closed=True, flat=1.5) for t, r in ((0.52, 0.128), (0.72, 0.112))]
        fig.add('skin', 'copper', straps, angle=180, wear=0, skin=stuck(n + 3))
        # Forearms: a copper guard with three ridges, and fur where the sleeve ends.
        E, W, way = ELBOW(s), WRIST(s), unit(FORE(s))
        guard = lathe([(0.112, 0.13), (0.12, 0.15), (0.11, 0.17), (0.105, 0.25), (0.112, 0.265), (0.103, 0.28), (0.094, 0.36), (0.1, 0.375), (0.09, 0.39), (0.08, 0.45), (0.088, 0.465), (0.078, 0.475)], 20)
        side = unit(np.cross(way, [0, 0, 1.0]))
        m = np.stack([side, way, np.cross(side, way)], 1)
        fig.add('skin', 'copper', (guard[0] @ m.T + E, guard[1]), angle=50, wear=0.6, skin=stuck(arm + 3))
        tuft = rod(E + way * 0.1, E + way * 0.15, 0.115, 0.12)
        fig.add('skin', 'pelt', mould(fur(tuft, 0.045, 0.06), E + way * 0.12 - 0.22, E + way * 0.12 + 0.22, 0.0165), tris=650, angle=180, wear=0, skin=stuck(arm + 3))
        fist(fig, s, shut, 'hide')


def runner():
    fig = Figure('stormer', 0.4)
    fig.bones = bones((0.0, 2.72, 0.24), 2)
    base = mould(body(), (-1.1, 0.1, -0.65), (1.1, 3.2, 0.5), 0.035)
    coat(fig, base)
    trousers(fig, base, 'pitch')
    mantle(fig)
    rod_(fig)
    number(fig, shield(fig), 2.6, 0.54, stuck(GEAR))
    first = len(fig.parts)
    head(fig)
    smaller(fig, first)
    limbs(fig)
    return fig
