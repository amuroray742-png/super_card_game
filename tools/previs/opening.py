"""待旦 · 门又开了 / Blender 5.2, 24 fps. Run on a new startup file only.
Build from the project root with blender -b --factory-startup -P tools/previs/opening.py
"""

import bpy as b, math, random, os
from pathlib import Path
from math import sin, cos, pi, radians as rad
from mathutils import Vector as V, Euler

D = b.data
if D.filepath or D.is_dirty or len(D.objects) > 3:
    raise RuntimeError("请打开新的 Blender 启动文件，保留已有工作。")
ROOT = Path(__file__).resolve().parents[2]
FILM = Path(os.environ.get("DAIDAN_PREVIS_PATH", ROOT / "artifacts" / "opening-cg-v2-previs.blend"))
if FILM.exists():
    raise FileExistsError(FILM)
s = b.context.scene
for o in list(s.objects):
    D.objects.remove(o, do_unlink=True)
s.name = "待旦  /  门又开了    •    PREVIS  01"
s.frame_start = 1
s.frame_end = 1080
s.sync_mode = "FRAME_DROP"
s.render.fps = 24
s.render.resolution_x = 540
s.render.resolution_y = 960
s.render.resolution_percentage = 100
s.render.image_settings.file_format = "PNG"
s.render.image_settings.color_mode = "RGB"
s.render.image_settings.compression = 12
s.render.filepath = "//previs-frames/shot-"
try:
    s.render.engine = "CYCLES"
except TypeError:
    pass
s.cycles.samples = 6
s.cycles.max_bounces = 1
s.cycles.use_denoising = True
s.cycles.use_adaptive_sampling = False
s.render.use_persistent_data = True
s.world.use_nodes = True
bg = next(n for n in s.world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs["Color"].default_value = (0.22, 0.32, 0.55, 1)
bg.inputs["Strength"].default_value = 0.49
wn = s.world.node_tree.nodes
wl = s.world.node_tree.links.new
sky_dir = wn.new("ShaderNodeTexCoord")
sky_dir.location = (-1170, 150)
sep = wn.new("ShaderNodeSeparateXYZ")
sep.location = (-948, 150)
wl(sky_dir.outputs["Generated"], sep.inputs[0])
alt = wn.new("ShaderNodeMapRange")
alt.location = (-739, 150)
alt.inputs[1].default_value = -0.62
alt.inputs[2].default_value = 0.015
wl(sep.outputs["Z"], alt.inputs[0])
gradient = wn.new("ShaderNodeValToRGB")
gradient.location = (-505, 150)
g = gradient.color_ramp.elements
g[0].color = (0.084, 0.172, 0.355, 1)
g[1].color = (1.95, 0.86, 0.42, 1)
g.new(0.74).color = (0.59, 0.48, 0.53, 1)
wl(alt.outputs[0], gradient.inputs[0])
wl(gradient.outputs[0], bg.inputs[0])
s.view_settings.exposure = 0.55
R = random.Random(3802)
rf = R.uniform
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
O = (0, 0, 0)


def group(label):
    global col
    col = D.collections.new(label)
    s.collection.children.link(col)


def obj(name, data=None, p=O, par=None):
    o = D.objects.new(name, data)
    col.objects.link(o)
    if par:
        o.parent = par
    o.location = p
    if not data:
        o.empty_display_size = 0.12
    return o


def empty(name, p=O, par=None):
    return obj(name, None, p, par)


def frame(t):
    return round(t * 24) + 1


def key(o, t, attr, v):
    setattr(o, attr, v)
    o.keyframe_insert(data_path=attr, frame=frame(t))


def move(o, *points):
    for t, p in points:
        key(o, t, "location", p)
    return o


def turn(o, *points):
    for t, p in points:
        key(o, t, "rotation_euler", tuple(map(rad, p)))
    return o


def size(o, *points):
    for t, v in points:
        key(o, t, "scale", (v, v, v) if isinstance(v, (float, int)) else v)
    return o


def rgb(c):
    return tuple((k / 255) ** 2.2 for k in bytes.fromhex(c)) + (1,)


mats = {}


def material(id, c, metal=0, glow=0):
    m = D.materials.new(id)
    m.diffuse_color = rgb(c)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    link = m.node_tree.links.new
    core = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    out = next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
    core.inputs["Base Color"].default_value = rgb(c)
    core.inputs["Roughness"].default_value = 0.53
    core.inputs["Metallic"].default_value = metal
    if glow:
        core.inputs["Emission Color"].default_value = rgb(c)
        core.inputs["Emission Strength"].default_value = glow

    # Aerial perspective. A single mix per surface avoids a marching volume on mobile framing tests.
    def node(kind, x, y):
        n = nodes.new("ShaderNode" + kind)
        n.location = (x, y)
        return n

    if not glow:
        cam = node("CameraData", -650, 580)
        fog = node("MapRange", -410, 580)
        link(cam.outputs["View Distance"], fog.inputs[0])
        fog.inputs[1].default_value = 4
        fog.inputs[2].default_value = 89
        fog.inputs[4].default_value = 0.92
        sky = node("Emission", -120, 425)
        sky.inputs["Color"].default_value = (0.312, 0.321, 0.415, 1)
        mix = node("MixShader", 210, 360)
        link(fog.outputs[0], mix.inputs[0])
        link(core.outputs[0], mix.inputs[1])
        link(sky.outputs[0], mix.inputs[2])
        link(mix.outputs[0], out.inputs[0])
        out.location = (500, 320)
    mats[id] = m


for a in [
    ("rock", "615e62"),
    ("rock2", "86786b"),
    ("sand", "ad8b70"),
    ("light", "debc8a"),
    ("earth", "71503c"),
    ("bone", "e4c99c"),
    ("w", "dbc39a"),
    ("oak", "905234"),
    ("edge", "c9864a"),
    ("dark", "161d2c"),
    ("blue", "20364b"),
    ("cloth", "325375"),
    ("jade", "12625a"),
    ("navy", "152337"),
    ("gold", "e8a444", 0.54),
    ("bronze", "9d6240", 0.6),
    ("iron", "445269", 0.42),
    ("slate", "617183", 0.32),
    ("steel", "a9bbc2", 0.62),
    ("silver", "dfe9ed", 0.54),
    ("black", "101320"),
    ("monster", "211d33", 0.24),
    ("claw", "513650", 0.34),
    ("eyes", "ff391a", 0, 5),
    ("skin", "c58357"),
    ("red", "ac2222"),
    ("wine", "681429"),
    ("plum", "583461"),
    ("flag", "fff1d4", 0, 0.33),
    ("ember", "ff5c20", 0, 4),
    ("hot", "ffc453", 0, 5),
    ("ice", "4aeafa", 0, 3),
    ("white", "fff5c7", 0, 4),
    ("water", "1b8391", 0.2),
    ("sun", "ffdea0", 0, 4),
]:
    material(*a)


# Build each rigid part as one editable mesh. Local +Z up, -Y forward.
class Mesh:
    def __init__(self):
        self.v = []
        self.f = []
        self.ids = []

    def add(self, c, v, f):
        i = len(self.v)
        self.v.extend(v)
        self.f.extend([tuple(i + k for k in face) for face in f])
        self.ids.extend([c] * len(f))

    def box(self, c, p, d, r=O):
        a = V(p)
        q = Euler(tuple(map(rad, r))).to_matrix()
        self.add(
            c,
            [
                a + q @ V((u * d[0] / 2, v * d[1] / 2, w * d[2] / 2))
                for w in [-1, 1]
                for v in [-1, 1]
                for u in [-1, 1]
            ],
            [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)],
        )

    def loft(self, c, rows, n=10):
        vv = []
        ff = []
        for i, (x, y, z, rx, ry) in enumerate(rows):
            for j in range(n):
                a = (j + 0.5) * 2 * pi / n
                vv.append((x + rx * cos(a), y + ry * sin(a), z))
                if i:
                    a = (i - 1) * n + j
                    b = (i - 1) * n + (j + 1) % n
                    ff.append((a, b, b + n, a + n))
        k = len(vv)
        ff.extend([tuple(reversed(range(n))), tuple(range(k - n, k))])
        self.add(c, vv, ff)

    def ell(self, c, p, d, n=10):
        x, y, z = p
        a, b, h = d
        m = max(4, n // 2)
        self.loft(
            c,
            [
                (x, y, z + h * sin(t), a * cos(t), b * cos(t))
                for t in [pi * (i / m - 0.5) * 0.975 for i in range(m + 1)]
            ],
            n,
        )

    def beam(self, c, a, b, r, t=None, n=9):
        a, b = V(a), V(b)
        q = (b - a).to_track_quat("Z", "Y")
        v = []
        f = []
        for p, d in [(a, r), (b, t if t != None else r)]:
            for i in range(n):
                k = 2 * pi * i / n
                v.append(p + q @ V((d * cos(k), d * sin(k), 0)))
        f.append(tuple(reversed(range(n))))
        f.append(tuple(range(n, 2 * n)))
        for i in range(n):
            j = (i + 1) % n
            f.append((i, j, j + n, i + n))
        self.add(c, v, f)

    def ring(self, c, p, r, w, axis="y", n=28):
        ax = {"z": (X, Y), "x": (Y, Z), "y": (X, Z)}[axis]

        def at(a):
            return V(p) + r * (cos(a) * ax[0] + sin(a) * ax[1])

        for i in range(n):
            self.beam(c, at(2 * pi * i / n), at(2 * pi * (i + 1) / n), w, n=6)

    def make(self, name, p=O, par=None):
        me = D.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        ids = list(dict.fromkeys(self.ids))
        for id in ids:
            me.materials.append(mats[id])
        idx = {k: i for i, k in enumerate(ids)}
        me.polygons.foreach_set("material_index", [idx[k] for k in self.ids])
        me.update()
        return obj(name, me, p, par)


def lamp(label, p, color, power, width=1, kind="POINT", aim=None, par=None):
    d = D.lights.new(label, kind)
    d.color = rgb(color)[:3]
    d.energy = power
    if kind == "AREA":
        d.size = width
    if kind == "SUN":
        d.angle = 0.13
    if kind == "POINT":
        d.shadow_soft_size = width
    o = obj(label, d, p, par)
    if aim:
        o.rotation_euler = (V(aim) - V(p)).to_track_quat("-Z", "Y").to_euler()
    return o


def fade(light, *keys):
    for t, k in keys:
        key(light.data, t, "energy", k)


def point(name, p, c, sz=1):
    m = Mesh()
    m.ell(c, O, (sz, sz, sz), 8)
    return m.make(name, p)


group("00   /   光 · 破晓")
lamp("斜阳", (6, 12, 7), "ffdda4", 3.2, 1, "SUN", O)
lamp("冷面光", (-5, 5, 7), "9dcaff", 820, 6, "AREA", (0, 0, 1))
lamp("轮廓光", (3, -4, 6), "ffd28a", 1250, 4, "AREA", (0, 0, 1))


# Articulated doubles. Each prop attaches to the hand or to the chest.
class Actor:
    def __init__(self, name, p, role="guard", yaw=180, h=1):
        self.role = role
        self.root = empty(name, p)
        self.root.rotation_euler.z = rad(yaw)
        self.root.scale = (h,) * 3
        nurse = role == "nurse"
        body, trim, cape = {
            "guard": ("cloth", "iron", "jade"),
            "bow": ("cloth", "steel", "edge"),
            "nurse": ("jade", "flag", "jade"),
            "elder": ("oak", "edge", "rock"),
            "spear": ("gold", "bronze", "plum"),
            "banner": ("silver", "gold", "flag"),
            "hero": ("navy", "gold", "red"),
            "bone": ("wine", "bronze", "wine"),
        }[role]
        self.hip = empty(name + " · 平衡", (0, 0, 0.89), self.root)
        r = self.hip
        m = Mesh()
        m.loft(
            body,
            [
                (0, 0, -0.18, 0.233, 0.17),
                (0, 0, 0.11, 0.18, 0.13),
                (0, 0, 0.39, 0.26, 0.16),
                (0, 0, 0.53, 0.218, 0.134),
                (0, 0, 0.57, 0.11, 0.095),
            ],
        )
        m.beam("skin", (0, 0, 0.52), (0, 0, 0.68), 0.088)
        m.loft("dark", [(0, 0, 0.01, 0.204, 0.161), (0, 0, 0.105, 0.198, 0.147)])
        m.box(trim, (0, -0.155, 0.063), (0.12, 0.04, 0.077))
        if not nurse:
            for j in range(4):
                z = 0.15 + j * 0.069
                m.loft(
                    body,
                    [
                        (0, 0, z, 0.22 + j * 0.014, 0.156 + j * 0.009),
                        (0, 0, z + 0.066, 0.211 + j * 0.014, 0.149 + j * 0.009),
                    ],
                )
            m.box(trim, (0, -0.186, 0.377), (0.122, 0.032, 0.122), (0, 45, 0))
            m.box(body, (0, -0.211, 0.377), (0.078, 0.016, 0.078), (0, 45, 0))
        if nurse:
            m.loft(
                "navy", [(0, 0, -0.82, 0.365, 0.33), (0, 0, -0.23, 0.25, 0.20), (0, 0, 0.023, 0.19, 0.149)]
            )
            m.box("flag", (0, -0.154, 0.38), (0.195, 0.021, 0.196), (0, 45, 0))
        m.loft(cape, [(0, 0, 0.465, 0.273, 0.193), (0, 0, 0.535, 0.235, 0.168), (0, 0, 0.61, 0.148, 0.143)])
        m.make("衣甲", O, r)
        m = Mesh()
        m.loft(
            "skin",
            [
                (0, -0.048, -0.127, 0.071, 0.091),
                (0, -0.015, -0.048, 0.119, 0.123),
                (0, 0, 0.103, 0.128, 0.15),
                (0, 0, 0.184, 0.078, 0.09),
            ],
        )
        m.ell("skin", (0, -0.135, 0.015), (0.026, 0.03, 0.046), 7)
        for i in [-1, 1]:
            m.ell("skin", (0.119 * i, 0, 0.022), (0.026, 0.025, 0.041), 7)
            m.box("black", (i * 0.049, -0.132, 0.051), (0.054, 0.015, 0.011), (0, -12 * i, i * 16))
            m.box("black", (i * 0.048, -0.134, 0.03), (0.023, 0.016, 0.012))
        m.box("wine", (0, -0.14, -0.06), (0.054, 0.01, 0.006))
        if role in ["guard", "bow", "bone"]:
            m.loft(
                "iron",
                [(0, 0, 0.079, 0.169, 0.192), (0, 0, 0.142, 0.156, 0.171), (0, 0, 0.225, 0.069, 0.081)],
            )
            m.loft(trim, [(0, 0, 0.077, 0.18, 0.196), (0, 0, 0.094, 0.181, 0.194)])
            for sign in [-1, 1]:
                m.box("iron", (sign * 0.127, -0.004, -0.007), (0.042, 0.174, 0.184), (9, 0, 0))
            m.beam(cape, (0, 0.07, 0.22), (0, 0.24, 0.18), 0.046, 0.011)
        else:
            hair = {"banner": "edge", "elder": "rock2", "spear": "edge"}.get(role, "black")
            m.ell(hair, (0, 0.043, 0.095), (0.15, 0.16, 0.154))
            m.ell(hair, (0, 0.11, -0.005), (0.139, 0.119, 0.132))
            if role in ["nurse", "hero", "elder"]:
                m.ell(hair, (0, 0.106, 0.225), (0.082, 0.08, 0.10))
                m.beam(trim, (0, 0.102, 0.224), (0, 0.102, 0.257), 0.085)
            if role == "nurse":
                m.ell("flag", (0, 0.048, 0.207), (0.165, 0.15, 0.048))
            if role in ["hero", "elder"]:
                m.loft(hair, [(0, -0.107, -0.183, 0.041, 0.051), (0, -0.075, -0.092, 0.098, 0.094)])
            m.loft(trim, [(0, 0, 0.105, 0.15, 0.166), (0, 0, 0.14, 0.148, 0.167)])
        self.head = m.make("视线", (0, -0.015, 0.715), r)
        self.leg = []
        self.arm = []
        self.shin = []
        for i in [-1, 1]:
            m = Mesh()
            m.beam("dark", O, (0, 0, -0.403), 0.124, 0.087)
            m.ell(trim, (0, -0.04, -0.396), (0.087, 0.088, 0.107), 8)
            thigh = m.make("腿", (0.12 * i, 0, -0.017), r)
            self.leg.append(thigh)
            m = Mesh()
            m.beam("navy", O, (0, 0.01, -0.402), 0.095, 0.061)
            m.beam(body, (0, 0, -0.09), (0, 0, -0.276), 0.095, 0.072)
            m.ell("dark", (0, -0.049, -0.412), (0.087, 0.159, 0.071), 8)
            self.shin.append(m.make("胫", (0, 0, -0.395), thigh))
            if nurse:
                thigh.scale = (0.001,) * 3
            m = Mesh()
            m.ell(body, (0, 0, -0.036), (0.133, 0.153, 0.14), 9)
            m.beam(body, O, (0, 0.065, -0.298), 0.099, 0.079)
            if not nurse:
                m.beam(trim, (0, 0.012, -0.09), (0, 0.009, -0.058), 0.138, 0.13)
            m.beam(trim, (0, 0.065, -0.298), (-i * 0.064, -0.188, -0.398), 0.087, 0.052)
            m.ell("skin", (-i * 0.074, -0.216, -0.412), (0.064, 0.071, 0.063), 8)
            self.arm.append(m.make("臂", (0.264 * i, 0, 0.472), r))
        m = Mesh()
        long = role in ["banner", "hero", "spear"]
        length = 1.12 if long else 0.59
        for i in range(8):
            f = (i - 4) / 4

            def cloth(k, t):
                return (
                    k * (0.263 + t * 0.186),
                    0.107 + t * (0.36 if long else 0.18) + 0.073 * cos(9 * k) * t,
                    0.547 - t * length + 0.07 * t * cos(6 * k),
                )

            m.add(cape, [cloth(f, 0), cloth(f + 0.25, 0), cloth(f + 0.25, 1), cloth(f, 1)], [(0, 1, 2, 3)])
        self.cape = m.make("披风", O, r)
        self.pose(-28, -28)
        if role == "bow":
            m = Mesh()
            m.box("oak", (0, -0.51, 0), (0.065, 0.832, 0.077))
            m.box("iron", (0, -0.615, 0.043), (0.031, 0.692, 0.026))
            for i in [-1, 1]:
                m.beam("steel", (0, -0.797, 0), (i * 0.325, -0.736, 0), 0.026, 0.023)
                m.beam("steel", (i * 0.325, -0.736, 0), (i * 0.47, -0.607, 0), 0.023, 0.012)
                m.beam("bone", (i * 0.47, -0.607, 0), (0, -0.32, 0), 0.005)
            self.prop = m.make("守军 · 空弩", (0, -0.004, 0.351), r)
            self.pose(-49, -48)
        if role in ["hero", "banner", "spear", "guard", "bone"]:
            m = Mesh()
            m.beam("oak", (0, 0, -1.08), (0, 0, 1.51), 0.031, 0.026)
            m.beam("gold", (0, 0, 1.38), (0, 0, 1.54), 0.051, 0.035)
            m.beam("silver", (0, 0, 1.5), (0, 0, 1.93), 0.075, 0.001, 5)
            if role == "hero":
                m.beam("gold", (0, 0, 1.28), (0.236, 0, 1.43), 0.046, 0.051)
                m.beam("silver", (0.236, 0, 1.43), (0.234, 0, 1.77), 0.084, 0.001, 5)
            if role == "banner":
                for j in range(16):

                    def flag(k, h):
                        u = k / 16
                        return (
                            0.88 * u,
                            0.06 + 1.68 * u,
                            0.61 + h * 0.851 + 0.08 * sin(k * 0.61) - 0.224 * u,
                        )

                    m.add("flag", [flag(j, 0), flag(j + 1, 0), flag(j + 1, 1), flag(j, 1)], [(0, 1, 2, 3)])
            self.prop = m.make("长旗" if role == "banner" else "兵器", (-0.187, -0.44, 0.337), r)
            self.prop.rotation_euler.x = rad(8 if role == "banner" else 65)
            self.pose(-44, -28)
            if role in ["guard", "bone"]:
                m = Mesh()
                m.beam(body, O, (0, 0.059, 0), 0.335, n=12)
                m.ring(trim, O, 0.335, 0.024, n=12)
                m.ell(trim, O, (0.096, 0.085, 0.096), 8)
                m.make("盾", (0.25, -0.46, 0.214), r)
        if role == "nurse":
            self.pose(-20, -52)
            self.prop = lantern("提灯", (0.197, -0.464, 0.116), r)

    def pose(self, a, b):
        for arm, angle in zip(self.arm, (a, b)):
            arm.rotation_euler.x = rad(angle)

    def stride(self, start, end, period=0.54, run=True, phase=0):
        step = period / 6
        t = start
        while t < end + 0.021:
            w = (t - start) * 2 * pi / period + phase
            for j in [0, 1]:
                u = w + j * pi
                v = sin(u)
                key(self.leg[j], t, "rotation_euler", (rad((-13 - 39 * v) if run else (-7 - 19 * v)), 0, 0))
                key(
                    self.shin[j],
                    t,
                    "rotation_euler",
                    (rad((52 if run else 27) * (0.64 + 0.61 * cos(u))), 0, 0),
                )
            key(self.hip, t, "location", (0, 0, 0.867 - (0.045 if run else 0.019) * cos(2 * w)))
            key(self.hip, t, "rotation_euler", (rad(12 if run else 3), 0, 0.095 * sin(w)))
            key(self.cape, t, "rotation_euler", (0.245 + 0.082 * cos(w) if run else 0.06 * sin(w), 0, 0))
            t += step


def lantern(label, p, par):
    m = Mesh()
    m.beam("hot", (0, 0, -0.035), (0, 0, 0.127), 0.082, 0.068)
    for z in [-0.059, 0.124]:
        m.beam("bronze", (0, 0, z), (0, 0, z + 0.028), 0.103, 0.086)
    for i in [-1, 1]:
        m.beam("gold", (i * 0.081, 0, -0.052), (i * 0.081, 0, 0.141), 0.011)
    m.ring("bronze", (0, 0, 0.201), 0.062, 0.012)
    return m.make(label, p, par)


def wagon(name, p, freight=False):
    root = empty(name, p)
    m = Mesh()
    for i in [-1, 1]:
        m.beam("iron", (-1, i * 0.87, 0.51), (1, i * 0.87, 0.51), 0.092)
        m.box("oak", (i * 0.541, 0, 0.704), (0.131, 4, 0.168))
        for j in range(3):
            m.box("oak" if not freight else "slate", (i * 0.765, 0, 0.956 + 0.192 * j), (0.083, 3, 0.177))
        for k in [-1, 0, 1]:
            m.box("iron", (i * 0.82, k * 1.35, 1.1), (0.085, 0.11, 0.826))
    for k in range(12):
        m.box("edge", (0, -1.46 + k * 0.251, 0.82), (1.64, 0.245, 0.089))
    if freight:
        for j in range(4):
            for k in [-1, 0, 1]:
                m.ell("w", (k * 0.46, -1.05 + j * 0.68, 1.32), (0.26, 0.36, 0.45))
                m.ell("sand", (k * 0.46, -1.05 + j * 0.68, 1.64), (0.14, 0.18, 0.12))
        for i in [-1, 1]:
            m.box("ember", (i * 0.647, -1.526, 0.843), (0.264, 0.055, 0.154))
    else:
        for k in range(6):
            m.box("edge", (-0.592 + k * 0.237, 0, 1.359), (0.227, 3.46, 0.205))
        for j in [-1, 1]:
            m.box("iron", (0, j * 0.96, 1.47), (1.46, 0.144, 0.055))
            for k in [-1, 0, 1]:
                m.ell("gold", (0.565 * k, j * 0.96, 1.503), (0.034, 0.034, 0.02))
            for i in [-1, 1]:
                m.box("light", (i * 0.904, j * 0.64, 1.021), (0.031, 0.046, 0.743))
    m.make("载荷", O, root)
    m = Mesh()
    for i in [-1, 1]:
        for j in [-1, 1]:
            x = i * 0.946
            y = j * 0.87
            m.ring("oak", (x, y, 0.54), 0.474, 0.081, "x", 20)
            m.ring("iron", (x, y, 0.54), 0.548, 0.021, "x", 20)
            m.beam("gold", (x - i * 0.095, y, 0.54), (x + i * 0.11, y, 0.54), 0.132)
            for k in range(10):
                a = k * pi / 5
                m.beam("oak", (x, y, 0.54), (x, y + 0.47 * cos(a), 0.54 + 0.47 * sin(a)), 0.029)
    m.make("轮组", O, root)
    return root


def talon(name, p, h=1, stone=False):
    m = Mesh()
    a = "rock" if stone else "monster"
    c = "rock2" if stone else "claw"
    m.beam(a, (0, 2.6, 1.1), O, 0.41, 0.26)
    for dx in [-1, 1]:
        m.beam(c, (dx * 0.18, 0.34, 0.066), (dx * 0.84, 1.2, 0.726), 0.187, 0.002)
    m.ell(c, O, (0.536, 0.39, 0.31))
    for k in range(-2, 3):
        x = k * 0.206
        off = abs(k) * 0.093
        m.beam(a, (x, 0, 0), (x * 1.26, -0.442 + off, -0.21), 0.159, 0.135)
        m.beam(c, (x * 1.26, -0.442 + off, -0.21), (x * 1.37, -0.516 + off, -0.51 + off), 0.135, 0.095)
        m.beam(
            "iron" if stone else "bone",
            (x * 1.37, -0.516 + off, -0.51 + off),
            (x * 1.23, -0.693 + off, -0.72 + off),
            0.101,
            0.006,
        )
        m.ell("bronze" if stone else "eyes", (x, -0.214, 0.101), (0.05, 0.047, 0.05), 6)
    o = m.make(name, p)
    o.scale = (h,) * 3
    return o


def make_beast():
    m = Mesh()
    m.ell("monster", (0, 0, 0.96), (0.46, 0.71, 0.618))
    m.ell("claw", (0, -0.502, 1.148), (0.379, 0.34, 0.392))
    m.beam("dark", (0, -0.619, 1.18), (0, -0.917, 0.966), 0.302, 0.154)
    for i in [-1, 1]:
        m.beam("eyes", (0.053 * i, -0.937, 1.18), (0.248 * i, -0.834, 1.257), 0.041, 0.019)
        m.beam("bone", (0.274 * i, -0.461, 1.36), (0.512 * i, -0.291, 1.912), 0.131, 0.007)
        m.beam("bone", (0.154 * i, -0.896, 1.024), (0.137 * i, -0.994, 0.826), 0.062, 0.003)
        for j in range(3):
            m.beam(
                "claw", (0.238 * i, 0.18 * j, 1.246), (0.738 * i, 0.22 * j, 1.827 - j * 0.128), 0.143, 0.008
            )
        m.beam("claw", (0.337 * i, -0.231, 1.128), (0.68 * i, -0.395, 0.538), 0.257, 0.15)
        m.beam("monster", (0.68 * i, -0.395, 0.538), (0.5 * i, -0.716, 0.072), 0.162, 0.086)
        m.beam("monster", (0.264 * i, 0.372, 0.81), (0.246 * i, 0.477, 0.079), 0.188, 0.116)
    return m.make("游荡者 · 领头", (-259, 3, -16))


def march(proto, n, a, b, t0, t1, h):
    o = obj(n, proto.data)
    o.scale = (h,) * 3
    o.rotation_euler.z = math.atan2(b[0] - a[0], a[1] - b[1])
    move(o, (t0, a), (t1, b))
    for i in range(22):
        key(
            o,
            t0 + i * (t1 - t0) / 21,
            "rotation_euler",
            (rf(-0.135, 0.135), (-1) ** i * 0.11, o.rotation_euler.z),
        )
    return o


group("01   /   灾变 · 货运桥")
CX = -250
beast = make_beast()
m = Mesh()
m.box("navy", (CX, 6, -11), (145, 174, 1))
for i in range(-2, 4):
    y = i * 8
    if i == 1:
        continue
    m.box("iron", (CX, y, -0.38), (10, 7.98, 0.74))
    for sg in [-1, 1]:
        x = CX + sg * 4.88
        m.box("slate", (x, y, 0.341), (0.17, 7.96, 0.661))
        m.box("ice", (x, y, 0.673), (0.14, 7.7, 0.018))
        m.box("light", (CX + sg * 2, y, 0.004), (0.092, 3.71, 0.021))
        m.box("slate", (x - sg * 1.9, y, -5.77), (1.3, 1.75, 10.41))
for sg in [-1, 1]:
    for k in range(32):
        x = CX + sg * rf(9, 32)
        y = rf(-17, 51)
        sz = rf(6, 35)
        m.box(R.choice(["blue", "iron", "navy"]), (x, y, sz / 2 - 10), (4.6, 4.6, sz))
        m.box("slate", (x, y, sz - 10), (3.71, 3.73, 1.15))
        for j in range(7):
            m.box("gold" if j % 3 == 1 else "steel", (x - sg * 2.31, y, sz - 11 - j * 1.61), (0.05, 4, 0.493))
        m.box("ember", (x - sg * 2.35, y - 2, sz - 12), (0.072, 0.081, 3.9))
for i, y in enumerate([2, 14, 22]):
    for sg in [-1, 1]:
        m.box("navy", (CX + sg * 3.91, y, 4.1), (1.8, 1.94, 9.7))
        m.box("bronze", (CX + sg * 3.02, y - 0.842, 4), (0.388, 0.348, 8.17))
        for j in range(6):
            m.box("ember", (CX + sg * 3.98, y - 1, 1 + j * 1.33), (1.41, 0.04, 0.085))
    m.box("iron", (CX, y, 8.43), (9.4, 1.8, 1.13))
    u = Mesh()
    for j in range(12):
        w = rf(0.87, 1.7)
        u.box("eyes", (rf(-0.264, 0.264), 0, (j - 5.5) * 0.659), (w, 0.06, 0.708))
        u.box("hot", (rf(-0.055, 0.055), -0.06, (j - 5.5) * 0.659), (w * 0.28, 0.021, 0.683))
    r = u.make("裂隙 · 失控", (CX, y, 4))
    onset = [0.12, 4.16, 4.96][i]
    size(r, (onset, 0.01), (onset + 0.35, (0.38, 1, 1)), (onset + 0.618, (3.659, 1, 1)))
m.make("自动城 · 高架路网")
m = Mesh()
m.box("slate", O, (10, 8, 0.846))
span = m.make("桥板断裂", (CX, 8, -0.42))
turn(span, (5.45, O), (6.88, (-48, 14, -9)), (7.8, (-88, 28, 0)))
move(span, (5.45, (CX, 8, -0.42)), (6.8, (CX, 8, -5.27)), (7.8, (CX, 8, -14)))
truck = wagon("粮车 · 倾覆", (CX, 1.07, 0), True)
truck.scale = (1.4,) * 3
move(
    truck,
    (0.35, (CX, 1.07, 0)),
    (1.6, (CX, -2, 0.28)),
    (2.39, (CX + 0.23, -3.68, 1.38)),
    (3.53, (CX + 2.6, -6.6, 1.22)),
    (4.54, (CX + 4, -7.5, 1.07)),
)
turn(truck, (0.29, O), (1.49, (-4, 1, -3)), (2.57, (7, 61, 12)), (3.37, (5, 104, 27)), (4.15, (0, 90, 27)))
cl = talon("异兽 · 破门", (CX, 4, 4), 2.95)
move(
    cl,
    (1.53, (CX, 4, 4)),
    (2.28, (CX, -0.36, 4.44)),
    (3.26, (CX - 0.55, -4, 2.86)),
    (4.61, (CX - 0.21, -6, 3.09)),
)
for i in range(16):
    x = rf(-3, 3)
    march(beast, "破城", (CX + x, 18 + rf(-2, 5), 0), (CX + x, -6 + rf(-3, 3), 0), 3.5, 6.91, rf(0.74, 1.356))
for i in range(72):
    x = rf(-2.6, 1.43)
    o = point("飞溅 · 谷粒", (CX, -4, 1), "light", rf(0.018, 0.064))
    t = rf(1.94, 2.72)
    move(
        o,
        (t, (CX + 0.41, -4, 1.3)),
        (t + 0.375, (CX + x * 0.5, -5.98, rf(1.25, 3.58))),
        (t + 1, (CX + x, -8.79, 0.086)),
    )
    size(o, (t - 0.05, 0.01), (t, 1))
for i in range(11):
    t = rf(0.04, 1.52)
    sg = (-1) ** i
    a = Mesh()
    a.box("hot", O, (1.96, 0.042, 0.05))
    bolt = a.make("交火")
    move(bolt, (t, (CX + 6 * sg, rf(-2, 1), rf(1, 4))), (t + 0.31, (CX - 6 * sg, -0.8, rf(0.6, 2.51))))
    size(bolt, (t - 0.05, 0.01), (t, 1), (t + 0.26, 1), (t + 0.32, 0.001))
lamp("焚城", (CX, 1, 4), "ff5927", 1900, 2)
lamp("冷光", (CX - 3, -6, 4), "8cceff", 520, 3)


group("02   /   荒原 · 营地与水闸")
m = Mesh()
m.box("earth", (0, 12, -0.47), (148, 149, 0.91))
for sg in [-1, 1]:
    # Dry banks with progressively taller berms and sloping stone blocks.
    for j in range(-9, 18):
        x = sg * rf(5, 6.7)
        y = j * 3
        m.box(
            R.choice(["sand", "rock2", "rock"]),
            (x, y, -0.65),
            (2.74, 2.91, rf(1.51, 2.66)),
            (rf(-7, 7), sg * rf(-9, 10), rf(-3, 3)),
        )
        if y >= 9:
            m.box("rock2", (x + sg * 6, y, 0), (10, 3, rf(1, 4)))
        for a in range(7):
            w = rf(0.05, 0.62)
            m.ell(
                R.choice(["rock", "rock2", "sand"]),
                (x + rf(-1.5, 1.5), y + rf(-2, 2), 0.137),
                (w, w * 0.66, w * 0.58),
                6,
            )
    for j in range(33):
        y = rf(-49, 81)
        x = sg * rf(18, 54)
        m.beam(
            R.choice(["blue", "rock", "iron"]),
            (x, y, -5),
            (x + rf(-7, 7), y, rf(5, 28)),
            rf(8, 17),
            rf(0.1, 4),
            6,
        )
for i in range(660):
    x = rf(-9, 9)
    y = rf(-12, 47)
    w = rf(0.02, 0.16)
    m.ell(R.choice(["rock", "rock2", "sand"]), (x, y, -0.02), (w, w * 0.65, w * 0.43), 6)
for i in range(8):
    for j in range(7):
        x = rf(-4, 4)
        y = i * 5 + rf(0, 5)
        m.beam(
            "dark",
            (x, y, -0.016),
            (x + rf(-0.84, 0.84), y + rf(0.22, 1.48), -0.02),
            rf(0.018, 0.036),
            0.019,
            4,
        )
for y in range(0, 40, 4):
    for x in [-0.81, 0.81]:
        m.box("sand", (x, y, -0.017), (0.064, 3.92, 0.019))
for x in [-18, -10, -2, 6, 14, 22]:
    m.box("rock", (x, -13, 4.5), (1.81, 2.85, 9))
    m.box("rock2", (x, -13, 9.2), (3, 3.38, 1.42))
    m.box("iron", (x, -13, 10), (rf(3.53, 6.98), 4, 0.88), (0, rf(-17, 18), 0))
    for j in range(6):
        m.beam("iron", (x + j * 0.22, -13, 9), (x + j * 0.28, -13, rf(10.25, 11.85)), 0.031)
for i in [-1, 1]:
    for j in range(6):
        x = i * rf(7.6, 13.43)
        y = -10 + j * 4.21
        if i == 1 and -9 < y < 1:
            continue
        m.box("rock2", (x, y, 1.12), (4.5, 3.36, 2.31))
        for h in [-1, 1]:
            m.box("dark", (x + h * 1.21, y, 2.853), (2.961, 4.3, 0.241), (0, h * 27, 0))
            m.box("hot", (x + h * 2.26, y, 1.18), (0.047, 0.73, 0.65))
        m.box("oak", (x, y + 1.705, 0.84), (0.61, 0.082, 1.671))
for sg in [-1, 1]:
    x = sg * 5.42
    m.box("rock", (x, 44, 4.12), (4, 5, 8.75))
    for j in range(6):
        m.box("rock2", (x, 41.39, 1 + j * 1.32), (4.1, 0.23, 1.219))
    for j in range(4):
        m.box("iron", (x - 1.6 + j, 41.53, 9.02), (0.583, 1.2, 1.42))
    m.box("iron", (sg * 3.29, 41.8, 4.338), (0.634, 1.23, 9.6))
    for j in range(2):
        m.box("gold", (sg * 3.29, 41.13, 1.48 + j * 5.486), (0.735, 0.26, 0.439))
for i in range(14):
    m.box("oak", (-2.866 + i * 0.44, 42.01, 3.447), (0.426, 0.442, 6.781))
for h in [1.47, 4.9, 6.546]:
    m.box("iron", (0, 41.65, h), (6.62, 0.237, 0.34))
    for i in range(8):
        m.ell("gold", (-2.625 + 0.75 * i, 41.51, h), (0.065, 0.037, 0.065), 6)
m.box("water", (0, 44.4, 6.465), (8, 5, 0.21))
m.box("ice", (0, 41.66, 0.085), (5.61, 0.08, 0.049))
m.ell("monster", (1.41, 46, 8.735), (3.5, 3.19, 3.64))
for sg in [-1, 1]:
    m.beam("iron", (1.41 + 2 * sg, 46, 10), (1.41 + 3.45 * sg, 46, 15), 1.35, 0.038, 6)
    m.box("eyes", (1.41 + sg * 0.916, 42.863, 9.85), (1.162, 0.197, 0.24), (0, sg * -19, 0))
m.ell("sun", (-9, 94, 17), (6.19, 0.34, 6.19), 36)
m.make("荒原 · 聚落与堤岸")
grip = talon("荒原巨影 · 扣闸", (0, 42, 6.95), 4.52, True)
move(grip, (11.7, (0, 42, 8.51)), (13.16, (0, 42, 7.63)), (13.42, (0, 42, 6.95)))
m = Mesh()
for j in range(4):
    for k in range(14):
        a = 2 * pi / 14 * (k + 0.5 * (j % 2))
        m.box(
            "rock2" if j < 3 else "sand",
            (1.02 * cos(a), 1.02 * sin(a), 0.115 + j * 0.235),
            (0.31, 0.443, 0.22),
            (0, 0, math.degrees(a)),
        )
m.beam("dark", O, (0, 0, 0.21), 0.924, n=24)
for i in [-1, 1]:
    m.box("oak", (i * 1.223, 0, 1.43), (0.161, 0.144, 2.89))
m.box("edge", (0, 0, 2.875), (2.82, 0.17, 0.17))
m.make("村井", (8, -4, 0))
m = Mesh()
for i in range(12):
    a = i * pi / 6
    m.box(
        "oak" if i % 2 else "edge",
        (0.217 * cos(a), 0.217 * sin(a), 0.204),
        (0.031, 0.121, 0.4),
        (0, 0, i * 30),
    )
for h in [0.083, 0.361]:
    m.ring("iron", (0, 0, h), 0.237, 0.021, "z", 12)
m.beam("oak", O, (0, 0, 0.029), 0.21, n=12)
m.ring("iron", (0, 0, 0.384), 0.221, 0.014)
m.beam("light", (0, 0, 0.59), (0, 0, 3.24), 0.014)
bucket = m.make("空桶", (8, -4, 0.36))
move(bucket, (8, (8, -4, 1.381)), (9.34, (8, -4, 0.214)), (9.51, (8, -4, 0.357)), (9.77, (8, -4, 0.211)))
turn(bucket, (8, (0, -3, -3)), (9.33, (0, 3, 6)), (9.554, (0, 7, 12)), (10, (0, 1, 14)))
cart = wagon("修闸车", (-2.762, -0.434, 0))
for x, y in [(-4.2, 3), (4.2, 5), (-4.4, -4), (-3.96, 16), (4.13, 17), (-4.4, 27), (4.4, 28)]:
    m = Mesh()
    m.beam("oak", O, (0, 0, 2.964), 0.063)
    m.box("red", (0.316, 0, 2.47), (0.562, 0.037, 0.934), (0, 5, -7))
    m.box("gold", (0.316, -0.034, 2.47), (0.244, 0.027, 0.244), (0, 45, -7))
    m.make("路旗", (x, y, 0))
    lantern("引路灯", (x, y, 3.04), None)
    lamp("松明", (x, y, 3.078), "ff943b", 63, 0.39)
for i in range(20):
    x = rf(-3.53, 3.53)
    creature = march(beast, "渠底 · 先锋", (x, rf(27, 36), 0), (x, rf(13, 19), 0), 16, 21, rf(0.735, 1.26))
    size(creature, (14, 0.001), (14.8, creature.scale.copy()))
lamp("闸口 · 反射", (-2, 36, 6), "ffd49a", 809, 4, "AREA", (0, 42, 5))


group("03   /   守军 · 退至修闸车")
elder = Actor("修闸匠", (-2.22, 1.537, 0), "elder", -22, 1.03)
turn(elder.hip, (14, (-4, 0, 0)), (15, (18, 1, -5)), (16, (5, 0, 5)))
turn(elder.arm[0], (14, (-91, 0, 0)), (14.98, (-59, 0, 0)), (16, (-72, 0, 0)))
turn(elder.head, (14.8, (22, 0, 0)), (16, (-6, 4, 136)))
move(elder.root, (16, (-2.22, 1.537, 0)), (18, (-3.845, 1.56, 0)))
arch = Actor("弩手 · 主视角", (-0.62, 0.59, 0), "bow")
move(
    arch.root,
    (16, (-0.38, 3.39, 0)),
    (18.04, (-0.685, 0.454, 0)),
    (30, (-0.685, 0.454, 0)),
    (32.51, (-0.172, 0.427, 0)),
    (34.67, (-0.278, 0.29, 0)),
    (36.7, (-0.336, 0.185, 0)),
    (39.5, (-0.477, 0.176, 0)),
    (42.24, (-0.467, 0.325, 0)),
    (45, (-0.443, 6.573, 0)),
)
arch.stride(16, 18.04, 0.87, False)
arch.stride(42.41, 45, 0.61)
turn(
    arch.root,
    (29.9, (0, 0, 177)),
    (30.56, (0, 0, 159)),
    (31.536, (0, 0, 18)),
    (32.63, (0, 0, 9)),
    (34.81, (0, 0, 26)),
    (35.86, (0, 0, 72)),
    (37.34, (0, 0, 139)),
    (41.861, (0, 0, 172)),
    (43.3, (0, 0, 180)),
)
turn(
    arch.head,
    (15, (6, 0, 0)),
    (17.34, (31, 0, 17)),
    (18.56, (0, 0, -12)),
    (27, (32, 0, 5)),
    (29.8, (26, -5, 12)),
    (30.12, (2, 0, 4)),
    (30.73, (0, 0, -65)),
    (31.56, (-11, 0, -9)),
    (33.45, (-4, 0, 1)),
    (34.63, (22, 0, 22)),
    (36, (-23, 0, 48)),
    (38.42, (21, 0, 23)),
    (41.3, (20, 0, -2)),
    (42.36, (-7, 0, 0)),
)
for o in (arch.prop, *arch.arm):
    base = math.degrees(o.rotation_euler.x)
    for t, a in [
        (17, 1),
        (17.7, 26),
        (18.3, 9),
        (27, 12),
        (28, 2),
        (28.7, 25),
        (29.6, 19),
        (31.63, -14),
        (33.24, -9),
        (34.26, 39),
        (37.2, 36),
        (39.1, 27),
        (41.94, 8),
        (42.27, 1),
    ]:
        if o == arch.prop:
            a = a * 0.95
        turn(o, (t, (base + a, 0, 0)))
for t, z, r in [
    (18.24, 0.881, 1),
    (31, 0.881, 4),
    (33.86, 0.884, 6),
    (35.21, 0.663, 15),
    (36, 0.641, 19),
    (37.75, 0.71, 7),
    (38.67, 0.554, 36),
    (39.72, 0.62, 22),
    (42, 0.634, 11),
    (42.35, 0.86, 8),
]:
    key(arch.hip, t, "location", (0, 0, z))
    turn(arch.hip, (t, (r, 0, 0)))
for n, t, x, y in [(1, 17.3, -0.468, 1.08), (2, 28.28, -0.447, 1.06)]:
    m = Mesh()
    m.beam("light", (0, -0.302, 0), (0, 0.303, 0), 0.015)
    m.beam("steel", (0, 0.304, 0), (0, 0.392, 0), 0.04, 0.002)
    m.box("red", (0, -0.25, 0), (0.017, 0.107, 0.056))
    arrow = m.make("弩矢 %d" % n)
    move(
        arrow,
        (t, (x, y, 1.29)),
        (t + 0.246, (x + 0.239, y, 0.774)),
        (t + 0.5, (x + 0.452, y - 0.22, 0.043)),
        (t + 0.77, (x + 0.424, y - 0.22, 0.036)),
    )
    turn(
        arrow,
        (t, (0, 0, 14)),
        (t + 0.35, (43, 18, 39)),
        (t + 0.49, (0, 0, 63)),
        (t + 0.6, (-12, 0, 66)),
        (t + 0.73, (0, 0, 69)),
    )
    size(arrow, (t - 0.31, 0.001), (t - 0.114, 1), (38.8 if n == 2 else 20, 1), (39 if n == 2 else 21, 0.001))
hurt = Actor("伤兵", (-1.36, 0.109, 0), "guard", 135)
hurt.prop.scale = (0.001,) * 3
turn(
    hurt.hip,
    (16, (-10, 6, 0)),
    (18, (-35, -9, 0)),
    (33.3, (-32, -6, 0)),
    (34.245, (-68, -6, 0)),
    (35.51, (-48, 2, 0)),
)
move(
    hurt.hip,
    (16, (0, 0, 0.797)),
    (18, (0, 0, 0.396)),
    (33.3, (0, 0, 0.396)),
    (34.35, (0, 0, 0.258)),
    (36, (0, 0, 0.302)),
)
for i, a in enumerate(hurt.leg):
    turn(
        a,
        (16, (-31, 0, 0)),
        (18, (-25 - i * 5, 0, 0)),
        (33.3, (-27, 0, 0)),
        (34.3, (-9, 0, 0)),
        (35.61, (-18, 0, 0)),
    )
for j in range(2):
    for t, angle in [
        (18.15, 0),
        (32, 0.5),
        (34, 0),
        (35.3, 39),
        (37.89, 36),
        (38.67, 51),
        (40.39, 40),
        (42, 49),
        (42.35, 4),
    ]:
        turn(arch.leg[j], (t, (-angle * 0.88, 0, 0)))
        turn(arch.shin[j], (t, (angle * 1.82, 0, 0)))
move(hurt.root, (16, (-1.33, 3.644, 0)), (18, (-1.36, 0.109, 0)))
for i in range(6):
    u = Actor("退阵 %d" % i, (-4, 0, 0), "guard", 180)
    x = (-1) ** i * rf(2.61, 4.25)
    move(
        u.root,
        (16, (x, rf(6, 8), 0)),
        (20, (x, 3.110 + i * 0.239, 0)),
        (32, (x, 3 + i * 0.209, 0)),
        (36, (x, 1.41 + i * 0.249, 0)),
        (43, (x, 1.6 + i * 0.249, 0)),
        (45, (x, 6 + i * 0.253, 0)),
    )
    for t in [16, 32, 43]:
        u.stride(t, min(45, t + 3.74), 0.727, i % 2 == 1, rf(0, 2))

group("04   /   求援 · 铜环")
m = Mesh()
m.box("iron", (0, 0, 0.182), (4.89, 1.749, 0.435))
for r, w, c in [(2.71, 0.185, "bronze"), (2.51, 0.063, "gold"), (2.31, 0.104, "dark"), (2.21, 0.035, "gold")]:
    m.ring(c, (0, 0, 2.678), r, w, "y", 56)
for i in range(24):
    a = i * pi / 12
    x, z = 2.607 * sin(a), 2.678 + 2.607 * cos(a)
    m.box("iron", (x, 0, z), (0.185, 0.551, 0.57), (0, 15 * i, 0))
    m.box("gold", (x, 0.285, z), (0.093, 0.036, 0.424), (0, 15 * i, 0))
m.make("时空铜环", (0, -5.3, 0))
for i in range(12):
    a = i * pi / 6
    m = Mesh()
    m.ell("ice", O, (0.124, 0.128, 0.151), 8)
    node = m.make("回信 %02d" % i, (2.559 * sin(a), -4.977, 2.678 + 2.559 * cos(a)))
    size(node, (23.2 if not i else 27.93 + i * 0.156, 0.001), (23.64 if not i else 28.06 + i * 0.156, 1))
m = Mesh()
for i in range(7):
    m.ell("white" if i == 6 else "ice", (0, i * 0.021, 0), (2.23 - i * 0.084, 0.057, 2.218 - i * 0.049), 32)
rift = m.make("应答 · 稳定通道", (0, -5.37, 2.69))
size(
    rift,
    (30.628, 0.001),
    (31.119, (0.022, 1, 1)),
    (31.561, (0.076, 1, 1)),
    (32.83, 1),
    (40.115, 1),
    (42.59, 0.001),
)
l = lamp("通道 · 天光", (0, -4.908, 2.966), "55d4ff", 0, 3, "AREA", (0, 0, 1.45))
fade(l, (30.21, 0), (32.32, 1270), (40, 1080), (42, 0))
m = Mesh()
m.beam("navy", (0, 0, 0.01), (0, 0, 0.34), 0.627, 0.37)
m.beam("bronze", (0, 0, 0.34), (0, 0, 1.12), 0.33, 0.296)
m.beam("iron", (0, 0, 1.12), (0, 0, 1.244), 0.401, 0.46)
m.ring("gold", (0, 0, 1.25), 0.43, 0.032, "z")
m.ring("gold", (0, 0, 1.26), 0.256, 0.021, "z")
for i in range(12):
    a = i * pi / 6
    m.box("gold", (0.343 * cos(a), 0.343 * sin(a), 1.25), (0.084, 0.036, 0.022), (0, 0, 30 * i))
m.make("装置 · 控制台", (2.546, -3.3, 0))
m = Mesh()
m.loft("ice", [(0, 0, -0.216, 0.004, 0.004), (0, 0, 0.035, 0.143, 0.142), (0, 0, 0.218, 0.009, 0.009)], 6)
cr = m.make("裂隙结晶", (2.546, -3.3, 1.77))
move(cr, (20.36, (2.546, -3.3, 1.765)), (21.649, (2.546, -3.3, 1.545)), (22.12, (2.546, -3.3, 1.365)))
turn(cr, (19, O), (22.9, (0, 0, 175)), (24, (0, 0, 610)))
fade(
    lamp("激活", (2.556, -3.25, 1.6), "31cfff", 0.36, 0.362),
    (21.71, 0.5),
    (22.28, 52),
    (23.831, 127),
    (24.2, 18),
)
watch = Actor("守夜人", (2.368, -3.861, 0), "elder")
turn(watch.arm[0], (19.56, (-92, 0, 0)), (20.847, (-84, 0, 0)), (21.83, (-57, 0, 0)), (22.57, (-41, 0, 0)))
turn(watch.head, (19, (24, 0, 5)), (22.05, (30, 0, -2)), (23.32, (-18, 0, 57)))
group("05   /   另一端 · 战地医院")
m = Mesh()
m.box("oak", (220, 0, -0.145), (14, 22, 0.282))
for j in range(9):
    m.box("edge", (220, j * 2 - 6, 0.01), (10, 0.035, 0.01))
    for k in [-1, 1]:
        x = 220 + k * 2.195
        y = -5 + j * 1.963
        m.box("navy", (x, y, 0.566), (2.149, 1.262, 0.22))
        m.box("w", (x, y, 0.73), (2.15, 1.248, 0.152))
        m.ell("flag", (x + k * 0.688, y, 0.882), (0.312, 0.515, 0.147))
        m.ell("cloth", (x - k * 0.137, y, 0.844), (0.866, 0.548, 0.214))
        for u in [-1, 1]:
            m.beam("iron", (x - u * 0.956, y, 0.02), (x - u * 0.956, y, 0.637), 0.06)
        m.box("blue", (220 + k * 3.625, y, 2.325), (0.241, 2, 5.15))
        m.box("w", (220 + k * 3.43, y, 2.54), (0.301, 0.093, 5.18))
        m.box("hot", (220 + k * 3.43, y + 0.368, 2.52), (0.169, 0.577, 1.54))
m.box("jade", (220, 10, 2.5), (9, 0.39, 5.5))
m.box("oak", (220, 2, 5.08), (10, 19, 0.56))
m.make("战地医院 · 两列病床")
n = Actor("提灯 · 听见求援", (220, 0.93, 0), "nurse", -64)
turn(n.root, (24, (0, 0, -62)), (25.29, (0, 0, -6)), (26.8, (0, 0, 0)))
turn(n.head, (24, (15, 0, 1)), (24.612, (-4, 0, 42)), (25.452, (1, 0, 1)))
move(n.root, (25.4, (220, 0.93, 0)), (27, (220, -0.939, 0)))
n.stride(25.5, 27, 0.963, False)
lamp("煤气灯", (0, -0.118, 0.038), "ff9327", 26, 0.224, par=n.prop)
lamp("窗光", (222, -2, 3), "ffe7bd", 412, 3, "AREA", (220, 1, 1))


group("06   /   援军 · 破阵")
rescue = Actor("提灯者 · 接住伤员", (-0.86, -5, 0), "nurse", 180)
size(rescue.root, (31.85, 0.001), (32.182, 1))
move(
    rescue.root,
    (31.8, (-0.7, -5.314, 0.223)),
    (32.433, (-0.74, -3.913, 0.056)),
    (33.47, (-0.922, -1.21, 0)),
    (34.5, (-1.01, -0.643, 0)),
    (35.41, (-1.147, -0.607, 0)),
)
rescue.stride(32, 33.58, 0.69, False)
turn(rescue.root, (33.1, (0, 0, 180)), (34.32, (0, 0, 157)), (35.41, (0, 0, 211)))
turn(rescue.head, (32, (-6, 0, 2)), (34, (13, 0, -21)), (35.21, (21, 3, 9)))
turn(rescue.arm[0], (33, (-20, 0, 0)), (33.75, (-81, 0, 10)), (34.612, (-63, 0, 14)), (35.61, (-22, 0, 0)))
move(rescue.hip, (33.75, (0, 0, 0.875)), (34.79, (0, 0, 0.64)), (35.34, (0, 0, 0.481)))
turn(rescue.hip, (33.75, (0, 0, 1)), (35.382, (18, 0, 4)))
fade(
    lamp("救护 · 灯火", (0, -0.11, 0.083), "ff9942", 11, 0.22, par=rescue.prop),
    (32.07, 15),
    (34.03, 24),
    (34.66, 0),
)
size(rescue.prop, (34.37, 1), (34.43, 0.001))
lamp2 = lantern("灯 · 交接", (-1.045, -0.091, 1.053), None)
size(lamp2, (34.37, 0.001), (34.43, 1))
move(
    lamp2, (34.4, (-1.045, -0.091, 1.053)), (34.94, (-0.85, -0.064, 0.811)), (35.627, (-0.961, -0.143, 0.079))
)
fade(lamp("轮旁 · 灯火", (0, 0.064, 0.22), "ff9929", 12, 0.306, par=lamp2), (34.3, 0), (34.76, 16))
leader = Actor("赤披风 · 护车", (0.388, -5.44, 0), "hero", 180, 1.17)
u = leader
size(u.root, (33.6, 0.001), (33.9, 1.17))
move(
    u.root,
    (33.75, (0.364, -5.52, 0.19)),
    (35.14, (0.48, -1.941, 0)),
    (36.5, (0.22, 1.337, 0)),
    (36.91, (0.081, 1.756, 0)),
    (37.42, (0.098, 1.287, 0)),
    (38.21, (0.114, 1.609, 0)),
    (38.976, (-0.094, 2.319, 0)),
    (40.7, (-0.67, 4.77, 0)),
    (45, (-0.49, 13.51, 0)),
)
u.stride(34.05, 36.57, 0.564)
u.stride(39.11, 45, 0.58)
turn(
    u.root,
    (36, (0, 0, 179)),
    (36.97, (0, 0, 164)),
    (37.67, (0, 0, 174)),
    (38.57, (0, 0, 214)),
    (39.73, (0, 0, 184)),
)
for t, z, x, r, k in [
    (36.67, 0.87, 9, 17, -23),
    (36.967, 0.863, -6, 21, -24),
    (37.358, 0.683, -16, 38, -39),
    (37.78, 0.712, 1, 28, -33),
    (38.35, 0.935, 11, 14, -19),
    (38.941, 0.865, 9, 4, -31),
]:
    key(u.hip, t, "location", (0, 0, z))
    turn(u.hip, (t, (x, 0, 0)))
    turn(u.leg[0], (t, (r, 0, 0)))
    turn(u.leg[1], (t, (k, 0, 0)))
    turn(u.shin[0], (t, (4, 0, 0)))
    turn(u.shin[1], (t, (22, 0, 0)))
turn(
    u.prop,
    (35, (28, -44, 0)),
    (36.45, (44, 49, -8)),
    (36.925, (14, 82, 0)),
    (37.34, (11, 82, 5)),
    (37.768, (12, 76, 0)),
    (38.294, (36, 62, 12)),
    (38.896, (71, -25, -17)),
    (40, (62, 17, 0)),
)
move(
    u.prop,
    (36.34, (-0.18, -0.39, 0.293)),
    (36.867, (-0.147, -0.413, 0.75)),
    (37.46, (-0.137, -0.364, 0.68)),
    (38.32, (-0.184, -0.395, 0.772)),
    (38.971, (-0.187, -0.444, 0.329)),
)
for arm in u.arm:
    turn(
        arm,
        (36.264, (-42, 0, 0)),
        (36.884, (-101, 0, 0)),
        (37.351, (-91, 0, 0)),
        (38.358, (-104, 0, 0)),
        (39.1, (-43, 0, 0)),
    )
turn(u.head, (36, (-23, 0, -15)), (37, (-39, 0, -4)), (38.67, (2, 0, 0)))
claw = talon("游荡者 · 扑击", (0, 4, 4), 1.449)
size(claw, (35.35, 0.001), (35.91, 1.449), (39.419, 1.449), (40, 0.001))
move(
    claw,
    (35.42, (-1.51, 6.414, 4.1)),
    (36.49, (-0.547, 3.733, 4.09)),
    (36.961, (-0.17, 2.98, 3.024)),
    (37.372, (-0.15, 2.48, 2.612)),
    (37.78, (-0.05, 2.92, 2.68)),
    (38.407, (-1.4, 3.436, 3.631)),
    (38.943, (-2.688, 3.478, 1.102)),
    (40, (-5, 3, 0.45)),
)
turn(claw, (36.41, (0, 0, -12)), (37.36, (0, -4, 3)), (38.64, (19, 39, -24)), (39, (7, 28, -40)))
for i in range(35):
    o = point("火星", O, "hot", rf(0.009, 0.027))
    u1 = rf(-1.18, 1.18)
    t = rf(36.917, 36.983)
    move(
        o,
        (t, (0.096, 2.154, 1.914)),
        (t + 0.226, (0.126 + u1, rf(1.64, 2.726), rf(1.78, 2.758))),
        (t + 0.565, (0.126 + u1 * 1.32, rf(1.4, 3), rf(0.32, 1.31))),
    )
    size(o, (t - 0.041, 0.001), (t, 1), (t + 0.341, 1), (t + 0.55, 0.001))
flash = lamp("火花", (0.14, 2.2, 2.1), "ff8732", 0, 0.38)
fade(flash, (36.874, 0), (36.961, 121), (37.136, 0))
group("07   /   群英 · 冲锋")
for i in range(14):
    j = i // 2
    sg = (-1) ** i
    role = ["banner", "spear", "guard", "spear", "bone", "guard", "bone"][j] if i != 1 else "spear"
    if i > 1 and i % 3:
        role = "guard"
    t = 38.023 + j * 0.477 + 0.35 * (i % 2)
    x = sg * (0.841 + j % 3 * 0.792)
    k = Actor(["白旗 · 领队", "长矛 · 侧翼"][i] if i < 2 else "援军 %02d" % i, (x, -5, 0), role, 180)
    size(k.root, (t - 0.16, 0.001), (t + 0.195, 1.029))
    move(
        k.root,
        (t, (sg * 0.585, -4.99, 0.267)),
        (t + 1.42, (x if sg > 0 else -0.626, -0.716, 0)),
        (t + 2.51, (x, 2.31, 0)),
        (t + 5.815, (x, 12.08, 0)),
        (t + 7.1, (x * 0.792, 15, 0)),
    )
    k.stride(t, 45, rf(0.51, 0.62), True, rf(0.06, 3.67))
    if role == "banner":
        turn(
            k.prop,
            (t, (15, 8, 0)),
            (t + 1.957, (-16, -16, 0)),
            (t + 3.03, (4, -11, 0)),
            (t + 5, (12, 1, 0)),
            (45, (16, 11, 0)),
        )
    if role == "spear":
        turn(k.prop, (t, (2, 24, 0)), (t + 2, (19, 15, -11)), (t + 3.2, (85, 3, 0)))


group("09   /   摄影机 · 绑定剪辑点")
cams = []


def shot(number, title, poses):
    label = "%02d  /  %s" % (number, title)
    data = D.cameras.new(label)
    data.sensor_fit = "VERTICAL"
    data.sensor_height = 36
    data.clip_start = 0.025
    data.clip_end = 500
    data.display_size = 0.38
    data.passepartout_alpha = 1
    cam = obj(label, data)
    s.timeline_markers.new(label, frame=frame(poses[0][0])).camera = cam
    cams.append(cam)
    prev = Euler()
    for t, p, a, l, *roll in poses:
        key(cam, t, "location", p)
        q = (V(a) - V(p)).to_track_quat("-Z", "Y")
        if roll:
            q = q @ Euler((0, 0, rad(roll[0]))).to_quaternion()
        prev = q.to_euler("XYZ", prev)
        key(cam, t, "rotation_euler", prev)
        key(data, t, "lens", l)
    return cam


shot(
    1,
    "货运站 · 贴地后撤",
    [
        (0, (-251, -5, 0.53), (-250, 1, 2.11), 26, 2),
        (1.41, (-250.4, -6.8, 0.624), (-250, -1, 2.02), 26, -3),
        (2.54, (-250.09, -8.38, 1.07), (-249.48, -3, 2.4), 23, -9),
        (3.958, (-250.23, -10.48, 0.65), (-250.25, -4.19, 2.18), 27, 2),
    ],
)
shot(
    2,
    "高架 · 升臂俯拍",
    [
        (4, (-251.65, 3.52, 2.71), (-250, 11, 2.38), 24),
        (5.52, (-252.86, 3.83, 8.83), (-250, 12.1, 1.21), 22, -4),
        (7.958, (-255.2, 3.3, 18), (-250, 10.7, -2), 24, -7),
    ],
)


shot(
    3,
    "村井 · 俯冲跟桶",
    [
        (8, (8.5, -8.23, 3.31), (8, -4, 1.39), 24),
        (9.46, (8.17, -5.1, 2.971), (8, -4, 0.551), 32),
        (10.29, (8.1, -4.65, 2.23), (8, -4, 0.49), 38),
    ],
)
shot(
    4,
    "干渠 · 逆行到闸",
    [
        (10.333, (1.9, 6.34, 0.68), (0.68, 24, 2.246), 21, 3),
        (11.834, (-1.4, 25, 1.642), (0.164, 42, 4.45), 24, -3),
        (13.375, (0.484, 33.841, 3.732), (0.317, 42, 6.87), 25, 0),
        (13.5, (0.56, 33.97, 3.6), (0.328, 42, 6.53), 25, -1),
        (13.958, (0.66, 34.51, 3.97), (0.144, 42, 6.54), 26),
    ],
)


shot(
    5,
    "闸板 · 落掌",
    [
        (14, (-2.925, -0.953, 2.242), (-2.577, 0.963, 1.451), 39),
        (15.95, (-2.965, -1.64, 2.84), (-2.5, 0.636, 1.46), 31),
    ],
)
shot(
    6,
    "退守 · 跟弩手",
    [
        (16, (1.022, 5.56, 1.42), (-0.54, 3.12, 1.21), 32, -5),
        (17.51, (1.021, 3.5, 1.091), (-0.593, 0.55, 0.95), 31, 5),
        (18.958, (1.325, 2.75, 0.442), (-0.814, 0.317, 0.98), 24, -3),
    ],
)
shot(
    7,
    "启动 · 推近结晶",
    [
        (19, (3.22, -0.773, 1.918), (2.405, -3.431, 1.3), 39),
        (21.56, (2.966, -2.216, 1.934), (2.53, -3.295, 1.485), 43),
        (22.515, (2.832, -2.436, 1.755), (2.551, -3.285, 1.384), 48),
        (23.958, (2.565, -3.093, 1.43), (2.546, -3.342, 1.395), 42),
    ],
)
shot(
    8,
    "病房 · 迎向提灯",
    [
        (24, (221.09, -2.31, 1.18), (220, 0.965, 1.224), 37),
        (25.415, (220.38, -1.677, 1.343), (220, 0.854, 1.281), 42),
        (26.958, (219.934, -2.516, 1.404), (220, -0.838, 1.306), 37),
    ],
)
shot(
    9,
    "回音 · 抬镜显环",
    [
        (27, (0.133, 1.925, 1.173), (-0.604, 0.586, 1.261), 41),
        (28.51, (0.715, 2.472, 1.101), (-0.475, 0.58, 0.982), 32),
        (29.958, (-0.122, 3.662, 1.565), (-0.13, -3.76, 2.391), 26),
    ],
)


shot(
    10,
    "群英 · 连续十五秒",
    [
        (30, (-0.56, 1.489, 1.627), (-0.679, 0.482, 1.572), 53),
        (30.64, (-0.054, 1.43, 1.469), (-0.626, 0.493, 1.508), 44, -2),
        (31.831, (-0.182, 2.45, 1.476), (-0.541, 0.101, 1.454), 32),
        (32.774, (-0.24, 2.93, 1.672), (-0.281, -1.666, 1.914), 25),
        (33.524, (-0.66, 2.953, 1.688), (-0.588, -0.615, 1.204), 28),
        (34.445, (-1.268, 2.561, 1.771), (-0.779, -0.12, 0.975), 29, -3),
        (35.338, (0.012, 2.329, 1.44), (-0.68, -0.044, 0.757), 25, -5),
        (36.155, (1.966, 2.317, 0.54), (0.008, 0.553, 1.169), 23, -4),
        (36.91, (2.735, 1.559, 0.82), (0.085, 1.832, 1.815), 23, 2),
        (37.053, (2.799, 1.593, 0.69), (0.074, 1.876, 1.66), 22, 4),
        (37.553, (2.539, 1.013, 0.632), (0.019, 1.764, 1.443), 24, 2),
        (38.543, (2.789, 0.005, 0.91), (-0.326, 2.084, 1.714), 25, -3),
        (39.62, (2.29, -1.037, 1.54), (-0.17, 1.427, 1.507), 24, -4),
        (40.72, (1.307, -1.884, 2.792), (-0.057, 1.975, 1.591), 23, -1),
        (41.64, (-0.161, -2.159, 2.917), (-0.31, 1.5, 1.421), 22),
        (42.27, (-0.489, -1.762, 2.218), (-0.489, 1.435, 1.36), 22),
        (43.329, (-0.528, 0.37, 2.912), (-0.258, 6.45, 1.48), 24),
        (44.966, (0.014, 4, 5.674), (-0.207, 16.4, 2.486), 29),
    ],
)


for t, label in [(33, "接住"), (36, "横戟"), (39, "白旗"), (42, "跟上")]:
    s.timeline_markers.new("◆ " + label, frame=frame(t))
s.camera = cams[0]
s.frame_set(1)
s["说明"] = "45 秒 · 时间轴以摄影机标记自动切镜。第 721 帧至 1080 帧为连续镜头。"
s["制作阶段"] = "低模分镜预演，角色为走位替身。审片字幕与混音单独输出。"
for screen in D.screens:
    if screen != b.context.screen:
        continue
    for area in screen.areas:
        if area.type == "VIEW_3D":
            a = area.spaces.active
            a.overlay.show_overlays = False
            a.region_3d.view_perspective = "CAMERA"
            a.region_3d.view_camera_zoom = 25
            a.shading.type = "SOLID"
            a.shading.color_type = "MATERIAL"
            a.shading.light = "STUDIO"
            a.shading.studio_light = "paint.sl"
            a.shading.show_cavity = True
            a.shading.show_shadows = True
            a.clip_end = 700
            a.show_region_ui = False
guide = D.texts.new("00  先读我  •  导演预演")
guide.write(
    """待旦     /     门又开了     ·     45 秒     ·     24 fps
Shift + ←    回到第 1 帧        空格    播放或暂停        小键盘 0    摄影机与自由视角切换
摄影机绑在时间轴的镜头标记上，移动标记会改变切点。第 721 到 1080 帧没有切镜。
01  001   运粮车反冲     02  097   高架坍塌     03  193   井底
04  249   顺渠逆行       05  337   新闸板       06  385   弩手退守
07  457   结晶激活       08  577   战地病房     09  649   回信
10  721   从弩手正面绕到肩后     793 接人   865 挡爪   937 白旗   1009 冲锋
每位角色根节点控制路线，平衡、视线、手、腿、兵器等子节点分别带有动作。
按场景和组别收在不同集合。原生工程中只保留视觉部分，字幕和临时声轨在审片 MP4。
"""
)
s.frame_set(1)
b.context.view_layer.update()
# Background Blender has a saved screen but no live window to refresh.
for a in b.context.screen.areas if b.context.window and not b.app.background else []:
    if a.type == "VIEW_3D":
        v = a.spaces.active
        v.region_3d.update()
        a.tag_redraw()
b.context.view_layer.objects.active = cams[0]
cams[0].select_set(True)
b.context.view_layer.update()
print(len(s.objects), "objects /", len(cams), "cameras /", s.camera.name, flush=True)
b.ops.wm.save_as_mainfile(filepath=str(FILM), compress=True, check_existing=True)
