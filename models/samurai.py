"""The giant: an empty suit of armour with a light burning inside it. The head is about one unit in radius."""
from hand import arm, armour, resting, strapped
from kit import *


def lame(angle0, angle1, r0, y0, r1, y1, z=0.0, steps=24, wave=0.0, squeeze=1.0):
    """One curved plate of a neck or shoulder guard."""
    def at(u, v):
        a = angle0 + (angle1 - angle0) * u
        r = r0 + (r1 - r0) * (np.sign(v) * abs(v) ** 1.35)
        y = y0 + (y1 - y0) * v - wave * v * abs(np.sin(u * steps / 4 * np.pi))
        return np.sin(a) * r, y, np.cos(a) * r * squeeze + z
    return sheet(at, steps, 2), lambda u, v, out=0.0: A(at(u, v)) + A([np.sin(angle0 + (angle1 - angle0) * u), 0, np.cos(angle0 + (angle1 - angle0) * u)]) * out


def laced(fig, group, at, angle0, angle1, r0, y0, r1, y1, cords, place=(0, 0, 0), first=False, size=1.0, turn=(), **k):
    """A lacquered plate with a gold lip, hung from the one above by silk cords."""
    plate, on = lame(angle0, angle1, r0, y0, r1, y1, **k)
    fig.add(group, 'lacquer', moved(plate, place, turn), at=at, thick=0.05 * size, bevel=0.014 * size)
    lip = tube([on(u, 1.0, 0.012 * size) for u in np.linspace(0, 1, 17)], 0.03 * size, 4)
    fig.add(group, 'gold', moved(lip, place, turn), at=at)
    if first:
        return
    silk = []
    for i in range(cords):
        u = (i + 0.5) / cords
        for s in (-0.16, 0.16):
            w = u + s / cords
            silk.append(tube([on(w, -0.32, 0.055 * size), on(w, 0.1, 0.06 * size), on(w, 0.42, 0.045 * size)], [0.026 * size, 0.034 * size, 0.022 * size], 4, flat=0.7, caps=False))
    fig.add(group, 'cord', moved(heap(silk), place, turn), at=at, wear=0)


def strand(points, thick, n=7, sides=5):
    p = through(points, n)
    k = np.linspace(0, 1, n)
    return tube(p, thick * (1 - k ** 1.6) * np.minimum(1, 0.2 + k * 5) + 0.002, sides, flat=0.7)


def helmet(fig):
    g, at = 'head', (0, 0, 0)
    # Twenty plates riveted into a bowl, each edge turned up.
    ribs = 20
    bowl = [(0.05, 1.5), (0.26, 1.48), (0.5, 1.41), (0.73, 1.28), (0.93, 1.09), (1.08, 0.86), (1.165, 0.6), (1.2, 0.36), (1.205, 0.26)]
    ridge = lambda a, k: 1 + 0.036 * (np.abs(np.cos(a * ribs / 2)) ** 14) * ease(0.0, 0.35, k)
    fig.add(g, 'lacquer', moved(lathe(bowl, ribs * 4, ridge=ridge), (0, 0, -0.05)), at=at, angle=30)
    rivets = []
    for i in range(ribs):
        a = (i + 0.5) / ribs * TAU
        if np.cos(a) < -0.2:
            continue  # Nobody ever sees the back.
        for r, y in ((0.96, 1.07), (1.125, 0.78), (1.21, 0.46)):
            rivets.append(bead((np.sin(a) * r, y, np.cos(a) * r - 0.05), 0.027, 4))
    fig.add(g, 'gold', rivets, at=at)
    # Three gold blades down the front of the bowl, and a flower where the plates meet.
    blades = []
    for a, long in ((-0.32, 0.62), (0, 0.8), (0.32, 0.62)):
        def at_(u, v, a=a, long=long):
            k = 0.12 + v * long
            r, y = np.interp(k, np.linspace(0, 1, len(bowl)), [q[0] for q in bowl]), np.interp(k, np.linspace(0, 1, len(bowl)), [q[1] for q in bowl])
            w = 0.075 * (1 - v) ** 0.7 * (u - 0.5) * 2
            lift = 0.045 + 0.03 * (1 - abs(u - 0.5) * 2)
            return np.sin(a) * (r + lift) + np.cos(a) * w, y + lift * 0.6, np.cos(a) * (r + lift) - np.sin(a) * w - 0.05
        blades.append(sheet(at_, 4, 12))
    fig.add(g, 'gold', blades, at=at, thick=0.02)
    petals = lambda a, k: 1 + 0.12 * np.cos(a * 8) * ease(0.2, 0.6, k)
    fig.add(g, 'gold', [moved(lathe([(0.3, 1.45), (0.33, 1.5), (0.24, 1.56), (0.2, 1.53)], 32, ridge=petals), (0, 0, -0.05)), moved(lathe([(0.17, 1.5), (0.19, 1.58), (0.12, 1.66), (0.09, 1.78), (0.001, 1.82)], 20), (0, 0, -0.05))], at=at)
    fig.add(g, 'gold', moved(lathe([(1.2, 0.2), (1.25, 0.22), (1.27, 0.29), (1.25, 0.36), (1.2, 0.38)], 44), (0, 0, -0.05)), at=at)

    # The peak: a bent plate over the eyes, with a gold lip and a row of rivets.
    def peak(u, v):
        a = (u - 0.5) * 2.35
        out = 1.2 + v * (0.24 + 0.12 * np.cos(a * 1.3))
        return np.sin(a) * out * 1.0, 0.42 + v * 0.05 - 0.2 * v * (1 - np.cos(a * 1.1)), np.cos(a) * out - 0.05
    fig.add(g, 'lacquer', sheet(peak, 30, 3), at=at, thick=0.055, bevel=0.016)
    fig.add(g, 'gold', tube([A(peak(u, 1.0)) + A([0, 0.0, 0.01]) for u in np.linspace(0, 1, 44)], 0.038, 6), at=at)
    fig.add(g, 'gold', [bead(A(peak(u, 0.22)) + A([0, 0.035, 0.0]), 0.026, 5) for u in np.linspace(0.06, 0.94, 13)], at=at)

    # The neck guard shows on both sides of the face. Nobody ever sees the back.
    for i in range(4):
        for a, b in ((0.95, 1.95), (TAU - 1.95, TAU - 0.95)):
            laced(fig, g, at, a, b, 1.2 + i * 0.13, 0.24 - i * 0.25, 1.4 + i * 0.155, -0.06 - i * 0.265, 4, (0, 0, -0.1), first=i == 0, steps=8)

    # Turned-back wings beside the face: leather in a gold frame.
    def wing(u, v):
        a = v * 1.9 - 0.2
        w = 0.33 - 0.06 * v
        x, z = 1.23 + np.sin(a) * 0.27 + 0.1 * v, 0.86 - (1 - np.cos(a)) * 0.36 + v * 0.02
        return x, 0.1 + (u - 0.5) * 2 * w + 0.1 * v, z
    rim = [wing(u, 1.0) for u in np.linspace(0, 1, 8)]
    rim = [wing(0, v) for v in np.linspace(0, 1, 9)] + rim[1:-1] + [wing(1, v) for v in np.linspace(1, 0, 9)]
    fig.add(g, 'leather', both(sheet(wing, 6, 12)), at=at, thick=0.05, bevel=0.012)
    fig.add(g, 'gold', both(tube(rim, 0.034, 6)), at=at)
    c = A(wing(0.5, 0.62))
    n = A([0.75, 0.0, 0.66])
    disc = moved(lathe([(0.001, 0.07), (0.06, 0.07), (0.075, 0.04), (0.13, 0.045), (0.15, 0.0)], 20, ridge=lambda a, k: 1 + 0.06 * np.cos(a * 5) * k), (0, 0, 0), [('x', np.pi / 2)])
    fig.add(g, 'gold', both(moved(disc, c + n * 0.03, [('y', 0.85)])), at=at)

    # Two great horns out of one root. A ridge runs along each, so they catch the light like a blade.
    line = through([(0.0, 0.86, 1.1), (0.5, 0.82, 1.14), (1.08, 0.94, 1.1), (1.62, 1.32, 0.98), (1.96, 1.9, 0.86), (2.02, 2.36, 0.82)], 30)
    v, f = [], []
    for i, p in enumerate(line):
        k = i / 29
        way = line[min(29, i + 1)] - line[max(0, i - 1)]
        across = A([-way[1], way[0], 0]) / np.hypot(way[0], way[1])
        w = 0.2 * (1 - k ** 2.4) * (0.9 + 0.25 * np.sin(np.pi * k)) + 0.01
        d = 0.075 * (1 - k * 0.6)
        for a, b in ((-1, 0), (-0.72, 0.5), (0.05, 1), (0.8, 0.5), (1, 0), (0.05, -0.7)):
            v.append(p + across * w * a + A([0, 0, d * b]))
    f = [(i * 6 + k, (i + 1) * 6 + k, (i + 1) * 6 + (k + 1) % 6, i * 6 + (k + 1) % 6) for i in range(29) for k in range(6)] + [tuple(29 * 6 + k for k in range(6))]
    fig.add(g, 'gold', both((A(v), f)), at=at, angle=28)
    # The crest is a round window in a ring. The game shows there what the giant is thinking of.
    ring = moved(lathe([(0.001, 0.03), (0.42, 0.03), (0.43, 0.09), (0.47, 0.12), (0.54, 0.08), (0.56, -0.06), (0.001, -0.08)], 36), (0, 0.98, 1.26), [('x', np.pi / 2)])
    fig.add(g, 'gold', ring, at=at)
    fig.add(g, 'gold', [bead((np.sin(a) * 0.5, 0.98 + np.cos(a) * 0.5, 1.37), 0.026, 4) for a in np.arange(16) / 16 * TAU], at=at)


def face(fig):
    """A war mask in black lacquer: a long hard face with slits for eyes and a mouth full of fangs. The jaw hangs on its own hinge."""
    at = (0, 0, 0)

    def pair(make):
        return [make(1), make(-1)]
    # Slits that climb towards the temples. The light behind them is what looks at you.
    slits = pair(lambda s: turned(ball((s * 0.45, -0.02, 1.05), (0.35, 0.125, 0.6)), (s * 0.45, -0.02, 0), 'z', s * 0.3))
    hollows = pair(lambda s: turned(ball((s * 0.47, -0.02, 1.36), (0.48, 0.25, 0.34)), (s * 0.45, 0.0, 0), 'z', s * 0.32))
    skull = melt(0.16, ball((0, -0.08, -0.02), (1.0, 1.08, 1.0)), *pair(lambda s: rod((s * 0.34, -0.36, 1.02), (s * 0.9, -0.12, 0.5), 0.2, 0.16)))
    # The brow is one hard ridge in the shape of a V.
    skull = melt(0.1, skull, *pair(lambda s: bent([(0, 0.12, 1.2), (s * 0.4, 0.27, 1.12), (s * 0.92, 0.5, 0.62)], [0.12, 0.12, 0.08])))
    skull = carve(0.1, skull, *hollows)
    nose = bent([(0, 0.18, 1.12), (0, -0.06, 1.28), (0, -0.24, 1.41), (0, -0.38, 1.33)], [0.07, 0.075, 0.08, 0.06])
    skull = melt(0.08, skull, nose, *pair(lambda s: ball((s * 0.13, -0.35, 1.25), (0.09, 0.07, 0.12))))
    # Cheeks cut like armour, and folds that pull the snarl up beside the nose.
    for s in (1, -1):
        skull = melt(0.05, skull, bent([(s * 0.2, -0.2, 1.23), (s * 0.46, -0.36, 1.2), (s * 0.78, -0.3, 0.92), (s * 0.98, -0.05, 0.55)], [0.035, 0.065, 0.06, 0.03]))
        for i in range(2):
            skull = melt(0.05, skull, bent([(s * 0.17, -0.3 - i * 0.07, 1.28), (s * (0.4 + i * 0.05), -0.5 - i * 0.05, 1.14), (s * (0.62 + i * 0.07), -0.74 - i * 0.02, 0.93)], [0.03, 0.05, 0.025]))
    skull = carve(0.035, skull, *slits)
    lip = bent([(-0.68, -0.72, 0.8), (-0.45, -0.6, 1.02), (-0.2, -0.54, 1.17), (0, -0.58, 1.21), (0.2, -0.54, 1.17), (0.45, -0.6, 1.02), (0.68, -0.72, 0.8)], [0.04, 0.065, 0.075, 0.06, 0.075, 0.065, 0.04])
    upper = carve(0.03, skull, lambda p: p[:, 1] + 0.6 + 0.28 * p[:, 0] ** 2)
    upper = carve(0.05, melt(0.05, upper, lip), ball((0, -0.84, 0.72), (0.6, 0.3, 0.44)))
    fig.add('head', 'mask', mould(upper, (-1.15, -1.15, -0.25), (1.15, 0.75, 1.7), 0.025), at=at, tris=5200, angle=180, wear=0.35)

    # A gold line under each eye and along the brow, as a smith would inlay it.
    f = upper

    def inlay(points, r):
        v = through(points, 22)
        for _ in range(9):
            v = v - f(v)[:, None] * slope(f, v, 0.03) * 0.8
        return tube(v, r * np.sin(np.linspace(0.1, np.pi - 0.1, 22)) ** 0.6, 6, flat=0.7)
    fig.add('head', 'gold', both(heap([inlay([(0.17, -0.14, 1.28), (0.42, -0.27, 1.2), (0.74, -0.16, 0.98), (0.95, 0.1, 0.62)], 0.032), inlay([(0.06, 0.2, 1.33), (0.42, 0.37, 1.2), (0.86, 0.57, 0.72)], 0.03)])), at=at, angle=180)

    chin = melt(0.14, ball((0, -0.38, 0.0), (0.93, 1.08, 0.96)), ball((0, -1.3, 0.84), (0.24, 0.2, 0.26)), *pair(lambda s: rod((s * 0.3, -1.22, 0.86), (s * 0.82, -0.86, 0.4), 0.17, 0.13)))
    for s in (1, -1):
        chin = melt(0.05, chin, bent([(s * 0.12, -1.2, 1.1), (s * 0.45, -1.08, 0.97), (s * 0.84, -0.74, 0.58)], [0.03, 0.045, 0.02]))
    low = bent([(-0.64, -0.8, 0.78), (-0.38, -0.93, 1.02), (0, -0.98, 1.14), (0.38, -0.93, 1.02), (0.64, -0.8, 0.78)], [0.045, 0.07, 0.075, 0.07, 0.045])
    chin = carve(0.03, chin, lambda p: -(p[:, 1] + 0.92 - 0.35 * p[:, 0] ** 2))
    chin = carve(0.04, melt(0.05, chin, low), ball((0, -0.8, 0.66), (0.56, 0.24, 0.44)))
    fig.add('jaw', 'mask', mould(chin, (-1.15, -1.65, -0.3), (1.15, -0.5, 1.45), 0.028), at=at, tris=2000, angle=180, wear=0.35)
    # Gold teeth. Four of them are fangs that pass each other.
    top, bottom = [], []
    for i in range(10):
        x = (i - 4.5) * 0.105
        z, y = 1.09 - x * x * 0.85, -0.57 - x * x * 0.3
        fang = {1: 1, 8: 1, 3: 0.35, 6: 0.35}.get(i, 0)
        top.append(tube([(x, y, z), (x, y - 0.13, z + 0.015), (x * (1 + 0.05 * fang), y - 0.17 - 0.2 * fang, z)], [0.052, 0.05, 0.01 if fang == 1 else 0.03], 6))
        x *= 0.95
        fang = {2: 1, 7: 1}.get(i, 0)
        bottom.append(tube([(x, -1.0 + x * x * 0.4, z - 0.04), (x, -0.88 + x * x * 0.4, z - 0.02), (x * (1 + 0.08 * fang), -0.85 + x * x * 0.4 + 0.2 * fang, z - 0.02)], [0.05, 0.048, 0.01 if fang else 0.03], 6))
    fig.add('head', 'gold', top, at=at)
    fig.add('jaw', 'gold', bottom, at=at)
    # Whiskers and beard: many thin hairs, swept back like the horns.
    roll = np.random.default_rng(4)
    tache, beard = [], []
    for i in range(18):
        k = i / 17
        j = roll.normal(0, 0.022, 4)
        tache.append(strand([(0.05 + k * 0.05, -0.45 - k * 0.04, 1.37 - k * 0.05), (0.3 + k * 0.05, -0.5 - k * 0.08, 1.33 - k * 0.04), (0.68 + j[0], -0.56 - k * 0.14 + j[1], 1.13), (1.04 + j[1], -0.5 - k * 0.24 + j[2], 0.98), (1.42 - k * 0.26 + j[0], -0.24 - k * 0.5 + j[3], 0.96 + j[2])], 0.042, 8, 4))
    fig.add('head', 'hair', both(heap(tache)), at=at, wear=0, angle=180)
    for i in range(44):
        x = (i % 11 - 5) * 0.056
        row = i // 11
        j = roll.normal(0, 0.03, 5)
        end = -2.5 + abs(x) * 2.6 + row * 0.07 + j[4] * 2
        beard.append(strand([(x, -1.28 - row * 0.03, 1.09 - row * 0.05 - x * x), (x * 1.4 + j[0], -1.48, 1.4 - row * 0.05), (x * 1.2 + j[1], -1.8, 1.56 - row * 0.04), (x * 0.8 + j[2], end + 0.2, 1.62), (x * 0.25 + j[3], end, 1.72)], 0.05, 7, 4))
    fig.add('jaw', 'hair', beard, at=at, wear=0, angle=180)

    # Brows: two blades of black iron that come down with its mood, so each turns about its own middle.
    for s, group in ((1, 'browR'), (-1, 'browL')):
        here = (s * 0.45, 0.27, 1.08)
        shape = melt(0.05, bent([(-0.3, -0.15, 0.24), (-0.06, -0.03, 0.17), (0.2, 0.09, 0.02), (0.44, 0.17, -0.2)], [0.07, 0.12, 0.1, 0.03]))
        shape = carve(0.02, shape, lambda p: 0.045 - np.abs(p[:, 1] - 0.55 * p[:, 0] - 0.12) * 0.9)
        piece = mould(shape, (-0.6, -0.4, -0.5), (0.7, 0.5, 0.45), 0.02)
        fig.add(group, 'iron', piece if s > 0 else mirrored(piece), at=here, tris=700, angle=180)
        edge = tube(through([(-0.3, -0.23, 0.27), (-0.05, -0.14, 0.24), (0.2, 0.0, 0.09), (0.42, 0.11, -0.13)], 12), 0.024, 5)
        fig.add(group, 'gold', edge if s > 0 else mirrored(edge), at=here, angle=180)


def head():
    fig = Figure('head', 0.9)
    helmet(fig)
    face(fig)
    return fig


def body():
    """Shoulders as wide as a gatehouse, and two arms that lean on the wall."""
    fig = Figure('body', 1.0)
    g, at = 'shoulders', (0, 0, 0)
    robe = creased(melt(0.4, ball((0, -2.6, -0.45), (2.3, 1.6, 1.05)), rod((-1.7, -1.55, -0.75), (1.7, -1.55, -0.75), 0.6)), lambda p: 0.05 * np.sin(p[:, 0] * 9 + ripple(p, 0.5) * 2) * ease(-3.4, -1.6, p[:, 1]))
    fig.add(g, 'cloth', mould(melt(0.25, robe, rod((0, -1.3, -0.15), (0, -0.7, -0.1), 0.82, 0.64)), (-2.8, -4.2, -1.8), (2.8, -0.4, 1.0), 0.09), at=at, tris=1500, angle=180, wear=0)
    # A collar of plates round the throat, so the head sits on something.
    for i in range(3):
        laced(fig, g, at, -2.1, 2.1, 0.98 + i * 0.1, -0.98 - i * 0.17, 1.1 + i * 0.11, -1.2 - i * 0.18, 14, (0, 0, -0.18), first=i == 0, steps=18)
    for i in range(3):
        laced(fig, g, at, -1.4, 1.4, 1.5 + i * 0.1, -1.55 - i * 0.34, 1.58 + i * 0.1, -1.91 - i * 0.35, 14, (0, 0, -0.5), first=i == 0, steps=16)
    for s in (1, -1):
        turn = (('y', s * 0.62), ('z', -s * 0.34))
        root = (s * 1.75, -0.98, -1.15)
        for i in range(5):
            laced(fig, g, at, -0.62, 0.62, 1.42 + i * 0.05, 0.3 - i * 0.3, 1.5 + i * 0.055, -0.06 - i * 0.305, 7, root, first=i == 0, turn=turn, steps=8)
        top = tube([(np.sin(a) * 1.46, 0.3, np.cos(a) * 1.46) for a in np.linspace(-0.64, 0.64, 14)], 0.08, 7)
        fig.add(g, 'gold', moved(top, root, turn), at=at)
        knot = [tube(through([(x * 0.12, 0.28, 1.52), (x * 0.3, 0.48, 1.42), (x * 0.16, 0.6, 1.22), (0, 0.48, 1.12)], 9), 0.045, 6) for x in (-1, 1)]
        fig.add(g, 'cord', moved(heap(knot), root, turn), at=at, wear=0, angle=180)

    for s, name in ((1, 'handR'), (-1, 'handL')):
        here = (s * 1.72, -0.94, 1.1)
        # The same glove as the one that comes through the gate, laid over the wall. The thumbs point at each other.
        glove, dirt, place = resting(0.86, -s)
        fig.add(name, 'glove', glove, at=here, tris=2600, soft=0.12, angle=180, wear=0.7, tag=dirt)
        armour(fig, name, here, place, fine=0.6)
        sleeve, line = arm(s, [0.33, 0.47, 0.56, 0.6, 0.62])
        fig.add(name, 'cloth', sleeve, at=here, tris=2200, wear=0, angle=180)
        # An armoured sleeve: iron splints down the forearm, tied at the wrist and under a round guard on the elbow.
        for i in range(5):
            plate = strapped(line, 0.06, 0.8, 0.42, 0.6, 0.155)
            q = (i - 2) * 0.42
            way = (line[2] - line[0]) / np.linalg.norm(line[2] - line[0])
            spin_ = lambda p, q=q: line[0] + (lambda d: d * np.cos(q) + np.cross(way, d) * np.sin(q) + way * (way @ d) * (1 - np.cos(q)))(p - line[0])
            fig.add(name, 'lacquer', sheet(lambda u, v: spin_(plate(u, v)), 2, 3), at=here, thick=0.045, bevel=0.014)
        for k, r in ((0.02, 0.43), (0.42, 0.56), (0.82, 0.65)):
            ring = strapped(line, k, k + 0.001, r, r, np.pi)
            fig.add(name, 'gold', tube([ring(u, 0) for u in np.arange(26) / 26], 0.036, 5, closed=True), at=here, angle=180)
        guard = moved(lathe([(0.001, 0.3), (0.05, 0.27), (0.09, 0.2), (0.2, 0.17), (0.33, 0.1), (0.43, -0.02), (0.47, -0.06)], 24), (0, 0, 0), [('x', 0.55), ('z', -s * 0.3)], (1.25, 1.25, 1.25))
        fig.add(name, 'gold', moved(guard, line[2] + A([s * 0.1, 0.46, 0.3])), at=here)
    return fig
