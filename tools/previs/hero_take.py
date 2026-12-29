"""Alternate blocking for the final moving camera. Blender 5.2, factory startup.

blender -b --factory-startup --python-exit-code 1 -P tools/previs/hero_take.py -- NEW_OUTPUT.blend
The original .blend and the original movie are never touched.
"""

import math
import os
import random
import runpy
import sys
import tempfile
from pathlib import Path
from math import cos, sin, pi, radians as rad

import bpy
import bmesh
from mathutils import Vector as V, Euler

args = sys.argv[sys.argv.index("--") + 1 :]
out = Path(args[0]).resolve()
if out.exists() or out.suffix.lower() != ".blend":
    raise ValueError("Specify a new .blend path")
out.parent.mkdir(parents=True, exist_ok=True)

# Reuse the original scene builder and its rig handles in a clean, temporary workspace.
with tempfile.TemporaryDirectory() as work:
    os.environ["DAIDAN_PREVIS_PATH"] = str(Path(work) / "base.blend")
    base = runpy.run_path(str(Path(__file__).with_name("opening.py")))
    bpy.context.preferences.filepaths.save_version = 0
    scene, hero, claw = (base[k] for k in ("s", "leader", "claw"))
    Mesh, key, frame, lamp, fade, group, point = (
        base[k] for k in ("Mesh", "key", "frame", "lamp", "fade", "group", "point")
    )


group("10B   /   车前 · 正面接爪")
scene.name = "待旦 · 车前 / 正面接爪"
rng = random.Random(904)
Z = V((0, 0, 1))
scene.view_settings.exposure = -0.16
scene.view_settings.look = "AgX - Medium High Contrast"
base["material"]("lacquer", "461b1a", 0.25)
base["material"]("scarlet", "9f1418")
base["material"]("scarlet2", "70161c")
base["material"]("pin", "d5a15a", 0.54)
for child in hero.hip.children:
    if child.name.startswith("衣甲"):
        for slot in child.material_slots:
            if slot.material == base["mats"]["red"]:
                slot.material = base["mats"]["scarlet2"]


def sample(track, t):
    if t <= track[0][0]:
        return list(track[0][1:])
    for a, b in zip(track, track[1:]):
        if t <= b[0]:
            f = (t - a[0]) / (b[0] - a[0])
            return [x + (y - x) * f for x, y in zip(a[1:], b[1:])]
    return list(track[-1][1:])


def pose(o, t, p, rot, scale=None):
    key(o, t, "location", p)
    o.rotation_mode = "QUATERNION"
    q = rot.to_quaternion() if isinstance(rot, Euler) else rot
    if q.dot(o.rotation_quaternion) < 0:
        q = -q
    key(o, t, "rotation_quaternion", q)
    if scale is not None:
        key(o, t, "scale", scale)


# Retain the game double's face, remove the placeholder goatee and add the bronze pin.
head = hero.head
bm = bmesh.new()
bm.from_mesh(head.data)
beard = [
    f
    for f in bm.faces
    if head.data.materials[f.material_index].name == "black"
    and f.calc_center_median().z < -0.085
    and f.calc_center_median().y < -0.05
]
bmesh.ops.delete(bm, geom=beard, context="FACES")
bm.to_mesh(head.data)
bm.free()
m = Mesh()
m.beam("bronze", (-0.145, 0.1, 0.237), (0.15, 0.1, 0.237), 0.009)
m.ell("gold", (-0.143, 0.1, 0.237), (0.019, 0.014, 0.016))
for i in [-1, 1]:
    m.beam("black", (i * 0.016, -0.144, 0.045), (i * 0.103, -0.112, 0.075), 0.012, 0.006)
    m.ell("bone", (i * 0.05, -0.132, 0.027), (0.029, 0.008, 0.011))
    m.ell("black", (i * 0.046, -0.14, 0.026), (0.010, 0.006, 0.011))
    m.ell("flag", (i * 0.046 + 0.004, -0.146, 0.029), (0.002, 0.003, 0.003))
    m.beam("black", (i * 0.114, -0.077, 0.105), (i * 0.109, -0.099, -0.051), 0.026, 0.002)
    m.beam("black", (i * 0.096, -0.109, 0.103), (i * 0.03, -0.143, 0.119), 0.027, 0.018)
m.make("发钗和眉眼", (0, 0, 0), head)
m = Mesh()
for i in [-1, 1]:
    for j in range(4):
        m.beam("bronze", (i * 0.067, -0.172, 0.185 + j * 0.07), (i * 0.215, -0.109, 0.185 + j * 0.07), 0.007)
        m.ell("gold", (i * 0.105, -0.168, 0.209 + j * 0.07), (0.011, 0.012, 0.01), 6)
    m.beam("scarlet", (0, -0.20, 0.467), (0.234 * i, -0.105, 0.57), 0.04, 0.061)
m.make("胸甲 · 赤领", (0, 0, 0), hero.hip)
for o in [hero.prop, hero.cape, *hero.arm, *hero.leg, *hero.shin]:
    o.hide_render = o.hide_viewport = True
for o in (hero.root, hero.hip, hero.head, claw):
    o.animation_data_clear()

# Shaft in local X. A shape key bows only the span between the two fists.
m = Mesh()
for i in range(32):
    a = -1.03 + i * 0.075
    m.beam("lacquer", (a, 0, 0), (a + 0.075, 0, 0), 0.033, n=10)
for x in [-1.024, -0.5, -0.42, -0.226, 0.22, 0.42, 0.5, 1.3]:
    m.beam("gold", (x - 0.014, 0, 0), (x + 0.014, 0, 0), 0.039)
for i in range(9):
    a = -0.145 + i * 0.032
    m.beam("iron", (a, 0, 0), (a + 0.032, 0, 0), 0.038)
m.beam("gold", (1.328, 0, 0), (1.416, 0, 0), 0.053, 0.042)
m.beam("silver", (1.41, 0, 0), (1.92, 0, 0), 0.081, 0.001, 5)
m.beam("steel", (1.3, 0, 0), (1.45, 0, -0.196), 0.033, 0.045)
m.beam("silver", (1.45, 0, -0.196), (1.76, 0, -0.171), 0.068, 0.002, 5)
staff = m.make("长戟 · 受力弯曲", (0, 0, 0), hero.hip)
staff.shape_key_add(name="原长")
flex = staff.shape_key_add(name="爪压")
for v in flex.data:
    v.co.z -= 0.052 * max(0, 1 - (v.co.x / 0.315) ** 2)
for side in [-1, 1]:
    m = Mesh()
    m.ell("skin", (0, 0, 0.004), (0.075, 0.067, 0.068))
    for j in range(4):
        m.ell("skin", ((j - 1.5) * 0.031, -0.044, 0.007), (0.019, 0.029, 0.057), 8)
    m.ell("skin", (-side * 0.048, -0.034, 0.037), (0.031, 0.037, 0.036))
    m.make("握紧 · 手", (side * 0.315, 0, 0), staff)


# Separate arm segments follow the grips, each knee follows a planted boot.
def bone(name, c, radius, end, length, bands):
    m = Mesh()
    m.beam(c, (0, 0, 0), (0, 0, length), radius, end)
    for z in bands:
        r = radius + (end - radius) * z / length
        m.beam("gold", (0, 0, z), (0, 0, z + 0.015), r + 0.004, r + 0.004)
    return m.make(name, (0, 0, 0), hero.hip)


def segment(o, t, a, b, length):
    delta = b - a
    pose(o, t, a, delta.to_track_quat("Z", "Y"), (1, 1, delta.length / length))


def hinge(a, b, pole, length):
    line = (b - a).normalized()
    v = V(pole)
    perp = (v - line * line.dot(v)).normalized()
    return (a + b) * 0.5 + perp * math.sqrt(max(0.0001, length**2 - (b - a).length_squared / 4))


rig = {}
for i in [-1, 1]:
    arm = bone("上臂", "wine", 0.107, 0.082, 0.31, [0.19])
    bracer = bone("护臂", "navy", 0.096, 0.061, 0.31, [0.055, 0.249, 0.27])
    m = Mesh()
    m.ell("navy", (0, 0, 0), (0.142, 0.161, 0.134))
    for j in range(3):
        z = 0.05 + j * 0.05
        m.beam("iron", (0, 0, z), (0, 0, z + 0.04), 0.154 - 0.01 * j, 0.141 - 0.01 * j)
        m.beam("bronze", (0, 0, z + 0.04), (0, 0, z + 0.048), 0.144 - 0.01 * j)
    m.make("肩甲", (0, 0, 0), arm)
    thigh = bone("大腿", "dark", 0.122, 0.087, 0.405, [])
    shin = bone("胫甲", "navy", 0.092, 0.056, 0.405, [0.11, 0.29])
    m = Mesh()
    m.ell("bronze", (0, -0.038, 0), (0.089, 0.078, 0.098))
    m.make("膝甲", (0, 0, 0), shin)
    m = Mesh()
    m.ell("dark", (0, -0.05, 0), (0.091, 0.164, 0.08))
    m.box("black", (0, -0.05, -0.052), (0.161, 0.274, 0.033))
    boot = m.make("靴", (0, 0, 0), hero.hip)
    rig[i] = (arm, bracer, thigh, shin, boot)


# A continuous pleated cloak. The hem lags the shoulders.
def cape_vertex(u, v):
    return (
        u * (0.264 + 0.386 * v),
        0.132 + v * 0.37 + 0.048 * cos(u * 12 + v),
        0.55 - 1.21 * v + 0.061 * v * cos(u * 10),
    )


m = Mesh()
m.v = [cape_vertex((i - 10) / 10, j / 12) for j in range(13) for i in range(21)]
for j in range(12):
    for i in range(20):
        k = j * 21 + i
        m.f.append((k, k + 1, k + 22, k + 21))
        m.ids.append("scarlet" if i % 6 else "scarlet2")
cape = m.make("行云 · 连续披风", (0, 0, 0), hero.hip)
cape.shape_key_add(name="垂落")
fly = cape.shape_key_add(name="展开")
curl = cape.shape_key_add(name="浪尖")
curl.slider_min = -1
for k, vert in enumerate(fly.data):
    u, v = (k % 21 - 10) / 10, (k // 21) / 12
    vert.co += V((-0.84 * v**1.6, 0.87 * v, 1.334 * v + 0.13 * v * sin(7 * v)))
    curl.data[k].co += V((0.22 * v * v, 0.139 * v * sin(5 * v), 0.196 * v * cos(7 * v)))

# x/y, torso height, yaw, torso pitch, world gaze pitch, head turn, mantle lift.
body = [
    (33.6, 0.39, -5.5, 0.84, 180, 10, 1, 0, 48),
    (35, 0.48, -2.22, 0.83, 180, 13, 0, 0, 51),
    (35.71, 0.37, -0.53, 0.81, 178, 20, 9, -1, 58),
    (36.2, 0.25, 0.71, 0.78, 175, 22, 7, 5, 72),
    (36.57, 0.15, 1.44, 0.799, 165, 16, 3, 14, 64),
    (36.84, 0.084, 1.724, 0.744, 160, 10, -6, 22, 72),
    (36.96, 0.074, 1.779, 0.784, 160, 3, -7, 23, 61),
    (37.084, 0.062, 1.669, 0.674, 158, 2, -4, 26, 71),
    (37.39, 0.073, 1.427, 0.597, 157, 11, 3, 19, 58),
    (37.63, 0.085, 1.406, 0.57, 155, 18, 3, 21, 29),
    (37.78, 0.081, 1.445, 0.574, 154, 18, -5, 26, 18),
    (37.96, 0.041, 1.62, 0.688, 158, 8, -15, 28, 44),
    (38.21, -0.028, 1.789, 0.721, 166, 3, -18, 24, 67),
    (38.41, -0.074, 1.85, 0.71, 171, 4, -17, 11, 72),
    (38.72, -0.14, 2.007, 0.775, 179, 14, -4, 6, 78),
    (39.03, -0.197, 2.39, 0.831, 193, 19, 0, -9, 53),
    (40.7, -0.67, 4.77, 0.831, 181, 12, -3, 2, 48),
    (45, -0.49, 13.51, 0.83, 178, 9, -3, 1, 45),
]
# Pole midpoint in hip space, tilt and swing. In the clash the claw tip is
# evaluated from this same transform, so recoil and weapon travel cannot drift.
guard = [
    (33.6, 0.0, -0.38, 0.33, -23, -38, 0),
    (35.55, -0.04, -0.385, 0.30, -22, -29, 0),
    (36.34, 0, -0.386, 0.326, -26, -14, 0),
    (36.55, 0, -0.424, 0.355, -21, -8, 0),
    (36.79, 0, -0.494, 0.449, -8, 6, 0),
    (36.958, 0, -0.484, 0.609, -2, 7, 0),
    (37.083, 0, -0.397, 0.531, -5, 7, 1),
    (37.42, 0, -0.362, 0.49, -7, 9, 0.68),
    (37.71, 0, -0.368, 0.404, -13, 11, 1),
    (37.885, 0, -0.414, 0.48, 6, -12, 0.38),
    (38.125, 0.002, -0.344, 0.499, 28, -30, 0),
    (38.359, 0.0, -0.348, 0.537, 41, -39, 0),
    (38.69, 0, -0.353, 0.514, 55, -33, 0),
    (39.21, 0, -0.352, 0.329, 9, -34, 0),
    (41, 0, -0.338, 0.338, 22, -36, 0),
    (45, 0, -0.346, 0.341, 8, -34, 0),
]
# Foot positions in world space. The trailing boot slips until the heel bites.
feet = {
    -1: [
        (36.65, 0.471, 1.29, 0.1),
        (36.875, 0.489, 1.193, 0.095),
        (37.04, 0.48, 1.151, 0.092),
        (37.45, 0.433, 0.827, 0.091),
        (37.88, 0.43, 0.825, 0.094),
        (38.37, 0.43, 0.852, 0.16),
        (38.71, 0.236, 1.458, 0.264),
        (39.08, 0.117, 2.18, 0.12),
    ],
    1: [
        (36.65, -0.192, 1.924, 0.202),
        (36.835, -0.292, 2.13, 0.091),
        (37.11, -0.3, 2.115, 0.091),
        (37.67, -0.336, 2.03, 0.091),
        (38.71, -0.336, 2.03, 0.091),
        (39.08, -0.451, 2.822, 0.12),
    ],
}
claw_path = [
    (35.6, -2.52, 3, 4.3, 1),
    (36.54, -1.49, 2.05, 2.5, 1),
    (36.81, -0.71, 1.06, 0.85, 0),
    (36.958, 0, 0, 0, 0),
    (37.7, 0, 0, 0, 0),
    (38.05, 0, 0, 0, 0.84),
    (38.26, 0, 0.02, 0.018, 1.28),
    (38.5, -1.08, 0.69, 0.56, 1.4),
    (38.88, -2.45, 1.58, 0.12, 1.06),
    (39.31, -3.2, 2.33, -1.38, 0.95),
    (40, -5, 3, -1.36, 1),
]
claw_rotation = [
    (35, 0, 0, 49),
    (36.96, -1, 4, 54),
    (37.67, 4, 5, 52),
    (38.23, 8, 21, 47),
    (38.74, 25, 34, 55),
    (39.46, 59, 56, 64),
]
contact = {}
for f in range(801, 1081):
    t = (f - 1) / 24
    x, y, h, yaw, pitch, gaze, turn, lift = sample(body, t)
    run = min(1, max(0, (36.83 - t) / 0.23, (t - 38.88) / 0.27))
    phase = 2 * pi * (t - 36.65) / 0.567
    h -= run * 0.034 * cos(phase * 2)
    root = V((x, y, max(0, (34 - t) * 0.41)))
    H = V((0, 0, h))
    Ry = Euler((0, 0, rad(yaw))).to_matrix()
    Rx = Euler((rad(pitch), 0, 0)).to_matrix()
    scale = max(0.001, min(1.17, (t - 33.6) * 3.9))
    pose(hero.root, t, root, Ry.to_quaternion(), (scale,) * 3)
    pose(hero.hip, t, H, Rx.to_quaternion())
    pose(head, t, (0, -0.015, 0.715), Euler((rad(gaze - pitch), 0, rad(turn))))
    a, b, c, tilt, sweep, bend = sample(guard, t)
    G = V((a, b, c))
    Rg = Euler((0, rad(-tilt), rad(sweep))).to_matrix()
    pose(staff, t, G, Rg.to_quaternion())
    key(flex, t, "value", bend)
    for i in [-1, 1]:
        arm, bracer, thigh, shin, boot = rig[i]
        shoulder = V((i * 0.264, 0, 0.47))
        grip = G + Rg @ V((i * 0.315, 0, 0))
        elbow = hinge(shoulder, grip, (i * 0.78, 0.09, -1), 0.314)
        segment(arm, t, shoulder, elbow, 0.31)
        segment(bracer, t, elbow, grip, 0.31)
        joint = V((i * 0.126, 0, -0.015))
        stride = phase + (0 if i > 0 else pi)
        step = V((i * 0.167, -0.29 * cos(stride), 0.077 + 0.182 * max(0, sin(stride))))
        planted = Ry.transposed() @ ((V(sample(feet[i], t)) - root) / scale)
        ankle = Rx.transposed() @ (planted.lerp(step, run) - H)
        knee = hinge(joint, ankle, (i * 0.39, -1, 0.04), 0.418)
        segment(thigh, t, joint, knee, 0.405)
        segment(shin, t, knee, ankle, 0.405)
        pose(boot, t, ankle, Rx.transposed().to_quaternion())
    key(fly, t, "value", min(1, (0.47 * lift + 0.53 * sample(body, t - 0.116)[-1]) / 82))
    key(curl, t, "value", 0.82 * sin(t * 12))
    # The beast's centre talon is the lowest point of the original talon mesh.
    dx, dy, dz, slip = sample(claw_path, t)
    C = Euler(tuple(map(rad, sample(claw_rotation, t)))).to_matrix()
    hit = root + scale * (Ry @ (H + Rx @ (G + Rg @ V((0.092 + slip, 0, 0.031 - 0.046 * bend)))))
    contact[f] = hit
    reach = max(0.001, min(1.19, (t - 35.6) * 3.6, (39.8 - t) * 3.45))
    pose(claw, t, hit + V((dx, dy, dz)) - reach * (C @ V((0, -0.693, -0.72))), C.to_quaternion(), (reach,) * 3)

# Ivory hooks around the leading edge of the existing angular claw.
m = Mesh()
for j in range(-2, 3):
    x = j * 0.275
    a = abs(j) * 0.093
    m.beam("claw", (x * 0.86, 0.032, 0.11), (x * 0.92, -0.273 + a, -0.069), 0.124, 0.089)
    m.beam("monster", (x * 0.97, -0.476 + a, -0.164), (x, -0.538 + a, -0.478 + a), 0.107, 0.108)
    m.beam("bone", (x, -0.538 + a, -0.478 + a), (x, -0.601 + a, -0.651 + a), 0.102, 0.057)
    m.beam("bone", (x, -0.601 + a, -0.651 + a), (x * 0.91, -0.693 + a, -0.72 + a), 0.057, 0.007)
    m.beam("rock2", (x, -0.561 + a, -0.485 + a), (x, -0.601 + a, -0.544 + a), 0.11, 0.094)
m.make("角质层 · 爪尖", (0, 0, 0), claw)
# Short, two-stage release. Light and hot debris originate at the actual talon.
for ob in list(scene.objects):
    if ob.name.startswith("火星") or ob.name == "火花":
        ob.hide_render = ob.hide_viewport = True
flash = lamp("接触点", contact[888], "ffbd6a", 0, 0.24)
fade(flash, (36.91, 0), (36.958, 34), (37.04, 10), (37.16, 0), (37.92, 0), (38.045, 19), (38.2, 0))
keylight = lamp("车前 · 反光", (1.15, 3.62, 2.54), "ffcb91", 0, 1.54, "AREA", (0.16, 1.41, 1.73))
fade(keylight, (35.68, 0), (36.4, 53), (37.85, 48), (39.3, 0))
for j in range(151):
    foot = j >= 54
    t = (
        (rng.uniform(37.1, 37.43) if j % 2 else rng.uniform(37.87, 38.14))
        if foot
        else (rng.uniform(36.934, 37.02) if j % 3 else rng.uniform(37.95, 38.13))
    )
    pos = V((0.43, 0.881, 0.035)) if foot else contact[frame(t)].copy()
    a = rng.uniform(-pi, pi)
    speed = rng.uniform(0.8, 5.1)
    v = V((speed * cos(a), speed * sin(a), rng.uniform(0.3, 2.71) if foot else rng.uniform(-0.84, 2.84)))
    ob = point(
        "碎土" if foot else "戟光",
        pos,
        rng.choice(["rock", "earth", "sand"] if foot else ["hot", "ember"]),
        rng.uniform(0.008, 0.027) if foot else rng.uniform(0.003, 0.011),
    )
    key(ob, t - 1 / 24, "scale", (0, 0, 0))
    for n in range(16):
        dt = n / 24
        p = pos + v * dt - Z * (6.2 * dt**2)
        if p.z < 0 or n == 15:
            key(ob, t + dt, "scale", (0, 0, 0))
            break
        vel = v - Z * 12.4 * dt
        size = 1 - dt
        pose(ob, t + dt, p, vel.to_track_quat("Z", "Y"), (size, size, size * (1.4 if foot else 5.0)))

# Replace only the central arc of the existing take. No new camera cut.
cam = base["cams"][-1]


def cam_pose(t, loc, target, focal, roll):
    aim = (V(target) - V(loc)).to_track_quat("-Z", "Y") @ Euler((0, 0, rad(roll))).to_quaternion()
    key(cam, t, "location", loc)
    key(cam, t, "rotation_euler", aim.to_euler("XYZ", cam.rotation_euler))
    key(cam.data, t, "lens", focal)


# Use the original orientation as the compatible Euler at the first retained key.
scene.frame_set(frame(35.338))
for ob in (cam, cam.data):
    ad = ob.animation_data
    bag = ad.action.layers[0].strips[0].channelbag(ad.action_slot)
    for fc in bag.fcurves:
        for k in reversed(range(len(fc.keyframe_points))):
            pt = fc.keyframe_points[k]
            if frame(35.338) < pt.co.x < frame(40.72):
                fc.keyframe_points.remove(pt, fast=True)
        fc.update()
for k in [
    (35.67, (0.17, 1.88, 0.58), (-0.855, -0.084, 0.296), 30, -2),
    (35.875, (0.434, 2.037, 0.44), (-0.559, -0.055, 0.348), 27, -2),
    (36.13, (0.729, 2.326, 0.73), (0.26, 0.615, 1.192), 26, -4),
    (36.42, (0.622, 2.929, 1.37), (0.18, 1.498, 1.517), 37, -2),
    (36.71, (0.716, 3.393, 1.601), (0.127, 1.857, 1.583), 45, 0),
    (36.917, (0.84, 3.55, 1.686), (0.087, 1.925, 1.757), 56, 1),
    (37.0, (0.811, 3.471, 1.515), (0.063, 1.826, 1.575), 52, 4),
    (37.125, (0.752, 3.375, 1.489), (0.07, 1.778, 1.592), 54, -1),
    (37.375, (0.729, 3.026, 1.414), (0.04, 1.62, 1.353), 53, 0.5),
    (37.708, (0.974, 3.115, 1.343), (-0.043, 1.605, 1.263), 49, 0),
    (37.917, (1.34, 3.385, 1.051), (-0.067, 1.952, 1.383), 35, -4),
    (38.208, (2.185, 3.62, 0.394), (-0.471, 2.28, 1.31), 21.5, -5),
    (38.458, (2.957, 2.955, 0.447), (-0.538, 2.48, 1.42), 22, -4),
    (38.875, (2.912, 1.383, 0.889), (-0.281, 2.368, 1.289), 26, -1),
    (39.208, (2.67, 0.011, 1.63), (-0.364, 2.542, 1.518), 27, -2),
    (39.749, (2.07, -1.277, 2.83), (-0.243, 1.683, 1.354), 24, -4),
    (40.28, (1.683, -1.684, 3.39), (-0.179, 1.783, 1.457), 23, -2),
    (40.72, (1.307, -1.884, 3.47), (-0.057, 1.975, 1.591), 23, -1),
    (41.64, (-0.161, -2.159, 3.35), (-0.31, 1.5, 1.421), 22, 0),
    (42.27, (-0.489, -1.762, 3.01), (-0.489, 1.435, 1.36), 22, 0),
]:
    cam_pose(*k)
for marker in list(scene.timeline_markers):
    if marker.frame >= frame(35) and marker.camera is None:
        scene.timeline_markers.remove(marker)
for label, t in [
    ("抢入", 36.42),
    ("撞戟", 36.958),
    ("锁目", 37.42),
    ("反挑", 38.21),
    ("绕后", 39.21),
    ("白旗", 39.875),
    ("跟上", 42),
]:
    scene.timeline_markers.new("• " + label, frame=frame(t))
scene.frame_start = frame(35)
scene.frame_end = frame(45) - 1
scene.frame_set(frame(36.583))
scene.camera = cam
scene.render.filepath = "//frames/hero-"
scene.cycles.samples = 6
scene.render.fps = 24
scene.render.use_persistent_data = True
scene["说明"] = "镜头 10B · 35–45 秒 · 时间轴沿用全片帧号，841–1080 帧为本次审片范围。"
scene["制作阶段"] = "低模动作预演。临时声轨在审片 MP4 中。"
guide = base["guide"]
guide.clear()
guide.write(
    """待旦    /    车前    ·    镜头 10B    ·    24 fps
本工程用于审看第 35 至 45 秒。第 841 帧开始，第 1080 帧结束。此前的场景仅作空间参考。
Shift + ← 回到审片起点，空格播放，小键盘 0 切换摄影机视图。
875  抢入    888  撞戟    899  锁目    918  反挑    942  绕后    958  白旗    1009  跟上
摄影机沿用第十镜。时间轴上的圆点标记标出动作节拍，整段没有切镜。
在 10B 集合中查看长戟、双臂、靴子、披风、爪尖和火星。长戟的「爪压」形态键控制弯曲。
改动杆身轨迹和手脚位置可从 tools/previs/hero_take.py 重新生成联动关键帧。
临时声音仅在审片视频中。
"""
)
for ob in bpy.context.selected_objects:
    ob.select_set(False)
bpy.context.view_layer.objects.active = cam
cam.select_set(True)
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(out), compress=True, check_existing=True)
