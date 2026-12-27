"""The constable: a wind-up policeman as tall as a house. Under the cap is a cream enamel face with a jaw on a hinge.
It has no badge, no crest and no letters, because it does not belong to any real police."""
import hand
from hand import ARM, SIZE, WRIST, begin, flesh, laid, pull as grip, resting, scaled, seams, skin
from kit import *
from samurai import strand


def button(at, r, turn=()):
    return moved(lathe([(0.001, 0.32), (0.55, 0.28), (0.72, 0.16), (0.86, 0.2), (1.0, 0.1), (0.98, -0.05)], 18), at, [('x', np.pi / 2), *turn], r)


def cap(fig):
    g, at = 'head', (0, 0, 0)
    # The band sits low on the forehead. The top is wider than the head and stands up at the front.
    lift = lambda a: 0.5 + 0.5 * np.cos(a)
    band = lambda u, v: A([np.sin(u * TAU) * (1.17 + 0.02 * v), 0.4 + v * 0.36, np.cos(u * TAU) * (1.17 + 0.02 * v) - 0.05])
    fig.add(g, 'lacquer', sheet(band, 72, 2, round_u=True), at=at, angle=60)
    piping = lambda y, r, t: tube([(np.sin(a) * r, y, np.cos(a) * r - 0.05) for a in np.arange(64) / 64 * TAU], t, 6, closed=True)
    fig.add(g, 'gold', [piping(0.41, 1.19, 0.035), piping(0.76, 1.205, 0.03)], at=at)

    def rim(a):
        return np.sin(a) * 1.66, 1.08 + 0.34 * lift(a) ** 1.4, np.cos(a) * (1.52 - 0.2 * lift(a) ** 2) - 0.02

    def side(u, v):
        a = u * TAU
        low, high = A([np.sin(a) * 1.19, 0.76, np.cos(a) * 1.19 - 0.05]), A(rim(a))
        out = low + (high - low) * v
        return out + A([np.sin(a), 0, np.cos(a)]) * (0.1 * np.sin(np.pi * v) + 0.014 * np.sin(a * 23) * np.sin(np.pi * v))

    def top(u, v):
        a, x = u * TAU, A(rim(u * TAU))
        middle = A([0, 1.42, 0.05])
        k = 1 - v
        return middle * k + x * v + A([0, 0.14 * np.sin(np.pi * min(1, k * 1.2)) * (0.8 + 0.4 * lift(a)) + 0.012 * np.sin(a * 5 + 1) * v * k * 4, 0])
    fig.add(g, 'serge', [sheet(side, 96, 8, round_u=True), sheet(top, 72, 10, round_u=True)], at=at, angle=180, wear=0.3)
    fig.add(g, 'gold', tube([rim(a) for a in np.arange(80) / 80 * TAU], 0.045, 7, closed=True), at=at, angle=180)
    # The peak, polished black, hangs low over the eyes.
    def peak(u, v):
        a = (u - 0.5) * 2.5
        out = 1.19 + v * (0.3 + 0.16 * np.cos(a * 1.25))
        return np.sin(a) * out, 0.45 - 0.12 * v - 0.16 * v * (1 - np.cos(a * 1.1)) + 0.03 * np.sin(np.pi * v), np.cos(a) * out - 0.05
    fig.add(g, 'lacquer', sheet(peak, 44, 7), at=at, thick=0.055, bevel=0.016)
    fig.add(g, 'gold', tube([A(peak(u, 1.0)) for u in np.linspace(0, 1, 44)], 0.034, 6), at=at)
    # A cord over the peak, with a button at each end.
    chin = [A(peak(u, 0.02)) + A([0, 0.075, 0.03]) for u in np.linspace(0.02, 0.98, 60)]
    twist = [tube([p + A([0, np.sin(k * 0.95 + s) * 0.03, np.cos(k * 0.95 + s) * 0.03]) for k, p in enumerate(chin)], 0.032, 5) for s in (0, np.pi)]
    fig.add(g, 'gold', twist, at=at, angle=180)
    for s in (1, -1):
        fig.add(g, 'gold', button((s * 1.13, 0.53, 0.32), 0.13, [('y', s * 1.2)]), at=at)
    # Where a badge would be there is a lamp. The game lights the glass.
    lamp = moved(lathe([(0.001, -0.02), (0.29, -0.02), (0.3, 0.06), (0.35, 0.1), (0.41, 0.07), (0.43, -0.02), (0.4, -0.2), (0.001, -0.2)][::-1], 44), (0, 0.98, 1.4), [('x', np.pi / 2)])
    fig.add(g, 'gold', lamp, at=at)
    fig.add(g, 'gold', [bead((np.sin(a) * 0.36, 0.98 + np.cos(a) * 0.36, 1.51), 0.026, 5) for a in np.arange(12) / 12 * TAU], at=at)


def face(fig):
    at = (0, 0, 0)
    pair = lambda make: [make(1), make(-1)]
    sockets = pair(lambda s: ball((s * 0.44, 0.0, 1.05), (0.4, 0.36, 0.5)))
    skull = melt(0.2, ball((0, -0.12, 0.0), (1.05, 1.1, 1.0)), *pair(lambda s: ball((s * 0.6, -0.42, 0.72), (0.34, 0.26, 0.3))))
    nose = melt(0.1, bent([(0, 0.25, 1.0), (0, -0.08, 1.14), (0, -0.26, 1.34)], [0.1, 0.11, 0.2]), *pair(lambda s: ball((s * 0.17, -0.3, 1.18), (0.12, 0.1, 0.13))))
    skull = carve(0.05, melt(0.1, skull, nose), *sockets)
    for s in (1, -1):
        ring = [(s * 0.44 + np.cos(a) * 0.4, np.sin(a) * 0.365, 0.985 - 0.3 * max(0, abs(s * 0.44 + np.cos(a) * 0.4) - 0.3)) for a in np.linspace(0, TAU, 21)]
        skull = melt(0.04, skull, bent(ring, [0.042] * 21))
    # The mouth is a slot with straight sides, as on a nutcracker. The jaw slides down inside it.
    slot = slab((0, -1.06, 0.95), (0.5, 0.42, 0.7), 0.05)
    upper = carve(0.025, skull, slot, lambda p: p[:, 1] + 1.12)
    line = lambda p: 0.03 * np.exp(-(np.abs(np.abs(p[:, 0]) - 0.56) / 0.016) ** 2) * (p[:, 1] < -0.62) + 0.03 * np.exp(-((p[:, 1] - 0.36) / 0.018) ** 2)
    fig.add('head', 'enamel', mould(lambda p: upper(p) + line(p), (-1.2, -1.2, -0.25), (1.2, 0.5, 1.7), 0.026), at=at, tris=5200, angle=180, wear=0.9)
    jaw = melt(0.12, slab((0, -1.18, 0.62), (0.47, 0.32, 0.4), 0.1), ball((0, -1.28, 0.93), (0.26, 0.19, 0.2)))
    jaw = carve(0.03, jaw, ball((0, -0.78, 0.7), (0.42, 0.2, 0.5)))
    fig.add('jaw', 'enamel', mould(jaw, (-0.65, -1.7, 0.0), (0.65, -0.75, 1.3), 0.026), at=at, tris=1700, angle=180, wear=0.9)
    # Big square teeth.
    tooth = lambda x, y, z, h: moved(finishable(0.062, h, 0.045), (x, y, z))
    fig.add('head', 'enamel', [tooth((i - 2.5) * 0.142, -0.72, 0.99 - ((i - 2.5) * 0.142) ** 2 * 0.5, 0.1) for i in range(6)], at=at, angle=30, wear=0.2)
    fig.add('jaw', 'enamel', [tooth((i - 2.5) * 0.138, -0.93, 0.95 - ((i - 2.5) * 0.138) ** 2 * 0.5, 0.09) for i in range(6)], at=at, angle=30, wear=0.2)
    # Rivets, cheek discs, and round brass ears with a screw through them.
    fig.add('head', 'gold', both(heap([bead((0.97 - 0.02 * i, -0.2 - i * 0.2, 0.42 + i * 0.03), 0.036, 6) for i in range(4)])), at=at)
    ear = heap([moved(lathe([(0.001, 0.2), (0.14, 0.2), (0.16, 0.12), (0.27, 0.12), (0.3, 0.05), (0.28, -0.1)], 26), (1.02, -0.12, 0.1), [('z', -np.pi / 2)]), moved(tube([(-0.12, 0, 0), (0.12, 0, 0)], 0.03, 5), (1.24, -0.12, 0.1), [('x', 0.5), ('y', np.pi / 2)])])
    fig.add('head', 'gold', both(ear), at=at)
    # Brush hair: a moustache like a broom, side whiskers, and the brows.
    roll = np.random.default_rng(11)
    tache = []
    for i in range(34):
        k, j = i / 33, roll.normal(0, 0.02, 4)
        x = 0.04 + k * 0.44
        for d in (0, 0.07):
            tache.append(strand([(x * 0.75, -0.46 - 0.02 * k + d * 0.4, 1.27 - x * 0.3 - d), (x + 0.06 + j[0], -0.5 - k * 0.03, 1.4 - x * 0.42 - d), (x + 0.16 + 0.17 * k + j[1], -0.72 + 0.05 * k + j[2] - d * 0.3, 1.31 - x * 0.52 - d), (x + 0.2 + 0.32 * k + j[1], -0.86 + 0.22 * k ** 2 + j[3], 1.18 - x * 0.62 - d)], 0.047, 6, 5))
    fig.add('head', 'bristle', both(heap(tache)), at=at, wear=0, angle=180)
    side = []
    for i in range(16):
        k, j = i / 15, roll.normal(0, 0.02, 3)
        side.append(strand([(0.97, 0.25 - k * 0.8, 0.42 + j[0]), (1.08, 0.12 - k * 0.82, 0.5 + j[0]), (1.05 + j[1], -0.1 - k * 0.84, 0.52 + j[2]), (0.98, -0.26 - k * 0.8, 0.5)], 0.06, 6, 5))
    fig.add('head', 'bristle', both(heap(side)), at=at, wear=0, angle=180)
    for s, group in ((1, 'browR'), (-1, 'browL')):
        here, tuft = (s * 0.45, 0.27, 1.08), []
        for i in range(17):
            k, j = i / 16, roll.normal(0, 0.014, 3)
            x = -0.38 + k * 0.62
            tuft.append(strand([(x, -0.09 + 0.1 * k, 0.12 - k * k * 0.12), (x + 0.03, 0.0 + 0.09 * k + j[0], 0.21 - k * k * 0.14), (x + 0.13, 0.07 + 0.07 * k + j[1], 0.17 - k * k * 0.2), (x + 0.24, 0.07 + 0.03 * k + j[2], 0.06 - k * k * 0.28)], 0.062, 6, 5))
        brow = heap(tuft)
        fig.add(group, 'bristle', brow if s > 0 else mirrored(brow), at=here, wear=0, angle=180)


def finishable(x, y, z):
    """A block with cut corners."""
    c = 0.25
    v, f = [], []
    ring = [(-1, -1 + c), (-1, 1 - c), (-1 + c, 1), (1 - c, 1), (1, 1 - c), (1, -1 + c), (1 - c, -1), (-1 + c, -1)]
    for d in (-1, 1):
        v += [(a * x, b * y, d * z) for a, b in ring]
    f = [tuple(range(8)), tuple(range(15, 7, -1))] + [(k, 8 + k, 8 + (k + 1) % 8, (k + 1) % 8) for k in range(8)]
    return A(v), f


def head():
    fig = Figure('constable', 0.9)
    cap(fig)
    face(fig)
    return fig


def body():
    """A buttoned-up coat, two epaulettes and two white gloves on the wall."""
    fig = Figure('constable-body', 1.0)
    g, at = 'shoulders', (0, 0, 0)
    pair = lambda make: [make(1), make(-1)]
    coat = melt(0.5, ball((0, -3.0, -0.35), (1.85, 1.75, 1.2)), *pair(lambda s: ball((s * 1.55, -1.95, -0.5), (0.85, 0.72, 0.75))))
    coat = creased(coat, lambda p: 0.045 * np.sin(p[:, 1] * 5 + np.abs(p[:, 0]) * 3 + ripple(p, 0.6) * 2) * ease(0.6, 1.4, np.abs(p[:, 0])) + 0.05 * np.exp(-((p[:, 0] - 0.34) / 0.05) ** 2) * (p[:, 2] > 0))
    fig.add(g, 'serge', mould(coat, (-2.7, -4.4, -1.7), (2.7, -1.0, 1.4), 0.075), at=at, tris=2600, angle=180, wear=0)
    # A stiff collar, open just enough for a brass hook.
    collar = lambda u, v: A([np.sin((u - 0.5) * 6.0) * (0.98 + 0.12 * (1 - v)), -1.62 + v * 0.5 + 0.06 * np.cos((u - 0.5) * 6.0), np.cos((u - 0.5) * 6.0) * (0.95 + 0.1 * (1 - v)) - 0.08])
    fig.add(g, 'serge', sheet(collar, 48, 4), at=at, thick=0.07, bevel=0.02, angle=60)
    fig.add(g, 'gold', [tube([collar(u, v) + A([0, 0.0, 0.0]) for u in np.linspace(0, 1, 50)], 0.032, 5) for v in (0.0, 1.0)], at=at, angle=180)
    f = lambda q: float(coat(A([q]))[0])

    def front(x, y):
        z = 1.6
        for _ in range(30):
            z -= f((x, y, z)) * 0.7
        return x, y, z
    fig.add(g, 'gold', [button(A(front(s * (0.62 - i * 0.05), -1.95 - i * 0.42)) + A([0, 0, 0.03]), 0.15, [('y', s * 0.3)]) for s in (1, -1) for i in range(4)], at=at)
    # A whistle on a chain.
    links = through([front(-0.55, -1.95), front(-0.95, -2.35), front(-1.25, -2.2)], 26)
    fig.add(g, 'gold', [moved(tube([(np.sin(a) * 0.05, np.cos(a) * 0.075, 0) for a in np.arange(10) / 10 * TAU], 0.016, 4, closed=True), p + A([0, 0, 0.05]), [('y', (i % 2) * 1.4), ('z', 0.9)]) for i, p in enumerate(links)], at=at)
    for s in (1, -1):
        turn = [('y', s * 0.25), ('z', -s * 0.3)]
        pad = lathe([(0.001, 0.13), (0.42, 0.12), (0.56, 0.06), (0.6, 0.0), (0.56, -0.05), (0.001, -0.05)], 40)
        fig.add(g, 'serge', moved(pad, (s * 1.72, -1.27, -0.4), turn, (1.15, 1, 1)), at=at, angle=50)
        fig.add(g, 'gold', moved(tube([(np.sin(a) * 0.6, 0.0, np.cos(a) * 0.6) for a in np.arange(40) / 40 * TAU], 0.06, 7, closed=True), (s * 1.72, -1.27, -0.4), turn, (1.15, 1, 1)), at=at, angle=180)
        fringe = [tube([(np.sin(a) * 0.62, -0.02, np.cos(a) * 0.62), (np.sin(a) * 0.68, -0.18, np.cos(a) * 0.68), (np.sin(a) * 0.68, -0.46, np.cos(a) * 0.68)], [0.034, 0.042, 0.036], 5) for a in np.arange(46) / 46 * TAU]
        fig.add(g, 'gold', moved(heap(fringe), (s * 1.72, -1.27, -0.4), turn, (1.15, 1, 1)), at=at, angle=180, wear=0.4)
        fig.add(g, 'gold', button((s * 1.35, -1.08, -0.1), 0.13, [('x', -1.2)]), at=at)
    for s, name in ((1, 'handR'), (-1, 'handL')):
        here = (s * 1.72, -0.94, 1.1)
        shape, dirt, place = resting(0.86, -s)
        fig.add(name, 'kid', shape, at=here, tris=1700, soft=0.12, angle=180, wear=0.3, tag=lambda co, dirt=dirt: np.minimum(dirt(co), 0.3))
        points(fig, name, here, place)
        lay = lambda shape, s=s: moved(shape, (s * 0.05, 0.12, -0.36), [('x', -1.2)])
        fig.add(name, 'serge', lay(lathe([(0.44, 0.02), (0.6, 0.05), (0.63, 0.35), (0.6, 0.38), (0.66, 0.7), (0.8, 1.3)], 44, ridge=lambda a, k: 1 + 0.03 * np.sin(a * 7 + k * 4) * ease(0.6, 0.8, k))), at=here, wear=0, angle=60)
        fig.add(name, 'gold', [lay(tube([(np.sin(a) * r, y, np.cos(a) * r) for a in np.arange(36) / 36 * TAU], 0.035, 5, closed=True)) for y, r in ((0.06, 0.61), (0.35, 0.64))], at=here, angle=180)
    return fig


def points(fig, group, at=(0, 0, 0), place=lambda s: s):
    """Three raised seams on the back of a dress glove, and a pearl button at the wrist."""
    f, out = flesh(), []
    for x0, y0, x1, y1 in ((-1.75, 2.0, -1.1, -2.6), (0.0, 2.6, 0.0, -2.8), (1.8, 2.2, 1.1, -2.6)):
        v = A([(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, -2.4) for k in np.linspace(0, 1, 16)])
        for _ in range(8):
            v = v - f(v)[:, None] * slope(f, v, 0.05) * 0.9
        out.append(tube(v + slope(f, v, 0.05) * 0.03, 0.17 * np.sin(np.linspace(0.12, np.pi - 0.12, 16)) ** 0.5, 7, flat=0.9))
    fig.add(group, 'kid', place(scaled(heap(out))), at=at, angle=180, wear=0, soft=0.1)
    b = A([[0, -4.6, -2.6]])
    for _ in range(8):
        b = b - f(b)[:, None] * slope(f, b, 0.05) * 0.9
    fig.add(group, 'gold', place(scaled(bead(b[0] + A([0, 0, -0.1]), (0.5, 0.5, 0.26), 14))), at=at)


def glove():
    """The hand that comes through the gate: a white glove in a blue sleeve."""
    fig = begin('constable-hand')
    v, f = skin()
    weigh = lambda co: grip(co / SIZE)
    fig.add('skin', 'kid', (v * SIZE, f), tris=12600, soft=0.12, angle=180, wear=0.3, tag=lambda co: np.minimum(hand.stain(co / SIZE), 0.34), skin=weigh)
    fig.add('skin', 'thread', scaled(seams()), soft=0.2, angle=180, wear=0, skin=weigh)
    points(fig, 'fist')
    turn = [('x', -np.pi / 2)]
    ring = lambda r, y, t, n=40: tube([(np.sin(a) * r, y, np.cos(a) * r) for a in np.arange(n) / n * TAU], t, 6, closed=True)
    # The glove ends in a rolled edge, then a white shirt cuff, then the coat with its braid and buttons.
    fig.add('arm', 'kid', laid(moved(lathe([(0.38, -0.2), (0.45, -0.1), (0.5, 0.05), (0.53, 0.14), (0.5, 0.18), (0.46, 0.16)], 40), turn=turn)), angle=180, wear=0)
    fig.add('arm', 'linen', laid(moved(lathe([(0.44, 0.12), (0.56, 0.14), (0.6, 0.2), (0.6, 0.5)], 40), turn=turn)), angle=50, wear=0)
    pleat = lambda a, k: 1 + (0.03 * np.sin(a * 7 + k * 16) + 0.025 * np.sin(a * 4 - k * 27) + 0.012 * np.sin(a * 15 + k * 33)) * ease(0.3, 0.42, k)
    sleeve = [(0.6, 0.36), (0.74, 0.37), (0.79, 0.42), (0.81, 0.9), (0.83, 1.32), (0.8, 1.38), (0.78, 1.4), (0.82, 1.7), (0.86, 2.1), (0.84, 2.5), (0.92, 3.0), (0.96, 4.4), (1.02, 7.0), (1.08, 16.2)]
    fig.add('arm', 'serge', laid(moved(lathe(sleeve, 72, ridge=pleat), turn=turn)), angle=60, wear=0.2)
    fig.add('arm', 'gold', laid(moved(heap([ring(0.8, 0.46, 0.04), ring(0.825, 1.02, 0.03), ring(0.83, 1.14, 0.03), ring(0.835, 1.26, 0.03)]), turn=turn)), angle=180)
    on = []
    for k in range(4):
        for a in (0.35, 2.4, -1.9):
            y = 1.66 + k * 0.42
            r = np.interp(y, [q[1] for q in sleeve], [q[0] for q in sleeve]) + 0.02
            on.append(moved(lathe([(0.001, 0.05), (0.07, 0.045), (0.09, 0.03), (0.115, 0.035), (0.125, 0.0)], 16), (np.sin(a) * r, y, np.cos(a) * r), [('x', np.pi / 2), ('y', a)]))
    fig.add('arm', 'gold', laid(moved(heap(on), turn=turn)))
    return fig
