"""The burglar: a striped jersey, a flat cap and a sack that is much too full. The bones are the ninja's, so it runs the same way."""
from kit import *
from ninja import ANKLE, ELBOW, EYE, FORE, GEAR, HEAD, HIP, KNEE, SHOULDER, WRIST, body, bones, eyes, fist, fists, number, pull, smaller, socketed, stuck, trousers, unit


def stripes(p):
    """Where a place is along the stripes, from 0 to 1: up the body, and on down the arms."""
    along = p[:, 1] - 1.9
    for s in (-1, 1):
        S, E, W = SHOULDER(s), ELBOW(s), WRIST(s)
        up, low = unit(E - S), unit(W - E)
        upper = np.clip((p - S) @ up, 0, 0.52)
        arm = S[1] - 1.9 - upper - np.where((p - E) @ low > 0, np.maximum((p - E) @ low, 0), 0)
        w = pull(p)[:, (17 if s < 0 else 23):(23 if s < 0 else 29)].sum(1)
        along = np.where(p[:, 0] * s > 0, along * (1 - w) + arm * w, along)
    return np.clip((along + 0.25) / 1.4, 0, 1)


def jersey(fig, base):
    arm = lambda s: melt(0.05, rod(SHOULDER(s), ELBOW(s), 0.148, 0.115), rod(ELBOW(s), ELBOW(s) + FORE(s) * 0.44, 0.112, 0.082))
    wool = melt(0.09, body(0.035), arm(1), arm(-1), ball((0, 2.1, 0.03), (0.27, 0.24, 0.19)))
    cuff = lambda s: ELBOW(s) + FORE(s) * 0.42
    shape = sliced(mould(wool, (-1.05, 1.7, -0.6), (1.05, 3.0, 0.5), 0.0225), ((0, 1.88, 0), (0, -1, 0), None), ((0, 2.95, 0.0), (0, 1, 0.12), None),
                   *[(cuff(s), tuple(FORE(s)), lambda c, s=s: c.x * s > 0.45) for s in (1, -1)])
    held = lambda p: np.maximum.reduce([ease(1.96, 1.9, p[:, 1]), ease(2.86, 2.92, p[:, 1]), *[ease(-0.045, -0.012, (p - cuff(s)) @ unit(FORE(s))) * (p[:, 0] * s > 0.45) for s in (1, -1)]])
    knit = drape(shape, base, held, slack=0.11, stiff=0.6)
    fig.add('skin', 'jersey', knit, tris=6400, angle=180, wear=0, tag=stripes, skin=pull)
    # Ribbed hem and cuffs, rolled once.
    hem = lambda u, v: hug(body(0.06), 1.86 + v * 0.1, u * TAU, 0.012 + 0.016 * np.sin(np.pi * v) + 0.005 * np.cos(u * TAU * 34), far=0.6)
    fig.add('skin', 'pitch', sheet(hem, 102, 4, round_u=True), tris=1100, angle=180, wear=0, skin=lambda p: pull(p, arms=False, legs=0))
    for s in (1, -1):
        way = unit(FORE(s))
        fig.add('skin', 'pitch', tube([ELBOW(s) + FORE(s) * k for k in np.linspace(0.36, 0.43, 5)], [0.088, 0.1, 0.102, 0.1, 0.086], 14), angle=180, wear=0, skin=stuck((17 if s < 0 else 23) + 3))
    return knit


SACK = A([0.0, 2.36, 0.43])


def sack(fig):
    """Tied at the neck and slung over one shoulder. Gold has worked its way out at the top."""
    on = stuck(GEAR)
    belly = melt(0.16, ball(SACK, (0.36, 0.36, 0.27)), ball(SACK + A([0.06, -0.13, 0.04]), (0.34, 0.26, 0.27)), ball(SACK + A([-0.12, -0.16, 0.05]), (0.23, 0.2, 0.22)), ball(SACK + A([0.02, 0.34, -0.07]), (0.13, 0.14, 0.11)))
    neck = SACK + A([0.03, 0.5, -0.12])
    bag = melt(0.07, belly, rod(SACK + A([0.02, 0.36, -0.08]), neck, 0.1, 0.075), ball(neck + A([0.0, 0.09, 0]), (0.16, 0.08, 0.13)))

    def folds(p):
        q = p - neck
        a = np.arctan2(q[:, 0], q[:, 2])
        near = ease(-0.55, -0.02, q[:, 1])
        # Cloth gathers under the string. Things with corners push out lower down.
        return near * (0.02 * np.sin(a * 11) + 0.012 * np.sin(a * 19 + 1)) + 0.016 * ripple(p, 0.13, 2.0) * (1 - near)
    shape = mould(creased(bag, folds), (-0.55, 1.85, 0.02), (0.55, 3.15, 0.85), 0.021)
    fig.add('skin', 'burlap', shape, tris=2700, angle=180, wear=0, skin=on)
    cord = [tube([neck + A([np.sin(a) * 0.093, dy + 0.012 * np.sin(a * 2), np.cos(a) * 0.083]) for a in np.arange(20) / 20 * TAU], 0.019, 5, closed=True) for dy in (-0.02, 0.018)]
    strap = through([neck, (0.2, 2.83, 0.2), (0.27, 2.86, 0.0), (0.2, 2.68, -0.2), (0.0, 2.35, -0.25), (-0.24, 2.05, -0.14), (-0.3, 2.02, 0.1), SACK + A([-0.2, -0.28, 0.0])], 40)
    fig.add('skin', 'rope', cord, angle=180, wear=0, skin=on)
    fig.add('skin', 'rope', tube(strap, 0.028, 6, flat=0.8), angle=180, wear=0, skin=stuck(2))
    loot = []
    roll = np.random.default_rng(8)
    for k in range(7):
        a = k / 7 * TAU + roll.normal(0, 0.2)
        c = neck + A([np.sin(a) * 0.085, 0.125 + roll.uniform(-0.01, 0.045), np.cos(a) * 0.07])
        coin = lathe([(0.001, 0.011), (0.046, 0.011), (0.05, 0.017), (0.058, 0.017), (0.06, 0), (0.058, -0.017), (0.001, -0.017)], 16)
        loot.append(moved(coin, c, [('x', roll.uniform(0.8, 1.9)), ('y', a)]))
    bar = [(-0.045, 0), (-0.035, 0.05), (0.035, 0.05), (0.045, 0)]
    ingot = (A([(x, y, z) for z in (-0.13, 0.13) for x, y in bar]), [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)])
    loot += [moved(ingot, neck + A([0.02, 0.17, 0.0]), [('x', 1.25), ('z', -0.35)]), moved(ingot, neck + A([-0.05, 0.15, 0.03]), [('x', 1.4), ('z', 0.4)])]
    fig.add('skin', 'gold', loot, angle=40, wear=1, skin=on)
    return shape


def head(fig):
    on = stuck(4)
    skull = melt(0.06, ball(HEAD, (0.2, 0.255, 0.235)), ball(HEAD + A([0, -0.13, -0.05]), (0.15, 0.15, 0.17)))
    nose = bent([HEAD + A([0, 0.05, -0.235]), HEAD + A([0, -0.05, -0.29])], [0.022, 0.042])
    ears = [ball(HEAD + A([s * 0.2, -0.0, 0.015]), (0.026, 0.062, 0.042)) for s in (1, -1)]
    # Cheekbones, a chin, and a mouth that is not worried yet.
    bones_ = [*[ball(HEAD + A([s * 0.105, -0.045, -0.17]), (0.06, 0.042, 0.06)) for s in (1, -1)], ball(HEAD + A([0, -0.215, -0.19]), (0.062, 0.045, 0.05)), rod(HEAD + A([-0.04, -0.128, -0.222]), HEAD + A([0.046, -0.124, -0.22]), 0.019, 0.018)]
    smile = bent([HEAD + A([-0.055, -0.124, -0.238]), HEAD + A([0.0, -0.133, -0.25]), HEAD + A([0.064, -0.112, -0.23])], [0.005, 0.007, 0.005])
    face = carve(0.01, socketed(melt(0.03, skull, nose, *ears, *bones_, rod((0, 2.82, 0.04), (0, 3.02, 0.0), 0.115, 0.115))), lambda p: p[:, 1] - 2.86, smile)
    fig.add('skin', 'skin', mould(face, (-0.3, 2.8, -0.42), (0.3, 3.5, 0.3), 0.012), tris=3000, angle=180, wear=0, skin=on)
    # Hair, short at the neck.
    hair = creased(lambda p: skull(p) - 0.022, lambda p: 0.01 * np.sin(np.arctan2(p[:, 0], p[:, 2] + 0.02) * 26 + p[:, 1] * 16))
    hair = carve(0.012, hair, lambda p: p[:, 1] - 3.0 - 0.85 * np.maximum(0.1 - p[:, 2], 0), above(3.36), lambda p: p[:, 2] + 0.08)
    fig.add('skin', 'pitch', mould(hair, (-0.3, 2.9, -0.2), (0.3, 3.45, 0.32), 0.016), tris=700, angle=180, wear=0, skin=on)
    # The mask is a strip of cloth tied behind the head.
    def strip(p):
        near = skull(p)
        return np.maximum(np.maximum(near - 0.036, 0.012 - near), np.abs(p[:, 1] - HEAD[1] - 0.042) - 0.038 - 0.026 * np.clip(-(p[:, 2] - HEAD[2]) / 0.24, 0, 1))
    mask = carve(0.008, strip, *[ball(EYE(s) + A([0, 0, -0.05]), (0.052, 0.031, 0.09)) for s in (1, -1)])
    fig.add('skin', 'amber', mould(mask, (-0.3, 3.05, -0.34), (0.3, 3.36, 0.32), 0.0105), tris=1500, angle=180, wear=0, skin=on)
    knot = melt(0.015, ball((0, 3.215, 0.285), (0.045, 0.045, 0.035)), ball((0.065, 3.225, 0.28), (0.06, 0.036, 0.024)), ball((-0.065, 3.22, 0.28), (0.06, 0.036, 0.024)))
    fig.add('skin', 'amber', mould(knot, (-0.17, 3.12, 0.2), (0.17, 3.32, 0.36), 0.011), tris=380, angle=180, wear=0, skin=on)
    eyes(fig)
    # A flat cap: eight wedges of tweed pulled forward over a short peak.
    top = HEAD + A([0, 0.12, 0.0])

    def crown(u, v):
        a, r = u * TAU, np.sin(v * np.pi / 2) ** 0.8
        wide = 0.275 + 0.03 * np.cos(a + np.pi)
        y = 0.135 * np.cos(v * np.pi / 2) ** 0.7 - 0.05 * v ** 6
        seam = 0.008 * abs(np.cos(a * 4)) ** 0.4
        return top + A([np.sin(a) * wide * r, y + seam - 0.02 * np.cos(a) * r, np.cos(a) * wide * r * 1.05 - 0.028])
    fig.add('skin', 'tweed', sheet(lambda u, v: crown(-u, v), 48, 10, round_u=True), angle=180, wear=0.3, skin=on)
    under = lambda u, v: A(crown(-u, 1.0)) * (1 - v) + (top + A([np.sin(-u * TAU) * 0.215, -0.05, np.cos(u * TAU) * 0.24])) * v
    fig.add('skin', 'tweed', sheet(under, 36, 2, round_u=True), angle=180, wear=0, skin=on)
    fig.add('skin', 'tweed', bead(top + A([0, 0.137, -0.028]), (0.026, 0.014, 0.026), 10), skin=on)
    peak = sheet(lambda u, v: top + A([np.sin((u - 0.5) * 2.2) * (0.22 + 0.06 * v), -0.045 - 0.035 * v, -np.cos((u - 0.5) * 2.2) * (0.22 + 0.13 * v) - 0.02]), 14, 4)
    fig.add('skin', 'tweed', peak, thick=0.018, bevel=0.005, skin=on)
    # A rolled collar.
    roll = lambda y, r, t: tube([(np.sin(a) * r, y + 0.02 * np.cos(a), np.cos(a) * r * 1.02 + 0.015) for a in np.arange(26) / 26 * TAU], t, 8, closed=True)
    fig.add('skin', 'pitch', [roll(2.885, 0.158, 0.05), roll(2.945, 0.146, 0.044)], angle=180, wear=0, skin=pull)


def limbs(fig):
    shut = fists()
    for i, s in enumerate((-1, 1)):
        leg = 5 + i * 6
        K, N, x = KNEE(s), ANKLE(s), s * 0.2
        # Bare stripes of sock between the trousers and the shoe.
        shin = melt(0.05, rod(K + A([0, -0.1, 0.01]), N, 0.108, 0.078), ball((x, 0.66, 0.06), (0.106, 0.19, 0.1)))
        sock = carve(0.012, creased(shin, lambda p: 0.004 * np.sin(np.arctan2(p[:, 0] - x, p[:, 2]) * 22)), above(0.84), lambda p: p[:, 1] - 0.14)
        fig.add('skin', 'jersey', mould(sock, (x - 0.2, 0.08, -0.25), (x + 0.2, 0.9, 0.25), 0.0165), tris=620, angle=180, wear=0, tag=lambda p: np.clip(p[:, 1], 0, 1), skin=pull)
        foot = melt(0.05, rod(N + A([0, 0.05, 0.0]), (x, 0.13, 0.05), 0.088, 0.085), ball((x, 0.105, 0.09), (0.078, 0.085, 0.09)), ball((x + s * 0.004, 0.1, -0.07), (0.085, 0.072, 0.16)), ball((x, 0.083, -0.2), (0.078, 0.058, 0.1)))
        foot = carve(0.012, foot, lambda p: p[:, 1] - 0.035, above(0.25))
        fig.add('skin', 'hide', mould(foot, (x - 0.15, 0.0, -0.36), (x + 0.15, 0.32, 0.24), 0.0165), tris=560, angle=70, skin=pull)
        rim = [A([x + np.sin(a) * (0.09 - 0.008 * np.cos(a)), 0.024, -0.05 - np.cos(a) * 0.25]) for a in np.arange(22) / 22 * TAU]
        fig.add('skin', 'linen', [tube(rim, 0.022, 5, closed=True), (A([*rim, (x, 0.022, -0.05)]), [(k, (k + 1) % 22, 22) for k in range(22)])], angle=60, wear=0, skin=pull)
        fist(fig, s, shut, 'hide')
        way = unit(FORE(s))
        fig.add('skin', 'hide', tube([WRIST(s) + way * t for t in (-0.05, -0.03, 0.01, 0.05)], [0.07, 0.082, 0.078, 0.07], 12), angle=180, skin=stuck((17 if s < 0 else 23) + 3))


def runner():
    fig = Figure('thief', 0.4)
    fig.bones = bones((0.08, 2.86, 0.2), 2)
    base = mould(body(), (-1.1, 0.1, -0.65), (1.1, 3.2, 0.5), 0.035)
    jersey(fig, base)
    trousers(fig, base, 'pitch')
    number(fig, sack(fig), 2.56, 0.56, stuck(GEAR))
    # A crowbar through the belt.
    on = stuck(1)
    bar = through([(-0.33, 1.98, 0.14), (-0.34, 1.7, 0.16), (-0.345, 1.42, 0.17), (-0.35, 1.3, 0.2), (-0.35, 1.27, 0.28)], 16)
    fig.add('skin', 'steel', tube(bar, [0.021] * 13 + [0.022, 0.024, 0.012], 7), angle=50, skin=on)
    first = len(fig.parts)
    head(fig)
    smaller(fig, first)
    limbs(fig)
    return fig
