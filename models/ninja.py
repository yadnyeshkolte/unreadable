"""The runner, seen mostly from behind. One unit is one unit of the walkway; the feet stand at 0 and it runs towards -Z."""
from kit import *

HIP, KNEE, SHOULDER, ELBOW, HEAD = 1.42, 0.68, 2.36, 0.5, 2.98


def folds(size, deep, seed=0.0, lines=0.0, tilt=0.0):
    """Cloth that pulls into soft ridges."""
    def f(p):
        n = ripple(p, size, seed)
        return deep * n + (deep * 0.8 * np.sin((p[:, 1] + p[:, 0] * tilt) * lines + n * 2.2) if lines else 0)
    return f


def wound(gap, deep, tilt=0.5):
    """Bandage: each turn overlaps the one below."""
    def f(p):
        turn = np.arctan2(p[:, 0], p[:, 2]) / TAU
        k = np.mod(p[:, 1] / gap + turn + p[:, 0] * tilt, 1)
        return deep * (k - 0.5) - deep * 0.9 * (1 - ease(0, 0.12, k))
    return f


def runner():
    fig = Figure('ninja', 0.42)
    g, at = 'body', (0, 0, 0)
    pair = lambda make: [make(1), make(-1)]

    # A lean body in a wrapped jacket. The back is flat enough to carry a number.
    trunk = melt(0.16, ball((0, 2.12, -0.01), (0.42, 0.36, 0.265)), ball((0, 1.74, 0), (0.315, 0.36, 0.225)), ball((0, 1.46, 0.01), (0.33, 0.24, 0.25)), rod((-0.33, 2.36, 0), (0.33, 2.36, 0), 0.13), rod((0, 2.4, 0), (0, 2.66, -0.02), 0.17, 0.13))
    gentle = folds(0.23, 0.017, 1.0, 14, 1.4)
    trunk = creased(trunk, lambda p: gentle(p) * (1 - 0.75 * ease(0.05, 0.2, p[:, 2]) * ease(1.7, 1.8, p[:, 1])))
    fig.add(g, 'robe', mould(trunk, (-0.62, 1.2, -0.42), (0.62, 2.75, 0.42), 0.03), at=at, tris=2600, angle=180, wear=0)
    # Leather over the shoulders, stitched along its edge.
    yoke = melt(0.05, *pair(lambda s: rod((s * 0.14, 2.45, 0.03), (s * 0.44, 2.37, 0.0), 0.165, 0.175)))
    fig.add(g, 'hide', mould(yoke, (-0.7, 2.1, -0.3), (0.7, 2.7, 0.3), 0.028), at=at, tris=700, angle=180)
    for s in (1, -1):
        for i in range(3):
            a0, a1 = -1.15, 1.15
            y, r = 2.44 - i * 0.075, 0.2 + i * 0.022
            plate = sheet(lambda u, v, s=s, y=y, r=r: (s * (0.47 + 0.02 + np.cos((u - 0.5) * 2.3) * r * 0.62 + v * 0.035), y + np.cos((u - 0.5) * 2.3) * 0.05 - v * 0.1, np.sin((u - 0.5) * 2.3) * r), 9, 2)
            fig.add(g, 'plate', plate, at=at, thick=0.018, bevel=0.006)
    for s in (1, -1):
        fig.add(g, 'dusk', tube(through([(s * 0.17, 2.5, -0.13), (s * 0.15, 2.3, -0.262), (-s * 0.05, 1.98, -0.268), (-s * 0.19, 1.66, -0.2)], 10), 0.036, 6, flat=0.5), at=at, angle=180, wear=0)
        fig.add(g, 'hide', tube(through([(s * 0.36, 2.45, 0.17), (s * 0.385, 2.2, 0.17), (s * 0.33, 1.85, 0.155), (s * 0.27, 1.62, 0.2)], 10), 0.03, 6, flat=0.4), at=at, angle=180)
    # Jacket skirt, wide sash and its knot.
    skirt = lathe([(0.3, 1.52), (0.345, 1.42), (0.4, 1.28), (0.44, 1.13)], 56, ridge=lambda a, k: 1 + 0.045 * k * np.sin(a * 9) + 0.02 * k * np.sin(a * 17 + 1))
    skirt = (skirt[0] * A([1, 1, 0.86]), skirt[1])
    fig.add(g, 'dusk', skirt, at=at, thick=0.025, angle=180, wear=0)
    sash = lathe([(0.33, 1.43), (0.375, 1.46), (0.37, 1.515), (0.38, 1.54), (0.37, 1.6), (0.33, 1.64)], 40)
    fig.add(g, 'silk', (sash[0] * A([1.0, 1, 0.84]), sash[1]), at=at, angle=180, wear=0)
    # A pouch and three throwing blades on the belt.
    fig.add(g, 'hide', mould(melt(0.02, slab((-0.3, 1.36, 0.2), (0.1, 0.1, 0.07), 0.035), slab((-0.3, 1.42, 0.21), (0.112, 0.055, 0.082), 0.03)), (-0.5, 1.2, 0.05), (-0.1, 1.55, 0.36), 0.02), at=at, tris=380, angle=60)
    fig.add(g, 'gold', bead((-0.3, 1.375, 0.295), (0.022, 0.022, 0.014), 8), at=at)

    # The sword lies across the small of the back.
    bow = lambda k: 0.05 * np.sin(np.pi * k)
    lay = lambda shape: moved(shape, (0.02, 1.53, 0.375), [('z', -1.24)])
    sheath = tube([(bow(k), -0.86 + k * 1.2, 0) for k in np.linspace(0, 1, 12)], 0.058, 10, flat=0.66)
    fig.add(g, 'plate', lay(sheath), at=at, angle=50)
    rings = [tube([(bow(k), -0.86 + k * 1.2, 0), (bow(k + d), -0.86 + (k + d) * 1.2, 0)], 0.066, 10, flat=0.68) for k, d in ((0.0, 0.07), (0.62, 0.035), (0.78, 0.035), (0.965, 0.035))]
    guard = lathe([(0.001, 0.36), (0.12, 0.36), (0.135, 0.375), (0.12, 0.39), (0.001, 0.39)], 22, ridge=lambda a, k: 1 + 0.07 * np.cos(a * 4))
    fig.add(g, 'gold', [lay(s) for s in rings + [guard, bead((0, 0.875, 0), (0.05, 0.03, 0.036), 10)]], at=at)
    grip = tube([(0, y, 0) for y in np.linspace(0.39, 0.86, 28)], [0.05 + 0.0065 * abs(np.sin(i * np.pi / 3)) for i in range(28)], 10, flat=0.72)
    fig.add(g, 'linen', lay(grip), at=at, angle=60, wear=0)
    fig.add(g, 'cord', [lay(tube(through([(0.03, 0.12, 0.03), (0.13, 0.02, 0.07), (0.1, -0.13, 0.08), (0.02, -0.08, 0.05)], 9), 0.014, 5))], at=at, wear=0)

    # Head: a hood drawn back to a soft point, a mask, and a strip of face between.
    g, at = 'head', (0, HEAD, 0)
    hood = melt(0.1, ball((0, 0.02, 0.0), (0.365, 0.4, 0.385)), bent([(0, 0.26, 0.1), (0, 0.36, 0.3), (0, 0.27, 0.47)], [0.2, 0.12, 0.035]))
    drape = melt(0.12, ball((0, -0.42, 0.0), (0.33, 0.13, 0.28)), ball((0, -0.3, 0.02), (0.27, 0.16, 0.26)))
    soft = folds(0.2, 0.008, 4.0)
    hood = creased(melt(0.08, hood, drape), lambda p: soft(p) + 0.014 * np.sin(p[:, 1] * 26 + np.abs(p[:, 0]) * 14) * ease(-0.12, -0.3, p[:, 1]) + 0.008 * np.sin(p[:, 0] * 30) * ease(0.1, 0.3, p[:, 2]) * ease(0.0, 0.25, p[:, 1]))
    hood = carve(0.03, hood, slab((0, 0.035, -0.4), (0.25, 0.075, 0.2), 0.05))
    fig.add(g, 'robe', mould(hood, (-0.5, -0.62, -0.5), (0.5, 0.6, 0.62), 0.027), at=at, tris=2600, angle=180, wear=0)
    fig.add(g, 'skin', mould(melt(0.03, ball((0, 0.02, -0.02), (0.335, 0.36, 0.325)), rod((0, 0.05, -0.325), (0, -0.05, -0.34), 0.02, 0.028)), (-0.36, -0.12, -0.45), (0.36, 0.2, 0.0), 0.026), at=at, tris=500, angle=180, wear=0)
    for s in (1, -1):
        fig.add(g, 'linen', bead((s * 0.125, 0.045, -0.312), (0.058, 0.036, 0.03), 12), at=at, angle=180, wear=0)
        fig.add(g, 'plate', bead((s * 0.12, 0.045, -0.335), (0.024, 0.03, 0.014), 10), at=at, angle=180, wear=0)
        fig.add(g, 'plate', bent_brow(s), at=at, wear=0)
    # Headband with a steel plate in front and a knot behind.
    band = lathe([(0.37, -0.05), (0.397, -0.035), (0.392, 0.0), (0.4, 0.035), (0.372, 0.055)], 48)
    fig.add(g, 'silk', moved((band[0] * A([0.97, 1.15, 1.02]), band[1]), (0, 0.15, 0.0), [('x', -0.14)]), at=at, angle=180, wear=0)
    front = sheet(lambda u, v: (np.sin((u - 0.5) * 1.1) * 0.415, 0.1 + v * 0.115 + 0.05, -np.cos((u - 0.5) * 1.1) * 0.425), 8, 2)
    fig.add(g, 'steel', front, at=at, thick=0.016, bevel=0.005)
    knot = melt(0.03, ball((0, 0.1, 0.42), (0.085, 0.07, 0.06)), *pair(lambda s: ball((s * 0.09, 0.12, 0.42), (0.075, 0.055, 0.04))))
    fig.add(g, 'silk', mould(knot, (-0.25, -0.05, 0.3), (0.25, 0.25, 0.55), 0.02), at=at, tris=320, angle=180, wear=0)

    for i, s in enumerate((-1, 1)):
        # Legs: loose trousers gathered under the knee, bandaged shins, split-toed boots.
        hip, knee = (s * 0.17, HIP, 0), (s * 0.17, HIP - KNEE, 0)
        thigh = melt(0.08, rod((0, 0.02, 0), (0, -KNEE * 0.62, 0.01), 0.175, 0.17), ball((0, -KNEE + 0.06, 0.0), (0.165, 0.15, 0.17)))
        thigh = creased(thigh, folds(0.17, 0.018, 7.0 + i, 24, 0.8))
        fig.add(f'thigh{i}', 'dusk', mould(thigh, (-0.26, -KNEE - 0.16, -0.26), (0.26, 0.24, 0.26), 0.027), at=hip, tris=900, angle=180, wear=0)
        shin = creased(rod((0, 0.0, 0.0), (0, -0.56, 0.015), 0.125, 0.088), wound(0.085, 0.017))
        shin = melt(0.05, shin, creased(ball((0, -0.17, 0.05), (0.112, 0.2, 0.1)), wound(0.085, 0.017)))
        fig.add(f'shin{i}', 'linen', mould(shin, (-0.2, -0.7, -0.2), (0.2, 0.14, 0.22), 0.021), at=knee, tris=1100, angle=180, wear=0)
        guard = sheet(lambda u, v: (np.sin((u - 0.5) * 2.1) * (0.142 - 0.03 * v), 0.05 - v * 0.44 + 0.03 * np.cos((u - 0.5) * 3) * (1 - 2 * v), -np.cos((u - 0.5) * 2.1) * (0.152 - 0.035 * v)), 8, 5)
        fig.add(f'shin{i}', 'plate', guard, at=knee, thick=0.02, bevel=0.007)
        fig.add(f'shin{i}', 'hide', [tube([(np.sin(a) * r, y, np.cos(a) * r) for a in np.arange(14) / 14 * TAU], 0.014, 5, closed=True, flat=1.6) for y, r in ((-0.07, 0.15), (-0.33, 0.128))], at=knee)
        foot = melt(0.05, rod((0, -0.5, 0.02), (0, -0.6, 0.015), 0.1, 0.085), ball((0, -0.63, 0.03), (0.08, 0.07, 0.1)), ball((0, -0.645, -0.13), (0.092, 0.06, 0.16)), ball((-s * 0.045, -0.66, -0.26), (0.042, 0.042, 0.09)), ball((s * 0.035, -0.66, -0.25), (0.06, 0.04, 0.085)))
        foot = carve(0.012, foot, rod((-s * 0.012, -0.62, -0.2), (-s * 0.012, -0.62, -0.4), 0.009), lambda p: p[:, 1] + 0.695)
        fig.add(f'shin{i}', 'hide', mould(foot, (-0.16, -0.74, -0.4), (0.16, -0.4, 0.17), 0.019), at=knee, tris=800, angle=60)

        # Arms: sleeve, bandaged forearm with an iron guard on its back, gloved fist.
        shoulder, elbow = (s * 0.46, SHOULDER, 0), (s * 0.46, SHOULDER - ELBOW, 0)
        sleeve = creased(melt(0.06, rod((0, 0.02, 0), (0, -ELBOW * 0.8, 0), 0.142, 0.115), ball((0, -ELBOW + 0.02, 0), (0.112, 0.1, 0.112))), folds(0.14, 0.015, 11.0 + i, 27, -0.9))
        fig.add(f'upper{i}', 'robe', mould(sleeve, (-0.22, -ELBOW - 0.14, -0.22), (0.22, 0.2, 0.22), 0.024), at=shoulder, tris=700, angle=180, wear=0)
        fore = creased(rod((0, 0.0, 0), (0, -0.36, 0), 0.104, 0.075), wound(0.075, 0.014))
        fig.add(f'fore{i}', 'linen', mould(fore, (-0.17, -0.48, -0.17), (0.17, 0.13, 0.17), 0.019), at=elbow, tris=800, angle=180, wear=0)
        brace = sheet(lambda u, v, s=s: (s * np.cos((u - 0.5) * 2.2) * (0.122 - 0.026 * v), 0.0 - v * 0.33, np.sin((u - 0.5) * 2.2) * (0.122 - 0.026 * v)), 7, 4)
        fig.add(f'fore{i}', 'plate', brace, at=elbow, thick=0.018, bevel=0.006)
        fig.add(f'fore{i}', 'gold', [bead((s * (0.133 - 0.026 * v), -v * 0.33, 0), (0.014, 0.02, 0.02), 6) for v in (0.15, 0.5, 0.85)], at=elbow)
        fist = melt(0.03, rod((0, -0.38, 0), (0, -0.45, 0), 0.07, 0.075), *[rod((-s * 0.05, -0.475, -0.06 + k * 0.042), (s * 0.055, -0.5, -0.06 + k * 0.042), 0.034, 0.03) for k in range(4)], rod((-s * 0.06, -0.43, -0.05), (-s * 0.07, -0.5, 0.0), 0.03, 0.026))
        fig.add(f'fore{i}', 'hide', mould(fist, (-0.16, -0.6, -0.16), (0.16, -0.28, 0.16), 0.016), at=elbow, tris=600, angle=180)
    return fig


def bent_brow(s):
    return tube(through([(s * 0.05, 0.085, -0.345), (s * 0.13, 0.11, -0.335), (s * 0.2, 0.105, -0.3)], 6), 0.014, 5)
