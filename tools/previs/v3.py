"""《待旦》V3 / 60 秒分镜预演。Blender 5.2，须在空的 factory startup 中运行。
blender -b --factory-startup --python-exit-code 1 -P tools/previs/v3.py -- output.blend
"""

import math, os, random, sys, runpy, tempfile
from pathlib import Path
from math import cos, sin, pi, radians as rad
import bpy
from mathutils import Vector as V, Euler

root = Path(__file__).resolve().parent
args = sys.argv[sys.argv.index("--") + 1 :]
out = Path(args[0]).resolve()
if out.exists() or out.suffix.lower() != ".blend":
    raise ValueError("请指定一个新的 blend 文件")
out.parent.mkdir(exist_ok=True, parents=True)
with tempfile.TemporaryDirectory() as temp:
    argv = sys.argv[:]
    sys.argv = sys.argv[: sys.argv.index("--") + 1] + [str(Path(temp) / "base.blend")]
    hero_src = runpy.run_path(str(root / "hero_take.py"))
    sys.argv = argv
base = hero_src["base"]
D = bpy.data
s = base["s"]
s.frame_start = 1
s.frame_end = 1440
s.render.fps = 24
s.render.filepath = "//frames-v3/v3-"
s.cycles.samples = 4
s.render.resolution_x = 540
s.render.resolution_y = 960
s.view_settings.exposure = -0.45
s.frame_set(1)
group, Mesh, Actor, move, turn, size, key, obj, empty, point, frame, material, lamp, fade, shot = (
    base[k] for k in "group Mesh Actor move turn size key obj empty point frame material lamp fade shot".split()
)
hero, claw, arch, rift, hurt = (base[k] for k in "leader claw arch rift hurt".split())
hinge, pose, segment, sample = (hero_src[k] for k in ("hinge", "pose", "segment", "sample"))
rng = random.Random(741)
rf = rng.uniform
O = (0, 0, 0)
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
# Reuse staged figures, terrain and keyed prop contact from the project. Work in a new file.
for marker in list(s.timeline_markers):
    s.timeline_markers.remove(marker)


def hidden(o):
    for sub in [o, *o.children_recursive]:
        sub.hide_viewport = sub.hide_render = True


hidden(base["rescue"].root)
for coll in list(D.collections):
    if coll.name.startswith(("05   /", "01   /")):
        coll.hide_viewport = coll.hide_render = True
    if coll.name.startswith("07   /"):
        for ob in coll.objects:
            if ob.name.startswith("白旗 · 领队") and ob.parent is None:
                hidden(ob)
oldcam = base["cams"][-1]
for camera in base["cams"][:-1]:
    bpy.data.objects.remove(camera, do_unlink=True)
base["cams"].clear()
# Monotone source time -> new timeline in seconds. Preserve the 24 fps action in the parry.
mapping = [
    (0, 0),
    (10.3333, 11),
    (14, 14.5),
    (16, 17),
    (19, 21.5),
    (24, 25),
    (27, 25.35),
    (30, 26.6),
    (32.8, 28.3),
    (35.338, 29.75),
    (36.9583, 32),
    (37.7083, 33),
    (38.4583, 34),
    (38.875, 34.67),
    (39.25, 49.5),
    (40.7, 52.4),
    (42.24, 54.1),
    (45, 60),
]


def warp(f):
    sec = (f - 1) / 24
    return 1 + 24 * sample(mapping, sec)[0]


for action in list(D.actions):
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in bag.fcurves:
                    for k in fc.keyframe_points:
                        left, right = k.handle_left.x, k.handle_right.x
                        k.co.x = warp(k.co.x)
                        k.handle_left.x = warp(left)
                        k.handle_right.x = warp(right)
                    fc.update()
# Restore normal running rhythm for the main countercharge.
for ob in D.objects:
    if ob.name.startswith("渠底 · 先锋"):
        # Leave space between escort and the waterworks.
        old = ob.location.copy()
        move(
            ob,
            (50.0, (old.x, old.y, 0)),
            (58, (old.x * 0.96, max(10.4, old.y - 4.6), 0)),
            (60, (old.x, old.y - 2.0, 0.03)),
        )
    if ob.name.startswith("退阵 ") and ob.parent is None:
        move(ob, (46.4, (ob.location.x, 2, 0)), (50, (ob.location.x, 2, 0)), (59.8, (ob.location.x, 12, 0)))
for name, c, m, g in [
    ("linen", "c69b59", 0, 0),
    ("mint", "78b8ac", 0.16, 0),
    ("amber", "ee8b21", 0.34, 0.7),
    ("ash", "293747", 0.2, 0),
    ("clay", "a5522c", 0, 0),
    ("pine", "317475", 0.28, 0),
    ("char", "241828", 0.27, 0),
    ("seal", "e73f0a", 0.35, 2.3),
    ("thread", "ffad41", 0.16, 3),
    ("spark", "fff8b2", 0.15, 8),
    ("sunlit", "ff8721", 0.1, 1.35),
    ("cold", "a8fffc", 0.13, 3.6),
    ("straw", "dee1c3", 0.05, 0),
    ("bowred", "982021", 0.27, 0),
    ("shaft", "bb723d", 0.13, 0),
]:
    material(name, c, m, g)


def scale_window(o, a, b, sz=1):
    size(o, (a - 0.05, 0), (a, sz), (b, sz), (b + 0.05, 0))


def joint(name, c, a, b, r=0.09, end=0.065, par=None):
    m = Mesh()
    m.beam(c, a, b, r, end)
    return m.make(name, O, par)


def bone(name, c, d, r, t, par, strap=True):
    m = Mesh()
    m.beam(c, O, (0, 0, d), r, t)
    if strap:
        m.beam("bronze", (0, 0, d * 0.12), (0, 0, d * 0.2), r * 1.02, r * 0.99)
        m.beam("gold", (0, 0, d * 0.81), (0, 0, d * 0.88), t * 1.13, t * 1.12)
    return m.make(name, O, par)


def emission(label, p, c, power, a, n=1.8):
    light = lamp(label, p, c, 0, n)
    fade(light, (a - 0.09, 0), (a, power), (a + 0.12, power * 0.38), (a + 0.39, 0))
    return light


def burst(label, p, t, count, spread=4, colors=("hot", "ember", "spark"), dust=False):
    p = V(p)
    for i in range(count):
        a = rf(0, 2 * pi)
        speed = rf(0.22, 1) * spread
        v = V((cos(a) * speed, sin(a) * speed, rf(0.36, 1.28) * spread))
        dt = rf(0, 0.09)
        rad0 = rf(0.024, 0.112) if dust else rf(0.006, 0.021)
        x = point(label, p, rng.choice(colors), rad0)
        size(x, (t + dt - 0.045, 0))
        for j in range(0, 21, 2):
            h = j / 24
            pos = p + v * h - Z * (6.2 * h * h)
            if j >= 20 or pos.z < 0.0:
                size(x, (t + dt + h, 0))
                break
            q = 1 - h * 0.93
            pose(
                x,
                t + dt + h,
                pos,
                (v - Z * 12.4 * h).to_track_quat("Z", "Y"),
                (q, q, q * (1.74 if dust else 6.0)),
            )


def front(label, origin, t, w, c, lifetime=0.74):
    # Expanding broken ring in a real ground plane. Preserve gaps between fragments.
    m = Mesh()
    for j in range(90):
        a = j * 2 * pi / 90
        b = a + rf(0.019, 0.066)
        r = rf(0.935, 1.03)
        z = rf(0.008, 0.063)
        m.beam(c, (r * cos(a), r * sin(a), z), (r * cos(b), r * sin(b), z), rf(0.002, 0.013), 0.001, 4)
    ring = m.make(label, origin)
    size(
        ring,
        (t - 0.04, 0),
        (t, 0.08),
        (t + lifetime * 0.5, (w * 0.78, w * 0.78, 1.5)),
        (t + lifetime, (w, w, 0.11)),
        (t + lifetime + 0.05, 0),
    )
    return ring


def marker(label, t):
    s.timeline_markers.new("◆ " + label, frame=frame(t))


def cam(i, title, *poses):
    return shot(i, title, list(poses))


def cloth_panel(m, c, grid, u, v):
    for i in range(u):
        for j in range(v):
            m.add(
                c,
                [
                    grid(i / u, j / v),
                    grid((i + 1) / u, j / v),
                    grid((i + 1) / u, (j + 1) / v),
                    grid(i / u, (j + 1) / v),
                ],
                [(0, 1, 2, 3)],
            )


def tint(o, changes):
    for it in o.material_slots:
        if it.material and it.material.name in changes:
            it.material = base["mats"][changes[it.material.name]]


def rig_arms(a, body, cuff):
    for k in a.arm:
        hidden(k)
    parts = []
    for side in (-1, 1):
        u = bone("肩甲", body, 0.31, 0.128, 0.088, a.hip)
        l = bone("护腕", cuff, 0.31, 0.092, 0.057, a.hip)
        m = Mesh()
        m.ell("skin", O, (0.065, 0.071, 0.075), 8)
        hand = m.make("握持", O, a.hip)
        parts.append((u, l, hand))
    return parts


def aim_hand(part, t, side, P, pole):
    a = V((side * 0.264, 0, 0.472))
    b = V(P)
    j = hinge(a, b, pole, 0.323)
    segment(part[0], t, a, j, 0.31)
    segment(part[1], t, j, b, 0.31)
    key(part[2], t, "location", b)


group("V3 01 | 断桥集水城")
# A bank of collectors anchors the street to the shattered viaduct.
hidden(base["bucket"])
for ob in D.objects:
    if ob.name.startswith("村井"):
        hidden(ob)
for sg in [-1, 1]:
    m = Mesh()
    for j in range(8):
        y = -15 + j * 3.83
        x = sg * 4.19
        top = 5.65 + 0.39 * (j % 3)
        m.beam("oak", (x, y, 0), (x, y, top), 0.115, 0.073)
        m.beam("iron", (x, y, top), (sg * 8.95, y, 8.72), 0.027)
        m.box("iron", (x, y, top - 0.17), (0.17, 0.74, 0.12))
        m.beam("w", (x, y, top), (x, y + 3.83, top + 0.1), 0.024)
        for k in range(3):
            m.box("gold", (x, y, 1.3 + 0.1 * k), (0.282, 0.265, 0.044))
    for j in range(6):
        x = sg * (3.5 + 3 * j)
        m.box("rock", (x, -17.6, 6), (1.24, 1.29, 12))
        m.box("iron", (x, -17.6, 12.22), (3.3, 3.8, 0.602))
        m.beam("rock", (x, -17.7, 8.7), (x + sg * 1.92, -17.7, 11.9), 0.276)
        m.beam("dark", (x, -16, 12.7), (x, -16, 15 + rf(0, 1.9)), 0.114)
    for j in range(20):
        x = sg * rf(4, 24)
        y = rf(-44, -21)
        h = rf(8, 27)
        m.box("ash", (x, y, h * 0.5), (rf(2, 4), 3, h), (0, rf(-6, 6), 0))
        for r in range(5):
            m.box("iron", (x, y - 1.52, h - 2 * r), (0.64, 0.08, 0.51))
        m.beam("ash", (x, y, h - 1), (x, y, h + rf(1, 6)), 0.086)
    m.make("高架残拱与绞索", O)
    # The central row telescopes back to both banks, without changing the wagon position.
    for j in range(8):
        y = -15 + j * 3.83
        top = 5.65 + 0.39 * (j % 3)
        m = Mesh()
        w = 3.94

        def flow(u, v):
            return (
                -sg * w * u,
                v * 2.96 + 0.16 * sin(u * pi) * sin(v * 6),
                -0.35 - u * 2.34 - 0.46 * sin(u * pi) - 0.66 * sin(v * pi) * u + 0.097 * cos(v * 6 * pi),
            )

        cloth_panel(m, ["straw", "linen", "mint", "straw"][j % 4], flow, 12, 10)
        for i in range(10):
            for side in [0, 1]:
                m.beam("oak", flow(i * 0.1, side), flow((i + 1) * 0.1, side), 0.027)
            m.beam("pine", flow(1, i * 0.1), flow(1, (i + 1) * 0.1), 0.053)
        m.beam("oak", flow(0.0, 0.0), flow(0.0, 1), 0.047)
        m.beam("w", flow(1, 0), (0.0, 0, -0.003), 0.017)
        sail = m.make("集雾帆 · 开路", (sg * 4.19, y, top))
        t = 26.64 + (0.196 * (7 - j))
        size(
            sail,
            (0, (0.31, 1, 0.35)),
            (1 + j * 0.25, (0.83, 1, 0.91)),
            (3.65, (1, 1, 1)),
            (t, 1),
            (t + 0.37, (0.36, 1, 0.75)),
            (t + 0.84, (0.073, 1, 0.27)),
            (t + 1.08, (0.114, 1, 0.33)),
            (t + 1.4, (0.095, 1, 0.30)),
        )
    m = Mesh()
    for j in range(10):
        for level in range(5):
            x = sg * (5.48 + level * 1.49)
            y = j * 3.03 - 19.17
            z = 6.3 + level * 1.68 + rf(-0.184, 0.194)

            def hang(u, v):
                return (
                    x + sg * (3.97 * u + 0.23 * sin(v * 6)),
                    y + v * 2.643,
                    z + u * 1.83 - 0.72 * sin(u * pi) * sin(v * pi) + 0.09 * sin(16 * v),
                )

            cloth_panel(m, ["straw", "mint", "linen", "light", "straw"][(j + level) % 5], hang, 6, 6)
            m.beam("oak", (x, y, z - 4), (x, y, z + 0.47), 0.049)
            m.beam("w", hang(0, 0), hang(1, 0), 0.034)
    m.make("高层 · 五十幅旧帆", O)
# Workers climbing the salvaged overhead ladder and hauling the lines.
m = Mesh()
for x in [-4.62, -3.97]:
    m.beam("oak", (x, -0.308, 0.01), (x, -0.308, 8), 0.033)
for j in range(23):
    m.beam("edge", (-4.64, -0.308, 0.29 + j * 0.335), (-3.92, -0.308, 0.29 + j * 0.335), 0.043)
m.make("缆梯", O)
for k in range(2):
    worker = Actor("爬梯 · 架帆", (-4.27, -0.019, 2 + 2.86 * k), "elder", 0, 0.95)
    move(worker.root, (0, (-4.27, -0.019, 2.42 + 2.15 * k)), (4.42, (-4.27, -0.019, 4.44 + 2.15 * k)))
    size(worker.root, (0, 0.95), (5, 0.95))
    for i in range(19):
        for j in range(2):
            turn(worker.arm[j], (i / 4, (-106 + (-1) ** j * 32 * sin(i * pi / 2), 0, 0)))
            turn(worker.leg[j], (i / 4, (-39 + (-1) ** j * 35 * sin(i * pi / 2), 0, 0)))
            turn(worker.shin[j], (i / 4, (42 - (-1) ** j * 29 * sin(i * pi / 2), 0, 0)))
for k in range(6):
    x = (-1) ** k * 3.64
    y = -3.42 + (k // 2) * 3.834
    a = Actor("绞盘手", (x, y, 0.07), "elder", (-1) ** k * 82, 0.96)
    m = Mesh()
    m.beam("oak", (0.06, -0.51, 0.06), (0.14, -0.71, 4.75), 0.021)
    m.ring("bronze", (0, -0.536, 1.142), 0.394, 0.044)
    m.beam("iron", (0, -0.535, 0.21), (0, -0.535, 1.14), 0.078)
    m.beam("edge", (-0.39, -0.536, 1.142), (0.39, -0.536, 1.142), 0.044)
    m.make("绞盘", O, a.root)
    for i, t in enumerate([0, 1, 2, 3, 4, 25.9, 26.46, 26.97, 27.42, 28.21]):
        sign = (-1) ** i
        turn(a.hip, (t, (10 + sign * 16, 0, sign * 6)))
        for j in range(2):
            turn(a.arm[j], (t, (-63 + sign * 29 + (-1) ** j * 13, 0, 0)))
# A collector wrings a pleated wet cloth into a ceramic bowl.
bowl = V((8, -4, 1.016))
m = Mesh()
m.box("oak", (8, -4, 0.912), (1.86, 0.89, 0.148))
for i in [-1, 1]:
    m.box("iron", (8 + i * 0.69, -4, 0.432), (0.193, 0.619, 0.862))
m.make("接水台", O)
m = Mesh()
m.loft(
    "pine",
    [
        (0, 0, 0, 0.11, 0.11),
        (0, 0, 0.045, 0.136, 0.136),
        (0, 0, 0.171, 0.226, 0.226),
        (0, 0, 0.185, 0.221, 0.221),
        (0, 0, 0.183, 0.207, 0.207),
        (0, 0, 0.047, 0.107, 0.107),
    ],
    36,
)
m.ring("gold", (0, 0, 0.178), 0.216, 0.009, "z", 36)
m.make("半碗", bowl)
m = Mesh()
m.beam("water", O, (0, 0, 0.014), 0.148, 0.151, 36)
water = m.make("水面", bowl + Z * 0.084)
woman = Actor("拧帆人", (8, -3.488, 0), "elder", 0, 1.028)
turn(woman.head, (4, (19, 0, 6)), (6, (29, 0, -3)), (9, (22, 0, 1)), (10.87, (-21, 0, 46)))
tint(woman.head, {"rock2": "ash"})
hands = rig_arms(woman, "cloth", "clay")
m = Mesh()


def weave(u, v):
    r = (0.081 + 0.011 * sin(pi * 10 * v)) * (0.76 + 0.33 * cos(5 * pi * u))
    a = 2 * pi * v + u * 8
    return (0.86 * u - 0.43, r * cos(a), r * sin(a) - 0.157 * sin(pi * u))


cloth_panel(m, "mint", weave, 30, 20)
roll = m.make("帆角 · 拧紧", (8, -4, 1.515))
for i, t in enumerate([4, 4.9, 5.7, 6.64, 7.77, 8.32, 9.43, 10.36]):
    z = 0.495 - 0.061 * (i % 2)
    l = 0.288 + 0.045 * (1 - i % 2)
    key(roll, t, "location", (8, -4, z + 1.016))
    key(roll, t, "scale", (l / 0.321, 1 - 0.19 * (i % 2), 1 - 0.19 * (i % 2)))
    for j in range(2):
        aim_hand(
            hands[j],
            t,
            j * 2 - 1,
            ((j * 2 - 1) * l, -0.5, (z + 1.016) / 1.028 - 0.89),
            ((j * 2 - 1) * 0.7, 0, -1),
        )
for i, t in enumerate([5.14, 5.82, 6.56, 6.659, 6.89, 7.66, 8.88]):
    drop = point("雾滴", O, "cold", 0.014)
    size(drop, (t - 0.048, 0), (t, (0.72, 0.72, 1.28)), (t + 0.23, (0.97, 0.97, 1.11)), (t + 0.25, 0))
    move(drop, (t, (8, -4, 1.286)), (t + 0.14, (8, -4, 1.213)), (t + 0.25, (8, -4, 1.112)))
    m = Mesh()
    m.ring("cold", O, 0.141, 0.0016, "z", 32)
    rip = m.make("碗中涟漪", (8, -4, 1.116))
    size(rip, (t + 0.222, 0), (t + 0.26, 0.09), (t + 0.604, 1), (t + 0.689, 0))
lamp("集水城 · 天光", (7.32, -5.36, 2.97), "aad6ff", 96, 1.72, "AREA", (8, -4, 1.21))
cam(
    1,
    "断桥上 · 晨雾帆",
    (0, (-3.16, 1.39, 6.18), (-4.27, -0.019, 5.71), 31, 4),
    (1.77, (-2.55, 2.24, 7.88), (-4.27, -0.019, 6.67), 28, -3),
    (3.35, (0.45, 3.81, 13.73), (-0.97, -5, 5.15), 17, -2),
    (4.21, (1.12, 6.9, 20.65), (-0.1, -6.35, 5.09), 17),
)
cam(
    2,
    "拧帆 · 手掌",
    (4.25, (7.35, -5.53, 1.568), (7.92, -3.73, 1.44), 38, 3),
    (5.51, (7.84, -5.13, 1.55), (8, -3.967, 1.402), 36),
    (6.71, (8.07, -4.81, 1.47), (8, -3.99, 1.294), 41),
    (7.46, (8.09, -4.54, 1.363), (8, -4, 1.174), 40),
)
cam(
    3,
    "最后一滴 · 半碗",
    (7.5, (8.014, -4.152, 1.245), (8, -4.004, 1.122), 28, 3),
    (8.64, (8.071, -4.364, 1.34), (8, -4, 1.133), 32),
    (9.31, (8.05, -4.666, 1.495), (8, -4, 1.147), 31),
    (10.03, (8.23, -4.946, 1.56), (8, -3.57, 1.593), 38),
    (10.957, (8.35, -5.1, 1.498), (8, -3.53, 1.65), 48),
)


group("V3 02 | 上游和求援")
cam(
    4,
    "逆渠 · 扣闸",
    (11, (1.9, 6.34, 1.25), (0.68, 24, 2.246), 21, 3),
    (11.8, (1.4, 16.37, 4.33), (-0.26, 26, 2.2), 22, -2),
    (12.58, (-1.4, 24, 7.642), (0.164, 39, 2.45), 22, -3),
    (13.27, (-1.23, 30, 6.38), (0.164, 41, 5.1), 24, -4),
    (13.82, (0.484, 33.84, 3.732), (0.317, 42, 6.87), 25),
    (13.94, (0.56, 33.97, 3.6), (0.328, 42, 6.53), 25, -1),
    (14.458, (0.66, 34.51, 3.97), (0.144, 42, 6.54), 26),
)
cam(
    5,
    "匠人的新闸板",
    (14.5, (-2.925, -0.953, 2.242), (-2.577, 0.963, 1.451), 39),
    (16.96, (-2.965, -1.94, 2.94), (-2.5, 0.736, 1.46), 29),
)
cam(
    6,
    "败退 · 失箭",
    (17, (1.022, 5.56, 1.42), (-0.54, 3.12, 1.21), 32, -5),
    (18.78, (1.021, 3.5, 1.091), (-0.593, 0.55, 0.95), 31, 5),
    (20.38, (1.325, 2.75, 0.442), (-0.814, 0.317, 0.98), 24, -3),
    (21.46, (0.76, 2.3, 0.25), (-0.76, 0.145, 0.39), 28),
)
cam(
    7,
    "握紧结晶",
    (21.5, (3.22, -0.773, 1.918), (2.405, -3.431, 1.3), 39),
    (23.1, (2.966, -2.216, 1.934), (2.53, -3.295, 1.485), 43),
    (24.04, (2.832, -2.436, 1.755), (2.551, -3.285, 1.384), 48),
    (24.96, (2.565, -3.093, 1.43), (2.546, -3.342, 1.395), 42),
)
cam(
    8,
    "空弩后方 · 另一个时代",
    (25, (0.113, 1.735, 1.36), (-0.65, 0.535, 1.327), 49),
    (25.94, (0.63, 2.572, 1.21), (-0.63, 0.58, 1.13), 39),
    (26.12, (0.63, 2.7, 1.24), (-0.63, 0.58, 1.13), 39),
)
cam(
    8,
    "绞盘 · 收帆",
    (26.16, (3.036, 1.81, 1.68), (3.823, 0.406, 1.318), 34, 5),
    (27, (3.83, 1.31, 0.974), (3.82, 0.415, 1.43), 31, -4),
)
cam(
    8,
    "开路 · 跨越时隙",
    (27.0417, (0.038, 3.26, 1.001), (-0.24, -2, 2.437), 22),
    (27.95, (-0.44, 2.061, 1.517), (0, -4.7, 2.4), 28),
    (28.7, (0.181, 1.934, 1.395), (-0.1, -4.69, 2.16), 33),
    (29.70, (0.195, 1.89, 0.741), (-0.355, -1.35, 1.46), 30),
)
# Re-time the parry in the rebuilt V2 rig, retaining two-handed contact, gaze and cloak drag.
oldcam.name = "09  /  项羽 · 挑爪"
s.timeline_markers.new(oldcam.name, frame=frame(29.75)).camera = oldcam
marker("横戟", 32)
marker("反挑", 33.65)
front("戟下 · 冲尘", (0.08, 1.6, 0.035), 32, 3.65, "sand", 0.62)
front("脚跟 · 回震", (0.43, 0.85, 0.02), 33.31, 4.16, "light", 0.74)
burst("脚后跟的碎砂", (0.43, 0.85, 0.01), 33.44, 21, 3.36, ("clay", "sand", "rock"), True)
# The same animal and breastplate are visible before and after the shot.
group("V3 03 | 破阵兽 · 可分离护甲")
boar = empty("破阵兽 · 胸甲母体")
move(
    boar,
    (14, (-0.7, 28, 0)),
    (17, (-0.41, 22, 0)),
    (21.5, (-0.4, 15.4, 0)),
    (26, (-0.4, 11.5, 0)),
    (29.75, (-0.4, 9.85, 0)),
    (31.94, (-0.56, 6.87, -0.17)),
    (32.86, (-0.61, 6.77, -0.257)),
    (34.26, (-0.5, 7.07, 0.12)),
    (35.37, (-0.54, 7.46, 0.04)),
    (38.33, (-0.53, 7.43, 0.033)),
    (39.9, (-0.5, 7.3, 0)),
    (40.28, (-0.5, 7.8, 0.32)),
    (41.51, (-1.47, 8.86, -0.33)),
    (42.54, (-2.09, 8.91, -0.96)),
    (44, (-2.97, 8.92, -1.21)),
    (52, (-3.6, 8.92, -1.21)),
)
turn(
    boar,
    (29, O),
    (32, (14, 0, -5)),
    (33, (13, 0, -3)),
    (34.8, (-8, 0, 5)),
    (36, (-6, 0, 0)),
    (39.87, O),
    (40.31, (-18, 0, -6)),
    (41.31, (-4, 23, 12)),
    (42.28, (2, -62, 12)),
    (44, (-6, -83, -9)),
)
m = Mesh()
for a, b in [((0, 0.91, 1.96), (1.58, 2.39, 1.56)), ((0, -0.15, 2.52), (1.43, 1.454, 1.17))]:
    m.ell("monster", a, b, 14)
for side in (-1, 1):
    m.beam("char", (side * 1.02, 1.92, 2.1), (side * 1.51, 1.68, 0.83), 0.63, 0.38)
    m.beam("claw", (side * 1.51, 1.68, 0.83), (side * 1.42, 1.13, 0.04), 0.47, 0.24)
    for j in range(5):
        m.beam(
            "claw",
            (side * 0.94, 0.93 * j - 0.63, 2.64 - 0.17 * j),
            (side * (1.63 - j * 0.08), 0.92 * j - 0.12, 4.15 - 0.31 * j),
            0.43,
            0.012,
            6,
        )
m.make("玄甲 · 背棘", O, boar)
m = Mesh()
m.ell("claw", O, (0.99, 1.07, 0.958), 12)
m.ell("char", (0, -0.875, -0.262), (0.715, 0.67, 0.588))
for sg in [-1, 1]:
    m.beam("bone", (sg * 0.632, -0.502, 0.35), (sg * 1.054, -0.306, 1.42), 0.256, 0.012, 7)
    m.beam("eyes", (sg * 0.142, -1.104, 0.12), (sg * 0.769, -0.732, 0.33), 0.068, 0.025)
    m.beam("bone", (sg * 0.442, -1.281, -0.34), (sg * 0.428, -1.5, -0.91), 0.099, 0.006)
head = m.make("破阵兽 · 咬合", (0, -1.22, 3.46), boar)
turn(head, (30, (-3, 1, 0)), (32.64, (12, -3, -2)), (34.67, (-18, 0, 8)), (39, (0, 0, 0)), (40.53, (-28, 0, 0)))
m = Mesh()
m.ell("seal", O, (0.49, 0.215, 0.526), 9)
m.ell("thread", (0, -0.18, 0.03), (0.164, 0.067, 0.241), 8)
eye = m.make("铠缝", (0.0, -1.39, 2.047), boar)
for side in (-1, 1):
    m = Mesh()
    for k in range(3):
        m.box("ash", (side * 0.37, 0, 0.319 * k - 0.32), (0.78, 0.228, 0.318), (11, side * 16, 3))
        m.box("bronze", (side * 0.37, -0.117, 0.319 * k - 0.42), (0.78, 0.054, 0.034), (11, side * 16, 3))
    wing = m.make("甲片开裂", O, boar)
    move(
        wing,
        (32, (0, -1.724, 2.07)),
        (33.71, (0, -1.724, 2.07)),
        (34.51, (side * 0.165, -1.69, 2.24)),
        (39.91, (side * 0.14, -1.69, 2.21)),
        (40.22, (side * 0.87, -1.9, 2.41)),
        (41.22, (side * 3.1, -2.36, 0.21)),
    )
    turn(
        wing,
        (33.71, O),
        (34.88, (3, side * -18, side * 6)),
        (39.91, (4, side * -14, side * 4)),
        (41.22, (84, side * 168, side * 205)),
    )
    size(wing, (41.05, 1), (41.15, 0))
m = Mesh()
m.beam("monster", (1.02, 0, 2.56), (1.93, -0.81, 1.36), 0.508, 0.4)
m.beam("claw", (1.93, -0.81, 1.36), (1.71, -1.3, 0.16), 0.452, 0.202)
m.make("支撑前爪", O, boar)
# Aim the beast's moving forearm at the wrist of the animated claw.
arm = bone("出击 · 上臂", "monster", 1, 0.574, 0.43, None, False)
wrist = bone("出击 · 腕甲", "claw", 1, 0.428, 0.31, None, False)
for f in range(frame(30), frame(36) + 1, 2):
    t = (f - 1) / 24
    s.frame_set(f)
    A = boar.matrix_world @ V((-1.08, -0.327, 2.81))
    B = claw.matrix_world @ V((0, 0.11, 0.08))
    C = hinge(A, B, (-1, 0, 0.421), 2.25)
    segment(arm, t, A, C, 1)
    segment(wrist, t, C, B, 1)
for ob in [arm, wrist]:
    size(ob, (29.958, 0), (36.0417, 0))
cam(
    10,
    "巨兽仰退 · 甲缝",
    (34.5, (3.09, 2.62, 0.61), (-0.631, 3.21, 1.49), 22, -4),
    (34.88, (2.21, 2.33, 0.825), (-0.75, 5.2, 2.43), 24, 2),
    (35.53, (0.57, 3.53, 1.378), (-0.55, 5.86, 2.512), 33, 3),
    (36.21, (0.122, 4.16, 1.791), (-0.54, 5.951, 2.351), 48),
)


group("V3 04 | 李广 · 借那道缝")


# Retire the extended claw out of shot along with the left arm.
def trim(o, t, attrs=None):
    if not o.animation_data or not o.animation_data.action:
        return
    for layer in o.animation_data.action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in bag.fcurves:
                    if attrs and fc.data_path not in attrs:
                        continue
                    for i in reversed(range(len(fc.keyframe_points))):
                        if fc.keyframe_points[i].co.x > frame(t):
                            fc.keyframe_points.remove(fc.keyframe_points[i], fast=True)
                    fc.update()


trim(claw, 35.66, ["scale"])
size(claw, (35.71, 1.19), (35.96, 0))
li = Actor("李广 · 飞将", (0.935, -0.424, 0), "elder", 193, 1.063)
size(li.root, (36.21, 0), (36.25, 1.063))
turn(
    li.head,
    (36.25, (8, 4, 15)),
    (37.24, (-1, -6, 4)),
    (38.46, (-3, -3, 0)),
    (38.68, (-6, -7, 1)),
    (39.58, (-2, 0, 3)),
)
m = Mesh()
m.loft("bowred", [(0, 0, 0.073, 0.149, 0.168), (0, 0, 0.125, 0.156, 0.162)])
m.ell("gold", (0, -0.158, 0.104), (0.022, 0.012, 0.027))
m.make("绛巾", O, li.head)
m = Mesh()
for i in range(6):
    a = i * 0.042 - 0.14
    m.beam("shaft", (a, 0.21, 0.15), (a + 0.32, 0.24, 0.94 + sin(i) * 0.048), 0.014)
    m.box("red", (a + 0.295, 0.24, 0.84 + sin(i) * 0.048), (0.059, 0.037, 0.149), (0, 23, 0))
m.beam("navy", (-0.18, 0.225, 0.03), (0.065, 0.212, 0.62), 0.116, 0.137)
m.beam("gold", (0.066, 0.212, 0.62), (0.076, 0.212, 0.65), 0.146)
m.ell("bronze", (-0.257, 0, 0.477), (0.166, 0.205, 0.149))
m.make("铜护肩 · 箭囊", O, li.hip)
parts = rig_arms(li, "wine", "bronze")
m = Mesh()
for sg in [-1, 1]:
    curve = [
        (0, 0, 0),
        (0, 0, sg * 0.154),
        (0, 0.049, sg * 0.396),
        (0, 0.168, sg * 0.6),
        (0, 0.115, sg * 0.776),
        (0, 0.046, sg * 0.87),
    ]
    for i in range(5):
        m.beam(
            ["gold", "bowred", "shaft", "bowred", "gold"][i],
            curve[i],
            curve[i + 1],
            0.03 - 0.002 * i,
            0.029 - 0.002 * i,
        )
bow = m.make("反曲弓", O, li.hip)
strings = [bone("弦", "straw", 1, 0.004, 0.004, li.hip, False) for j in range(2)]
m = Mesh()
m.beam("shaft", O, (0, 0, 0.82), 0.014, 0.012)
for sg in [-1, 1]:
    m.box("bowred", (sg * 0.019, 0, 0.081), (0.039, 0.009, 0.15), (0, sg * -6, 0))
    m.box("bone", (0, sg * 0.019, 0.081), (0.009, 0.039, 0.15), (sg * 6, 0, 0))
m.beam("gold", (0, 0, 0.728), (0, 0, 0.795), 0.018, 0.023)
m.beam("cold", (0, 0, 0.79), (0, 0, 0.917), 0.049, 0.001, 5)
bolt = m.make("离弦 · 唯一一支箭", O)
R = Euler((0, 0, rad(193))).to_matrix()
A = V((0.935, -0.424, 0))
B = V((-0.5, 5.627, 2.064))
draw = [
    (36.25, -0.24, -0.47, 0.128, -0.384, 0.239),
    (36.84, -0.136, -0.567, 0.41, -0.32, 0.493),
    (37.72, -0.055, -0.614, 0.574, -0.113, 0.617),
    (38.4167, -0.053, -0.614, 0.579, -0.055, 0.629),
    (38.5, -0.053, -0.618, 0.58, -0.56, 0.672),
    (38.5833, -0.051, -0.634, 0.598, -0.648, 0.681),
    (38.71, -0.057, -0.596, 0.556, -0.517, 0.64),
    (38.88, -0.054, -0.61, 0.572, -0.58, 0.65),
    (39.25, -0.06, -0.58, 0.48, -0.531, 0.54),
    (40, -0.25, -0.46, 0.18, -0.42, 0.24),
]
for f in range(frame(36.25), frame(40) + 1):
    t = (f - 1) / 24
    x, y, z, ny, nz = sample(draw, t)
    grip = V((x, y, z))
    nock = V((x + 0.029, ny, nz))
    key(bow, t, "location", grip)
    for j in [0, 1]:
        segment(strings[j], t, grip + V((0, 0.046, (2 * j - 1) * 0.87)), nock, 1)
    aim_hand(parts[0], t, -1, grip, (-1, 0, -0.7))
    k = min(max(0, (t - 38.413) * 5), 1)
    aim_hand(parts[1], t, 1, nock.lerp(V((0.35, 0.113, 0.591)), k), (1, 0.65, 0.217))
    if f <= frame(38.4167):
        tail = A + R @ (nock + Z * 0.89) * 1.063
        aim = (B - tail).normalized()
        pose(bolt, t, tail, aim.to_track_quat("Z", "X"))
end = B - aim * 0.874


# Shoot into the very gap revealed by the parry. The arrow stays in frame across the cut.
def flight(t):
    q = max(0, min(1, (t - 38.4167) / 1.5))
    return tail.lerp(end, q) + Z * (0.24 * q * (1 - q))


for f in range(frame(38.4167), frame(40.125) + 1):
    t = (f - 1) / 24
    q = t - 39.9167
    pose(bolt, t, flight(t) + aim * min(0.83, max(0, q * 6.3)), (aim - Z * 0.05 * q).to_track_quat("Z", "X"))
size(bolt, (40.0417, 1), (40.1667, 0))
marker("松弦", 38.4167)
marker("贯甲", 39.9167)
for j in range(7):
    q = 0.1 + j * 0.123
    loc = tail.lerp(end, q) + aim * 0.8 + Z * 0.053
    t = 38.4167 + 1.5 * q
    m = Mesh()
    for side in range(2):
        for k in range(14):
            a = (k / 14 - 0.5) * 2.23 + side * pi + q * 3.8
            r = rf(0.194, 0.213)
            m.beam(
                "cold" if k % 3 == 2 else "straw",
                (r * cos(a), 0, r * sin(a)),
                (0.203 * cos(a + 0.072), 0.03, 0.203 * sin(a + 0.072)),
                0.004,
                0.001,
                4,
            )
    ob = m.make("箭过 · 分雾", loc)
    size(ob, (t - 0.0417, 0), (t, 0.36), (t + 0.18, 1.75), (t + 0.36, (3.7, 0.04, 3.7)), (t + 0.402, 0))
    for k in range(6):
        u = rf(0, 2 * pi)
        v = V((cos(u), 0.1, sin(u)))
        wisp = point("雾丝", loc, "mint", rf(0.004, 0.012))
        size(wisp, (t - 0.05, 0), (t, (1.2, 9, 1.2)), (t + 0.42, 0))
        move(wisp, (t, loc + v * 0.13), (t + 0.42, loc + v * 1.3 - Y * 0.291))
emission("镞光", B - Y * 0.42, "ffc586", 787, 39.9583, 0.72)
burst("剥甲 · 炽片", B, 39.92, 52, 4.68)
burst("剥甲 · 玄铁", B, 39.96, 25, 3.62, ("ash", "bronze", "claw"), True)
burst("倒地 · 砂土", (-1.71, 7.16, 0.043), 41.875, 32, 4.14, ("sand", "rock2", "earth"), True)
front("砸地", (-1.71, 7.39, 0.035), 41.9167, 4.11, "sand", 0.62)
size(eye, (39.917, 1), (40.041, 1.93), (40.5, 0.38), (41, 0))
cam(
    11,
    "李广 · 借缝引弦",
    (36.25, (2.556, 0.609, 1.36), (0.965, -0.187, 1.391), 32, -8),
    (37.116, (1.962, 0.638, 1.84), (0.94, -0.16, 1.647), 39, -4),
    (37.94, (1.494, 0.69, 1.68), (0.895, -0.297, 1.639), 49, 1),
    (38.417, (1.398, 0.497, 1.632), (0.887, -0.263, 1.657), 47, 2),
    (38.5417, (1.753, 0.874, 1.617), (0.849, -0.136, 1.68), 37, 7),
)


def tailcam(t, a, b, l, r):
    p = flight(t)
    return (t, p + V(a), p + V(b), l, r)


cam(
    12,
    "追箭 · 撕雾",
    tailcam(38.5833, (0.768, -0.22, 0.122), (-0.118, 0.467, 0.04), 30, 11),
    tailcam(38.9583, (0.402, -0.468, 0.307), (-0.11, 0.47, 0.04), 28, 2),
    tailcam(39.42, (0.184, -0.408, 0.267), (-0.143, 0.495, 0.042), 24, -12),
    tailcam(39.875, (0.176, -0.526, 0.132), (-0.122, 0.51, 0.049), 28, -3),
)
cam(
    13,
    "破甲 · 摔落",
    (39.9167, (-1.471, 4.05, 2.013), B, 38, -3),
    (40.04, (-1.475, 4.18, 1.89), (-0.517, 5.782, 2.21), 33, 3),
    (40.42, (-1.838, 4.21, 1.41), (-0.615, 6.42, 2.612), 27, 5),
    (41.42, (-2.695, 4.04, 0.565), (-1.452, 7.63, 2.36), 25, -3),
    (41.9167, (-2.865, 4.04, 0.373), (-1.987, 7.89, 1.253), 23, -7),
    (42.04, (-2.832, 4.07, 0.315), (-2.08, 7.82, 1.311), 22, -3),
    (42.4583, (-2.231, 3.864, 0.24), (-1.559, 7.83, 0.777), 24, -2),
)


group("V3 05 | 贞德 · 立旗回火")
# The parry clears the middle of the road. The halberd advances ahead of the wounded.
trim(hero.root, 42.5, ["location"])
move(
    hero.root,
    (42.5, (-0.196, 2.29, 0)),
    (44.24, (-0.47, 4.184, 0)),
    (49.66, (-0.514, 4.27, 0)),
    (52.75, (-0.603, 7.46, 0)),
    (53.54, (-0.557, 7.85, 0)),
    (54.5, (-0.19, 8.38, 0)),
    (60, (-0.47, 13.925, 0)),
)
# Follow-through of the collapse cuts to a guard at ground level.
j = Actor("贞德 · 执旗", (0.49, -4.88, 0), "banner", 168, 1.055)
hidden(j.prop)
size(j.root, (42.41, 0), (42.5, 1.055))
move(
    j.root,
    (42.5, (0.45, -4.62, 0.22)),
    (43.1, (0.274, -2.983, 0)),
    (44.24, (0.26, -0.82, 0)),
    (45.1, (0.115, 0.403, 0)),
    (45.5, (0.084, 0.576, 0)),
    (49.44, (0.084, 0.576, 0)),
    (52, (0.646, 4.25, 0)),
    (56, (0.76, 8.31, 0)),
    (60, (0.46, 12.64, 0)),
)
j.stride(42.5, 45.06, 0.56)
j.stride(49.51, 60, 0.61)
turn(
    j.root,
    (43, (0, 0, 168)),
    (45, (0, 0, 193)),
    (46.07, (0, 0, 201)),
    (47.1, (0, 0, 222)),
    (49.391, (0, 0, 180)),
)
turn(
    j.head,
    (43, (1, 0, -4)),
    (44, (7, -1, 14)),
    (45, (-19, 1, 8)),
    (45.74, (2, 6, 9)),
    (46.5, (11, 0, 23)),
    (48.55, (13, 0, 18)),
    (49.5, (-15, 0, 0)),
)
move(
    j.hip,
    (45.11, (0, 0, 0.842)),
    (45.5, (0, 0, 0.951)),
    (45.954, (0, 0, 0.536)),
    (46.25, (0, 0, 0.634)),
    (47.94, (0, 0, 0.814)),
    (49.23, (0, 0, 0.847)),
)
turn(
    j.hip,
    (45.08, (5, 0, 0)),
    (45.485, (-9, 0, -2)),
    (45.958, (21, 0, 0)),
    (46.32, (13, 0, 5)),
    (48.2, (2, 0, 2)),
    (49.27, (-3, 0, 0)),
)
for i in range(2):
    turn(
        j.leg[i],
        (45.04, (-19, 0, 0)),
        (45.47, (-6, 0, 0)),
        (45.956, (-74 + 38 * i, 0, 0)),
        (46.42, (-68 + 36 * i, 0, 0)),
        (48.29, (-17 * i, 0, 0)),
    )
    turn(
        j.shin[i],
        (45.04, (22, 0, 0)),
        (45.47, (8, 0, 0)),
        (45.956, (69 + 39 * i, 0, 0)),
        (46.47, (57 + 19 * i, 0, 0)),
        (48.29, (17 * i, 0, 0)),
    )
m = Mesh()
m.beam("bronze", O, (0, 0, 3.25), 0.036, 0.03)
for ht in [0.1, 1.31, 1.7, 2.13, 3.18]:
    m.beam("gold", (0, 0, ht), (0, 0, ht + 0.062), 0.047, 0.046)
m.beam("silver", (0, 0, 3.22), (0, 0, 3.56), 0.12, 0.001, 5)
m.beam("gold", (-0.202, 0, 3.18), (0.202, 0, 3.18), 0.027)
pole = m.make("圣旗 · 枪纂", O, j.root)
parts = rig_arms(j, "silver", "gold")


def streamer(u, v, phase=0):
    return (
        1.37 * u,
        0.944 * u + 0.186 * sin(9 * u + phase) * u,
        2.148 + 0.991 * v - 0.263 * u + 0.147 * u * sin(8 * u + phase) + 0.232 * u**4 * abs(v - 0.5),
    )


m = Mesh()
for u in range(24):
    for v in range(14):
        c = "flag"
        if v in (0, 13) or u == 22:
            c = "gold"
        if ((u in [8, 9]) and 2 <= v <= 11) or (v in [7, 8] and 4 <= u <= 13):
            c = "sunlit"
        if v in [1, 12]:
            c = "pine"
        m.add(
            c,
            [streamer(a / 24, b / 14) for a, b in [(u, v), (u + 1, v), (u + 1, v + 1), (u, v + 1)]],
            [(0, 1, 2, 3)],
        )
flag = m.make("白旗 · 风", O, pole)
flag.shape_key_add(name="飘扬")
for h in range(2):
    wave = flag.shape_key_add(name="风向 %d" % h)
    wave.slider_min = -1
    for vertex in wave.data:
        x = vertex.co.x / 1.37
        vertex.co.y += 0.21 * x * sin(x * 8 + h * pi / 2)
        vertex.co.z += 0.14 * x * cos(x * 7.4 + h * pi / 2)
    for f in range(frame(42.5), 1441, 3):
        key(wave, (f - 1) / 24, "value", sin(f * 0.324 + h * pi / 2))
flagpath = [
    (42.5, -0.21, -0.353, 0.438, -25, 8),
    (43.34, -0.26, -0.386, 0.27, -18, 4),
    (44.39, -0.177, -0.412, 0.136, 3, -9),
    (45, -0.186, -0.423, 0.294, 6, -18),
    (45.48, -0.108, -0.39, 0.588, 3, -9),
    (45.69, -0.155, -0.424, 0.512, 1, -3),
    (45.958, -0.13, -0.548, -0.084, 0, 0),
    (46.24, -0.133, -0.543, -0.045, 0, -3),
    (46.75, -0.113, -0.531, -0.036, 0, -1),
    (48.67, -0.113, -0.531, -0.036, 0, -1),
    (49.38, -0.19, -0.377, 0.141, -4, 7),
    (50.06, -0.18, -0.344, 0.173, -14, 8),
    (53, -0.24, -0.325, 0.24, -12, 3),
    (55, -0.211, -0.373, 0.132, -7, -7),
    (60, -0.176, -0.381, 0.218, -8, 0),
]
for f in range(frame(42.5), 1441, 3):
    t = (f - 1) / 24
    x, y, z, u, v = sample(flagpath, t)
    P = V((x, y, z))
    r = Euler((rad(u), rad(v), 0))
    pose(pole, t, P, r)
    if t < 49.45:
        s.frame_set(f)
        H = j.hip.matrix_local.inverted()
    else:
        H = Euler((rad(12), 0, 0)).to_matrix().transposed().to_4x4()
        H.translation = H.to_3x3() @ V((0, 0, -0.867))
    for k, side in enumerate([-1, 1]):
        hand = P + r.to_matrix() @ Z * (1.196 - 0.326 * k)
        aim_hand(parts[k], t, side, H @ hand, (side, 0, -1))
marker("植旗", 46)
origin = V((0.01, 1.155, 0.045))
emission("旗枪 · 触地", origin + Z * 0.22, "ffbe43", 614, 46, 0.86)
burst("旗枪 · 焰点", origin, 46, 34, 3.34)
front("圣旗 · 回声", origin, 46, 3.54, "thread", 0.84)
for side in (-1, 1):
    for line in range(3):
        m = Mesh()
        for i in range(23):
            # A branching front runs across the canal, then turns upstage with the guards.
            def flame(h):
                return origin + V(
                    (
                        side * (h * (2.76 + 0.34 * line) + 0.13 * sin(18 * h + line)),
                        -h * (2.38 - line * 2.66) + 0.18 * sin(9 * h),
                        0.026,
                    )
                )

            u = i / 23
            dt = 46.023 + 0.743 * u + 0.095 * line
            a = flame(u)
            b = flame(u + 0.048)
            c = (a + b) * 0.5
            m = Mesh()
            m.beam("sunlit", a - c, b - c, 0.033, 0.029, 5)
            m.beam("thread", a - c + Z * 0.017, b - c + Z * 0.026, 0.021, 0.023, 4)
            for z in range(2):
                m.beam(
                    "thread" if z else "sunlit",
                    (0, 0.043 * z, 0),
                    (0.083 * side, 0.037 * z, rf(0.072, 0.356)),
                    rf(0.042, 0.098),
                    0.003,
                    5,
                )
            fire = m.make("奔火 · 引线", c)
            size(
                fire,
                (dt - 0.05, 0),
                (dt, 1),
                (dt + 0.17, (1, 1, 1.85)),
                (dt + 0.41, (1, 1, 0.42)),
                (dt + 1.26, (1, 1, 0.11)),
                (dt + 1.52, 0),
            )
            if i % 8 == 0:
                emission("流焰", c + Z * 0.25, "ffac36", 142, dt + 0.094, 0.72)
    burst("火粉", (side * 1.36, 0.267, 0.083), 46.53, 19, 2.43, ("hot", "spark", "thread"))


# The soldier who fell at the wagon gets up first, the crossbowman follows.
def rally(a, x, y, start, delay, dst):
    t = 46.52 + delay
    for ob in [a.root, a.hip, a.head, *a.leg, *a.shin, *a.arm, a.prop]:
        trim(ob, 42.458)
    move(
        a.root,
        (42.5, (x, y, 0)),
        (49.72 + delay, (x, y, 0)),
        (53.5, (dst * 0.97, 5.41 - delay, 0)),
        (60, (dst, 11.13 - delay, 0)),
    )
    turn(a.root, (t - 0.4, (0, 0, 151)), (t + 0.98, (0, 0, 160)), (49.68, (0, 0, 180)))
    turn(a.head, (t - 0.24, (21, -8, 17)), (t + 0.42, (-15, 0, -15)), (t + 1.45, (-5, 0, 1)))
    move(
        a.hip,
        (t - 0.3, (0, 0, start)),
        (t + 0.28, (0, 0, 0.446)),
        (t + 0.78, (0, 0, 0.538)),
        (t + 1.426, (0, 0, 0.872)),
        (49.615 + delay, (0, 0, 0.861)),
    )
    turn(
        a.hip,
        (t - 0.25, (-42 if a != arch else 23, -6, 0)),
        (t + 0.34, (7, 0, 0)),
        (t + 0.751, (33, 3, 3)),
        (t + 1.48, (2, 0, 0)),
        (49.615 + delay, (4, 0, -2)),
    )
    for i in range(2):
        turn(
            a.leg[i],
            (t - 0.22, (-26 - i * 6, 0, 0)),
            (t + 0.52, (-68 + i * 42, 0, 0)),
            (t + 1.44, (-7 * i, 0, 0)),
        )
        turn(a.shin[i], (t - 0.22, (47, 0, 0)), (t + 0.52, (73 + 31 * i, 0, 0)), (t + 1.44, (11 * i, 0, 0)))
        turn(a.arm[i], (t - 0.13, (-37, 0, 0)), (t + 0.38, (-71 + i * 75, 0, 0)), (t + 1.46, (-48, 0, 0)))
    a.stride(49.713 + delay, 60, 0.614)


rally(hurt, -1.36, 0.109, 0.302, 0.016, -1.46)
shield = next(ob for ob in hurt.hip.children if ob.name.startswith("盾"))
move(
    shield,
    (46.16, (0.25, -0.46, 0.214)),
    (47.712, (0.374, -0.19, -0.097)),
    (48.39, (0.337, -0.326, -0.016)),
    (49.626, (0.25, -0.46, 0.214)),
)
rally(arch, -0.49, 0.12, 0.566, 0.386, -0.67)
turn(arch.prop, (47, (32, 0, 0)), (48.84, (0, 0, 0)))
for n, (x, y) in enumerate([(1.53, 0.48), (-2.05, 2.23), (2.331, 2.403)]):
    a = Actor("倒下的守军 %d" % n, (x, y, 0), "guard", 163)
    size(a.root, (42.46, 0), (42.5, 1))
    rally(a, x, y, 0.342, 0.12 * n, x)
    turn(a.prop, (46.53, (74, -8, 16)), (48.55, (48, -7, 4)), (50.02, (77, 0, 0)))
cam(
    14,
    "白旗入阵 · 过肩",
    (42.5, (-0.984, 1.041, 0.486), (-1.271, 0.044, 0.58), 29, 6),
    (43.22, (-0.924, 0.96, 0.884), (-0.529, -1.09, 1.335), 31, 4),
    (44.04, (-0.788, 1.291, 1.079), (0.105, -0.821, 1.619), 31, 1),
    (44.75, (0.24, 1.918, 1.182), (0.193, 0.163, 1.728), 30, -5),
    (45.43, (0.845, 2.51, 0.741), (0.156, 0.621, 2.16), 21, -8),
    (45.76, (0.89, 2.411, 0.483), (0.13, 0.755, 1.844), 20, -1),
    (45.9583, (0.808, 2.07, 0.189), (0.03, 1.054, 0.567), 21, 5),
    (46.083, (0.825, 2.036, 0.148), (0.071, 1.004, 0.59), 22, -1),
)
cam(
    15,
    "旗火 · 分流",
    (46.125, (0.249, 3.862, 3.965), (0.02, 1.082, 0.518), 22, 9),
    (46.68, (0.54, 2.948, 7.989), (0.158, 0.646, 0.46), 18, -4),
    (47.1667, (0.235, 1.858, 8.622), (-0.113, 0.867, 0.44), 19, -8),
)
cam(
    15,
    "守军 · 重新站起",
    (47.2083, (-1.514, 1.515, 0.579), (-1.222, 0.177, 0.891), 28, -6),
    (47.75, (-1.412, 1.475, 0.984), (-1.258, 0.251, 1.28), 31, -3),
    (48.453, (-1.303, 1.717, 1.326), (-1.136, 0.122, 1.454), 33, 2),
    (49.0833, (-1.406, 2.46, 0.86), (-0.704, 0.213, 1.496), 32, 1),
    (49.46, (-1.178, 2.681, 0.812), (-0.45, 0.419, 1.58), 31, 0),
)

group("V3 06 | 反冲 · 护住修闸车")
# A brief collective intake of breath, then the three lanes accelerate together.
move(
    li.root,
    (49.51, (0.935, -0.424, 0)),
    (52.25, (1.541, 4.207, 0)),
    (56, (1.783, 7.83, 0)),
    (60, (1.347, 12.21, 0)),
)
turn(li.root, (49, (0, 0, 193)), (51, (0, 0, 178)))
li.stride(49.73, 60, 0.576)
for coll in D.collections:
    if not coll.name.startswith("07   /"):
        continue
    for i, ob in enumerate([q for q in coll.objects if not q.parent and not q.hide_render]):
        sg = (-1) ** i
        x = sg * (0.946 + i % 3 * 0.856)
        y = 8.354 - i * 0.317
        t = 50.16 + i * 0.15
        trim(ob, 49.48, ["location", "scale"])
        size(ob, (t - 0.206, 0), (t + 0.2, 1.012))
        move(ob, (t - 0.21, (sg * 0.88, -5.31, 0.132)), (t + 2.07, (x, -0.87, 0.012)), (60, (x, y, 0)))
# Retarget the hero's boots to a one-second stride, with a planted beat for the sweep.
hstaff, hrig = (hero_src[k] for k in ("staff", "rig"))
for ob in (hero.hip, hero.head, hstaff, *[o for segs in hrig.values() for o in segs]):
    trim(ob, 49.43)
swings = [
    (49.45, 13, -34, 17, 0.83),
    (51.375, 11, -38, 12, 0.818),
    (52.41, 28, -13, 15, 0.83),
    (52.83, 51, 17, 4, 0.793),
    (53.125, 16, -38, 10, 0.774),
    (53.333, 3, -90, 13, 0.707),
    (53.625, 27, -149, 12, 0.76),
    (53.941, 41, -98, 6, 0.83),
    (54.54, 19, -52, 13, 0.783),
    (55.2, 9, -37, 15, 0.827),
    (60, 16, -39, 13, 0.822),
]
for f in range(frame(49.5), 1441, 2):
    t = (f - 1) / 24
    tilt, sweep, pitch, h = sample(swings, t)
    rr = min(1, max(0, abs(t - 53.245) * 2.82 - 0.71))
    w = (t - 49.43) * pi * 2 / 0.568
    H = V((0, 0, h - rr * 0.032 * cos(w * 2)))
    Rx = Euler((rad(pitch), 0, 0)).to_matrix()
    G = V((0, -0.344, 0.327 + 0.041 * sin(w) * rr))
    Rg = Euler((0, rad(-tilt), rad(sweep))).to_matrix()
    pose(hero.hip, t, H, Rx.to_quaternion())
    pose(hero.head, t, (0, -0.015, 0.715), Euler((rad(-pitch - 2), 0, rad(3 * sin(w)))))
    pose(hstaff, t, G, Rg.to_quaternion())
    for side in [-1, 1]:
        arm, bracer, thigh, shin, boot = hrig[side]
        shoulder = V((side * 0.264, 0, 0.47))
        grip = G + Rg @ V((side * 0.315, 0, 0))
        elbow = hinge(shoulder, grip, (side * 0.78, 0.09, -1), 0.321)
        segment(arm, t, shoulder, elbow, 0.31)
        segment(bracer, t, elbow, grip, 0.31)
        hip = V((side * 0.126, 0, -0.015))
        phase = w + (pi if side < 0 else 0)
        step = V((side * 0.158, -0.28 * cos(phase), 0.069 + 0.19 * max(0, sin(phase))))
        plant = V((side * 0.28, 0.225 * side, 0.072))
        ankle = Rx.transposed() @ (plant.lerp(step, rr) - H)
        knee = hinge(hip, ankle, (side * 0.34, -1, 0.03), 0.412)
        segment(thigh, t, hip, knee, 0.405)
        segment(shin, t, knee, ankle, 0.405)
        pose(boot, t, ankle, Rx.transposed().to_quaternion())
marker("横扫 · 第二次交锋", 53.3333)
for i, (x, y, sz, t, side) in enumerate(
    [(-0.415, 10.94, 1.153, 53.3333, 1), (-2.212, 11.35, 0.877, 54.54, -1), (1.9, 11.36, 0.852, 55.2917, 1)]
):
    ob = obj("扑来的游荡者", base["beast"].data)
    size(ob, (49.48, 0), (49.54, sz))
    for k in range(20):
        u = k / 19
        move(ob, (t - 3.29 * (1 - u), (x + 0.151 * sin(k * 0.67), y + (1 - u) * 8, 0.159 * abs(sin(k * 1.23)))))
        turn(ob, (t - 3.29 * (1 - u), (8 * cos(2 * k), 5 * sin(k), -4 * cos(k))))
    move(
        ob,
        (t + 0.21, (x + 0.54 * side, y + 0.449, 0.477)),
        (t + 0.54, (x + side * 1.667, y + 1.372, 1.201)),
        (t + 1.033, (x + side * 3.58, y + 1.88, 0.165)),
        (t + 1.71, (x + side * 4.12, y + 1.996, -0.57)),
    )
    turn(
        ob,
        (t + 0.36, (-27, 43 * side, 61 * side)),
        (t + 0.916, (-112, 118 * side, 95 * side)),
        (t + 1.686, (-166, 132 * side, 143 * side)),
    )
    P = (x, y - 1.038, 1.22 * sz)
    burst("撞阵 · 铁屑", P, t, 24, 4.76)
    emission("撞阵 · 闪光", P, "ffb340", 385, t, 0.66)
    front("干渠 · 震荡", (x, y - 1.15, 0.021), t, 3.91, "sand", 0.62)
    burst("干渠 · 土浪", (x, y - 1.16, 0.05), t, 14, 4.55, ("light", "ash", "sand"), True)
# Broad arc of grit lifted by the blade, two frames behind the edge.
for i in range(20):
    angle = rad(-51 + 6 * i)
    loc = V((-0.52, 8.32, 0.03)) + V((sin(angle), cos(angle), 0)) * 2.08
    q = 53.12 + i * 0.023
    p = point("卷起沙砾", loc, "light", rf(0.024, 0.102))
    size(p, (q - 0.045, 0), (q, (1, 1, 1.67)), (q + 0.628, 0))
    move(
        p,
        (q, loc),
        (q + 0.28, loc + V((0.413, 0.227, rf(0.2, 1.07)))),
        (q + 0.628, loc + V((1.212, 0.592, 0.073))),
    )
for i in range(3):
    t = 54.4167 + i * 0.79
    x = [-2.21, 1.97, -0.382][i]
    m = Mesh()
    m.beam("gold", O, (0, 0, 0.857), 0.031, 0.013)
    m.beam("cold", (0, 0, 0.69), (0, 0, 0.924), 0.041, 0.002)
    arrow = m.make("掩护 · 连射", O)
    start = V((1.69, 5.83 + i * 0.8, 1.707))
    end = V((x, 10.66 + i * 0.33, 1.03))
    rot = (end - start).to_track_quat("Z", "X")
    pose(arrow, t - 0.376, start, rot)
    pose(arrow, t, end, rot)
    scale_window(arrow, t - 0.376, t)
    if i == 2:
        burst("箭雨", end, t, 16, 3.91)
for i in range(12):
    t = 55.37 + rf(0, 2.977)
    start = V((rf(-3.16, 3), rf(4, 6), rf(1.22, 1.79)))
    end = V((rf(-3.16, 3), rf(13, 16), rf(0.416, 1.62)))
    ob = obj("守军 · 箭雨", arrow.data)
    rot = (end - start).to_track_quat("Z", "X")
    pose(ob, t, start, rot)
    pose(ob, t + 0.61, end, rot)
    scale_window(ob, t, t + 0.61)
for i in range(5):
    t = 57.41 + i * 0.527
    v = ((-1) ** i * rf(0.167, 2.54), rf(12.84, 14.35), rf(0.63, 1.16))
    burst("接战", v, t, 13, 4.24)
    emission("前锋 · 交错", v, "ff8a30", 325, t, 0.849)
cam(
    16,
    "冲锋 · 正面后撤",
    (49.5, (-0.19, 6.352, 1.553), (-0.54, 4.337, 1.64), 39, 2),
    (50.167, (-0.423, 7.869, 0.752), (-0.466, 4.729, 1.37), 24, 1),
    (51.31, (0.361, 9.107, 0.642), (-0.268, 5.635, 1.346), 19, -4),
    (51.94, (1.624, 9.638, 0.81), (-0.342, 6.172, 1.19), 22, 1),
    (52.2083, (2.143, 9.544, 0.979), (-0.58, 6.877, 1.415), 23, 4),
)
cam(
    17,
    "横扫 · 反撞兽群",
    (52.25, (2.412, 9.383, 1.184), (-0.508, 7.29, 1.302), 26, 4),
    (52.917, (3.082, 8.59, 0.557), (-0.711, 8.01, 1.415), 24, 2),
    (53.208, (3.922, 8.813, 0.872), (-0.65, 8.946, 1.375), 17, -6),
    (53.333, (4.162, 9.195, 1.124), (-0.465, 9.18, 1.294), 16, -5),
    (53.4167, (4.058, 9.28, 1.143), (-0.524, 9.376, 1.47), 16, -2),
    (53.917, (3.769, 8.91, 0.736), (0.07, 10.511, 1.614), 17, 6),
    (54.417, (2.854, 7.49, 0.711), (-0.531, 10.927, 1.236), 18, 3),
    (55.4583, (3.312, 6.872, 2.91), (0.581, 11.552, 1.402), 21, -3),
)
cam(
    18,
    "全军 · 渠首未破",
    (55.5, (3.271, 6.83, 3.027), (0.531, 11.541, 1.398), 21, -3),
    (56.81, (0.673, 4.46, 3.941), (0.324, 12.417, 1.622), 22, -3),
    (58.25, (0.068, 2.386, 4.777), (0, 15.1, 1.92), 24, 1),
    (59.9583, (-0.25, 1.111, 7.981), (-0.26, 15.93, 1.822), 25),
)


# Continuous identifiers for sub-shots. Blender's camera binding stays on each marker.
for mark in s.timeline_markers:
    if mark.frame in [601, 629, 650, 1108, 1134] and mark.camera:
        mark.name = {601: "08a", 629: "08b", 650: "08c", 1108: "15a", 1134: "15b"}[mark.frame] + mark.name[2:]
        mark.camera.name = mark.name
# Organise the delivery copy. The camera markers remain editable cuts.
s.frame_set(1)
s.camera = next(m.camera for m in s.timeline_markers if m.frame == 1)
s.name = "待旦 · V3  /  收帆"
s["说明"] = "60 秒 · 24 fps · 9:16 · 从第 1 帧开始，摄像机标记自动切镜。"
s["制作阶段"] = "分镜与动作预演。灯光、衣料、群演使用简化替身。审片版带合成器乐和音效。"
guide = base["guide"]
guide.clear()
guide.write(
    "《待旦》    收帆    /    V3   ·   60 秒   ·   24 fps\nShift + ←    回到第 1 帧    /    空格    播放    /    小键盘 0    进入或离开相机\n"
    + "镜头标记绑定摄影机。场面调度共用一条干渠，朝 +Y 是上游。声音与字幕在审片版。\n"
    + "\n".join(f"{m.frame:04}   {m.name}" for m in sorted(s.timeline_markers, key=lambda a: a.frame))
)
for ob in bpy.context.selected_objects:
    ob.select_set(False)
bpy.context.view_layer.objects.active = s.camera
s.camera.select_set(True)
bpy.context.view_layer.update()
print("V3", len(s.objects), [(m.frame, m.name) for m in s.timeline_markers if m.camera])
bpy.ops.wm.save_as_mainfile(filepath=str(out), compress=True, check_existing=True)
