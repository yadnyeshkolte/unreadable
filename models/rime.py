"""The ice giant: a head of old ice in a crown of splinters, shoulders of black rock with snow on them.
Its flats and edges come from cutting the clay down to few triangles and leaving every edge hard."""
import hand
from hand import DIGITS, SIZE, WRIST, arm, begin, flesh, laid, pull as grip, resting, scaled, skin, strapped
from kit import *


def splinter(root, tip, wide, roll, bend=0.0, sides=5):
    """One long crystal: a crooked prism that ends in a point cut at a slant."""
    a, b = A(root, float), A(tip, float)
    way = (b - a) / np.linalg.norm(b - a)
    side = np.cross(way, [0.3, 0.1, 1.0])
    side /= np.linalg.norm(side)
    up = np.cross(way, side)
    turn, r = roll.uniform(0, TAU), roll.uniform(0.75, 1.15, sides)
    v = []
    for t, k in ((0, 0.9), (0.45, 1.0), (0.78, 0.72)):
        mid = a + (b - a) * t + up * bend * np.sin(t * np.pi / 2)
        for i in range(sides):
            q = turn + i / sides * TAU
            lift = way * (roll.uniform(-0.12, 0.12) if t > 0.5 else 0) * wide
            v.append(mid + (side * np.cos(q) + up * np.sin(q)) * wide * k * r[i] + lift)
    v.append(b + up * bend)
    f = [(j * sides + i, j * sides + (i + 1) % sides, (j + 1) * sides + (i + 1) % sides, (j + 1) * sides + i) for j in range(2) for i in range(sides)]
    f += [(2 * sides + i, 2 * sides + (i + 1) % sides, 3 * sides) for i in range(sides)] + [tuple(range(sides))[::-1]]
    return A(v), f


def icicle(at, long, wide, roll, lean=0.0):
    n = 6
    at = A(at, float)
    pts = [at + A([lean * k * k + roll.normal(0, 0.012), -long * k, 0.05 * long * np.sin(k * 3)]) for k in np.linspace(0, 1, n)]
    r = [wide * (1 - k) ** 0.75 * (1 + 0.16 * np.sin(k * 26)) + 0.004 for k in np.linspace(0, 1, n)]
    return tube(pts, r, 6)


def crag(f, deep, size, seed=0.0):
    """Broken surface: broad steps with sharp edges."""
    def folds(p):
        a = ripple(p, size, seed) + 0.5 * ripple(p, size * 0.45, seed + 3)
        return deep * (np.round(a * 2.2) / 2.2 * 0.65 + a * 0.35)
    return creased(f, folds)


def head():
    fig = Figure('rime', 0.9)
    at, roll = (0, 0, 0), np.random.default_rng(23)
    pair = lambda make: [make(1), make(-1)]
    # A skull of black rock. The cold burns behind it, and shows through the slits of the eyes and between the teeth.
    slits = pair(lambda s: turned(ball((s * 0.46, -0.03, 1.05), (0.38, 0.18, 0.62)), (s * 0.45, -0.02, 0), 'z', s * 0.34))
    hollows = pair(lambda s: turned(ball((s * 0.48, 0.0, 1.36), (0.52, 0.32, 0.4)), (s * 0.45, 0, 0), 'z', s * 0.34))
    skull = melt(0.16, ball((0, 0.08, -0.05), (1.08, 1.2, 1.0)), *pair(lambda s: rod((s * 0.42, -0.36, 1.02), (s * 0.98, -0.1, 0.5), 0.23, 0.2)), *pair(lambda s: bent([(0, 0.2, 1.18), (s * 0.45, 0.4, 1.1), (s * 1.0, 0.68, 0.55)], [0.16, 0.17, 0.14])))
    # No nose, only the hole where one would be.
    bridge = bent([(0, 0.3, 1.14), (0, 0.02, 1.25), (0, -0.14, 1.27)], [0.12, 0.1, 0.07])
    skull = carve(0.08, melt(0.08, skull, bridge), *hollows, *pair(lambda s: turned(ball((s * 0.1, -0.33, 1.3), (0.085, 0.16, 0.3)), (s * 0.1, -0.33, 0), 'z', s * 0.35)), *pair(lambda s: ball((s * 0.92, -0.68, 0.9), (0.3, 0.32, 0.34))))
    lip = bent([(-0.78, -0.72, 0.72), (-0.42, -0.6, 1.0), (0, -0.56, 1.13), (0.42, -0.6, 1.0), (0.78, -0.72, 0.72)], [0.09, 0.11, 0.12, 0.11, 0.09])
    upper = carve(0.04, crag(melt(0.1, skull, lip), 0.05, 0.3), *slits, lambda p: p[:, 1] + 0.64 + 0.28 * p[:, 0] ** 2)
    upper = carve(0.05, upper, ball((0, -0.88, 0.62), (0.58, 0.3, 0.4)))
    fig.add('head', 'crag', mould(upper, (-1.4, -1.2, -1.2), (1.4, 1.5, 1.75), 0.032), at=at, tris=4200, angle=24)
    chin = melt(0.12, ball((0, -0.4, -0.02), (0.98, 1.1, 0.94)), ball((0, -1.3, 0.8), (0.3, 0.24, 0.28)), *pair(lambda s: rod((s * 0.3, -1.24, 0.84), (s * 0.88, -0.84, 0.36), 0.2, 0.17)))
    chin = carve(0.04, crag(chin, 0.05, 0.3, 2.0), lambda p: -(p[:, 1] + 0.93 - 0.3 * p[:, 0] ** 2))
    chin = carve(0.05, chin, ball((0, -0.8, 0.66), (0.56, 0.24, 0.44)))
    fig.add('jaw', 'crag', mould(chin, (-1.25, -1.7, -0.6), (1.25, -0.55, 1.4), 0.032), at=at, tris=1700, angle=24)
    # Teeth like broken glass.
    fig.add('head', 'spire', [icicle(((i - 4) * 0.12, -0.58 - abs(i - 4) * 0.02, 1.06 - ((i - 4) * 0.12) ** 2 * 0.8), (0.34 if i in (1, 7) else 0.2) + 0.06 * (i % 2), 0.055, roll) for i in range(9)], at=at, angle=30, wear=0)
    fig.add('jaw', 'spire', [moved(icicle((0, 0, 0), 0.34 if i in (1, 6) else 0.18, 0.055, roll), ((i - 3.5) * 0.125, -1.0, 1.02 - ((i - 3.5) * 0.125) ** 2 * 0.8), [('x', np.pi)]) for i in range(8)], at=at, angle=30, wear=0)
    # The beard is a frozen waterfall: long in the middle and combed back by the wind at the sides.
    beard = []
    for i in range(76):
        x = roll.uniform(-0.92, 0.92)
        row = roll.uniform(0, 1)
        long = (1.55 - abs(x) * 0.95) * roll.uniform(0.6, 1.05)
        beard.append(icicle((x, -1.06 - 0.12 * row + abs(x) * 0.34, 1.05 - x * x * 0.75 - row * 0.3), long, 0.062 * roll.uniform(0.7, 1.3), roll, lean=x * 0.16))
    fig.add('jaw', 'frost', beard, at=at, angle=32, wear=0)
    # Rime along the brow, where snow would settle.
    snow = []
    for s in (1, -1):
        for i in range(15):
            k = i / 14
            root = A([s * (0.12 + k * 0.88), 0.36 + k * 0.36, 1.3 - k * k * 0.72])
            snow.append(splinter(root, root + A([s * (0.12 + 0.2 * k), 0.2 + roll.uniform(0, 0.16), 0.04]), roll.uniform(0.05, 0.085), roll))
    fig.add('head', 'frost', snow, at=at, angle=24, wear=0)
    # An eye of clear ice in the forehead, held by splinters. The game shows there what the giant is thinking of.
    fig.add('head', 'spire', [splinter((np.sin(a) * 0.42, 0.98 + np.cos(a) * 0.42, 1.1), (np.sin(a) * 0.62, 0.98 + np.cos(a) * 0.62, 1.42), 0.11, roll) for a in (np.arange(11) + 0.5) / 11 * TAU], at=at, angle=20, wear=0)
    fig.add('head', 'crag', moved(lathe([(0.001, 0.05), (0.4, 0.05), (0.52, 0.0), (0.6, -0.2), (0.62, -0.5)], 14), (0, 0.98, 1.18), [('x', np.pi / 2)]), at=at, angle=24)
    # The crown was never made by anybody: splinters that grew out of its head, tallest in the middle.
    crown = []
    for i in range(27):
        # Two rows. A few splinters are far bigger than the rest, and no two lean the same way.
        back, a = i % 2, ((i + 0.5) / 27 - 0.5) * 3.9 + roll.normal(0, 0.07)
        great = i in (4, 9, 13, 17, 22)
        tall = (1.2 + 0.45 * np.cos(a) if great else roll.uniform(0.35, 0.85)) * (1 - 0.1 * back)
        root = A([np.sin(a) * (1.0 - 0.18 * back), 0.62 + 0.12 * back, np.cos(a) * (0.84 - 0.3 * back) - 0.05])
        out = A([np.sin(a) * roll.uniform(0.35, 0.95) + roll.normal(0, 0.1), 1.0, np.cos(a) * 0.2 - 0.12])
        crown.append(splinter(root, root + out * tall, 0.27 if great else roll.uniform(0.08, 0.17), roll))
    for s in (1, -1):
        for j, (rise, long) in enumerate(((0.35, 0.95), (0.05, 0.75), (0.72, 0.9))):
            root = A([s * 1.0, 0.42 - j * 0.16, -0.05 - j * 0.12])
            crown.append(splinter(root, root + A([s * 0.95, rise, -0.12]) * long, 0.15, roll, 0.05))
    fig.add('head', 'spire', crown, at=at, angle=20, wear=0)
    lumps = [splinter((np.sin(a) * 1.02, 0.5, np.cos(a) * 0.98 - 0.08), (np.sin(a) * 1.2, 0.86 + 0.1 * np.sin(a * 9), np.cos(a) * 1.12 - 0.08), 0.17, roll) for a in np.linspace(-1.7, 1.7, 13)]
    fig.add('head', 'glacier', lumps, at=at, angle=24, wear=0)
    # Brows: slabs of black rock with frost on the edges.
    for s, group in ((1, 'browR'), (-1, 'browL')):
        slab_ = bent([(-0.4, -0.18, 0.2), (-0.1, -0.04, 0.17), (0.22, 0.12, 0.02), (0.54, 0.28, -0.26)], [0.08, 0.12, 0.1, 0.04])
        shape = mould(crag(slab_, 0.05, 0.13, 5.0), (-0.65, -0.35, -0.45), (0.7, 0.4, 0.45), 0.026)
        fig.add(group, 'crag', shape if s > 0 else mirrored(shape), at=(s * 0.45, 0.27, 1.08), tris=260, angle=22)
    return fig


def spikes(fig, group, at=(0, 0, 0), place=lambda s: s, seed=5):
    """Splinters over the knuckles and the back of the hand, in centimetres of an ordinary hand."""
    roll, out = np.random.default_rng(seed), []
    for d in DIGITS[:4]:
        for off, long in ((0.0, 3.0), (-1.7, 2.2), (-3.4, 1.7)):
            root = d.at[0] + A([roll.uniform(-0.4, 0.4), off, -0.75])
            out.append(splinter(root, root + A([roll.uniform(-0.5, 0.5), 1.1, -1.0]) * long * roll.uniform(0.7, 1.05), roll.uniform(0.5, 0.8), roll))
    fig.add(group, 'shard', place(scaled(heap(out))), at=at, angle=20, wear=0)


def crusted(shape, deep, size, seed):
    """The same broken surface, for clay that is a mesh already."""
    v, f = shape
    a = ripple(v, size, seed) + 0.5 * ripple(v, size * 0.45, seed + 3)
    mid = v.mean(0)
    way = v - mid
    return v + way / np.linalg.norm(way, axis=1)[:, None] * (deep * (np.round(a * 2.2) / 2.2 * 0.65 + a * 0.35))[:, None], f


def cracked(v):
    """The glove's shape, broken into flats."""
    a = ripple(v, 1.5, 4.0) + 0.6 * ripple(v, 0.7, 1.0)
    return v + slope(flesh(), v, 0.08) * (np.round(a * 2) / 2 * 0.16)[:, None]


def fist():
    """The hand that comes through the gate."""
    fig = begin('rime-hand')
    v, f = skin()
    weigh = lambda co: grip(co / SIZE)
    fig.add('skin', 'ice', (cracked(v) * SIZE, f), tris=5200, soft=0.12, angle=26, wear=0, skin=weigh)
    spikes(fig, 'fist')
    # The arm: ice at the wrist, then rock, held together by iron.
    roll = np.random.default_rng(31)
    line = [(0, 0, 0.1), (0, 0.0, -0.4), (0, 0, -1.4), (0, 0, -3.4), (0, 0, -8), (0, 0, -16.2)]
    arm = crag(bent(line, [0.36, 0.56, 0.8, 0.92, 1.0, 1.08]), 0.09, 0.42, 7.0)
    near = mould(lambda p: np.maximum(arm(p), -(p[:, 2] + 3.6)), (-1.4, -1.4, -3.8), (1.4, 1.4, 0.8), 0.05)
    far = mould(lambda p: np.maximum(arm(p), p[:, 2] + 3.4), (-1.4, -1.4, -17.2), (1.4, 1.4, -3.2), 0.13)
    fig.add('arm', 'basalt', at=WRIST * SIZE, shape=laid(near), tris=2200, angle=24)
    fig.add('arm', 'basalt', at=WRIST * SIZE, shape=laid(far), tris=900, angle=24)
    ice = [splinter((np.sin(a) * 0.45, np.cos(a) * 0.45, 0.15), (np.sin(a) * (0.86 + 0.2 * (i % 2)), np.cos(a) * (0.86 + 0.2 * (i % 2)), -0.75 - 0.5 * roll.uniform(0, 1)), roll.uniform(0.13, 0.22), roll) for i, a in enumerate(np.arange(15) / 15 * TAU)]
    ice += [splinter((np.sin(a) * 0.8, np.cos(a) * 0.8, z), (np.sin(a) * 1.35, np.cos(a) * 1.35, z - 0.75), roll.uniform(0.12, 0.2), roll) for a, z in ((0.2, -1.5), (1.1, -2.1), (-0.8, -1.9), (2.6, -1.7), (-2.0, -2.3), (0.5, -2.9), (-0.3, -3.2))]
    fig.add('arm', 'shard', at=WRIST * SIZE, shape=laid(heap(ice)), angle=20, wear=0)
    band = lambda z, r: [tube([(np.sin(a) * r * (1 + 0.02 * np.sin(a * 5)), np.cos(a) * r, z + d) for a in np.arange(26) / 26 * TAU], 0.075, 5, closed=True, flat=0.7) for d in (-0.09, 0.09)]
    fig.add('arm', 'chain', at=WRIST * SIZE, shape=laid(heap([*band(-1.25, 0.9), *band(-2.6, 0.99)])), angle=60, wear=0.8)
    return fig


def body():
    """Two shoulders like hills, with snow on top, and two hands on the wall."""
    fig = Figure('rime-body', 1.0)
    g, at, roll = 'shoulders', (0, 0, 0), np.random.default_rng(2)
    pair = lambda make: [make(1), make(-1)]
    chest = melt(0.4, ball((0, -3.0, -0.4), (2.1, 1.75, 1.15)), *pair(lambda s: ball((s * 2.05, -1.6, -0.85), (1.05, 0.9, 0.9))), rod((0, -1.8, -0.2), (0, -0.7, -0.2), 0.95, 0.8))
    fig.add(g, 'crag', mould(crag(chest, 0.2, 0.62, 1.0), (-3.4, -4.4, -2.0), (3.4, -0.3, 1.3), 0.08), at=at, tris=2600, angle=24)
    # Ice has run down over the rock and frozen again.
    sheetice = carve(0.1, crag(lambda p: chest(p) - 0.05, 0.16, 0.5, 6.0), lambda p: p[:, 1] + 1.62 + 0.42 * np.sin(p[:, 0] * 4.2) + 0.2 * np.sin(p[:, 0] * 11) + 0.35 * p[:, 2])
    fig.add(g, 'glacier', mould(sheetice, (-3.4, -2.8, -2.0), (3.4, -0.3, 1.3), 0.08), at=at, tris=2000, angle=24, wear=0)
    out = []
    for s in (1, -1):
        for i in range(17):
            x, z = roll.uniform(1.3, 2.85), roll.uniform(-1.3, -0.3)
            root = A([s * x, -1.0 - 0.45 * (x - 2.0) ** 2, z])
            tall = roll.uniform(0.6, 1.6) if i % 3 else roll.uniform(1.5, 2.0)
            out.append(splinter(root, root + A([s * (x - 1.2) * 0.42, 0.95, -0.15]) * tall, roll.uniform(0.1, 0.22), roll))
        for i in range(11):
            x = 0.85 + i * 0.16
            out.append(icicle((s * x, -1.9 - 0.1 * (i % 3), 0.42 - 0.1 * (x - 1.7) ** 2), roll.uniform(0.4, 0.95), 0.07, roll))
    fig.add(g, 'spire', out, at=at, angle=20, wear=0)
    # Links of a broken chain around the neck.
    links = through([(-1.35, -1.3, 0.35), (-0.8, -1.95, 0.75), (0, -2.3, 0.95), (0.8, -1.95, 0.75), (1.35, -1.3, 0.35)], 15)
    fig.add(g, 'chain', [moved(tube([(np.sin(a) * 0.12, np.cos(a) * 0.19, 0) for a in np.arange(14) / 14 * TAU], 0.05, 6, closed=True), p, [('y', (i % 2) * 1.45), ('z', np.sign(p[0]) * -0.6 * min(1, abs(p[0])) + np.pi / 2)]) for i, p in enumerate(links)], at=at, angle=180, wear=0.8)
    for s, name in ((1, 'handR'), (-1, 'handL')):
        here = (s * 1.72, -0.94, 1.1)
        shape, _, place = resting(0.86, -s)
        fig.add(name, 'glacier', shape, at=here, tris=2000, soft=0.12, angle=26, wear=0)
        spikes(fig, name, here, place, 5 + s)
        rock, line = arm(s, [0.4, 0.52, 0.66, 0.66, 0.7], 0.0)
        fig.add(name, 'crag', crusted(rock, 0.16, 0.42, 3.0 + s), at=here, tris=1500, angle=24)
        ring = strapped(line, 0.3, 0.301, 0.6, 0.6, np.pi)
        fig.add(name, 'chain', tube([ring(u, 0) for u in np.arange(26) / 26], 0.1, 6, closed=True), at=here, wear=0.8)
        # Splinters that grew out of the elbow.
        fig.add(name, 'spire', [splinter(line[2] + A([s * 0.1 * k, 0.3, -0.1 * k]), line[2] + A([s * (0.25 + 0.3 * k), 1.0 + 0.35 * (k % 2), -0.35 - 0.12 * k]), 0.16, roll) for k in range(4)], at=here, angle=20, wear=0)
    return fig
