"""The runner, seen mostly from behind. The feet stand at 0 and it runs towards -Z.

Under the clothes is a plain body with real proportions. The jacket and trousers are cut a little too big and left to
hang on it, so their folds are the ones cloth makes. Everything that bends shares one set of bones.
"""
import hand
from kit import *

# Joints at rest: arms held away from the body and elbows half bent, so sleeves and armpits have room.
PELVIS, SPINE, NECK = A([0, 1.72, 0]), A([0, 2.04, 0.03]), A([0, 2.86, 0.03])
side = lambda s, x, y, z: A([s * x, y, z])
HIP = lambda s: side(s, 0.16, 1.67, 0.0)
KNEE = lambda s: side(s, 0.2, 0.93, -0.06)
ANKLE = lambda s: side(s, 0.2, 0.19, 0.06)
ARM_OUT = np.radians(36)
SHOULDER = lambda s: side(s, 0.36, 2.68, 0.03)
ELBOW = lambda s: SHOULDER(s) + A([s * np.sin(ARM_OUT), -np.cos(ARM_OUT), 0]) * 0.52
FORE = lambda s: A([s * np.sin(ARM_OUT) * 0.85, -np.cos(ARM_OUT) * 0.85, -0.53])
WRIST = lambda s: ELBOW(s) + FORE(s) * 0.46
HEAD = A([0, 3.17, -0.015])


def unit(v):
    return A(v, float) / np.linalg.norm(v)


# What hangs on the runner's back swings on a bone of its own, after all the others.
GEAR = 30


def bones(gear, holder):
    """The pelvis, then each joint with a helper before it that turns half as far. The game has the same order.
    `gear` is where the thing on the back hangs from, and `holder` the bone that carries it."""
    out = [(-1, tuple(PELVIS), (1, 0, 0), 0)]

    def add(parent, at, hinge):
        out.append((parent, tuple(at), tuple(hinge), 1))
        out.append((parent, tuple(at), tuple(hinge), 0))
        return len(out) - 1
    chest = add(0, SPINE, (1, 0, 0))
    add(chest, NECK, (1, 0, 0))
    for s in (-1, 1):
        add(add(add(0, HIP(s), (1, 0, 0)), KNEE(s), (-1, 0, 0)), ANKLE(s), (1, 0, 0))
    for s in (-1, 1):
        hinge = (np.cos(ARM_OUT), s * np.sin(ARM_OUT), 0)
        add(add(add(chest, SHOULDER(s), (0, 0, -s)), ELBOW(s), hinge), WRIST(s), hinge)
    add(holder, gear, (1, 0, 0))
    return out


def split(w, frm, to, t, rows=slice(None)):
    """Hands part of one bone's pull on to the next, by way of the helper between them."""
    have = w[rows, frm].copy()
    w[rows, frm] = have * np.maximum(0, 1 - 2 * t)
    w[rows, to] = have * (1 - np.abs(2 * t - 1))
    w[rows, to + 1] = have * np.maximum(0, 2 * t - 1)


def pull(p, arms=True, legs=1.0):
    """How much each bone moves each point. `legs` below 1 lets a skirt follow the thighs only partly."""
    w = np.zeros((len(p), 29))
    w[:, 0] = 1
    # A hand held low is still part of the arm, so out there nothing belongs to the hips.
    split(w, 0, 1, np.where(arms & (np.abs(p[:, 0]) > 0.5), 1.0, ease(1.84, 2.3, p[:, 1])))
    split(w, 2, 3, ease(2.8, 2.98, p[:, 1]) * ease(0.3, 0.2, np.abs(p[:, 0])))
    for k, s in enumerate((-1, 1)):
        mine = np.where((p[:, 0] * s >= 0) & (p[:, 1] < 2.0))[0]
        q, n = p[mine], 5 + k * 6
        low = (HIP(s) + A([0, 0.02, 0]) - q)[:, 1]
        split(w, 0, n, ease(-0.16, 0.2, low) * legs * (0.55 + 0.45 * ease(0.0, 0.07, np.abs(q[:, 0]))), mine)
        if legs == 1.0:
            split(w, n + 1, n + 2, ease(-0.12, 0.12, KNEE(s)[1] - q[:, 1]), mine)
            split(w, n + 3, n + 4, ease(-0.05, 0.05, ANKLE(s)[1] - q[:, 1]), mine)
        if not arms:
            continue
        n = 17 + k * 6
        S, E, W = SHOULDER(s), ELBOW(s), WRIST(s)
        mine = np.where((p[:, 0] * s > 0.12) & (p[:, 1] > 1.4))[0]
        q = p[mine]
        to_arm = np.maximum(np.minimum(rod(S, E, 0.1)(q), rod(E, W, 0.08)(q)), 0) + 0.02
        to_body = np.maximum(chest(q), 0) + 0.02
        t = ease(-0.13, 0.16, (q - S) @ unit(E - S)) * ease(0.62, 0.3, to_arm / (to_arm + to_body))
        split(w, 2, n, t, mine)
        split(w, n + 1, n + 2, ease(-0.1, 0.1, (q - E) @ unit(unit(E - S) + unit(W - E))), mine)
        split(w, n + 3, n + 4, ease(-0.04, 0.05, (q - W) @ unit(W - E)), mine)
    return w


def stuck(bone):
    """For armour: moves with one bone only."""
    def f(p):
        w = np.zeros((len(p), GEAR + 1))
        w[:, bone] = 1
        return w
    return f


def grime(p):
    """Dust kicked up from below, and a few patches where cloth has been wet: how dirty each place is, up to 0.5."""
    return np.clip(ease(1.5, 0.15, p[:, 1]) * 0.42 * (0.65 + 0.5 * ripple(p, 0.12, 5.0)) + 0.24 * np.maximum(ripple(p, 0.3, 9.0), 0), 0, 0.5)


chest = melt(0.12, ball((0, 2.5, 0.01), (0.315, 0.3, 0.195)), ball((0, 2.17, 0.02), (0.225, 0.28, 0.155)))


def body(grow=0.0):
    """A runner's body: broad back, narrow waist, strong legs."""
    both_ = lambda make: [make(1), make(-1)]
    parts = [chest, ball((0, 1.8, 0.02), (0.25, 0.2, 0.175)), rod((0, 2.7, 0.05), (0, 3.0, 0.0), 0.1, 0.092)]
    parts += both_(lambda s: rod((s * 0.05, 2.95, 0.045), (s * 0.31, 2.76, 0.05), 0.062, 0.095))  # from the neck to the shoulders
    parts += both_(lambda s: ball((s * 0.14, 2.56, 0.12), (0.15, 0.18, 0.1)))  # shoulder blades
    parts += both_(lambda s: ball((s * 0.215, 2.38, 0.07), (0.1, 0.24, 0.105)))  # the broad muscles under the arms
    parts += both_(lambda s: ball((s * 0.13, 2.58, -0.1), (0.145, 0.12, 0.1)))
    parts += both_(lambda s: ball((s * 0.125, 1.7, 0.115), (0.14, 0.165, 0.14)))
    parts += both_(lambda s: ball(SHOULDER(s) + A([s * 0.035, -0.01, 0]), (0.135, 0.165, 0.145)))
    limbs = []
    for s in (1, -1):
        limbs.append(melt(0.08, rod(HIP(s), KNEE(s), 0.16, 0.098), rod(KNEE(s), ANKLE(s), 0.095, 0.058), ball((s * 0.2, 0.7, 0.075), (0.092, 0.19, 0.1)),
                          ball((s * 0.195, 1.36, -0.055), (0.115, 0.27, 0.115)), ball((s * 0.18, 1.34, 0.055), (0.105, 0.25, 0.1))))
        limbs.append(melt(0.05, rod(SHOULDER(s), ELBOW(s), 0.115, 0.085), rod(ELBOW(s), WRIST(s), 0.085, 0.055), ball(ELBOW(s) + FORE(s) * 0.13, 0.092)))
    f = melt(0.09, *parts, *limbs)
    return lambda p: f(p) - grow


def wound(gap, deep, start, way, tilt=2.0):
    """Bandage around a limb: each turn overlaps the one below, never quite evenly."""
    way = unit(way)
    a = unit(np.cross(way, [0, 0, 1.0]))
    b = np.cross(way, a)

    def f(p):
        q = p - start
        turn = np.arctan2(q @ a, q @ b) / TAU
        k = np.mod((q @ way) / gap + turn + 0.14 * np.sin((q @ a) * 17 + (q @ way) * 9), 1)
        return deep * (k - 0.5) - deep * 0.9 * (1 - ease(0, 0.14, k)) + ripple(p, 0.05) * deep * 0.15
    return f


def garments(fig, base):
    """The clothes that hang by themselves."""
    skinny = body()
    # Jacket: wide in the back, bloused over the belt and gathered under the elbow.
    arm = lambda s: melt(0.05, rod(SHOULDER(s), ELBOW(s), 0.158, 0.142), rod(ELBOW(s), ELBOW(s) + FORE(s) * 0.3, 0.138, 0.096))
    jacket = melt(0.1, body(0.036), arm(1), arm(-1), ball((0, 2.13, 0.03), (0.295, 0.22, 0.205)))
    cuff = lambda s: ELBOW(s) + FORE(s) * 0.24
    shape = sliced(mould(jacket, (-1.05, 1.7, -0.6), (1.05, 3.0, 0.5), 0.0225), ((0, 1.93, 0), (0, -1, 0), None), ((0, 2.95, 0.0), (0, 1, 0.12), None),
                   *[(cuff(s), tuple(FORE(s)), lambda c, s=s: c.x * s > 0.45) for s in (1, -1)])
    held = lambda p: np.maximum.reduce([ease(2.0, 1.95, p[:, 1]), ease(2.86, 2.92, p[:, 1]), *[ease(-0.045, -0.012, (p - cuff(s)) @ unit(FORE(s))) * (p[:, 0] * s > 0.45) for s in (1, -1)]])
    jacket = drape(shape, base, held, slack=0.17, stiff=0.3)
    fig.add('skin', 'robe', jacket, tris=6400, angle=180, wear=0.15, tag=grime, skin=pull)

    trousers(fig, base)

    # The skirts of the jacket, open at the sides and split behind.
    hips = melt(0.1, body(0.05), leg(1), leg(-1))
    for a0, a1 in ((-1.32, -0.05), (0.05, 1.32), (np.pi - 1.25, np.pi + 1.25)):
        def panel(u, v, a0=a0, a1=a1):
            a, y = a0 + (a1 - a0) * u, 1.97 - v * 0.5
            return hug(hips, y, a, 0.02 + 0.05 * v, far=0.5)
        grid = sheet(panel, 16, 13)
        cloth = drape((grid[0], grid[1]), base, lambda p: ease(1.9, 1.94, p[:, 1]), slack=0.05, frames=20)
        fig.add('skin', 'robe', cloth, thick=0.014, tris=700, angle=180, wear=0.5, tag=grime, skin=lambda p: pull(p, arms=False, legs=0.95))
    return jacket


def leg(s):
    return melt(0.05, rod(HIP(s) + A([s * 0.02, -0.1, 0.01]), KNEE(s) + A([0, 0.06, 0.0]), 0.184, 0.14), rod(KNEE(s) + A([0, 0.06, 0]), KNEE(s) + A([0, -0.2, 0.04]), 0.13, 0.102))


def trousers(fig, base, cloth='dusk'):
    """Loose on the thigh, tied under the knee."""
    # Two separate legs: where they touch, they must not become one skirt.
    apart = lambda p: np.where(p[:, 1] < 1.56, 0.045 * ease(1.56, 1.36, p[:, 1]) - np.abs(p[:, 0]), -1.0)
    shape = lambda p: np.maximum(np.where(p[:, 0] > 0, melt(0.1, body(0.035), leg(1))(p), melt(0.1, body(0.035), leg(-1))(p)), apart(p))
    shape = sliced(mould(shape, (-0.62, 0.6, -0.5), (0.62, 2.1, 0.5), 0.0225), ((0, 1.99, 0), (0, 1, 0), None), ((0, 0.75, 0), (0, -1, 0), None))
    held = lambda p: np.maximum(ease(1.86, 1.93, p[:, 1]), ease(0.8, 0.765, p[:, 1]))
    fig.add('skin', cloth, drape(shape, base, held, slack=0.12, stiff=0.3), tris=5000, angle=180, wear=0.1, tag=grime, skin=lambda p: pull(p, arms=False))


def number(fig, jacket, top=2.75, size=0.54, skin=pull):
    """A panel that lies on the back of the jacket. The game writes the streak on it."""
    tree = BVHTree.FromPolygons([Vector(p) for p in jacket[0]], [tuple(map(int, q)) for q in jacket[1]])

    def at(u, v):
        x, y = (u - 0.5) * size, top - v * size
        hit = tree.ray_cast(Vector((x, y, 1.0)), Vector((0, 0, -1)))[0]
        return A([x, y, (hit.z if hit else 0.2)])
    n = 14
    g = A([[at(i / n, j / n) for j in range(n + 1)] for i in range(n + 1)])
    # Sewn on, it bridges the small folds.
    for _ in range(3):
        h = g[..., 2].copy()
        h[1:-1, 1:-1] = np.maximum(h[1:-1, 1:-1], (g[:-2, 1:-1, 2] + g[2:, 1:-1, 2] + g[1:-1, :-2, 2] + g[1:-1, 2:, 2]) / 4)
        g[..., 2] = h
    v, f = g.reshape(-1, 3) + A([0, 0, 0.012]), sheet(lambda u, v: (u, v, 0), n, n)[1]
    fig.add('skin', 'number', (v, [q[::-1] for q in f]), angle=180, wear=0, skin=skin)


def sword(fig):
    bow = lambda k: 0.045 * np.sin(np.pi * k)
    lay = lambda shape: moved(shape, (0.03, 1.9, 0.335), [('z', -1.16), ('y', -0.06)], 0.86)
    on = stuck(GEAR)
    sheath = tube([(bow(k), -0.92 + k * 1.26, 0) for k in np.linspace(0, 1, 14)], 0.052, 12, flat=0.62)
    fig.add('skin', 'plate', lay(sheath), angle=50, skin=on)
    rings = [tube([(bow(k), -0.92 + k * 1.26, 0), (bow(k + d), -0.92 + (k + d) * 1.26, 0)], 0.059, 12, flat=0.65) for k, d in ((0.0, 0.06), (0.62, 0.03), (0.78, 0.03), (0.965, 0.035))]
    guard = lathe([(0.001, 0.36), (0.1, 0.36), (0.118, 0.372), (0.1, 0.385), (0.001, 0.385)], 24, ridge=lambda a, k: 1 + 0.08 * np.cos(a * 4))
    fig.add('skin', 'gold', [lay(s) for s in rings + [guard, bead((0, 0.885, 0), (0.044, 0.028, 0.032), 10)]], skin=on)
    grip = [tube([(0, y, 0) for y in np.linspace(0.385, 0.87, 24)], 0.038, 8, flat=0.7)]
    fig.add('skin', 'steel', [lay(s) for s in grip], angle=60, wear=0, skin=on)
    # Braid crossing over the grip, with little windows of ray skin between.
    braid = [tube([(np.sin(k * 21 * s) * 0.043, 0.39 + k * 0.475, np.cos(k * 21 * s) * 0.031) for k in np.linspace(0, 1, 30)], 0.0125, 3, flat=0.6) for s in (1, -1)]
    fig.add('skin', 'dusk', [lay(s) for s in braid], angle=180, wear=0, skin=on)
    knot = [tube(through([(0.03, 0.12, 0.03), (0.12, 0.03, 0.06), (0.1, -0.12, 0.07), (0.02, -0.08, 0.045)], 9), 0.013, 5), tube(through([(0.05, 0.1, 0.05), (0.13, -0.05, 0.08), (0.15, -0.24, 0.07)], 8), 0.012, 5), tube(through([(0.04, 0.09, 0.05), (0.09, -0.08, 0.09), (0.07, -0.27, 0.08)], 8), 0.012, 5)]
    fig.add('skin', 'cord', [lay(s) for s in knot], wear=0, angle=180, skin=on)


EYE = lambda s: HEAD + A([s * 0.077, 0.036, -0.2])


def socketed(face):
    """Room for two eyes, under a brow."""
    brow = [rod(HEAD + A([s * 0.03, 0.074, -0.236]), HEAD + A([s * 0.12, 0.078, -0.2]), 0.017, 0.014) for s in (1, -1)]
    return carve(0.016, melt(0.022, face, *brow), *[ball(EYE(s) + A([0, 0, -0.03]), (0.046, 0.029, 0.04)) for s in (1, -1)])


def eyes(fig):
    """A ball in each socket, looking ahead at the gates, with a lid that throws a little shade on it."""
    on = stuck(4)
    for s in (1, -1):
        c = EYE(s)
        fig.add('skin', 'linen', bead(c, (0.036, 0.036, 0.036), 14), angle=180, wear=0, skin=on)
        disc = lambda r, z: lathe([(0.0001, z), (r * 0.7, z - 0.0007), (r, z - 0.003)], 14)
        ahead = lambda shape: moved(shape, c + A([-s * 0.002, -0.002, 0]), [('x', -np.pi / 2)])
        fig.add('skin', 'plate', ahead(disc(0.0165, 0.0367)), angle=180, wear=0, skin=on)
        fig.add('skin', 'pupil', ahead(disc(0.0082, 0.0374)), angle=180, wear=0, skin=on)
        lid = lambda up: carve(0.003, ball(c, (0.0405, 0.0405, 0.0405)), (lambda p: p[:, 1] - c[1] - 0.012) if up else (lambda p: c[1] - 0.019 - p[:, 1]))
        fig.add('skin', 'skin', [mould(lid(up), c - 0.05, c + 0.05, 0.0062) for up in (True, False)], tris=260, angle=180, wear=0, skin=on)


def smaller(fig, first, by=0.92):
    """People are seven and a half heads tall. Everything added since `first` shrinks towards the neck."""
    neck = A([0, 2.9, 0.02])
    for part in fig.parts[first:]:
        part['co'] = neck + (part['co'] - neck) * by


def head(fig):
    """A cloth wound around the head: over the crown, then around the face and neck, with a strip left open for the eyes."""
    on = stuck(4)
    skull = melt(0.06, ball(HEAD, (0.2, 0.255, 0.235)), ball(HEAD + A([0, -0.13, -0.05]), (0.15, 0.15, 0.17)))
    crown = lambda p: skull(p) - 0.035

    def layers(p):
        # Bands run from the forehead down to the nape, each lying over the last.
        q = p - HEAD
        k = np.mod((q[:, 1] * 0.82 - q[:, 2] * 0.62) / 0.115 + 0.12 * np.sin(q[:, 0] * 11), 1)
        return 0.016 * (k - 0.5) - 0.016 * (1 - ease(0, 0.34, k)) + 0.003 * ripple(p, 0.09, 2.0)
    hood = creased(crown, layers)
    hood = carve(0.02, hood, slab(HEAD + A([0, 0.035, -0.26]), (0.165, 0.044, 0.12), 0.03))
    hood = carve(0.02, hood, lambda p: p[:, 1] - 2.93)
    fig.add('skin', 'robe', mould(hood, (-0.36, 2.8, -0.42), (0.36, 3.62, 0.42), 0.015), tris=1900, angle=180, wear=0, skin=on)

    def ring(turns, seed):
        def f(p):
            q = p - A([0, 2.9, 0.0])
            a = np.arctan2(q[:, 0], q[:, 2])
            return 0.012 * np.sin(a * 5 + q[:, 1] * 38 + seed) + 0.01 * np.sin(a * 9 - q[:, 1] * 55 + seed * 2)
        return f
    # The end of the cloth is wound twice around the neck.
    def loop(y, r, thick, lean):
        return lambda p: np.hypot(np.hypot(p[:, 0], (p[:, 2] + 0.005) * 1.02) - r, (p[:, 1] - y - lean * p[:, 2]) * 0.72) - thick
    cowl = creased(melt(0.025, loop(2.95, 0.17, 0.062, 0.18), loop(2.865, 0.2, 0.07, 0.24)), ring(5, 0.0))
    fig.add('skin', 'dusk', mould(cowl, (-0.4, 2.7, -0.4), (0.4, 3.15, 0.4), 0.017), tris=1000, angle=180, wear=0.3, skin=pull)
    face = socketed(melt(0.02, skull, rod(HEAD + A([0, 0.05, -0.235]), HEAD + A([0, -0.03, -0.25]), 0.014, 0.02)))
    fig.add('skin', 'skin', mould(face, (-0.22, 3.1, -0.4), (0.22, 3.32, -0.02), 0.011), tris=900, angle=180, wear=0, skin=on)
    eyes(fig)
    # The red band, folded lengthways, and its knot.
    lean = lambda p: moved(p, (0, 0, 0), [('x', -0.2)])

    def band(u, v):
        a = u * TAU
        q = hug(lambda p: crown(p + HEAD), 0.115 + (v - 0.5) * 0.085, a, 0.016 + 0.01 * np.sin(v * np.pi) + 0.004 * np.sin(v * 9 + a * 3), far=0.5)
        return q + A([0, 0.05 * -np.cos(a) - 0.0, 0]) + HEAD
    fig.add('skin', 'silk', sheet(band, 40, 5, round_u=True), angle=180, wear=0, skin=on)
    knot = melt(0.015, ball((0, 3.25, 0.3), (0.045, 0.05, 0.035)), ball((0.06, 3.262, 0.295), (0.055, 0.036, 0.024)), ball((-0.06, 3.255, 0.295), (0.055, 0.036, 0.024)))
    fig.add('skin', 'silk', mould(creased(knot, lambda p: 0.006 * np.sin(np.abs(p[:, 0]) * 90 + p[:, 1] * 60)), (-0.16, 3.15, 0.2), (0.16, 3.36, 0.38), 0.011), tris=420, angle=180, wear=0, skin=on)
    plate = sheet(lambda u, v: HEAD + A([np.sin((u - 0.5) * 1.15) * 0.25, 0.108 + v * 0.075 - 0.005, -np.cos((u - 0.5) * 1.15) * 0.285 - 0.012 + v * 0.02]), 10, 3)
    fig.add('skin', 'steel', plate, thick=0.012, bevel=0.004, skin=on)


def fists():
    """A small copy of the giant's hand, shut."""
    v, f = hand.skin()
    fist = hand.bent_to(v * hand.SIZE, [np.radians(q) for q in ((66, 84, 46), (68, 86, 46), (70, 86, 46), (74, 84, 46), (22, 42, 40))])
    return fist * (0.0235 / hand.SIZE), f


def fist(fig, s, shape, cloth='hide'):
    v, f = shape
    way = unit(FORE(s))
    out_ = unit(A([s, 0, 0]) - way * way[0] * s)
    # Fingers along the arm, palm turned to the body.
    m = np.stack([np.cross(way, -out_), way, -out_], 1)
    place = lambda v: (v + A([0, 5.0 * 0.0235, 0.0])) @ m.T + WRIST(s) + way * 0.015
    fig.add('skin', cloth, (place(v * A([-s, 1, 1])), [q[::-1] for q in f] if s > 0 else f), tris=1000, angle=180, wear=0.4, skin=stuck((17 if s < 0 else 23) + 5))


def limbs(fig):
    shut = fists()
    for i, s in enumerate((-1, 1)):
        leg, arm = 5 + i * 6, 17 + i * 6
        # Shins: wound cloth, a guard in front, cords behind.
        K, N = KNEE(s), ANKLE(s)
        shin = melt(0.05, rod(K + A([0, -0.13, 0.01]), N + A([0, 0.0, 0]), 0.112, 0.082), ball((s * 0.2, 0.66, 0.065), (0.112, 0.19, 0.108)))
        shin = carve(0.02, creased(shin, wound(0.088, 0.016, K, N - K)), above(0.815), lambda p: p[:, 1] - 0.14)
        fig.add('skin', 'linen', mould(shin, (s * 0.2 - 0.2, 0.08, -0.25), (s * 0.2 + 0.2, 0.9, 0.25), 0.0165), tris=760, angle=180, wear=0, tag=grime, skin=pull)
        low = lambda y: K + (N - K) * ((K[1] - y) / (K[1] - N[1]))
        guard = sheet(lambda u, v: low(0.84 - v * 0.52 + 0.035 * np.cos((u - 0.5) * 3) * (1 - 2 * v)) + A([np.sin((u - 0.5) * 2.1) * (0.128 - 0.03 * v), 0, -np.cos((u - 0.5) * 2.1) * (0.136 - 0.035 * v)]), 10, 6)
        fig.add('skin', 'plate', guard, thick=0.016, bevel=0.005, skin=stuck(leg + 3))
        ties = [tube([low(y) + A([np.sin(a) * r, 0.01 * np.sin(a), np.cos(a) * r * 1.02 + dz]) for a in np.arange(12) / 12 * TAU], 0.013, 4, closed=True, flat=1.5) for y, r, dz in ((0.76, 0.133, 0.012), (0.7, 0.139, 0.02), (0.36, 0.112, 0.0))]
        fig.add('skin', 'hide', ties, skin=stuck(leg + 3))
        # Split-toed boots with a straw sole.
        x = s * 0.2
        foot = melt(0.05, rod(N + A([0, 0.08, 0.0]), (x, 0.13, 0.05), 0.088, 0.08), ball((x, 0.1, 0.1), (0.075, 0.08, 0.085)), ball((x + s * 0.004, 0.095, -0.06), (0.082, 0.068, 0.15)), ball((x - s * 0.036, 0.068, -0.2), (0.036, 0.042, 0.075)), ball((x + s * 0.034, 0.066, -0.185), (0.054, 0.042, 0.075)))
        foot = creased(foot, lambda p: 0.007 * np.sin((p[:, 1] + p[:, 2] * 0.6) * 62) * ease(0.1, 0.2, p[:, 1]))
        foot = carve(0.01, foot, rod((x - s * 0.006, 0.1, -0.15), (x - s * 0.006, 0.09, -0.34), 0.008), lambda p: p[:, 1] - 0.03)
        fig.add('skin', 'hide', mould(foot, (x - 0.15, 0.0, -0.32), (x + 0.15, 0.32, 0.22), 0.0165), tris=540, angle=70, skin=pull)
        sole = lambda u, a: (x + s * 0.004 + np.sin(a) * (0.085 - 0.012 * np.cos(a)) * u, 0.0, -0.045 - np.cos(a) * 0.225 * u)
        rim = [A(sole(1, a)) + A([0, 0.022, 0]) for a in np.arange(22) / 22 * TAU]
        fig.add('skin', 'linen', [tube(rim, 0.02, 5, closed=True), (A([*rim, (x, 0.022, -0.045)]), [(k, (k + 1) % 22, 22) for k in range(22)])], angle=60, wear=0, skin=pull)

        # Forearms: wound cloth under an iron guard, laced on.
        E, W, way = ELBOW(s), WRIST(s), unit(FORE(s))
        fore = creased(rod(E + FORE(s) * 0.1, W + FORE(s) * 0.01, 0.098, 0.066), wound(0.068, 0.0125, E, way))
        fore = carve(0.012, fore, lambda p: (p - E) @ way - 0.11, lambda p: 0.475 - (p - E) @ way)
        mid = (E + W) / 2
        fig.add('skin', 'linen', mould(fore, mid - 0.36, mid + 0.36, 0.0145), tris=560, angle=180, wear=0, skin=pull)
        out_ = unit(A([s, 0, 0]) - way * way[0] * s)
        up = np.cross(way, out_)
        round_ = lambda a, r, t: E + way * t + (out_ * np.cos(a) + up * np.sin(a)) * r
        slats = [sheet(lambda u, v, k=k: round_((k - 1.5) * 0.5 + (u - 0.5) * 0.4, 0.112 - 0.028 * v, 0.15 + v * 0.28), 2, 3) for k in range(4)]
        fig.add('skin', 'plate', slats, thick=0.013, bevel=0.004, skin=stuck(arm + 3))
        fig.add('skin', 'hide', [tube([round_(a, r, t) for a in np.arange(12) / 12 * TAU], 0.011, 4, closed=True, flat=1.6) for t, r in ((0.19, 0.119), (0.38, 0.102))], skin=stuck(arm + 3))
        fist(fig, s, shut)

        # Shoulders: three laced plates that follow the arm half way.
        S = SHOULDER(s)
        for k in range(4):
            def lame(u, v, k=k):
                a, d = (u - 0.5) * 2.0, 0.02 + k * 0.078 + v * 0.1
                r = 0.185 + 0.012 * k + 0.014 * v
                lean = A([s * np.sin(ARM_OUT * 0.8), -np.cos(ARM_OUT * 0.8), 0])
                off = A([s * np.cos(ARM_OUT * 0.8), np.sin(ARM_OUT * 0.8), 0])
                return S + A([0, 0.03, 0]) + lean * d + off * np.cos(a) * r + A([0, 0, np.sin(a) * r])
            fig.add('skin', 'plate', sheet(lame, 8, 1), thick=0.013, skin=stuck(arm))
            fig.add('skin', 'silk' if k == 3 else 'cord', [tube([lame(u, 0.75), A(lame(u, 0.98)) + (A(lame(u, 0.98)) - S) * 0.03, lame(u, 1.12)], 0.0085, 4) for u in np.linspace(0.1, 0.9, 7)], wear=0, angle=180, skin=stuck(arm))


def runner():
    fig = Figure('ninja', 0.4)
    fig.bones = bones((0.03, 2.0, 0.24), 1)
    base = mould(body(), (-1.1, 0.1, -0.65), (1.1, 3.2, 0.5), 0.035)
    jacket = garments(fig, base)
    number(fig, jacket)
    # Crossed collar, and a sash wound three times around the waist.
    tree = BVHTree.FromPolygons([Vector(p) for p in jacket[0]], [tuple(map(int, q)) for q in jacket[1]])

    def on_cloth(y, a, lift):
        way = Vector((np.sin(a), 0, np.cos(a)))
        hit = tree.ray_cast(Vector((0, y, 0.02)) + way, -way)[0]
        return A(hit or Vector((0, y, 0.02)) + way * 0.2) + A(way) * lift
    for s, lift in ((1, 0.004), (-1, 0.016)):
        line = [on_cloth(2.02 + 0.8 * k, np.pi + s * (0.8 - 1.45 * k), lift) for k in np.linspace(0, 1, 13)]
        fig.add('skin', 'dusk', tube(line, 0.042, 6, flat=0.4), angle=180, wear=0, skin=pull)
    waist = body(0.05)
    for k in range(3):
        fold = lambda u, v, k=k: hug(waist, 1.845 + k * 0.045 + v * 0.07 + 0.012 * np.sin(u * TAU + k * 2.0), u * TAU, 0.034 + 0.012 * np.sin(np.pi * v) + 0.007 * (2 - k), far=0.6)
        fig.add('skin', 'silk', sheet(fold, 30, 3, round_u=True), angle=180, wear=0, skin=lambda p: pull(p, arms=False, legs=0))
    fig.add('skin', 'hide', mould(melt(0.02, slab((-0.24, 1.83, 0.21), (0.085, 0.085, 0.05), 0.03), slab((-0.24, 1.88, 0.22), (0.095, 0.045, 0.06), 0.025)), (-0.4, 1.7, 0.1), (-0.1, 2.0, 0.34), 0.015), tris=260, angle=60, skin=stuck(0))
    fig.add('skin', 'gold', bead((-0.24, 1.845, 0.288), (0.016, 0.016, 0.011), 8), skin=stuck(0))
    sword(fig)
    first = len(fig.parts)
    head(fig)
    smaller(fig, first)
    limbs(fig)
    return fig
