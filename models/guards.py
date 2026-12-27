"""The crowd: four castle guards, light enough to stand there a hundred times. The origin is at the chest and they face +Z."""
from kit import *

# What each part is painted with. `src/game/world.ts` has the colours in the same order.
ROBE, DARK, SKIN, LINEN, STRAW, GLOW, STEEL, HAIR = range(8)


def guard(kind):
    fig = Figure(f'guard{kind}', 0.5)

    def add(ink, shape, lift=0.0, **k):
        fig.add('all', 'crowd', shape, tag=lift, ink=ink, wear=0, **{'angle': 60, **k})
    wide = lambda s: (s[0] * A([1, 1, 0.68]), s[1])
    add(ROBE, wide(lathe([(0.1, 0.06), (0.26, 0.02), (0.37, -0.1), (0.37, -0.28), (0.31, -0.55), (0.36, -0.95)], 14, ridge=lambda a, k: 1 + 0.05 * k * np.cos(a * 7))), angle=180)
    add(DARK, wide(lathe([(0.32, -0.42), (0.345, -0.45), (0.345, -0.53), (0.325, -0.56)], 14)))
    # Crossed collar, and the stiff shoulders of a castle vest.
    for s in (1, -1):
        add(LINEN, tube([(s * 0.13, 0.06, 0.1), (s * 0.1, -0.06, 0.24), (-s * 0.06, -0.3, 0.27)], 0.035, 4, flat=0.6, caps=False), angle=180)
    if kind != 1:
        for s in (1, -1):
            wing = sheet(lambda u, v, s=s: (s * (0.1 + v * 0.47), 0.09 - v * 0.05 - 0.1 * abs(u - 0.5), (u - 0.5) * (0.42 - 0.16 * v)), 2, 2)
            add(DARK, wing, thick=0.03)
            add(DARK, sheet(lambda u, v, s=s: (s * (0.13 + u * 0.15 - v * 0.08), 0.08 - v * 0.5, 0.225 + 0.045 * np.sin(v * 3) - u * 0.05), 1, 3), thick=0.02)
    # Head, with eyes and a mouth wide open: they are here for the show.
    add(SKIN, wide(lathe([(0.075, 0.0), (0.085, 0.08), (0.001, 0.09)], 8)), angle=180)
    add(SKIN, moved(lathe([(0.001, -0.2), (0.1, -0.17), (0.165, -0.06), (0.175, 0.05), (0.13, 0.15), (0.001, 0.2)], 12), (0, 0.24, 0.02)), angle=180)
    add(SKIN, bead((0, 0.22, 0.195), (0.022, 0.03, 0.03), 5))
    for s in (1, -1):
        add(HAIR, bead((s * 0.066, 0.272, 0.172), (0.02, 0.026, 0.016), 5))
        add(HAIR, tube([(s * 0.03, 0.31, 0.178), (s * 0.105, 0.325, 0.15)], 0.011, 4))
    add(DARK, bead((0, 0.14, 0.168), (0.045, 0.034, 0.02), 7), angle=180)
    add(HAIR, moved(lathe([(0.183, -0.03), (0.19, 0.05), (0.14, 0.165), (0.001, 0.215)], 12, start=0.0), (0, 0.24, -0.018)), angle=180)
    if kind == 0:
        add(STRAW, moved(lathe([(0.5, -0.02), (0.36, 0.06), (0.18, 0.17), (0.001, 0.23)], 16, ridge=lambda a, k: 1 + 0.01 * np.cos(a * 16)), (0, 0.33, 0), [('x', 0.12)]), thick=0.02)
    elif kind == 1:
        add(HAIR, tube([(0, 0.44, -0.04), (0, 0.53, -0.06), (0, 0.56, 0.05)], [0.045, 0.05, 0.03], 6), angle=180)
        add(LINEN, tube([(np.sin(a) * 0.192, 0.31, np.cos(a) * 0.192 - 0.01) for a in np.arange(12) / 12 * TAU], 0.024, 4, closed=True))
    elif kind == 2:
        add(DARK, moved(lathe([(0.31, -0.03), (0.2, 0.05), (0.17, 0.15), (0.001, 0.2)], 14), (0, 0.32, 0)), thick=0.02)
        add(STEEL, bead((0, 0.4, 0.17), (0.05, 0.05, 0.02), 6))
    else:
        add(STEEL, moved(lathe([(0.24, -0.04), (0.21, 0.02), (0.19, 0.1), (0.1, 0.18), (0.001, 0.2)], 14), (0, 0.32, 0)))
        add(DARK, sheet(lambda u, v: (np.sin((u - 0.5) * 4) * (0.2 + v * 0.07), 0.3 - v * 0.2, -np.cos((u - 0.5) * 4) * (0.2 + v * 0.07)), 8, 1), thick=0.02)

    def arm(s, elbow, hand, up):
        """A wide sleeve and a hand. `up` is how much it pumps when they cheer."""
        add(ROBE, tube([(s * 0.3, -0.05, 0), elbow], [0.12, 0.13], 7), up * 0.35, angle=180)
        e, h = A(elbow, float), A(hand, float)
        add(ROBE, tube([e, e + (h - e) * 0.55], [0.12, 0.17], 7), up * 0.7, angle=180)
        add(SKIN, tube([e + (h - e) * 0.5, h], [0.05, 0.042], 5), up, angle=180)
        add(SKIN, bead(hand, (0.062, 0.075, 0.05), 6), up, angle=180)
    if kind == 0:
        arm(1, (0.52, 0.0, 0.08), (0.56, 0.36, 0.12), 0.8)
        arm(-1, (-0.42, -0.36, 0.05), (-0.24, -0.38, 0.3), 0)
        add(STRAW, tube([(0.56, 0.36, 0.12), (0.58, 0.78, 0.13)], 0.014, 4), 0.8)
        add(GLOW, moved(lathe([(0.05, 0.17), (0.13, 0.13), (0.165, 0.0), (0.13, -0.13), (0.05, -0.17)], 10), (0.58, 0.62, 0.13)), 0.8, angle=180)
        add(DARK, moved(lathe([(0.06, 0.16), (0.065, 0.2), (0.001, 0.2)], 8), (0.58, 0.62, 0.13)), 0.8)
    elif kind == 3:
        arm(-1, (-0.5, -0.24, 0.1), (-0.58, 0.02, 0.24), 0.25)
        arm(1, (0.42, -0.36, 0.05), (0.24, -0.4, 0.3), 0)
        add(STRAW, tube([(-0.58, -0.95, 0.25), (-0.58, 0.95, 0.25)], 0.022, 5), 0.25)
        add(STEEL, tube([(-0.58, 0.93, 0.25), (-0.58, 1.0, 0.25), (-0.58, 1.22, 0.25)], [0.03, 0.05, 0.004], 4), 0.25)
    else:
        lift = 0.0 if kind == 1 else 0.06
        arm(1, (0.53, 0.04, 0.05), (0.47, 0.42 + lift, 0.12), 1)
        arm(-1, (-0.53, 0.02, 0.05), (-0.48, 0.38 - lift, 0.14), 1)
    return fig
