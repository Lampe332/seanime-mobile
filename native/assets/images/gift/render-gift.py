"""Renders every picture of the winter special "Das Geschenk" (this folder's *.webp).

    python render-gift.py [part ...]        parts: see PARTS, none = all. Raw renders stay in %TEMP%/gift-raw.

One light for everything: cool moonlight from the upper left. Python (numpy, scipy, Pillow) draws height and colour
fields, Blender (Cycles, headless) lights them, Python turns the renders into WebP. Lengths are dp, 3 pixels each.
Parts in the accent colour become two pictures: <part>-tint (a mask the app colours) and <part>-shade (light and shadow).
"""
import os, sys, tempfile
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(tempfile.gettempdir(), "gift-raw")
BLENDER = os.environ.get("BLENDER", r"D:\Steam\steamapps\common\Blender\blender.exe")
S = 3
W, H, SIDE = 250, 375, 7
STRIP = H / 4
# part: frame in dp, exposure, pixels per dp
PARTS = {
    "paper": (W + SIDE, H, 0.0, 3), "tear": (W + SIDE, 18, 0.0, 3), "flap": (W + 20, STRIP + 26, 0.0, 3), "fold": (44, STRIP + 26, 0.0, 3),
    "band-h": (W + SIDE, 32, 0.0, 3), "band-v": (32, H, 0.0, 3), "bow": (236, 188, 0.0, 3), "loose": (220, 116, 0.0, 3),
    "tag": (184, 186, 0.0, 3), "slip": (116, 52, 0.0, 3), "cap": (290, 66, 0.0, 3),
    "scrap-1": (150, 94, 0.0, 3), "scrap-2": (124, 86, 0.0, 3),
    "ground": (900, 380, -0.3, 2), "home": (112, 132, -0.1, 4),
}
SUN = np.array([-0.46, 0.58, 0.67])


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- fields (plain Python)
def fields(parts):
    from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
    from PIL import Image, ImageDraw

    def noise(h, w, scale, seed, stretch=1.0):
        n = gaussian_filter(np.random.default_rng(seed).standard_normal((h, w)), (scale, scale * stretch), mode="reflect")
        return n / n.std()

    def grid(w, h, s=S):
        return np.meshgrid((np.arange(round(w * s)) + .5) / s, (np.arange(round(h * s)) + .5) / s)

    def asanoha(w, h, size, s=S, width=1.15, shift=(0, 0)):
        q = 3
        im = Image.new("L", (round(w * s * q), round(h * s * q))); d = ImageDraw.Draw(im); up = size * 3 ** .5 / 2
        def line(a, b): d.line([((a[0] + shift[0]) * s * q, (a[1] + shift[1]) * s * q), ((b[0] + shift[0]) * s * q, (b[1] + shift[1]) * s * q)], fill=255, width=max(1, round(width * s * q)))
        for j in range(-2, int(h / up) + 3):
            for i in range(-2, int(w / size) + 3):
                x, y = i * size + (size / 2 if j % 2 else 0), j * up
                a, b, c, e = (x, y), (x + size, y), (x + size / 2, y + up), (x - size / 2, y + up)
                line(a, b); line(a, c); line(a, e)
                for m, tri in (((x + size / 2, y + up / 3), (a, b, c)), ((x, y + up * 2 / 3), (a, e, c))):
                    for v in tri: line(m, v)
        return np.asarray(im.resize((round(w * s), round(h * s)), Image.LANCZOS), float) / 255

    def fibres(w, h, count, seed, s=S):
        rng = np.random.default_rng(seed); im = Image.new("L", (round(w * s * 2), round(h * s * 2)), 0); d = ImageDraw.Draw(im)
        for _ in range(int(count)):
            x, y, a, bend, n = rng.uniform(0, im.width), rng.uniform(0, im.height), rng.uniform(0, 6.3), rng.normal(0, .12), rng.integers(6, 20)
            pts = [(x, y)]
            for _ in range(n):
                a += bend + rng.normal(0, .08); x += np.cos(a) * 5; y += np.sin(a) * 5; pts.append((x, y))
            d.line(pts, fill=int(rng.uniform(70, 255)), width=int(rng.choice([1, 1, 2])))
        return np.asarray(im.resize((round(w * s), round(h * s)), Image.LANCZOS), float) / 255

    def tear_line(n, seed, amp, s=S):
        """A torn contour along n pixels, in dp around 0: long wander, bites and fine hair"""
        return amp * (.75 * noise(1, n, 16 * s, seed)[0] + .5 * noise(1, n, 4 * s, seed + 1)[0] + .28 * noise(1, n, 1.1 * s, seed + 2)[0] + .16 * noise(1, n, .4 * s, seed + 3)[0])

    PAPER, INK, BACK = np.array([.50, .625, .80]), np.array([.66, .77, .90]), np.array([.80, .815, .835])

    def printed(w, h, size, seed, s=S, width=1.15, shift=(0, 0)):
        """Colour and relief of the printed side: fibre, pressed pattern, slight unevenness"""
        a = asanoha(w, h, size, s, width, shift); n = a.shape; f = fibres(w, h, w * h / 34, seed, s)
        c = PAPER * (1 - a[..., None] * .55) + INK * a[..., None] * .55
        c = c * (1 + .035 * noise(*n, 14 * s, seed)[..., None] + .02 * noise(*n, .5 * s, seed + 1)[..., None]) + f[..., None] * .06
        z = gaussian_filter(a, .3 * s) * .33 + f * .06 + noise(*n, .55 * s, seed + 2) * .022
        return np.clip(c, 0, 1), z

    def plain(w, h, seed, s=S):
        f = fibres(w, h, w * h / 16, seed, s); n = f.shape
        c = BACK * (1 + .02 * noise(*n, 9 * s, seed)[..., None] + .012 * noise(*n, .5 * s, seed + 1)[..., None]) - f[..., None] * np.array([.07, .055, .035])
        return np.clip(c, 0, 1), f * .07 + noise(*n, .5 * s, seed + 2) * .03

    def save(name, z, c, a, **more): np.savez(os.path.join(RAW, name + ".npz"), z=z.astype("f4"), c=np.dstack([c, a]).astype("f4"), **more)

    def body(w, h, side, size, seed, s=S, relief=1.0, fold=True, edge=2.6, width=1.15):
        """The wrapped front with its right side: rounded edges, one overlapping sheet, soft dents, creases at the corners"""
        x, y = grid(w + side, h, s); n = x.shape
        c, z = printed(w + side, h, size, seed, s, width)
        c2, z2 = printed(w + side, h, size, seed + 9, s, width, (size * .37, size * .21))
        cut = w * .735 + (y / h) * w * .085 + .5 * noise(1, n[0], 30 * s, seed)[0][:, None]
        over = smooth(cut + .35, cut - .35, x) if fold else np.ones(n)
        lip = np.exp(-((x - cut + 1.3) / .8) ** 2) if fold else 0
        c = c * over[..., None] + c2 * (1 - over[..., None]) * .97 + np.asarray(lip)[..., None] * .05
        z = (z * over + z2 * (1 - over)) * relief + over * 1.25 + noise(*n, 34 * s, seed + 3) * .75 * relief + noise(*n, 11 * s, seed + 4) * .16 * relief
        for px, py, dx, dy in ((0, 0, 1, .82), (w, 0, -1, .7), (0, h, 1, -.75), (w, h, -1, -.9)):
            along = ((x - px) * dx + (y - py) * dy) / np.hypot(dx, dy); off = ((x - px) * -dy + (y - py) * dx) / np.hypot(dx, dy)
            z += relief * .85 * np.exp(-np.abs(off + 1.5 * np.sin(along / 9)) / 1.6) * smooth(0, 7, along) * smooth(w * .19, w * .06, along)
        for d in (x, y, h - y): z -= edge * (1 - np.sqrt(np.clip(1 - (1 - np.clip(d / edge, 0, 1)) ** 2, 0, 1)))
        beyond = np.clip(x - w + 1.2, 0, None); z -= np.where(beyond < 1.2, beyond ** 2 * .7, 1 + (beyond - 1.2) * 2.6)
        r = edge * 1.1; qx, qy = np.abs(x - (w + side) / 2) - (w + side) / 2 + r, np.abs(y - h / 2) - h / 2 + r
        a = smooth(.25, -.25, np.hypot(np.clip(qx, 0, None), np.clip(qy, 0, None)) + np.minimum(np.maximum(qx, qy), 0) - r)
        return z, c, a

    if "paper" in parts: save("paper", *body(W, H, SIDE, 43, 5))
    if "tear" in parts:
        w, h = W + SIDE, 18; x, y = grid(w, h); n = x.shape
        outer = 6 + np.clip(tear_line(n[1], 21, 1.5), -4.5, 3); inner = 14.2 + np.clip(tear_line(n[1], 31, .7), -1.6, 1.8)
        c, z = plain(w, h, 6); hair = noise(*n, .35 * S, 8) * .5
        a = smooth(outer - .35, outer + .35, y + hair) * smooth(inner + .4, inner - .4, y)
        save("tear", z * 2.2 + 1.7 * smooth(outer - .5, outer + 6, y) + noise(*n, 2.2 * S, 9) * .25, np.clip(c * 1.04, 0, .92), a)
    for name in ("flap", "fold"):
        if name not in parts: continue
        w, h = PARTS[name][:2]; x, y = grid(w, h); n = x.shape; top, low = 9., 9. + STRIP
        c, z = plain(w, h, 12); ghost = asanoha(w, h, 43); hair = noise(*n, .4 * S, 14) * .4
        t, b = top + np.clip(tear_line(n[1], 41, .95), -2.6, 2.6), low + np.clip(tear_line(n[1], 51, .95), -2.6, 2.6)
        a = smooth(t - .3, t + .3, y + hair) * smooth(b + .3, b - .3, y + hair)
        rim = np.exp(-np.minimum(y - t, b - y).clip(0) / 1.3); z = z - gaussian_filter(ghost, .5 * S) * .14
        if name == "flap":
            end = W + 7 + np.clip(tear_line(n[0], 61, 1.3), -4, 4)[:, None]
            a *= smooth(end + .3, end - .3, x + hair); rim = np.maximum(rim, np.exp(-(end - x).clip(0) / 1.3))
            z = z + 9 + noise(*n, 26 * S, 15) * .9 + 7 * smooth(W - 62, W + 6, x) ** 2 + 1.6 * np.sin(x / 31 + y / 70)
        else:
            r = 9; u = np.clip((x - 4) / r, 0, 1); z = z + r * np.sqrt(np.clip(1 - (1 - u) ** 2, 0, 1)) + 3.2 * np.exp(-((x - 13) / 6) ** 2) * smooth(4, 9, x) + noise(*n, 12 * S, 16) * .3
            a *= smooth(4, 4.6, x)
        save(name, z, np.clip(c + rim[..., None] * .1, 0, .97), a, lift=0)
    for i, name in enumerate(("scrap-1", "scrap-2")):
        if name not in parts: continue
        w, h = ((122, 66), (94, 58))[i]; x, y = grid(w, h); n = x.shape; rng = 70 + i * 40
        c, z = printed(w, h, 43, 5, shift=(9, 14)) if i == 0 else plain(w, h, 33)
        l, r = 5 + np.clip(tear_line(n[0], rng, 1.5), -4, 6)[:, None], w - 5 + np.clip(tear_line(n[0], rng + 5, 1.5), -6, 4)[:, None]
        t, b = 5 + np.clip(tear_line(n[1], rng + 10, 1.5), -4, 6), h - 5 + np.clip(tear_line(n[1], rng + 15, 1.5), -6, 4)
        hair = noise(*n, .4 * S, rng) * .4; d = np.minimum(np.minimum(x - l, r - x), np.minimum(y - t, b - y)) + hair
        core = smooth(3.2, 2.6, d + noise(*n, 2.5 * S, rng + 1) * .8)[..., None]; c = c * (1 - core) + np.array([.83, .845, .865]) * core
        crease = -np.abs((x - w * .42) + (y - h / 2) * .35)
        z = z + 1.5 * np.exp(crease / 4) + noise(*n, 13 * S, rng + 2) * .8 + 2.2 * smooth(h * .4, 0, y) ** 2 + 3.2 * smooth(w * .7, w, x) ** 2 + 2.6
        save(name, z, c, smooth(-.3, .3, d))
    if "tag" in parts:
        w, h = 150, 66; x, y = grid(w, h); n = x.shape; px, py = np.clip(x, 3, w - 3), np.clip(y, 3, h - 3)
        qx, qy = np.abs(x - w / 2) - w / 2 + 7, np.abs(y - h / 2) - h / 2 + 7
        d = 7 - np.hypot(np.clip(qx, 0, None), np.clip(qy, 0, None)) - np.minimum(np.maximum(qx, qy), 0)
        d = np.minimum(d, np.minimum((x + y - 17) / 2 ** .5, (x + h - y - 17) / 2 ** .5)); hole = np.hypot(x - 15, y - h / 2) - 3.1
        f = fibres(w, h, w * h / 12, 3); ink = np.array([.028, .036, .098])
        c = ink * (1 + .10 * noise(*n, 7 * S, 1)[..., None] + .06 * noise(*n, .5 * S, 2)[..., None]) + f[..., None] * np.array([.018, .021, .035])
        core = smooth(1.15, .75, d)[..., None]; c = c * (1 - core) + np.array([.27, .31, .42]) * core
        z = f * .08 + noise(*n, .6 * S, 4) * .035 - np.exp(-((d - 5) / .42) ** 2) * .3 * (x > 28) - 1.9 * (1 - np.sqrt(np.clip(1 - (1 - np.clip(d / 1.5, 0, 1)) ** 2, 0, 1)))
        save("tag", z + noise(*n, 24 * S, 6) * .25, np.clip(c, 0, 1), smooth(-.25, .25, d) * smooth(-.25, .25, hole))
    if "slip" in parts:
        w, h = 100, 34; x, y = grid(w, h); n = x.shape; c, z = plain(w, h, 44); hair = noise(*n, .4 * S, 46) * .3
        d = np.minimum(np.minimum(x - 3 - np.clip(tear_line(n[0], 47, .9), -2, 2)[:, None], w - 3 - np.clip(tear_line(n[0], 52, .9), -2, 2)[:, None] - x) + hair, np.minimum(y - 1, h - 1 - y))
        z = z * .8 + 3.4 * ((x - w * .45) / w * 2) ** 2 + 1.1 * np.exp(-np.abs(x - w * .37 + (y - h / 2) * .06) / 2.2) + noise(*n, 18 * S, 45) * .35 + 1.2
        save("slip", z, np.clip(c, 0, .9), smooth(-.25, .25, d))

    def pillow(top, low, x, y, s, depth, seed):
        """A snow body between two contours, thick in the middle, its skin slightly uneven"""
        inside = (y > top) & (y < low); d = distance_transform_edt(np.pad(inside, 1, mode="edge"))[1:-1, 1:-1] / s
        t = np.clip(d / depth, 0, 1); z = depth * np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1)); n = x.shape
        z = gaussian_filter(z, .9 * s) + noise(*n, 8 * s, seed) * .5 * t + noise(*n, 1.6 * s, seed + 1) * .035
        return z, np.ones(n + (3,)) * [.90, .925, .95], gaussian_filter(inside.astype(float), .35 * s)

    def cap(w, room, thick, seed, s=S):
        """The snow on an upper edge that runs along y = `room`"""
        h = room + thick * 1.35; x, y = grid(w, h, s); n = x.shape[1]; e = np.minimum(x[0], w - x[0]) / thick
        round_ = np.sqrt(np.clip(1 - (1 - np.clip(e / 1.7, 0, 1)) ** 2.4, 0, 1)); k = thick / 26
        top = room + thick * .15 - (thick * .78 + 2.6 * k * noise(1, n, 24 * s * k, seed)[0] + .7 * k * noise(1, n, 7 * s * k, seed + 1)[0]) * round_
        low = room + thick * .15 + (thick * .36 + 3.4 * k * noise(1, n, 17 * s * k, seed + 2)[0] + .8 * k * noise(1, n, 6 * s * k, seed + 3)[0]).clip(thick * .1) * round_
        return pillow(top, low, x, y, s, thick * .42, seed + 5)

    if "cap" in parts: save("cap", *cap(272, 32, 25, 82))
    if "home" in parts:
        save("home-box", *body(58, 87, 3, 17.5, 5, 6, .75, False, 1.3, .8)); save("home-cap", *cap(67, 15, 12, 98, 6))
        w, h = 112, 46; x, y = grid(w, h, 5); n = x.shape[1]; u = (x[0] - w / 2) / (w / 2 - 3)
        hill = np.clip(1 - np.abs(u) ** 3.2, 0, 1) ** .7; top = h + 6 - (33 + 1.5 * noise(1, n, 60, 71)[0] + .4 * noise(1, n, 20, 72)[0]) * hill - 8 * np.exp(-((u + .60) / .22) ** 2)
        z, c, a = pillow(top, np.full(n, h + 9.), x, y, 5, 17, 73); save("home-hill", z, c, a * (np.abs(u) < 1))
    if "ground" in parts:
        w, d = 960, 1330; s = .7; x, y = grid(w, d, s); n = x.shape; cx = x - w / 2; near = y - 640   # y grows towards the viewer, the parcel stands at near = 0
        z = noise(*n, 90 * s, 201, 1.2) * 9 + noise(*n, 38 * s, 202, 1.1) * 2.4 + noise(*n, 12 * s, 203) * .28
        calm = np.exp(-(cx / 150) ** 4 - (near / 90) ** 2); z = z * (1 - calm * .75)
        z += 25 * np.exp(-((near - 25) / 19) ** 2) * np.exp(-(np.abs(cx + 6) / 150) ** 6) * (1 + .15 * noise(1, n[1], 19 * s, 204)[0]) - 5 * np.exp(-((near + 2) / 14) ** 2 - (cx / 138) ** 8)
        z -= 270 * smooth(-62, -350, near + 26 * noise(1, n[1], 70 * s, 205)[0]) ** 1.35; z += 12 * np.exp(-((cx + 190) / 90) ** 2 - ((near + 90) / 90) ** 2) + 9 * np.exp(-((cx - 220) / 80) ** 2 - ((near + 40) / 80) ** 2)
        save("ground", z, np.ones(n + (3,)) * [.90, .925, .95], np.ones(n), s=s, w=w, d=d)


# ---------------------------------------------------------------- light (inside Blender)
def blender(parts):
    import bpy
    D = bpy.data; U = 100.0

    def material(kind):
        m = D.materials.new(kind); m.use_nodes = True; t = m.node_tree; p = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
        at = t.nodes.new("ShaderNodeAttribute"); at.attribute_name = "Col"; t.links.new(at.outputs["Color"], p.inputs["Base Color"]); t.links.new(at.outputs["Alpha"], p.inputs["Alpha"])
        def put(**k):
            for a, v in k.items(): p.inputs[a.replace("_", " ")].default_value = v
        def bump(scale, strength, dist, stretch=None):
            c, n, b = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeTexNoise"), t.nodes.new("ShaderNodeBump")
            n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = 3; b.inputs["Strength"].default_value = strength; b.inputs["Distance"].default_value = dist
            t.links.new(c.outputs["Object"], n.inputs["Vector"]); t.links.new(n.outputs["Fac"], b.inputs["Height"]); t.links.new(b.outputs["Normal"], p.inputs["Normal"])
        if kind == "paper": put(Roughness=.58, Specular_IOR_Level=.35)
        if kind == "matte": put(Roughness=.9, Specular_IOR_Level=.15)
        if kind == "satin": put(Roughness=.33, Specular_IOR_Level=.55, Sheen_Weight=.25)
        if kind == "metal": put(Roughness=.28, Metallic=1.0)
        if kind == "snow":
            put(Roughness=.62, Specular_IOR_Level=.3, Subsurface_Weight=.35, Subsurface_Scale=.05); p.inputs["Subsurface Radius"].default_value = (.5, .8, 1.2); bump(95, .22, .012)
        return m
    mats = {}

    def mesh(name, P, C, kind):
        """A grid of points (rows, columns, 3) in dp, y up, with colour and alpha per point"""
        h, w = P.shape[:2]; i = np.arange(h * w).reshape(h, w); q = np.stack([i[1:, :-1], i[1:, 1:], i[:-1, 1:], i[:-1, :-1]], -1).reshape(-1, 4)
        if C.shape[-1] == 4 and C[..., 3].min() < .01:
            keep = np.lib.stride_tricks.sliding_window_view(C[..., 3], (2, 2)).max((2, 3)).ravel() > .002; q = q[keep]
        m = D.meshes.new(name); m.vertices.add(h * w); m.vertices.foreach_set("co", (P / U).astype("f4").ravel()); m.loops.add(q.size); m.loops.foreach_set("vertex_index", q.astype("i4").ravel())
        m.polygons.add(len(q)); m.polygons.foreach_set("loop_start", np.arange(0, q.size, 4, dtype="i4")); m.update(calc_edges=True)
        m.polygons.foreach_set("use_smooth", np.ones(len(q), bool))
        c = np.ones((h * w, 4), "f4"); c[:, :C.shape[-1]] = C.reshape(-1, C.shape[-1]); m.color_attributes.new("Col", "FLOAT_COLOR", "POINT").data.foreach_set("color", c.ravel())
        if kind not in mats: mats[kind] = material(kind)
        o = D.objects.new(name, m); m.materials.append(mats[kind]); bpy.context.scene.collection.objects.link(o); return o

    def sheet(name, w, h, kind, at=(0, 0, 0), turn=None):
        """A field from fields(), centred, its middle at `at` (dp, y up)"""
        f = np.load(os.path.join(RAW, name + ".npz")); z, c = f["z"], f["c"]; n = z.shape
        x, y = np.meshgrid((np.arange(n[1]) + .5) / n[1] * w - w / 2, h / 2 - (np.arange(n[0]) + .5) / n[0] * h)
        P = np.dstack([x, y, z]); P = P @ turn.T if turn is not None else P
        return mesh(name, P + np.array(at), c, kind)

    def rot(axis, deg):
        a = np.radians(deg); c, s = np.cos(a), np.sin(a)
        return np.array({"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis])

    WHITE = .74

    def ribbon(name, C, width_dir, half, pleat=0, cut=0, turn=None, at=(0, 0, 0), rows=61):
        """A satin ribbon along the centre line C (n, 3): half its width per point, pleats, slanted end, woven edge"""
        n = len(C); v = np.linspace(-1, 1, rows); T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
        Wd = width_dir - (width_dir * T).sum(1)[:, None] * T; Wd /= np.linalg.norm(Wd, axis=1)[:, None]; N = np.cross(T, Wd)
        half, pleat = np.broadcast_to(half, n), np.broadcast_to(pleat, n); P = C[:, None] + v[None, :, None] * half[:, None, None] * Wd[:, None]
        fold = pleat[:, None] * (np.cos(v * 8.2 + .6) + .45 * np.cos(v * 15 - 1)) + half[:, None] * .10 * (1 - v ** 2)
        P = P + fold[..., None] * N[:, None]
        if cut:
            end = np.linspace(0, 1, n)[:, None]; P = P + T[:, None] * (v[None, :, None] * cut * (end[..., None] ** 6))
        P[..., 2] = .8 + 1.6 * np.log1p(np.exp((P[..., 2] - .8) / 1.6))   # it rests on what lies below, never in it
        col = np.full(P.shape, WHITE); edge = np.exp(-((np.abs(v) - .87) / .035) ** 2); col *= (1 - .22 * edge)[None, :, None]
        thread = 1 + .035 * np.sin(np.arange(n) * 2.1)[:, None] * np.sin(v * 40)[None]; col *= thread[..., None]
        P = P @ turn.T if turn is not None else P
        return mesh(name, P + np.array(at), col, "satin")

    def bow(k=1., half=9., at=(0, 0, 0), turn=None, tails=True, lift=0.):
        out = []; t = np.linspace(0, 1, 240); up = np.array([0, 0, 1.])
        def put(n, C, Wd, hw, pl, cut=0): out.append(ribbon(n, C * k, Wd, hw, pl, cut, turn, at))
        if tails:
            for n, s, dx, dy, bend in (("tail-l", -1, 47, 84, 9), ("tail-r", 1, 40, 92, -7)):
                C = np.stack([s * dx * t ** 1.15 + bend * np.sin(t * 5.4), -4 - dy * t, 0 * t], 1); T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
                q = np.cross(up, T); twist = (.72 * np.sin(t * 6.2 + (0 if s < 0 else 1.1)) * smooth(0, .25, t) * smooth(1, .72, t))[:, None]; Wd = np.cos(twist) * q + np.sin(twist) * up
                C[:, 2] = 3 + half / k * np.abs(np.sin(twist[:, 0])) + 3.5 * np.sin(t * 9) ** 2 + 5 * (1 - t) ** 3
                put(n, C, Wd, half * (.5 + .5 * smooth(0, .3, t)), 1.5 * k * (1 - smooth(0, .34, t)), s * 5 * k)
        for n, s, th, R, B, phi, droop in (("loop-l", -1, 15, 88, 29, 38, 11), ("loop-r", 1, 19, 84, 27, 36, 9)):
            th = np.radians(th); a = np.array([s * np.cos(th), np.sin(th), 0]); p = np.array([-s * np.sin(th), np.cos(th), 0]); ph = np.radians(phi + 9 * np.sin(np.pi * t))[:, None]
            b = np.cos(ph) * up + np.sin(ph) * p; A = R * np.sin(np.pi * t) ** .92; Bm = B * np.sin(2 * np.pi * t) * (1 + .12 * np.sin(np.pi * t))
            C = A[:, None] * a + Bm[:, None] * b - (droop * (A / R) ** 2)[:, None] * np.array([0, 1, 0]) + np.array([0, 0, 22.])
            Wd = np.cross(a, b) * s; open_ = smooth(0, .62, A / R); put(n, C, Wd, half * (.46 + .72 * open_), 1.9 * k * (1 - smooth(.08, .6, A / R)))
        u, v = np.meshgrid(np.linspace(-1, 1, 120), np.linspace(-1, 1, 90), indexing="ij"); wide = 9.4 * (1 + .16 * u ** 2)
        P = np.dstack([wide * np.sin(v * 1.5) + .8 * u, 11.5 * np.sin(u * 1.5), 20 + 13 * np.sqrt(np.clip(np.cos(u * 1.5) * np.cos(v * 1.45), 0, 1)) + .75 * np.cos(v * 9 + .5 * u) * np.cos(u * 1.4) + .4 * np.cos(v * 17)]) * k
        col = np.full(P.shape, WHITE) * (1 - .1 * np.cos(v * 9 + 2.6) ** 8)[..., None]
        P = P @ turn.T if turn is not None else P; out.append(mesh("knot", P + np.array(at), col, "satin")); return out

    def band(name, length, half, vertical, knot, right=None, at=(0, 0, 0), turn=None, over=1.5, dip=0.):
        """A flat ribbon over the front; gathered next to the knot, laid round the edges"""
        x = np.linspace(-.5, length + .5, int(length * 3)); near = np.exp(-((x - knot) / 20) ** 2); z = np.full(len(x), over) + .5 * np.sin(x / 17) + 3.5 * np.exp(-((x - knot) / 11) ** 2)
        z = np.convolve(np.pad(z, 9, mode="edge"), np.ones(19) / 19, "valid"); edge = 2.6; far = right if right is not None else length
        d = np.minimum(x, 1e9 if right is not None else length - x); z -= edge * (1 - np.sqrt(np.clip(1 - (1 - np.clip(d / edge, 0, 1)) ** 2, 0, 1)))
        if right is not None: z -= np.clip(x - far + .6, 0, None) * 2.6
        C = np.stack([0 * x, -x, z], 1) if vertical else np.stack([x, 0 * x, z], 1); w = np.tile([1., 0, 0] if vertical else [0, 1., 0], (len(x), 1))
        return ribbon(name, C, w, half * (1 - .3 * near), .75 * near * half / 9, 0, turn, at)

    def tube(name, C, r, color, kind="matte", closed=False):
        T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; A = np.cross(T, [0.13, .21, 1.]); A /= np.linalg.norm(A, axis=1)[:, None]; B = np.cross(T, A); a = np.linspace(0, 2 * np.pi, 17)
        P = C[:, None] + r * (np.cos(a)[None, :, None] * A[:, None] + np.sin(a)[None, :, None] * B[:, None]); return mesh(name, P, np.ones(P.shape) * color, kind)

    sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.use_denoising = True; sc.cycles.samples = 40; sc.cycles.use_adaptive_sampling = True
    sc.cycles.max_bounces = 6; sc.cycles.transparent_max_bounces = 12; sc.render.film_transparent = True; sc.view_settings.view_transform = "Standard"; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"

    def scene(): 
        for o in list(D.objects): D.objects.remove(o)
        for m in list(D.meshes): D.meshes.remove(m)
        from mathutils import Vector
        def sun(v, e, color, angle):
            l = D.lights.new("sun", "SUN"); l.energy = e; l.color = color; l.angle = np.radians(angle); o = D.objects.new("sun", l); o.rotation_euler = Vector(v).to_track_quat("Z", "Y").to_euler(); sc.collection.objects.link(o)
        sun(SUN, 3.3, (.90, .95, 1), 19); sun((.75, -.45, .5), .42, (1, .74, .48), 40)
        cam = D.cameras.new("cam"); cam.type = "ORTHO"; cam.clip_end = 200; o = D.objects.new("cam", cam); o.location = (0, 0, 60); sc.collection.objects.link(o); sc.camera = o
        w = D.worlds.new("w"); sc.world = w; w.use_nodes = True; t = w.node_tree; bg = next(n for n in t.nodes if n.type == "BACKGROUND")
        g, dot, ramp = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeVectorMath"), t.nodes.new("ShaderNodeValToRGB"); dot.operation = "DOT_PRODUCT"; dot.inputs[1].default_value = tuple(SUN / np.linalg.norm(SUN))
        t.links.new(g.outputs["Generated"], dot.inputs[0]); t.links.new(dot.outputs["Value"], ramp.inputs["Fac"]); t.links.new(ramp.outputs["Color"], bg.inputs["Color"])
        e = ramp.color_ramp.elements; e[0].position, e[0].color = 0, (.16, .22, .42, 1); e[1].position, e[1].color = .95, (.82, .92, 1.1, 1); bg.inputs["Strength"].default_value = .55

    def shoot(name, part):
        w, h, exposure, s = PARTS[part]; sc.render.resolution_x, sc.render.resolution_y = round(w * s), round(h * s); sc.camera.data.ortho_scale = max(w, h) / U
        sc.view_settings.exposure = exposure; sc.render.filepath = os.path.join(RAW, name + ".png"); bpy.ops.render.render(write_still=True)

    def catcher(z=0., turn=None):
        g = np.linspace(-900, 900, 3); x, y = np.meshgrid(g, g[::-1]); P = np.dstack([x, y, 0 * x + z]); P = P @ turn.T if turn is not None else P
        o = mesh("catcher", P, np.ones(P.shape) * .5, "matte"); o.is_shadow_catcher = True; return o

    def masks(name, part, shown):
        """The coverage of `shown` alone: everything else cuts holes"""
        m = D.materials.new("lamp"); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); e, o = t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeOutputMaterial"); t.links.new(e.outputs[0], o.inputs[0])
        for q in [q for q in D.objects if q.type == "MESH"]:
            if q in shown: q.data.materials[0] = m
            elif q.is_shadow_catcher: q.hide_render = True
            else: q.is_holdout = True
        n = sc.cycles.samples; sc.cycles.samples = 24; sc.cycles.use_denoising = False; shoot(name, part); sc.cycles.samples = n; sc.cycles.use_denoising = True

    LIE = rot("x", -46)
    for part in parts:
        scene(); fw, fh = PARTS[part][:2]
        if part == "paper": sheet(part, fw, fh, "paper"); shoot(part, part)
        elif part in ("tear", "flap", "fold"): catcher(-.6 if part == "tear" else 0); sheet(part, fw, fh, "matte"); shoot(part, part)
        elif part == "band-h":
            x, y = np.meshgrid([-900., W - fw / 2, 900.], [900., -900.]); g = mesh("catcher", np.dstack([x, y, -np.clip(x - W + fw / 2, 0, None) * 2.6 - .2]), np.ones(x.shape + (3,)) * .5, "matte"); g.is_shadow_catcher = True; o = band(part, fw, 9, False, W * .5, W, (-fw / 2, 0, 0)); shoot(part, part); masks(part + "-mask", part, [o])
        elif part == "band-v": catcher(); o = band(part, fh, 9, True, H * .4, None, (0, fh / 2, 0)); shoot(part, part); masks(part + "-mask", part, [o])
        elif part == "bow": catcher(); o = bow(1., 9., (-4, fh / 2 - 70, 0)); shoot(part, part); masks(part + "-mask", part, o)
        elif part == "loose":
            catcher(turn=LIE); t = np.linspace(0, 1, 700); o = []
            C = np.stack([-78 + 150 * t + 25 * np.sin(t * 12.2), 25 * np.cos(t * 9.4 + .5) - 4 - 10 * smooth(.86, 1, t), 3 + 19 * np.sin(t * 9.4 + 1.1).clip(0) ** 2], 1); T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
            q = np.cross([0, 0, 1.], T); q /= np.linalg.norm(q, axis=1)[:, None]; tw = (.95 * np.sin(t * 9.4 + 2.2) * smooth(0, .12, t) * smooth(1, .88, t))[:, None]; Wd = np.cos(tw) * q + np.sin(tw) * np.array([0, 0, 1.]); C[:, 2] += 9 * np.abs(np.sin(tw[:, 0]))
            o.append(ribbon("loose", C, Wd, 9., 1.0 * np.exp(-((t - .5) / .07) ** 2), 6, LIE, (0, -4, 0))); shoot(part, part); masks(part + "-mask", part, o)
        elif part in ("scrap-1", "scrap-2"):
            i = part[-1] == "2"; w, h = ((122, 66), (94, 58))[i]; catcher(turn=LIE); sheet(part, w, h, "matte" if i else "paper", (0, 0, 0), LIE @ rot("z", (-9, 16)[i])); shoot(part, part)
        elif part == "slip": catcher(-.6); sheet(part, 100, 34, "matte", (0, 2, 0)); shoot(part, part)
        elif part == "tag":
            catcher(-5); turn = rot("z", -7) @ rot("y", 5); at = np.array([2, fh / 2 - 136, 4.]); sheet(part, 150, 66, "paper", at, turn); eye = turn @ np.array([-60, 0, 1.2]) + at
            a = np.linspace(0, 2 * np.pi, 90); tube("eye", eye + np.stack([4.1 * np.cos(a), 4.1 * np.sin(a), 0 * a], 1) @ turn.T, 1.15, (.70, .74, .82), "metal")
            top = np.array([-fw / 2 + 12, fh / 2 - 3, 12.]); t = np.linspace(0, 1, 500)[:, None]; mid = eye + [-13, 50, 9]; C = (1 - t) ** 2 * top + 2 * t * (1 - t) * mid + t ** 2 * (eye + [0, .5, -1.5])
            for k in (0, np.pi): tube("thread", C + .5 * np.hstack([np.cos(t * 140 + k), .4 * np.cos(t * 140 + k), np.sin(t * 140 + k)]), .62, (.72, .77, .86))
            shoot(part, part)
        elif part == "cap": catcher(-1); sheet(part, 272, 32 + 25 * 1.35, "snow", (-2, fh / 2 - (32 + 25 * 1.35) / 2, 0)); shoot(part, part)
        elif part == "ground":
            f = np.load(os.path.join(RAW, "ground.npz")); z, w, d = f["z"], float(f["w"]), float(f["d"]); n = z.shape; PITCH = 24; turn = rot("x", PITCH - 90)
            x, y = np.meshgrid(np.linspace(-w / 2, w / 2, n[1]), np.linspace(640, 640 - d, n[0])); P = np.dstack([x, y, z]) @ turn.T
            lift = fh / 2 - 118; mesh("ground", P + [0, lift, -8], f["c"], "snow")
            b = np.array([[x, y, z] for x in (-W / 2, W / 2) for y in (0, 45) for z in (-14, H)], float); q = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (1, 5, 7, 3), (0, 2, 6, 4)]
            m = D.meshes.new("box"); m.from_pydata(((b @ turn.T + [0, lift, -8]) / U).tolist(), [], q); box = D.objects.new("box", m); sc.collection.objects.link(box)
            box.visible_camera = False; shoot("ground", part); box.visible_camera = True; box.is_holdout = True; sc.cycles.samples = 16; shoot("ground-hole", part); sc.cycles.samples = 40
        elif part == "home":
            turn = rot("z", -7); mid = np.array([-1, -6, 0.]); put = lambda x, y, z=0: tuple(turn @ np.array([x, y, z]) + mid)
            box = sheet("home-box", 61, 87, "paper", put(1.5, 0), turn); hill = sheet("home-hill", 112, 46, "snow", (0, -fh / 2 + 23, 4)); hat = sheet("home-cap", 67, 15 + 12 * 1.35, "snow", put(1, 87 / 2 + 15 - (15 + 12 * 1.35) / 2, 1), turn)
            o = [band("bh", 61, 4.6, False, 29, 58, put(-29, 8), turn, 3.4), band("bv", 87, 4.6, True, 35.5, None, put(0, 43.5), turn, 3.4)] + bow(.37, 5.4, put(0, 8, 4), turn, True)
            shoot("home", part)
            for q in [box] + o: q.is_holdout = True
            shoot("home-front", part)
            for q in [box] + o: q.is_holdout = False
            masks("home-mask", part, o)


# ---------------------------------------------------------------- pictures (plain Python)
def pictures(parts):
    from PIL import Image
    from scipy.ndimage import gaussian_filter
    NIGHT = np.array([.035, .055, .15])
    raw = lambda n: np.asarray(Image.open(os.path.join(RAW, n + ".png")).convert("RGBA"), float) / 255
    def out(name, a, q=82, size=None):
        im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype("u1"))
        if size: im = im.resize(size, Image.LANCZOS)
        im.save(os.path.join(HERE, name + ".webp"), quality=q, method=6, alpha_quality=72)
    def rim(shape, s, dp=7, sides=True):
        """1 inside, 0 at the frame: no shadow may end in a straight cut"""
        h, w = shape[:2]; y, x = np.mgrid[0:h, 0:w] / s; f = smooth(0, dp, y) * smooth(h / s, h / s - dp, y); return f * smooth(0, dp, x) * smooth(w / s, w / s - dp, x) if sides else f
    def cast(r, weight=.72):
        """Shadows (black where nothing stands) take the colour of the night"""
        r = r.copy(); d = smooth(.10, 0, r[..., :3].max(-1))[..., None]; r[..., :3] = r[..., :3] * (1 - d) + NIGHT * d
        if weight: r[..., 3] *= 1 - d[..., 0] * (1 - weight * rim(d.shape, S))
        return r
    def tones(l, *stops):
        """Snow: one brightness, painted from night blue to white"""
        at = [s[0] for s in stops]; return np.dstack([np.interp(l, at, [s[1][k] for s in stops]) for k in range(3)])
    def snow(r, dim=1):
        l = r[..., :3] @ [.3, .55, .15]; on = r[..., 3] > .98; lo, hi = np.percentile(l[on & (l > .12)], [1, 97]); l = np.clip((l - lo) / (hi - lo), 0, 1) * dim
        return tones(l, (0, (.33, .39, .64)), (.45, (.66, .74, .92)), (.8, (.90, .935, .99)), (1, (.985, .99, 1)))
    def coloured(name, r, m, keep=True, frame=1):
        lum = (r[..., :3] @ [.3, .55, .15]) * r[..., 3] / np.maximum(m, .06); lum = np.where(m > .02, lum, 0)
        core = (m > .92).astype(float); near = gaussian_filter(core, 1.6); lum = np.where((core < 1) & (near > .01), gaussian_filter(lum * core, 1.6) / np.maximum(near, .01), lum)   # edges take the light from inside, no pale rim
        ref = np.percentile(lum[m > .9], 78); low = np.clip(lum / ref, 0, 1) ** 1.12; low = low + .27 * (1 - low) ** 3; high = (np.clip((lum - ref) / (1.02 - ref), 0, 1) ** 1.1) * .82
        a = 1 - low * (1 - high); c = (high[..., None] + ((1 - low) * (1 - high))[..., None] * NIGHT) / np.maximum(a, .004)[..., None]
        s = np.clip(r[..., 3] - m, 0, 1) * .72 * frame if keep else 0 * m; A = m * a + s; c = (c * (m * a)[..., None] + NIGHT * s[..., None]) / np.maximum(A, .004)[..., None]
        out(name + "-tint", np.dstack([np.ones(m.shape + (3,)), m]), 60); out(name + "-shade", np.dstack([c, A]), 76)
    for p in parts:
        if p in ("band-h", "band-v", "bow", "loose"): m = raw(p + "-mask")[..., 3]; coloured(p, raw(p), m, True, 1 if p == "band-v" else rim(m.shape, S, 4 if p == "band-h" else 7, p != "band-h"))
        elif p == "ground":
            r, hole = raw(p), raw("ground-hole")[..., 3]; h, w = hole.shape; s = PARTS[p][3]; y, x = np.mgrid[0:h, 0:w] / s; x = x - w / s / 2
            lum = r[..., :3] @ [.3, .55, .15]; rng = np.random.default_rng(4); spark = np.zeros((h, w)); lo, hi = np.percentile(lum[(r[..., 3] > .98) & (y > 60)], [2, 98]); l = np.clip((lum - lo) / (hi - lo), 0, 1)
            # where the parcel stands: snow as around it, a little darker, for the parcel tilts and shows a sliver of it
            foot = gaussian_filter(((hole < .5) & (r[..., 3] > .5)).astype(float), 2) > .02; free = (~foot & (r[..., 3] > .9)).astype(float); near = (6 * s, 26 * s); fill = gaussian_filter(l * free, near) / np.maximum(gaussian_filter(free, near), 1e-3)
            soft = gaussian_filter(foot.astype(float), 1.5 * s); l = np.where(foot, fill, l) * (1 - .3 * soft)
            n = 90; sy, sx = (np.clip(rng.normal(175, 48, n), 70, 330) * s).astype(int), (np.clip(rng.normal(430, 150, n), 5, 890) * s).astype(int); spark[sy, sx] = rng.uniform(.25, 1, n) ** 3 * (l[sy, sx] > .5)
            spark = np.clip(gaussian_filter(spark, .6) * 3.4 + gaussian_filter(spark, 2.2) * 5, 0, 1)[..., None]; grain = rng.normal(0, .005, (h, w, 1))
            fade = 1 - smooth(190, 368, y + 8 * np.sin(x / 90)); start = 118; inner = np.abs(x) < W / 2 - 2; first = np.zeros(w)
            blocked = (hole < .5) & (r[..., 3] > .5); first[inner[0]] = [np.max(np.nonzero(blocked[:, i])[0], initial=0) for i in np.nonzero(inner[0])[0]]
            ends = np.nonzero(inner[0])[0]; first[:ends[0]] = first[ends[0]]; first[ends[-1]:] = first[ends[-1]]
            lip = smooth(-.6, 1.2, y * s - gaussian_filter(first, 2)[None]); side = smooth(W / 2 + 38, W / 2 - 3, np.abs(x))
            for mode in ("dark", "light"):
                if mode == "dark":
                    pool = np.exp(-(((x + 30) / 330) ** 2 + ((y - 122) / 105) ** 2)); c = tones(l ** 1.15 * (.30 + .66 * pool), (0, (.045, .055, .115)), (.35, (.19, .225, .365)), (.7, (.52, .59, .765)), (1, (.90, .93, .99)))
                else: c = tones(l, (0, (.62, .68, .86)), (.5, (.84, .875, .955)), (1, (.985, .99, 1)))
                c = c + spark * (.6 if mode == "dark" else .3) + grain
                out(f"ground-{mode}", np.dstack([c, r[..., 3] * fade]), 74)
                t, b = round((start - 45) * s), round((start + 40) * s); e = round((w / s / 2 - W / 2 - 40) * s)
                out(f"lip-{mode}", np.dstack([c, lip * side * smooth(start + 38, start + 14, y)])[t:b, e:w - e], 78)
        elif p == "home":
            r, m = raw("home"), raw("home-mask")[..., 3]; coloured("home-ribbon", r, m, False); f = raw("home-front"); k = f[..., 3:]; h, w = m.shape; y, x = np.mgrid[0:h, 0:w]; y, x = y / h, x / w
            free = (gaussian_filter(m, 1) < .01).astype(float); pre = np.dstack([r[..., :3] * r[..., 3:], r[..., 3]])   # paper runs on below the ribbon
            for blur in (2, 9): n = gaussian_filter(free, blur); go = (free < 1) & (n > .02); pre[go] = np.dstack([gaussian_filter(pre[..., c] * free, blur) / np.maximum(n, .02) for c in range(4)])[go]; free = np.maximum(free, go)
            r = np.dstack([pre[..., :3] / np.maximum(pre[..., 3:], .004), pre[..., 3]])
            dim = 1 - smooth(.6, .7, y) * np.clip(.10 + .42 * smooth(.74, 1.02, y) + .30 * smooth(.45, 1, x), 0, .7); f[..., :3] = snow(f, dim); r[..., :3] = r[..., :3] * (1 - k) + f[..., :3] * k; r[..., 3] = np.maximum(r[..., 3], k[..., 0]); out("home-parcel", r, 84); out("home-snow", f, 80)
        elif p == "cap": r = cast(raw(p)); d = smooth(.10, .2, raw(p)[..., :3].max(-1))[..., None]; r[..., :3] = NIGHT * (1 - d) + snow(raw(p)) * d; out(p, r, 78)
        elif p == "paper":   # moonlight falls off towards the lower right
            r = raw(p); h, w = r.shape[:2]; y, x = np.mgrid[0:h, 0:w]; r[..., :3] *= (1.07 - .30 * smooth(0, 1, (x / w * .42 + y / h * .58)))[..., None] * np.array([1 - .02, 1, 1.01]); out(p, r, 80)
        elif p == "fold": r = cast(raw(p)); r[..., 3] *= smooth(42, 13, np.arange(r.shape[1]) / S)[None]; out(p, r)
        elif p[:5] == "scrap": r = cast(raw(p)); r[..., :3] *= np.array([.80, .835, .90] if p == "scrap-2" else [.85, .82, .90]); out(p, r)
        else: out(p, cast(raw(p), 0 if p == "tag" else .72))


if __name__ == "__main__":
    if "--" in sys.argv: blender(sys.argv[sys.argv.index("--") + 1:])
    else:
        import subprocess, time
        os.makedirs(RAW, exist_ok=True); parts = sys.argv[1:] or list(PARTS); t = time.time(); fields(parts); print("fields %.0fs" % (time.time() - t))
        p = subprocess.run([BLENDER, "-b", "--factory-startup", "-noaudio", "--python-exit-code", "3", "-P", os.path.abspath(__file__), "--", *parts], capture_output=True, text=True, errors="replace")
        if p.returncode: print("\n".join((p.stdout + p.stderr).splitlines()[-25:])); sys.exit(p.returncode)
        print("light %.0fs" % (time.time() - t)); pictures(parts)
        print("pictures %.0fs, %d KB" % (time.time() - t, sum(os.path.getsize(os.path.join(HERE, f)) for f in os.listdir(HERE) if f.endswith(".webp")) // 1024))
