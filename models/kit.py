"""Tools for building the cast in Blender's Python module. Everything is shaped by code: there is nothing to import.

Two ways to make a shape:
- clay: a distance function, turned into a mesh. Good for cloth, hands and faces, because parts melt into each other.
- plate: a bent sheet with thickness and rounded edges. Good for armour.

Coordinates are the game's own: X right, Y up, Z towards the player.
"""
import gzip
import json
import struct

import bpy
import bmesh  # comes with bpy, so it must be second
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

A = np.array
TAU = np.pi * 2


# ---------------------------------------------------------------- clay

def ball(c, r):
    c, r = A(c, float), A(r, float)
    if r.ndim == 0:
        return lambda p: np.linalg.norm(p - c, axis=1) - r

    def f(p):
        q = p - c
        k0, k1 = np.linalg.norm(q / r, axis=1), np.linalg.norm(q / (r * r), axis=1)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    return f


def rod(a, b, r1, r2=None):
    """A rounded stick from a to b, thicker at one end if wanted."""
    a, b, r2 = A(a, float), A(b, float), r1 if r2 is None else r2
    ab = b - a

    def f(p):
        t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
        return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (r1 + (r2 - r1) * t)
    return f


def bent(points, radii):
    """A chain of rods."""
    fs = [rod(points[i], points[i + 1], radii[i], radii[i + 1]) for i in range(len(points) - 1)]
    return lambda p: np.min([f(p) for f in fs], axis=0)


def slab(c, half, r):
    c, half = A(c, float), A(half, float) - r

    def f(p):
        q = np.abs(p - c) - half
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r
    return f


def melt(k, *fs):
    """Joins shapes with a soft seam of width k."""
    def f(p):
        d = fs[0](p)
        for g in fs[1:]:
            e = g(p)
            h = np.maximum(k - np.abs(d - e), 0) / k
            d = np.minimum(d, e) - h * h * k * 0.25
        return d
    return f


def carve(k, f, *cuts):
    def g(p):
        d = f(p)
        for c in cuts:
            e = -c(p)
            h = np.maximum(k - np.abs(d - e), 0) / k
            d = np.maximum(d, e) + h * h * k * 0.25
        return d
    return g


def above(y, slope=0.0, bow=0.0):
    """Everything above a line that may slope and bow. For cutting."""
    return lambda p: y + slope * p[:, 2] + bow * p[:, 0] ** 2 - p[:, 1]


def turned(f, about, axis, angle):
    """The same shape, turned about a point."""
    about, m = A(about, float), spin(axis, -angle)
    return lambda p: f((p - about) @ m.T + about)


def spin(axis, angle):
    c, s = np.cos(angle), np.sin(angle)
    return {'x': A([[1, 0, 0], [0, c, -s], [0, s, c]]), 'y': A([[c, 0, s], [0, 1, 0], [-s, 0, c]]), 'z': A([[c, -s, 0], [s, c, 0], [0, 0, 1]])}[axis]


def ease(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ripple(p, size, seed=0.0):
    """Cheap smooth noise between -1 and 1."""
    q = p / size + seed
    a = np.sin(q[:, 0] * 1.7 + np.sin(q[:, 1] * 1.3 + 1.1) * 1.4) + np.sin(q[:, 1] * 1.9 + np.sin(q[:, 2] * 1.5 + 2.3) * 1.4) + np.sin(q[:, 2] * 1.6 + np.sin(q[:, 0] * 1.4 + 0.7) * 1.4)
    return a / 3


def creased(f, folds):
    """Cloth: `folds(p)` is how far the surface rises."""
    return lambda p: f(p) - folds(p)


def mould(f, lo, hi, step):
    """Turns a distance function into a mesh of quads (naive surface nets), then pulls it onto the exact surface."""
    lo, hi = A(lo, float), A(hi, float)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    axes = [lo[i] + np.arange(n[i]) * step for i in range(3)]
    ask = lambda q: np.concatenate([f(part) for part in np.array_split(q, max(1, len(q) // 200000))])
    # A rough look first. Only places near the surface are worth a close one.
    rough = [a[::4] for a in axes]
    near = ask(np.stack(np.meshgrid(*rough, indexing='ij'), -1).reshape(-1, 3)).reshape([len(a) for a in rough])
    pick = [np.minimum((np.arange(m) + 2) // 4, len(a) - 1) for m, a in zip(n, rough)]
    d = near[np.ix_(*pick)].copy()
    close = np.abs(d) < step * 6
    d[close] = ask(np.stack(np.meshgrid(*axes, indexing='ij'), -1)[close])
    corners = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    at = lambda c: d[c[0]:n[0] - 1 + c[0], c[1]:n[1] - 1 + c[1], c[2]:n[2] - 1 + c[2]]
    total, count = np.zeros((*(n - 1), 3)), np.zeros(n - 1)
    for a in corners:
        for ax in range(3):
            if a[ax]:
                continue
            b = tuple(1 if i == ax else a[i] for i in range(3))
            da, db = at(a), at(b)
            hit = (da < 0) != (db < 0)
            t = np.where(hit, da / np.where(hit, da - db, 1), 0)
            for i in range(3):
                total[..., i] += np.where(hit, a[i] + (t if i == ax else 0), 0)
            count += hit
    used = count > 0
    ids = np.full(n - 1, -1)
    ids[used] = np.arange(used.sum())
    v = lo + (np.argwhere(used) + total[used] / count[used][:, None]) * step
    quads = []
    for ax in range(3):
        u, w = (ax + 1) % 3, (ax + 2) % 3
        s = [slice(None)] * 3
        s[ax] = slice(0, n[ax] - 1)
        a = d[tuple(s)] < 0
        s[ax] = slice(1, n[ax])
        b = d[tuple(s)] < 0
        e = np.argwhere(a != b)
        e = e[(e[:, u] > 0) & (e[:, w] > 0) & (e[:, u] < n[u] - 1) & (e[:, w] < n[w] - 1)]
        out = a[tuple(e.T)]
        ring = []
        for du, dw in ((1, 1), (0, 1), (0, 0), (1, 0)):
            c = e.copy()
            c[:, u] -= du
            c[:, w] -= dw
            ring.append(ids[tuple(c.T)])
        q = np.stack(ring, 1)
        q[~out] = q[~out][:, ::-1]
        quads.append(q)
    for _ in range(2):
        g = slope(f, v, step * 0.25)
        v = v - np.clip(f(v), -step, step)[:, None] * g
    return v, [tuple(q) for q in np.concatenate(quads)]


def slope(f, v, e):
    g = np.stack([f(v + o) - f(v - o) for o in np.eye(3) * e], 1)
    return g / np.maximum(np.linalg.norm(g, axis=1), 1e-9)[:, None]


# ---------------------------------------------------------------- plates, rods and turned shapes

def sheet(at, nu, nv, round_u=False):
    """A grid of points from `at(u, v)`, both 0 to 1."""
    us, vs = np.linspace(0, 1, nu + 1)[:nu if round_u else None], np.linspace(0, 1, nv + 1)
    v = A([at(a, b) for a in us for b in vs], float)
    m, c = nv + 1, len(us)
    return v, [(i * m + j, ((i + 1) % c) * m + j, ((i + 1) % c) * m + j + 1, i * m + j + 1) for i in range(c if round_u else c - 1) for j in range(nv)]


def tube(points, radius, sides=6, closed=False, flat=1.0, caps=True):
    """A cord along points. `radius` is a number or one per point; `flat` squashes it."""
    pts = A(points, float)
    n = len(pts)
    r = np.full(n, radius) if np.isscalar(radius) else A(radius, float)
    way = np.roll(pts, -1, 0) - np.roll(pts, 1, 0) if closed else np.gradient(pts, axis=0)
    way /= np.maximum(np.linalg.norm(way, axis=1), 1e-9)[:, None]
    side = np.cross(way[0], [0, 0, 1.0])
    if np.linalg.norm(side) < 0.1:
        side = np.cross(way[0], [0, 1.0, 0])
    v = []
    for i in range(n):
        side = side - way[i] * (side @ way[i])
        side /= np.linalg.norm(side)
        up = np.cross(way[i], side)
        for k in range(sides):
            a = k / sides * TAU
            v.append(pts[i] + (side * np.cos(a) + up * np.sin(a) * flat) * r[i])
    f = [(i * sides + k, i * sides + (k + 1) % sides, ((i + 1) % n) * sides + (k + 1) % sides, ((i + 1) % n) * sides + k) for i in range(n if closed else n - 1) for k in range(sides)]
    if caps and not closed:
        f += [tuple(range(sides))[::-1], tuple((n - 1) * sides + k for k in range(sides))]
    return A(v), f


def lathe(profile, sides, start=0.0, sweep=TAU, ridge=None):
    """Turns (radius, height) points about Y. `ridge(angle, k)` scales the radius."""
    full = abs(sweep - TAU) < 1e-6
    p, n = A(profile, float), sides if full else sides + 1
    v = []
    for i in range(n):
        a = start + sweep * i / sides
        for k, (r, y) in enumerate(p):
            q = r * (ridge(a, k / (len(p) - 1)) if ridge else 1)
            v.append((np.sin(a) * q, y, np.cos(a) * q))
    m = len(p)
    f = [(i * m + j, i * m + j + 1, ((i + 1) % n) * m + j + 1, ((i + 1) % n) * m + j) for i in range(n if full else n - 1) for j in range(m - 1)]
    # Outside is outside, whether the profile was given from the top or from the bottom.
    return A(v), [q[::-1] for q in f] if p[-1][1] > p[0][1] else f


def bead(c, r, sides=6):
    v, f = lathe([(0.001, 1), (0.7, 0.7), (1, 0), (0.7, -0.7), (0.001, -1)], sides)
    return v * A(r, float) + A(c, float), f


def moved(shape, by=(0, 0, 0), turn=(), size=1.0):
    v, f = shape
    v = v * A(size, float)
    for axis, angle in turn:
        v = v @ spin(axis, angle).T
    if np.prod(A(size, float) * np.ones(3)) < 0:
        f = [q[::-1] for q in f]
    return v + A(by, float), f


def mirrored(shape):
    v, f = shape
    return v * A([-1, 1, 1]), [q[::-1] for q in f]


def both(*shapes):
    return [s for shape in shapes for s in (shape, mirrored(shape))]


def heap(shapes):
    v, f, n = [], [], 0
    for a, b in shapes:
        v.append(a)
        f += [tuple(i + n for i in q) for q in b]
        n += len(a)
    return np.concatenate(v), f


def through(points, count):
    """A smooth curve through points."""
    p = A(points, float)
    p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out = []
    for t in np.linspace(0, len(p) - 3 - 1e-9, count):
        i, u = int(t), t % 1
        a, b, c, d = p[i:i + 4]
        out.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3))
    return A(out)


# ---------------------------------------------------------------- finishing in Blender

def finish(shape, thick=0.0, bevel=0.0, smooth=0, tris=None, angle=40):
    """Thickness, rounded edges, fewer triangles. Returns corners: place, normal and skin position."""
    v, f = shape
    mesh = bpy.data.meshes.new('part')
    mesh.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, q)) for q in f])
    mesh.validate()
    o = bpy.data.objects.new('part', mesh)
    bpy.context.scene.collection.objects.link(o)
    if thick:
        m = o.modifiers.new('a', 'SOLIDIFY')
        m.thickness, m.offset = thick, 0
    if bevel:
        m = o.modifiers.new('b', 'BEVEL')
        m.width, m.segments, m.limit_method, m.angle_limit = bevel, 1, 'ANGLE', np.radians(50)
    if smooth:
        m = o.modifiers.new('c', 'SUBSURF')
        m.levels = m.render_levels = smooth
    if tris:
        m = o.modifiers.new('d', 'DECIMATE')
        count = sum(len(q) - 2 for q in f)
        m.ratio = min(1.0, tris / max(1, count))
    o.modifiers.new('e', 'TRIANGULATE')
    graph = bpy.context.evaluated_depsgraph_get()
    done = bpy.data.meshes.new_from_object(o.evaluated_get(graph))
    done.shade_smooth()
    done.set_sharp_from_angle(angle=np.radians(angle))
    nv, nl = len(done.vertices), len(done.loops)
    co, who, no = np.empty(nv * 3), np.empty(nl, int), np.empty(nl * 3)
    done.vertices.foreach_get('co', co)
    done.loops.foreach_get('vertex_index', who)
    done.corner_normals.foreach_get('vector', no)
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(mesh)
    bpy.data.meshes.remove(done)
    return co.reshape(-1, 3), who.reshape(-1, 3), no.reshape(-1, 3, 3)


def strongest(w):
    """The four bones that matter most: their numbers, then their shares."""
    who = np.argsort(-w, axis=1)[:, :4]
    share = np.take_along_axis(w, who, 1)
    return np.concatenate([who, share / share.sum(1, keepdims=True)], 1)


def sliced(shape, *cuts):
    """Cuts a shape clean along planes: (a point, the way that is thrown away, which places the cut may touch)."""
    mesh = bmesh.new()
    vs = [mesh.verts.new(tuple(map(float, p))) for p in shape[0]]
    for q in shape[1]:
        mesh.faces.new([vs[i] for i in q])
    for at, way, near in cuts:
        faces = [f for f in mesh.faces if near is None or near(f.calc_center_median())]
        geom = list({v for f in faces for v in f.verts}) + list({e for f in faces for e in f.edges}) + faces
        bmesh.ops.bisect_plane(mesh, geom=geom, dist=1e-4, plane_co=Vector(at), plane_no=Vector(way), clear_outer=True)
    loose = [v for v in mesh.verts if not v.link_faces]
    bmesh.ops.delete(mesh, geom=loose, context='VERTS')
    mesh.verts.index_update()
    out = A([tuple(v.co) for v in mesh.verts]), [tuple(v.index for v in f.verts) for f in mesh.faces]
    mesh.free()
    return out


def hug(f, y, a, lift=0.0, centre=(0, 0), far=0.9):
    """The point where a level line from the middle, at angle a from the back, leaves a shape."""
    way = A([np.sin(a), 0, np.cos(a)])
    r = far
    for _ in range(22):
        r -= float(f((A([centre[0], y, centre[1]]) + way * r)[None])[0]) * 0.75
    return A([centre[0], y, centre[1]]) + way * (r + lift)


def drape(shape, body, held, slack=0.1, frames=26, gravity=-6.0, stiff=0.6):
    """Lets a garment hang on a body with Blender's cloth simulation, so its folds are real ones.
    `held` says how firmly each place is pinned. `slack` is how much wider the cloth is cut than the shape it starts as."""
    scene = bpy.context.scene

    def put(name, v, f):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, q)) for q in f])
        o = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(o)
        return o
    under, cloth = put('under', *body), put('cloth', *shape)
    under.modifiers.new('c', 'COLLISION')
    under.collision.thickness_outer, under.collision.cloth_friction = 0.012, 12
    pins = cloth.vertex_groups.new(name='pins')
    for i, w in enumerate(held(A(shape[0], float))):
        if w > 0:
            pins.add([i], float(w), 'REPLACE')
    m = cloth.modifiers.new('c', 'CLOTH')
    c = m.settings
    c.quality, c.mass, c.air_damping = 6, 0.25, 2
    c.tension_stiffness = c.compression_stiffness = 22
    c.shear_stiffness, c.bending_stiffness = 8, stiff
    c.vertex_group_mass, c.pin_stiffness = 'pins', 1
    c.shrink_min = -slack
    m.collision_settings.distance_min, m.collision_settings.collision_quality = 0.012, 3
    m.collision_settings.use_self_collision = False
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    scene.gravity = (0, gravity, 0)
    for k in range(1, frames + 1):
        scene.frame_set(k)
    done = cloth.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    out = np.empty(len(done.vertices) * 3)
    done.vertices.foreach_get('co', out)
    for o in (under, cloth):
        bpy.data.objects.remove(o)
    scene.frame_set(1)
    return out.reshape(-1, 3), shape[1]


class Figure:
    """One character: groups that move, each made of parts in one material."""

    def __init__(self, name, reach):
        self.name, self.reach, self.parts = name, reach, []
        # For a body with one skin over many bones: (parent, place, hinge, 1 if it turns half as far).
        self.bones = None

    def add(self, group, material, shape, at=(0, 0, 0), wear=1.0, tag=0.0, ink=0, soft=0.0, skin=None, **how):
        """`shape` is in the group's own space; `at` is where the group rests, so neighbours can shade each other.
        `soft` holds the baked shade back, `tag` and `ink` are two numbers the game can read at every corner; `tag` may be worked out from places.
        `skin` gives the pull of every bone at places, for parts that bend."""
        if isinstance(shape, list):
            shape = heap(shape)
        co, tri, no = finish(shape, **how)
        self.parts.append({'group': group, 'material': material, 'co': co, 'tri': tri, 'no': no, 'at': A(at, float), 'wear': wear, 'tag': tag(co) if callable(tag) else np.full(len(co), tag), 'ink': ink, 'soft': soft, 'skin': strongest(skin(co)) if skin else np.zeros((len(co), 0))})

    def light(self, rays=40):
        """Bakes how open every corner is to the sky, and how much edges have worn."""
        v, t, n = [], [], 0
        for p in self.parts:
            if p['material'] == 'number':
                continue  # painted on, so it shades nothing
            v.append(p['co'] + p['at'])
            t.append(p['tri'] + n)
            n += len(p['co'])
        tree = BVHTree.FromPolygons([Vector(x) for x in np.concatenate(v)], [tuple(map(int, x)) for x in np.concatenate(t)])
        k = np.arange(rays) + 0.5
        phi, up = k * 2.399963, np.sqrt(1 - k / rays)
        flat = np.sqrt(1 - up * up)
        dome = np.stack([np.cos(phi) * flat, np.sin(phi) * flat, up], 1)
        for p in self.parts:
            co, tri = p['co'], p['tri']
            no = np.zeros_like(co)
            np.add.at(no, tri.ravel(), p['no'].reshape(-1, 3))
            no /= np.maximum(np.linalg.norm(no, axis=1), 1e-9)[:, None]
            side = np.cross(no, np.where(np.abs(no[:, :1]) > 0.8, [[0, 1.0, 0]], [[1.0, 0, 0]]))
            side /= np.linalg.norm(side, axis=1)[:, None]
            other, open_ = np.cross(no, side), np.zeros(len(co))
            for i, q in enumerate(co + p['at'] + no * self.reach * 0.006):
                dirs, start, free = dome[:, :1] * side[i] + dome[:, 1:2] * other[i] + dome[:, 2:] * no[i], Vector(q), 0.0
                for d in dirs:
                    far = tree.ray_cast(start, Vector(d), self.reach)[3]
                    free += 1 if far is None else (far / self.reach) ** 0.7
                open_[i] = free / rays
            # An edge stands out from the middle of its neighbours.
            mid, count = np.zeros_like(co), np.zeros(len(co))
            for a, b in ((0, 1), (1, 2), (2, 0)):
                np.add.at(mid, tri[:, a], co[tri[:, b]])
                np.add.at(mid, tri[:, b], co[tri[:, a]])
                np.add.at(count, tri[:, a], 1)
                np.add.at(count, tri[:, b], 1)
            mid /= np.maximum(count, 1)[:, None]
            gap = np.linalg.norm(co - mid, axis=1)
            bulge = ((co - mid) * no).sum(1) / np.maximum(gap, 1e-6)
            for _ in range(2):
                near = np.zeros(len(co))
                for a, b in ((0, 1), (1, 2), (2, 0)):
                    np.add.at(near, tri[:, a], bulge[tri[:, b]])
                    np.add.at(near, tri[:, b], bulge[tri[:, a]])
                bulge = bulge * 0.5 + near / np.maximum(count, 1) * 0.5
            p['open'], p['edge'] = p['soft'] + (1 - p['soft']) * open_, np.clip(bulge * 1.6 - 0.35, 0, 1) * p['wear']

    def packed(self, skin):
        """Joins parts that share a group and a material, and merges equal corners. `skin` is texture tiles per unit."""
        piles = {}
        for p in self.parts:
            tri, no = p['tri'], p['no'].reshape(-1, 3)
            co = p['co'][tri.ravel()]
            face = np.abs(p['no'].mean(1)).repeat(3, 0)
            ax = face.argmax(1)
            uv = np.where((ax == 0)[:, None], co[:, [2, 1]], np.where((ax == 1)[:, None], co[:, [0, 2]], co[:, [0, 1]])) * skin
            who = tri.ravel()
            rgb = np.stack([p['open'][who], p['edge'][who], p['tag'][who], np.full(len(who), p['ink'] / 255)], 1)
            piles.setdefault((p['group'], p['material']), []).append(np.concatenate([co, no, uv, rgb, p['skin'][who]], 1))
        for (group, material), rows in piles.items():
            rows = np.concatenate(rows)
            yield group, material, *np.unique(np.round(rows, 5), axis=0, return_inverse=True)


def save(path, figures, skin):
    """One small file for everyone: a JSON header, then 16-bit places, 8-bit normals and light, and the triangles."""
    head, body = {}, b''
    for fig in figures:
        parts, tris = [], 0
        for group, material, rows, index in fig.packed(skin.get(fig.name, 1.0)):
            index = index.ravel()
            big = max(np.abs(rows[:, :3]).max(), 1e-6)
            wide = max(np.abs(rows[:, 6:8]).max(), 1e-6)
            place = np.round(rows[:, :3] / big * 32767).astype('<i2')
            norm = np.round(np.clip(rows[:, 3:6], -1, 1) * 127).astype('i1')
            uv = np.round(rows[:, 6:8] / wide * 32767).astype('<i2')
            rgb = np.round(np.clip(rows[:, 8:12], 0, 1) * 255).astype('u1')
            bend = []
            if rows.shape[1] > 12:
                share = np.round(rows[:, 16:20] * 255).astype(int)
                share[:, 0] += 255 - share.sum(1)
                bend = [rows[:, 12:16].astype('u1').tobytes(), share.astype('u1').tobytes()]
            pad = lambda a: np.pad(a, ((0, 0), (0, 1))).astype(a.dtype).tobytes()
            blobs = [pad(place), pad(norm), uv.tobytes(), rgb.tobytes(), *bend, index.astype('<u2' if len(rows) < 65536 else '<u4').tobytes()]
            blobs = [b + b'\0' * (-len(b) % 4) for b in blobs]
            parts.append({'group': group, 'material': material, 'at': len(body), 'count': len(rows), 'index': len(index), 'size': round(float(big), 6), 'uv': round(float(wide), 6), **({'bends': True} if bend else {})})
            body += b''.join(blobs)
            tris += len(index) // 3
        head[fig.name] = {'parts': parts, 'bones': [[p, *(round(float(x), 5) for x in (*at, *axis)), half] for p, at, axis, half in fig.bones or []]}
        print(f'{fig.name}: {tris} triangles in {len(parts)} pieces')
    text = json.dumps(head, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    data = gzip.compress(struct.pack('<I', len(text)) + text + body, 9, mtime=0)
    with open(path, 'wb') as out:
        out.write(data)
    print(f'{path}: {len(data) / 1024:.0f} KB')
