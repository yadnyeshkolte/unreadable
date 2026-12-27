"""The giant: an empty suit of armour with a light burning inside it. The head is about one unit in radius."""
from kit import *


def lame(angle0, angle1, r0, y0, r1, y1, z=0.0, steps=32, wave=0.0, squeeze=1.0):
    """One curved plate of a neck or shoulder guard."""
    def at(u, v):
        a = angle0 + (angle1 - angle0) * u
        r = r0 + (r1 - r0) * (np.sign(v) * abs(v) ** 1.35)
        y = y0 + (y1 - y0) * v - wave * v * abs(np.sin(u * steps / 4 * np.pi))
        return np.sin(a) * r, y, np.cos(a) * r * squeeze + z
    return sheet(at, steps, 3), lambda u, v, out=0.0: A(at(u, v)) + A([np.sin(angle0 + (angle1 - angle0) * u), 0, np.cos(angle0 + (angle1 - angle0) * u)]) * out


def laced(fig, group, at, angle0, angle1, r0, y0, r1, y1, cords, place=(0, 0, 0), first=False, size=1.0, turn=(), **k):
    """A lacquered plate with a gold lip, hung from the one above by silk cords."""
    plate, on = lame(angle0, angle1, r0, y0, r1, y1, **k)
    fig.add(group, 'lacquer', moved(plate, place, turn), at=at, thick=0.05 * size, bevel=0.014 * size)
    lip = tube([on(u, 1.0, 0.012 * size) for u in np.linspace(0, 1, 32)], 0.03 * size, 4)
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
    fig.add(g, 'lacquer', moved(lathe(bowl, ribs * 8, ridge=ridge), (0, 0, -0.05)), at=at, angle=30)
    rivets = []
    for i in range(ribs):
        a = (i + 0.5) / ribs * TAU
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
    fig.add(g, 'gold', [moved(lathe([(0.3, 1.45), (0.33, 1.5), (0.24, 1.56), (0.2, 1.53)], 48, ridge=petals), (0, 0, -0.05)), moved(lathe([(0.17, 1.5), (0.19, 1.58), (0.12, 1.66), (0.09, 1.78), (0.001, 1.82)], 20), (0, 0, -0.05))], at=at)
    fig.add(g, 'gold', moved(lathe([(1.2, 0.2), (1.25, 0.22), (1.27, 0.29), (1.25, 0.36), (1.2, 0.38)], 72), (0, 0, -0.05)), at=at)

    # The peak: a bent plate over the eyes, with a gold lip and a row of rivets.
    def peak(u, v):
        a = (u - 0.5) * 2.35
        out = 1.2 + v * (0.24 + 0.12 * np.cos(a * 1.3))
        return np.sin(a) * out * 1.0, 0.42 + v * 0.05 - 0.2 * v * (1 - np.cos(a * 1.1)), np.cos(a) * out - 0.05
    fig.add(g, 'lacquer', sheet(peak, 40, 5), at=at, thick=0.055, bevel=0.016)
    fig.add(g, 'gold', tube([A(peak(u, 1.0)) + A([0, 0.0, 0.01]) for u in np.linspace(0, 1, 44)], 0.038, 6), at=at)
    fig.add(g, 'gold', [bead(A(peak(u, 0.22)) + A([0, 0.035, 0.0]), 0.026, 5) for u in np.linspace(0.06, 0.94, 13)], at=at)

    # The neck guard.
    for i in range(5):
        laced(fig, g, at, 0.95, TAU - 0.95, 1.2 + i * 0.13, 0.24 - i * 0.25, 1.4 + i * 0.155, -0.06 - i * 0.265, 18, (0, 0, -0.1), first=i == 0)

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
    # The crest is an eye, set in a ring.
    ring = moved(lathe([(0.001, 0.05), (0.27, 0.05), (0.29, 0.07), (0.34, 0.09), (0.39, 0.06), (0.4, -0.06), (0.001, -0.06)], 44), (0, 0.98, 1.24), [('x', np.pi / 2)])
    fig.add(g, 'gold', ring, at=at)
    fig.add(g, 'gold', [bead((np.sin(a) * 0.345, 0.98 + np.cos(a) * 0.345, 1.33), 0.022, 5) for a in np.arange(16) / 16 * TAU], at=at)


def face(fig):
    """An iron mask with an angry brow. The jaw hangs on its own hinge."""
    at = (0, 0, 0)

    def pair(make):
        return [make(1), make(-1)]
    sockets = pair(lambda s: turned(ball((s * 0.44, 0.0, 1.02), (0.42, 0.33, 0.5)), (s * 0.44, 0.03, 0), 'z', s * 0.3))
    skull = melt(0.2, ball((0, -0.1, 0.02), (1.02, 1.05, 0.98)), *pair(lambda s: ball((s * 0.6, -0.33, 0.78), (0.33, 0.2, 0.25))))
    nose = bent([(0, 0.3, 1.0), (0, 0.02, 1.12), (0, -0.25, 1.36)], [0.1, 0.085, 0.14])
    skull = melt(0.12, skull, nose, *pair(lambda s: ball((s * 0.15, -0.3, 1.23), (0.11, 0.09, 0.12))))
    skull = carve(0.06, skull, *sockets)
    # A hard rim around each eye, and three snarling folds beside the nose.
    for s in (1, -1):
        loop = [(np.cos(a) * 0.44, np.sin(a) * 0.33) for a in np.linspace(np.pi * 0.98, np.pi * 2.02, 9)]
        c, n = np.cos(s * 0.3), np.sin(s * 0.3)
        under = [(s * 0.44 + x * c - y * n, 0.03 + x * n + y * c, 1.0 - 0.32 * (abs(s * 0.44 + x * c - y * n) - 0.2) ** 1.0) for x, y in loop]
        skull = melt(0.07, skull, bent(under, [0.045] * 9))
        for i in range(3):
            skull = melt(0.07, skull, bent([(s * 0.19, -0.16 - i * 0.075, 1.2 + i * 0.03), (s * 0.42, -0.34 - i * 0.1, 1.13), (s * (0.72 + i * 0.03), -0.42 - i * 0.14, 0.92 - i * 0.05), (s * 0.86, -0.36 - i * 0.2, 0.68)], [0.03, 0.05, 0.045, 0.02]))
    lip = bent([(-0.62, -0.86, 0.82), (-0.42, -0.7, 1.04), (-0.18, -0.6, 1.17), (0, -0.62, 1.2), (0.18, -0.6, 1.17), (0.42, -0.7, 1.04), (0.62, -0.86, 0.82)], [0.05, 0.075, 0.085, 0.07, 0.085, 0.075, 0.05])
    upper = carve(0.03, skull, lambda p: p[:, 1] + 0.66 + 0.5 * p[:, 0] ** 2)
    upper = carve(0.05, melt(0.06, upper, lip), ball((0, -0.86, 0.72), (0.56, 0.3, 0.42)))
    fig.add('head', 'iron', mould(upper, (-1.15, -1.15, -0.25), (1.15, 0.45, 1.6), 0.026), at=at, tris=9000, angle=180)

    chin = melt(0.16, ball((0, -0.35, 0.02), (0.98, 1.08, 0.96)), ball((0, -1.24, 0.82), (0.27, 0.2, 0.26)), *pair(lambda s: ball((s * 0.55, -1.0, 0.62), (0.26, 0.24, 0.28))))
    for s in (1, -1):
        for i in range(2):
            chin = melt(0.06, chin, bent([(s * 0.2, -1.06 - i * 0.1, 1.04), (s * 0.5, -1.02 - i * 0.12, 0.9), (s * 0.82, -0.86 - i * 0.14, 0.6)], [0.03, 0.045, 0.02]))
    low = bent([(-0.6, -0.86, 0.8), (-0.36, -0.95, 1.02), (0, -0.98, 1.13), (0.36, -0.95, 1.02), (0.6, -0.86, 0.8)], [0.05, 0.075, 0.08, 0.075, 0.05])
    chin = carve(0.03, chin, lambda p: -(p[:, 1] + 0.92 - 0.35 * p[:, 0] ** 2))
    chin = carve(0.04, melt(0.05, chin, low), ball((0, -0.8, 0.66), (0.54, 0.22, 0.42)))
    fig.add('jaw', 'iron', mould(chin, (-1.15, -1.6, -0.3), (1.15, -0.6, 1.4), 0.028), at=at, tris=4200, angle=180)
    # Gold teeth, with fangs that pass each other.
    top, bottom = [], []
    for i in range(8):
        x = (i - 3.5) * 0.125
        z = 1.06 - x * x * 0.75
        fang = i in (1, 6)
        top.append(tube([(x, -0.62 - x * x * 0.4, z), (x, -0.76 - x * x * 0.4, z + 0.01), (x * 0.99, -0.8 - x * x * 0.4 - 0.13 * fang, z - 0.01)], [0.058, 0.055, 0.012 if fang else 0.04], 6))
        x *= 0.95
        fang = i in (2, 5)
        bottom.append(tube([(x, -0.98 + x * x * 0.3, z - 0.04), (x, -0.87 + x * x * 0.3, z - 0.03), (x, -0.84 + x * x * 0.3 + 0.12 * fang, z - 0.04)], [0.055, 0.052, 0.012 if fang else 0.038], 6))
    fig.add('head', 'gold', top, at=at)
    fig.add('jaw', 'gold', bottom, at=at)
    # Moustache and beard: single locks of white horsehair.
    roll = np.random.default_rng(4)
    tache, beard = [], []
    for i in range(13):
        k = i / 12
        j = roll.normal(0, 0.025, 3)
        tache.append(strand([(0.03 + k * 0.03, -0.45 - k * 0.05, 1.3 - k * 0.02), (0.16 + k * 0.03, -0.44 - k * 0.1, 1.33 - k * 0.03), (0.42 + j[0], -0.5 - k * 0.13, 1.24 + j[2]), (0.78 + j[1], -0.68 - k * 0.12, 1.08), (1.06 - k * 0.22 + j[0], -0.98 - k * 0.12 + j[1], 0.98 + j[2])], 0.058))
    fig.add('head', 'hair', both(heap(tache)), at=at, wear=0, angle=180)
    for i in range(44):
        x = (i % 11 - 5) * 0.058
        row = i // 11
        j = roll.normal(0, 0.035, 5)
        end = -2.2 + abs(x) * 1.5 + row * 0.05 + j[4]
        beard.append(strand([(x, -1.17 - row * 0.05, 1.07 - row * 0.07 - x * x), (x * 1.25 + j[0], -1.42, 1.2 - row * 0.06), (x * 0.95 + j[1], -1.72, 1.12 - row * 0.05), (x * 0.75 + j[2], end + 0.18, 1.1), (x * 0.45 + j[3], end, 1.0)], 0.046))
    fig.add('jaw', 'hair', beard, at=at, wear=0, angle=180)

    # Brows: heavy iron plates with a gold edge. They tilt with its mood, so each turns about its own middle.
    for s, group in ((1, 'browR'), (-1, 'browL')):
        here = (s * 0.45, 0.27, 1.08)
        shape = melt(0.08, bent([(-0.34, -0.07, 0.1), (-0.12, 0.0, 0.1), (0.16, 0.05, 0.0), (0.42, 0.03, -0.2)], [0.075, 0.1, 0.085, 0.035]), rod((-0.3, 0.0, 0.12), (0.1, 0.09, 0.02), 0.045, 0.035))
        shape = creased(shape, lambda p: 0.012 * np.sin(p[:, 0] * 44 + p[:, 1] * 16))
        piece = mould(shape, (-0.55, -0.25, -0.35), (0.55, 0.35, 0.35), 0.022)
        fig.add(group, 'hair', piece if s > 0 else mirrored(piece), at=here, tris=1100, angle=180)


def head():
    fig = Figure('head', 0.9)
    helmet(fig)
    face(fig)
    return fig


def scales(points, width, lift, n=2):
    """Small iron plates along the back of a finger."""
    out = []
    p = A(points, float)
    for i in range(len(p) - 1):
        way = p[i + 1] - p[i]
        long = np.linalg.norm(way)
        way = way / long
        back = lift(way)
        side = np.cross(way, back)
        for j in range(n):
            a = p[i] + way * long * (j + 0.06) / n
            b = p[i] + way * long * (j + 0.98) / n

            def at(u, v, a=a, b=b, back=back, side=side, i=i):
                k = (u - 0.5) * 2.3
                w = width[i] + (width[i + 1] - width[i]) * v
                return a + (b - a) * v + side * np.sin(k) * w * 1.06 + back * (np.cos(k) * w * 1.06 + 0.025 * v)
            out.append(sheet(at, 6, 1))
    return out


def body():
    """Shoulders, chest and the two hands that hold on to the castle."""
    fig = Figure('body', 1.0)
    g, at = 'shoulders', (0, 0, 0)
    robe = creased(ball((0, -2.45, -0.35), (2.0, 1.5, 1.0)), lambda p: 0.05 * np.sin(p[:, 0] * 9 + ripple(p, 0.5) * 2) * ease(-3.4, -1.6, p[:, 1]))
    fig.add(g, 'cloth', mould(melt(0.2, robe, rod((0, -1.3, -0.15), (0, -0.7, -0.1), 0.78, 0.62)), (-2.2, -4, -1.5), (2.2, -0.4, 1.0), 0.09), at=at, tris=2600, angle=180, wear=0)
    for i in range(4):
        laced(fig, g, at, -1.45, 1.45, 1.2 + i * 0.12, -1.42 - i * 0.34, 1.3 + i * 0.12, -1.78 - i * 0.35, 16, (0, 0, -0.42), first=i == 0)
    for s in (1, -1):
        turn = (('y', s * 0.55), ('z', -s * 0.26))
        for i in range(6):
            laced(fig, g, at, -0.52, 0.52, 1.45 + i * 0.045, 0.12 - i * 0.3, 1.52 + i * 0.05, -0.24 - i * 0.305, 8, (s * 1.62, -1.02, -1.1), first=i == 0, turn=turn, steps=14)
        top = tube([(np.sin(a) * 1.49, 0.12, np.cos(a) * 1.49) for a in np.linspace(-0.54, 0.54, 14)], 0.075, 7)
        fig.add(g, 'gold', moved(top, (s * 1.62, -1.02, -1.1), turn), at=at)
        knot = [tube(through([(x * 0.12, 0.1, 1.55), (x * 0.3, 0.3, 1.45), (x * 0.16, 0.42, 1.25), (0, 0.3, 1.15)], 9), 0.045, 6) for x in (-1, 1)]
        fig.add(g, 'cord', moved(heap(knot), (s * 1.62, -1.02, -1.1), turn), at=at, wear=0, angle=180)

    for s, name in ((1, 'handR'), (-1, 'handL')):
        here = (s * 1.72, -0.94, 1.1)
        palm = ball((0, 0.02, 0.05), (0.5, 0.26, 0.42))
        fingers, plates, wide = [], [], [0.15, 0.142, 0.13, 0.1]
        for f in range(4):
            x = (f - 1.5) * 0.262
            drop = 0.05 * abs(f - 1.5)
            line = [(x * 0.9, 0.1, 0.26), (x, 0.09 - drop * 0.4, 0.6), (x * 1.02, -0.27 - drop * 0.3, 0.74), (x * 1.0, -0.56 + drop, 0.66)]
            fingers.append(bent(line, wide))
            plates += scales(line[:3], wide, lambda way: A([0, way[2], -way[1]]), 2)
        thumb = bent([(-s * 0.42, 0.0, 0.2), (-s * 0.66, -0.08, 0.48), (-s * 0.6, -0.34, 0.66)], [0.17, 0.15, 0.115])
        hand = melt(0.07, palm, *fingers, thumb, rod((0, 0.02, 0.0), (s * 0.05, 0.16, -0.5), 0.36, 0.34))
        fig.add(name, 'glove', mould(hand, (-0.95, -0.8, -0.8), (0.95, 0.55, 1.0), 0.034), at=here, tris=3800, soft=0.4, angle=180)
        fig.add(name, 'lacquer', plates, at=here, thick=0.025, wear=0.55)
        fig.add(name, 'lacquer', sheet(lambda u, v: (np.sin((u - 0.5) * 2.4) * (0.52 - 0.03 * v), 0.02 + np.cos((u - 0.5) * 2.4) * 0.31 - 0.04 * v, -0.28 + v * 0.62), 14, 4), at=here, thick=0.045, bevel=0.012)
        fig.add(name, 'gold', [tube([(np.sin(a) * 0.5, 0.02 + np.cos(a) * 0.28, 0.35) for a in np.linspace(-1.2, 1.2, 14)], 0.028, 5), moved(bead((0, 0, 0), (0.09, 0.05, 0.09), 10), (0, 0.33, 0.02))], at=here)
        cuff = lathe([(0.43, 0.0), (0.47, 0.03), (0.47, 0.13), (0.43, 0.16)], 26)
        fig.add(name, 'gold', moved(cuff, (s * 0.05, 0.12, -0.36), [('x', -1.32)]), at=here)
        sleeve = lathe([(0.42, 0.1), (0.55, 0.3), (0.72, 0.7), (0.86, 1.3)], 48, ridge=lambda a, k: 1 + 0.045 * np.sin(a * 11 + k * 3))
        fig.add(name, 'cloth', moved(sleeve, (s * 0.05, 0.12, -0.36), [('x', -1.1)]), at=here, wear=0, angle=180)
    return fig


FINGERS = [(2.55, 0.62, False), (1.95, 0.8, False), (1.3, 0.84, False), (0.68, 0.68, False), (-0.75, 0.6, True)]


def hand():
    """The hand that comes through the gate. The palm looks at the player, and the arm runs away behind it."""
    fig = Figure('hand', 1.2)
    at = (0, 0, 0)
    roots = [A([np.cos(a) * 0.55, np.sin(a) * 0.55, 0.08]) for a, _, _ in FINGERS]
    palm = melt(0.22, ball((0, 0, -0.02), (0.76, 0.7, 0.34)), ball((0.3, -0.28, 0.14), (0.34, 0.3, 0.26)), ball((-0.36, -0.2, 0.1), (0.3, 0.42, 0.25)), *[ball(r * A([0.92, 0.92, 1]) + A([0, 0, 0.06]), 0.23) for r in roots[:4]])
    palm = melt(0.2, palm, rod((0, -0.02, -0.1), (0, 0, -0.75), 0.5, 0.52))
    lines = [bent([(-0.56, 0.16, 0.36), (-0.2, 0.0, 0.33), (0.2, 0.04, 0.36), (0.56, 0.26, 0.36)], [0.03] * 4), bent([(-0.02, 0.24, 0.32), (-0.16, 0.0, 0.33), (-0.1, -0.3, 0.38), (0.06, -0.58, 0.32)], [0.03] * 4), bent([(-0.5, 0.36, 0.34), (-0.1, 0.24, 0.32), (0.3, 0.3, 0.34)], [0.022] * 3)]
    palm = carve(0.09, palm, *lines)
    fig.add('fist', 'glove', mould(palm, (-1, -1, -1), (1, 1, 0.7), 0.034), at=at, tris=4200, soft=0.4, angle=180)
    for i, (a, long, thumb) in enumerate(FINGERS):
        r = 0.215 if thumb else 0.185
        tip = long * 0.72
        root = roots[i]
        base = melt(0.08, rod((0, -0.12, 0), (0, long, 0), r * 1.08, r * 0.86), ball((0, long * 0.42, r * 0.32), (r * 0.8, long * 0.3, r * 0.84)), ball((0, long, -r * 0.14), r * 1.0))
        end = melt(0.08, rod((0, 0, 0), (0, tip, 0), r * 0.9, r * 0.62), ball((0, tip * 0.4, r * 0.24), (r * 0.72, tip * 0.24, r * 0.7)), ball((0, tip * 0.92, r * 0.16), (r * 0.68, r * 1.0, r * 0.62)))
        end = carve(0.06, end, *[slab((0, y, r * 1.0), (r * 1.2, 0.012, 0.07), 0.008) for y in (0.0, tip * 0.66)])
        # The rest pose is half open, close enough for the baked shade.
        c, n = np.cos(a - np.pi / 2), np.sin(a - np.pi / 2)
        far = root + A([-n * long, c * long, 0.1])
        fig.add(f'base{i}', 'glove', mould(base, (-0.35, -0.45, -0.35), (0.35, long + 0.35, 0.35), 0.03), at=root, tris=900, soft=0.4, angle=180)
        fig.add(f'tip{i}', 'glove', mould(end, (-0.35, -0.35, -0.35), (0.35, tip + 0.35, 0.35), 0.03), at=far, tris=900, soft=0.4, angle=180)
        back = lambda way: A([0, 0, -1.0])
        fig.add(f'base{i}', 'lacquer', scales([(0, 0.05, 0), (0, long * 0.95, 0)], [r * 1.03, r * 0.98], back, 2), at=root, thick=0.03, bevel=0.008, wear=0.55)
        fig.add(f'tip{i}', 'lacquer', scales([(0, 0.06, 0), (0, tip * 0.95, 0)], [r * 0.99, r * 0.85], back, 2), at=far, thick=0.03, bevel=0.008, wear=0.55)
        fig.add(f'base{i}', 'gold', bead((0, long * 0.98, -r * 1.02), (0.07, 0.07, 0.045), 8), at=root)
        # Gold rings where the leather is sewn to the iron.
        fig.add(f'tip{i}', 'gold', tube([(np.cos(q) * r * 0.99, 0.05, np.sin(q) * r * 0.99) for q in np.linspace(np.pi, TAU, 9)], 0.022, 5), at=far)

    # lathe turns about Y; after the turn, height runs along -Z.
    fig.add('arm', 'gold', moved(lathe([(0.56, 0.0), (0.66, 0.03), (0.74, 0.1), (0.76, 0.2), (0.7, 0.27), (0.6, 0.3)], 40), (0, 0, -0.5), [('x', -np.pi / 2)]), at=at)
    fig.add('arm', 'gold', [bead((np.cos(a) * 0.73, np.sin(a) * 0.73, -0.64), 0.045, 5) for a in np.arange(16) / 16 * TAU], at=at)
    sleeve = lathe([(0.6, 0.1), (0.72, 0.6), (0.8, 1.6), (0.9, 3.4), (1.0, 6.0), (1.1, 16.2)], 60, ridge=lambda a, k: 1 + 0.03 * np.sin(a * 13 + k * 9) + 0.02 * np.sin(a * 7 - k * 16))
    fig.add('arm', 'cloth', moved(sleeve, (0, 0, -0.5), [('x', -np.pi / 2)]), at=at, wear=0, angle=180)
    splints = []
    for i in range(10):
        a = i / 10 * TAU

        def at_(u, v, a=a):
            q, z = a + (u - 0.5) * 0.46, 0.85 + v * 3.3
            r = 0.86 + 0.17 * v ** 0.8 + 0.05 * (1 - abs(u - 0.5) * 2)
            return np.cos(q) * r, np.sin(q) * r, -z
        splints.append(sheet(at_, 4, 7))
    fig.add('arm', 'lacquer', splints, at=at, thick=0.05, bevel=0.014)
    for z, r in ((1.15, 0.98), (2.3, 1.05), (3.5, 1.1)):
        fig.add('arm', 'gold', tube([(np.cos(a) * r, np.sin(a) * r, -z) for a in np.arange(36) / 36 * TAU], 0.05, 6, closed=True, flat=0.7), at=at)
        fig.add('arm', 'gold', [bead((np.cos(a) * (r + 0.03), np.sin(a) * (r + 0.03), -z), 0.06, 5) for a in np.arange(10) / 10 * TAU], at=at)
    return fig
