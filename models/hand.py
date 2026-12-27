"""The giant's hand: a stitched buckskin glove over real bones.

Worked out in centimetres of an ordinary hand, then made giant. Fingers point up (+Y), the palm looks at the player (+Z)
and the thumb is on the right (+X). The forearm carries straight on below it, and the wrist is a joint like any other,
so the hand can bend on its arm as far as a real one does and no further. The skin is one piece. It is shaped half closed, so it can both open and shut
without tearing, and every corner knows how much each bone moves it.
"""
from kit import *
from mathutils.kdtree import KDTree  # comes with bpy, which kit loads

SIZE = 0.158  # one centimetre, in the game's units
Z = A([0, 0, 1.0])


def unit(v):
    v = A(v, float)
    return v / np.linalg.norm(v)


class Finger:
    """Three bones in a row. `side` is the hinge, `pad` the side that touches things."""

    def __init__(self, root, way, pad, lengths, radii, bends):
        way, pad = unit(way), A(pad, float)
        pad = unit(pad - way * (way @ pad))
        self.side = np.cross(way, pad)
        self.radii, self.bends, self.lengths = radii, bends, lengths
        self.at, self.way, self.pad, angle = [A(root, float)], [], [], 0.0
        for bend, long in zip(bends, lengths):
            angle += bend
            self.way.append(way * np.cos(angle) + pad * np.sin(angle))
            self.pad.append(pad * np.cos(angle) - way * np.sin(angle))
            self.at.append(self.at[-1] + self.way[-1] * long)
        self.first = way

    def bone(self):
        """How far from the finger's skin, without any detail."""
        return bent(self.at, self.radii)

    def shape(self, thumb=False):
        parts = [self.bone()]
        for j in range(3):
            r, s, long = self.radii[j], self.radii[j + 1], self.lengths[j]
            if j or not thumb:
                # Flesh gathers between the joints, on the side of the palm.
                mid = self.at[j] + self.way[j] * long * 0.52 + self.pad[j] * r * 0.34
                parts.append(oval(mid, (self.side, self.way[j], self.pad[j]), ((r + s) * 0.44, long * 0.44, (r + s) * 0.41)))
            if j:
                # A joint is wider than the bone, and stands out at the back.
                parts.append(ball(self.at[j] - self.pad[j] * r * 0.16, r * 1.03))
        tip, way, pad, r = self.at[3], self.way[2], self.pad[2], self.radii[3]
        parts.append(oval(tip - way * r * 0.25 + pad * r * 0.12, (self.side, way, pad), (r * 1.06, r * 1.35, r * 0.98)))
        return melt(0.45, *parts)

    def joint(self, j):
        """The plane of a joint, halfway between the bones it joins."""
        return self.at[j], unit((self.first if j == 0 else self.way[j - 1]) + self.way[j])


def oval(c, axes, r):
    m = np.stack(axes)
    f = ball((0, 0, 0), r)
    return lambda p: f((p - c) @ m.T)


BEND = np.radians
BENDS = [BEND(20), BEND(26), BEND(16)]


def finger(x, y, z, lean, lengths, radii):
    a = BEND(lean)
    return Finger((x, y, z), (np.sin(a), np.cos(a), 0), Z, lengths, [r * 1.1 for r in radii], BENDS)


DIGITS = [
    finger(3.15, 3.3, -0.45, 9, (4.5, 2.7, 1.75), (1.1, 0.98, 0.87, 0.7)),
    finger(1.05, 3.75, -0.65, 2, (4.9, 3.1, 1.85), (1.12, 1.0, 0.88, 0.72)),
    finger(-1.05, 3.3, -0.55, -6, (4.6, 2.9, 1.8), (1.06, 0.94, 0.84, 0.68)),
    finger(-3.0, 2.3, -0.2, -15, (3.7, 2.1, 1.55), (0.95, 0.82, 0.73, 0.6)),
    Finger((2.0, -3.7, 0.35), (0.72, 0.62, 0.42), (-0.62, 0.1, 0.78), (4.1, 3.2, 1.9), (1.5, 1.3, 1.16, 0.9), (0, BEND(16), BEND(14))),
]
WRIST = A([-0.1, -5.6, -0.3])
# At rest the hand is bent back a little, as a loose hand is.
ARM = unit((0, -0.94, -0.34))
WRIST_BONE = 31

# Lines of the palm, seen from the player: around the thumb, across the middle, and under the fingers.
LINES = [
    ([(4.1, 1.35), (2.2, 0.9), (0.75, -0.5), (0.2, -2.4), (0.55, -4.6)], 0.24, 0.27),
    ([(3.7, 1.7), (1.6, 1.0), (-0.9, 0.15), (-3.0, -1.3)], 0.17, 0.2),
    ([(-4.2, 0.9), (-2.4, 1.15), (-0.2, 1.8), (1.4, 3.1)], 0.19, 0.2),
    ([(-2.4, -4.95), (0, -5.15), (2.4, -4.95)], 0.12, 0.2),
]


def flat_gap(p, line):
    """Distance to a curve drawn on the palm."""
    pts = through([(*q, 0) for q in line], 14)[:, :2]
    best = np.full(len(p), 9.0)
    for a, b in zip(pts[:-1], pts[1:]):
        ab = b - a
        t = np.clip(((p[:, :2] - a) @ ab) / (ab @ ab), 0, 1)
        best = np.minimum(best, np.linalg.norm(p[:, :2] - a - t[:, None] * ab, axis=1))
    return best


def nearest(p):
    """Which finger each point belongs to, and how far away it is."""
    gaps = np.stack([d.bone()(p) for d in DIGITS], 1)
    return gaps.argmin(1), gaps


def folds(p):
    """What the leather does where it bends: deep creases inside each joint, soft rolls outside it."""
    who, gaps = nearest(p)
    rise = np.zeros(len(p))
    for i, d in enumerate(DIGITS):
        mine = (who == i) & (gaps[:, i] < 0.6)
        if not mine.any():
            continue
        q, more = p[mine], np.zeros(mine.sum())
        for j in range(1, 3):
            c, way = d.joint(j)
            r = d.radii[j]
            t = (q - c) @ way + 0.05 * np.sin((q - c) @ d.side * 5 + i)
            across = (q - c) - np.outer((q - c) @ way, way)
            face = (across @ d.pad[j]) / np.maximum(np.linalg.norm(across, axis=1), 1e-6)
            inside, outside = ease(-0.05, 0.6, face), ease(0.25, 0.75, -face)
            for at, deep in ((-0.24, 0.13), (0.2, 0.15)) if j == 1 else ((0.0, 0.15),):
                more -= deep * np.exp(-((t - at * r) / (0.13 * r)) ** 2) * inside
            more += outside * 0.05 * np.cos(t / r * 9.0) * np.exp(-(t / (0.75 * r)) ** 2)
        if i < 4:
            # Where the finger meets the palm.
            c = d.at[0] + d.way[0] * 2.15
            t = (q - c) @ d.way[0]
            more -= 0.13 * np.exp(-(t / 0.17) ** 2) * ease(-0.1, 0.6, ((q - c) @ d.pad[0]) / d.radii[0])
        rise[mine] = more
    front = ease(0.1, 0.9, p[:, 2]) * ease(4.6, 3.4, p[:, 1])
    for line, deep, wide in LINES:
        rise -= deep * np.exp(-(flat_gap(p, line) / wide) ** 2) * front
    # Slack leather over the whole hand, pulled lengthways.
    slack = ripple(p * A([1.0, 0.55, 1.0]), 0.75, 3.0) * 0.045 + ripple(p * A([0.8, 1.3, 0.8]), 0.36, 9.0) * 0.022
    return rise + slack


def flesh():
    bones = [rod((x * 0.5, -4.7, -0.25), d.at[0] + A([0, 0, -0.05]), 1.35, 1.2) for d, x in zip(DIGITS[:4], (3.0, 1.05, -1.0, -2.9))]
    pads = [ball(d.at[0] + A([0, 0.75, 0.72]), 0.92) for d in DIGITS[:4]]
    thumb = DIGITS[4]
    ball_of_thumb = oval((2.55, -2.25, 0.85), (unit((0.74, 0.62, 0.3)), unit((-0.64, 0.77, 0)), unit((-0.2, -0.2, 0.95))), (2.75, 1.75, 1.35))
    heel = oval((-2.35, -2.3, 0.6), (unit((1, 0.12, 0)), unit((-0.12, 1, 0)), Z), (1.55, 3.0, 1.3))
    palm = melt(0.9, *bones, *pads, ball_of_thumb, heel, bent([WRIST + A([0, 1.6, 0.05]), WRIST, WRIST + ARM * 2.4, WRIST + ARM * 4.2], [2.1, 1.95, 1.9, 1.95]))
    # The middle of the palm is hollow.
    palm = carve(1.2, palm, oval((-0.15, 0.1, 2.9), (A([1.0, 0, 0]), A([0, 1.0, 0]), Z), (1.9, 2.6, 1.95)))
    # Each finger melts into the palm, but never into its neighbour.
    web = melt(1.3, palm, thumb.shape(True))
    joined = [melt(0.55, palm, d.shape()) for d in DIGITS[:4]]
    return lambda p: np.min([web(p), *[f(p) for f in joined]], axis=0)


def bones():
    """Bone 0 is the palm. Each joint has a bone that turns half as far, so a bent finger keeps its thickness."""
    out = [(-1, (0, 0, 0), (1, 0, 0), 0)]
    for d in DIGITS:
        parent = 0
        for j in range(3):
            for half in (1, 0):
                out.append((parent, tuple(d.at[j] * SIZE), tuple(d.side), half))
            parent = len(out) - 1
    # The forearm. Its bone stays with the sleeve while the hand turns.
    out.append((0, tuple(WRIST * SIZE), (1, 0, 0), 0))
    return out


def pull(p):
    """How much each bone moves each point."""
    who, gaps = nearest(p)
    w = np.zeros((len(p), 32))
    w[:, 0] = 1
    for i, d in enumerate(DIGITS):
        mine = np.where(who == i)[0]
        q = p[mine]
        carry = np.ones(len(mine))
        before = 0
        for j in range(3):
            c, way = d.joint(j)
            r = d.radii[j]
            wide = r * (1.15 if j == 0 else 0.8)
            t = ease(-wide, wide, (q - c) @ way)
            if j == 0:
                t *= ease(1.5, 0.4, gaps[mine, i])
                if i == 4:
                    # The whole ball of the thumb goes with it, less and less towards the palm.
                    t = ease(1.5, 0.0, gaps[mine, 4]) * ease(-1.6, 1.8, (q - c) @ way)
            n = 1 + i * 6 + j * 2
            w[mine, before] = carry * np.maximum(0, 1 - 2 * t)
            w[mine, n] = carry * (1 - np.abs(2 * t - 1))
            carry = carry * np.maximum(0, 2 * t - 1)
            before = n + 1
        w[mine, before] = carry
    arm = ease(-1.7, 1.7, (p - WRIST) @ ARM)[:, None]
    w *= 1 - arm
    w[:, WRIST_BONE] = arm[:, 0]
    return w


def caps(d):
    """Dark leather sewn over the ends of the fingers: where the cap starts, and which way it goes."""
    j = 2 if d is not DIGITS[4] else 1
    return d.at[j] + d.way[j] * d.lengths[j] * (0.02 if j == 2 else 0.42), d.way[j], d.radii[2]


def stain(p):
    """Under 0.5: how dirty the hide is, in creases and where hands have rubbed. Over 0.6: the caps on the fingers."""
    who, gaps = nearest(p)
    dirt = np.clip(0.4 + 0.5 * ripple(p, 1.7, 5.0) + 0.3 * ripple(p, 0.6, 2.0) - folds(p) * 5, 0, 1) * 0.45
    for i, d in enumerate(DIGITS):
        c, way, _ = caps(d)
        dirt = np.where(who == i, np.maximum(dirt, np.clip(0.62 + ((p - c) @ way) * 0.7, 0, 1)), dirt)
    return dirt


_skin = None


def skin():
    """The bare glove, once, in centimetres."""
    global _skin
    if _skin is None:
        _skin = mould(creased(flesh(), folds), (-7.5, -12.4, -6.4), (8.6, 14.2, 8.2), 0.115)
    return _skin


def seams():
    """Thread along both sides of every finger, where two pieces of leather meet, and around each cap."""
    f, out = flesh(), []

    def sewn(line, closed=False):
        v, n = A(line), len(line)
        for _ in range(6):
            v = v - f(v)[:, None] * slope(f, v, 0.05) * 0.9
        out.append(tube(v + slope(f, v, 0.05) * 0.02, [0.085 if k % 2 else 0.055 for k in range(n)], 4, closed=closed, caps=False))
    for i, d in enumerate(DIGITS):
        c, way, r = caps(d)
        for s in (-1, 1):
            start = d.at[0] + d.way[0] * (2.6 if i < 4 else 2.4)
            sewn(through([start, d.at[1], c] if i < 4 else [start, (start + c) / 2, c], 18) + d.side * s)
        pad = np.cross(d.side, way)
        sewn([c + (d.side * np.cos(a) + pad * np.sin(a)) * r for a in np.arange(18) / 18 * TAU], True)
    return heap(out)


def scaled(shape, by=SIZE):
    return shape[0] * by, shape[1]


def armour(fig, group, at=(0, 0, 0), place=lambda s: s, fine=1.0):
    """One lacquered plate on the back of the hand, rolled at the edge, tied on with cord."""
    def plate(u, v, lift=0.0, grow=1.0):
        x = (u - 0.5) * 2
        wide = 3.1 + 1.15 * v ** 0.7
        edge = 0.45 * np.cos(x * np.pi * 2) * v ** 6
        return (x * wide * grow, -4.3 + v * 8.6 * grow + edge - x * x * 1.0 * v - x * v * -0.35, -1.95 - 0.3 * np.sin(np.pi * v) + x * x * 1.05 - lift)
    fig.add(group, 'lacquer', place(scaled(sheet(plate, int(18 * fine), int(12 * fine)))), at=at, thick=0.05, bevel=0.014, wear=0.8)
    rim = [plate(u, 1.0, 0.03) for u in np.linspace(0, 1, int(26 * fine))] + [plate(1.0, v, 0.03) for v in np.linspace(0.92, 0.0, 10)] + [plate(u, 0.0, 0.03) for u in np.linspace(0.9, 0.1, 8)] + [plate(0.0, v, 0.03) for v in np.linspace(0.0, 0.92, 10)]
    fig.add(group, 'gold', place(scaled(tube(rim, 0.17, 6, closed=True))), at=at)
    boss = A(plate(0.5, 0.42, 0.18))
    fig.add(group, 'gold', place(scaled(heap([bead(boss, (0.95, 0.95, 0.4), int(16 * fine)), *[bead(plate(u, v, 0.12), (0.24, 0.24, 0.18), int(8 * fine)) for u, v in ((0.12, 0.2), (0.88, 0.2), (0.1, 0.72), (0.9, 0.72))]]))), at=at)
    f = flesh()
    loops = []
    for d in DIGITS[1:3]:
        c, way = d.at[0] + d.way[0] * 2.0, d.way[0]
        r = d.radii[0] * 1.02
        loops.append(tube([c + way * (0.25 * np.cos(a)) + (d.side * np.sin(a) - d.pad[0] * np.cos(a)) * r for a in np.linspace(-np.pi, np.pi, 19)[:-1]], 0.13, 5, closed=True))
    fig.add(group, 'cord', place(scaled(heap(loops))), at=at, wear=0, angle=180)


def begin(name):
    fig = Figure(name, 1.2)
    fig.bones = bones()
    return fig


def laid(shape):
    """The arm is made on its own, straight back from the wrist (-Z). The game points it at the gate it came through."""
    v, f = shape
    return v + A([0, 0, -0.2]), f


def hand():
    """The hand that comes through the gate."""
    fig = begin('hand')
    v, f = skin()
    weigh = lambda co: pull(co / SIZE)
    fig.add('skin', 'glove', (v * SIZE, f), tris=12600, soft=0.12, angle=180, wear=0.7, tag=lambda co: stain(co / SIZE), skin=weigh)
    s = seams()
    fig.add('skin', 'seam', scaled(s), soft=0.2, angle=180, wear=0, skin=weigh)
    armour(fig, 'fist')

    turn = [('x', -np.pi / 2)]
    cuff = [(0.40, -0.12), (0.47, -0.08), (0.49, 0.02), (0.46, 0.1), (0.5, 0.16), (0.56, 0.2), (0.57, 0.3), (0.5, 0.34)]
    fig.add('arm', 'gold', at=WRIST * SIZE, shape=laid(moved(lathe(cuff, 40), turn=turn)))
    fig.add('arm', 'cord', at=WRIST * SIZE, shape=laid(moved(heap([tube([(np.sin(a) * r, y, np.cos(a) * r) for a in np.arange(30) / 30 * TAU], 0.035, 5, closed=True) for y, r in ((0.09, 0.485), (0.145, 0.5))]), turn=turn)), wear=0, angle=180)
    pleat = lambda a, k: 1 + (0.035 * np.sin(a * 9 + k * 14) + 0.03 * np.sin(a * 5 - k * 23) + 0.02 * np.sin(a * 17 + k * 31)) * ease(0, 0.03, k)
    sleeve = [(0.5, 0.26), (0.6, 0.4), (0.72, 0.62), (0.7, 0.8), (0.8, 1.05), (0.77, 1.3), (0.87, 1.6), (0.88, 2.2), (0.96, 3.0), (1.02, 4.4), (1.06, 7.0), (1.1, 16.2)]
    fig.add('arm', 'cloth', at=WRIST * SIZE, shape=laid(moved(lathe(sleeve, 64, ridge=pleat), turn=turn)), wear=0, angle=180)
    splints = []
    for i in range(9):
        a = (i + 0.5) / 9 * TAU

        def at_(u, v, a=a):
            q, y = a + (u - 0.5) * (0.5 - 0.06 * v), 0.62 + v * 2.3
            r = 0.86 + 0.14 * v ** 0.8 + 0.04 * (1 - abs(u - 0.5) * 2)
            return np.sin(q) * r, y, np.cos(q) * r
        splints.append(laid(moved(sheet(at_, 3, 6), turn=turn)))
    fig.add('arm', 'lacquer', splints, at=WRIST * SIZE, thick=0.045, bevel=0.014)
    for y, r in ((0.85, 0.95), (1.75, 1.0), (2.65, 1.05)):
        fig.add('arm', 'gold', at=WRIST * SIZE, shape=laid(moved(tube([(np.sin(a) * r, y, np.cos(a) * r) for a in np.arange(36) / 36 * TAU], 0.035, 6, closed=True, flat=0.7), turn=turn)))
        fig.add('arm', 'gold', at=WRIST * SIZE, shape=laid(moved(heap([bead((np.sin(a) * (r + 0.02), y, np.cos(a) * (r + 0.02)), 0.05, 5) for a in (np.arange(9) + 0.5) / 9 * TAU]), turn=turn)))
    return fig


def bent_to(v, curl, wrist=0.0):
    """The glove in another pose, for hands that never move again. `curl` is three angles per finger, from flat, and
    `wrist` turns the forearm on the hand."""
    p, w = v / SIZE, pull(v / SIZE)
    turn, at, n = [np.eye(3)], [np.zeros(3)], 1
    for i, d in enumerate(DIGITS):
        r, base, home = np.eye(3), np.zeros(3), np.zeros(3)
        for j in range(3):
            here = base + r @ (d.at[j] - home)
            for k in (0.5, 1.0):
                turn.append(r @ about(d.side, (curl[i][j] - d.bends[j]) * k))
                at.append(here - turn[-1] @ d.at[j])
            r, base, home = turn[-1], here, d.at[j]
    turn.append(about(A([1.0, 0, 0]), wrist))
    at.append(WRIST - turn[-1] @ WRIST)
    out = np.zeros_like(p)
    for b in range(32):
        out += w[:, b:b + 1] * (p @ turn[b].T + at[b])
    return out * SIZE


def resting(size, side):
    """A hand laid over the edge of a wall, palm down. Returns its skin, the dirt on it, and what to do with its armour."""
    v, f = skin()
    # The fingers lie flat on top and hook over the edge, and the forearm climbs back to the elbow.
    curl = [np.radians(q) for q in ((6, 74, 34), (3, 78, 36), (6, 76, 36), (12, 74, 38), (-6, 26, 30))]
    place = lambda shape: moved(shape, (0, 0.02, 0.34), [('x', np.pi / 2 - 0.1)], (side * size, size, size))
    shape = place((bent_to(v * SIZE, curl, 0.3), f))
    dirt, tree = stain(v), KDTree(len(v))
    for i, q in enumerate(shape[0]):
        tree.insert(Vector(q), i)
    tree.balance()
    return shape, lambda co: dirt[[tree.find(Vector(q))[1] for q in co]], place


def arm(s, radii, fold=0.05, step=0.07, out=0.5):
    """The arm behind a resting hand, in that hand's own space: up to a raised elbow, then down to the shoulder.
    Returns the clay and the line it follows, for whatever is strapped on."""
    line = [A(q, float) for q in ((s * 0.02, 0.1, -0.46), (s * out * 0.55, 0.42, -0.86), (s * out, 0.74, -1.3), (s * out * 0.95, 0.5, -1.85), (s * 0.12, 0.06, -2.3))]
    f = bent(line, radii)

    def folds(p):
        near = ease(0.75, 0.1, np.linalg.norm(p - line[2], axis=1))
        way = (p - line[0]) @ unit(line[2] - line[0])
        return fold * (0.7 * ripple(p, 0.42, 3.0 + s) + (0.5 + near) * np.sin(way * 15 + ripple(p, 0.7, s) * 2.2))
    clay = melt(0.2, f, ball(line[2], radii[2] * 1.02))
    return mould(creased(clay, folds), (min(0, s * out) - 1.1, -0.9, -3.1), (max(0, s * out) + 1.1, 1.75, -0.3), step), line


def strapped(line, k0, k1, r0, r1, half, nu=6, nv=8):
    """A curved plate along the outside of a forearm. `half` is half its angle."""
    a, b = line[0], line[2]
    way = unit(b - a)
    up = unit(A([0, 1.0, 0]) - way * way[1])
    side = np.cross(way, up)

    def at(u, v):
        q, r = (u - 0.5) * 2 * half, r0 + (r1 - r0) * v
        return a + (b - a) * (k0 + (k1 - k0) * v) + (up * np.cos(q) + side * np.sin(q)) * (r + 0.03 * np.cos(q * 1.5))
    return at


def about(axis, angle):
    x, y, z = axis
    k = A([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * k @ k
