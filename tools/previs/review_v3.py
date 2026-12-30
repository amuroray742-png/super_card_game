"""《待旦》V3 竖屏审片。用法：python tools/previs/review_v3.py 帧目录 新的输出文件.mp4
读入 Blender 默认命名 v3-0001.png … v3-1440.png。音效、配器均本地合成。
"""

import subprocess, sys, tempfile
from pathlib import Path
import numpy as np
from scipy.io.wavfile import write
from scipy.signal import fftconvolve
from imageio_ffmpeg import get_ffmpeg_exe
import review as bank
from review import HZ, TAU, breeze, chime, click, clock, impact, put


def score(stem=None):
    bank.rng = np.random.default_rng(3723)
    rf = bank.rf = bank.rng.uniform
    mix = bank.mix = np.zeros((60 * HZ, 2))
    # Route notes separately without changing the random sequence of the effects.
    if stem:
        strings = np.zeros_like(mix)

    def note(*args):
        if stem:
            bank.mix = strings
        bank.note(*args)
        bank.mix = mix
    # One pulse for hauling, two for coming back. Both motifs carry into the charge.
    for i in range(9):
        breeze(max(0, i * 6 - 1), 10.7, 68, 532, 0.074, pan=rf(-0.65, 0.65))
        breeze(i * 6, 7.6, 630, 1680, 0.022, pan=rf(-0.64, 0.64))
    for i in range(6):
        a = 0.29 + i * 0.534
        breeze(a, 0.384, 116, 510, 0.132, "hit", (-1) ** i * 0.34)
        chime(a, 191 + i % 2 * 3, 0.036)
        breeze(a, 0.626, 970, 3030, 0.042, pan=rf(-0.36, 0.36))
    for t, k in [(0, 38), (0.83, 45), (2.15, 50), (4, 57), (6.1, 60), (9.06, 37)]:
        note(t, k, 5 if t < 3 else 3.6, 0.097 if k < 46 else 0.052)
    for t in [4.32, 5.21, 6.27, 7.46, 8.47]:
        breeze(t, 0.724, 523, 2321, 0.068)
    for t in [5.38, 6.06, 6.8, 6.9, 7.13, 7.9, 9.13]:
        a = clock(0.198)
        put(
            t,
            np.sin(TAU * (921 * a - 3.74 * (1 - np.exp(-96 * a)))) * np.exp(-25 * a) * np.minimum(520 * a, 1),
            0.114,
        )
        chime(t, 1175, 0.042)
    for t in [9.57, 10.37, 11.75, 13.92, 15.22, 16.89]:
        impact(t, 52 if t < 14 else 79, 0.33 if t == 13.92 else 0.205)
    breeze(10.82, 3, 88, 590, 0.226)
    breeze(13.88, 1.79, 198, 1465, 0.17, "hit")
    chime(14.594, 218, 0.067)
    for t, k in [
        (10, 34),
        (11.1, 29),
        (13.38, 36),
        (15.94, 33),
        (17, 34),
        (18.16, 37),
        (19.42, 38),
        (20.36, 33),
    ]:
        note(t, k, 3.17, 0.131)
    for i in range(14):
        t = 16.97 + i * 0.297
        impact(t, rf(74, 93), rf(0.071, 0.139))
        breeze(t, 0.232, 117, 2103, 0.096, "hit", (-1) ** i * 0.56)
    for t in (18.972, 19.165, 19.36, 25.625, 25.88):
        chime(t, 737, 0.055)
        breeze(t, 0.145, 1051, 4770, 0.074, "hit")
    note(21.26, 50, 4.4, 0.102)
    note(22.37, 57, 3.5, 0.073)
    click(22.96)
    click(23.424, 0.72)
    impact(23.678, 62, 0.262)
    for i, k in enumerate((293.66, 440, 587.33, 659, 880, 1174.66)):
        chime(23.65 + i * 0.37, k, 0.103, (-1) ** i * 0.424)
    breeze(23.44, 2.176, 129, 1653, 0.176)
    for t in (26.176, 26.438, 26.69, 26.82, 27.1, 27.34, 27.535, 27.816):
        click(t, 0.726)
        breeze(t, 0.694, 182, 1605, 0.149, pan=rf(-0.58, 0.58))
    # The portal opens on the same fifth as the water. Drop the bass just before the hit.
    for t, k in [(24, 38), (25.5, 45), (27.38, 50), (27.92, 57), (28.56, 62)]:
        note(t, k, 3.18, 0.132)
    for t in (27.986, 29.79, 30.29, 30.65, 31.039, 31.329):
        impact(t, 65, 0.151)
    breeze(29.18, 1.47, 113, 3243, 0.139)
    breeze(31.52, 0.55, 81, 2812, 0.232)

    def hit(t, level):
        impact(t, 47, 0.498 * level)
        impact(t + 0.05, 79, 0.235 * level)
        breeze(t, 0.64, 116, 6282, 0.225 * level, "hit")
        for i, k in enumerate((366, 782, 1073, 1607)):
            chime(t + i * 0.02, k, 0.124 * level / (1 + i * 0.24), (-1) ** i * 0.34)

    hit(32, 1)
    breeze(32.02, 1.3, 87, 780, 0.208, "hit")
    breeze(33.031, 1.1, 155, 2733, 0.23)
    hit(33.684, 0.88)
    for i in range(13):
        breeze(33.84 + rf(0, 0.89), 0.16, 654, 3045, 0.085, "hit", rf(-0.79, 0.69))
    note(33.31, 38, 3.11, 0.146)
    note(34.55, 46, 2.85, 0.107)
    chime(35.379, 271, 0.105)
    breeze(36.25, 1.799, 831, 1672, 0.079)
    a = clock(1.57)
    put(36.62, np.sin(TAU * (151 * a + 57 * a * a)) * np.sin(a * np.pi / 1.57) ** 2, 0.044)
    click(38.417, 0.86)
    chime(38.442, 587, 0.122, -0.232)
    for i in range(7):
        breeze(38.426 + i * 0.168, 0.545, 355 + i * 137, 2451 + i * 337, 0.135, pan=-0.68 + i * 0.21)
    hit(39.9167, 1.13)
    for i in range(24):
        breeze(40.062 + rf(0, 0.84), 0.2, 411, 3428, 0.082, "hit", rf(-0.9, 0.9))
    impact(41.9167, 41, 0.395)
    breeze(41.935, 1.2, 150, 1431, 0.234, "hit")
    for t, k in [(39.92, 34), (40.85, 41), (41.738, 45), (42.27, 50), (43.057, 53), (44.291, 57), (45.554, 62)]:
        note(t, k, 3.156, 0.099)
    for t in np.arange(42.69, 45.24, 0.282):
        impact(t, 85, 0.113)
    breeze(43.4, 1.121, 219, 3431, 0.107)
    breeze(45.463, 0.635, 151, 3122, 0.228)
    hit(46, 0.92)
    for i, k in enumerate([293.66, 440, 587.33, 880]):
        chime(46.073 + i * 0.162, k, 0.117, (-1) ** i * 0.36)
    for i in range(18):
        breeze(46.026 + i * 0.052, 0.434, 186, 3064, 0.104, pan=(-1) ** i * 0.054 * i)
    for t in [47.394, 47.83, 48.34]:
        click(t, 0.48)
    click(48.94, 0.87)
    # Countercharge in D minor, spaced hits leave dialogue-free gaps.
    for t, keys in [
        (45.83, (38, 45, 53)),
        (47.33, (41, 48, 57)),
        (48.77, (43, 50, 58)),
        (50.246, (34, 41, 53)),
        (51.666, (36, 43, 55)),
        (53.14, (38, 45, 57)),
        (54.67, (34, 41, 53)),
        (56.17, (36, 43, 55)),
        (57.5, (38, 45, 50, 57, 62)),
    ]:
        for i, k in enumerate(keys):
            note(t + i * 0.067, k, 2.634, 0.112 if i <= 1 else 0.079)
    for i in range(29):
        t = 49.5 + i * 0.354
        impact(t, 53 if not i % 4 else 86, 0.187 if not i % 4 else 0.104)
        for q in range(3):
            breeze(t + rf(0, 0.146), 0.185, 188, 1124, rf(0.052, 0.107), "hit", rf(-0.8, 0.8))
    for t, amp in [
        (53.3333, 1.087),
        (54.54, 0.738),
        (55.2917, 0.629),
        (57.41, 0.484),
        (58.462, 0.607),
        (59.52, 0.595),
    ]:
        breeze(t - 0.456, 0.56, 110, 3198, 0.151)
        hit(t, amp)
    chime(57.924, 587.33, 0.155)
    if stem == "music":
        mix = strings
    for i in range(2):
        a = clock(1.46)
        ir = bank.rng.normal(size=len(a)) * np.exp(-5.31 * a) * (a > 0.045)
        mix[:, i] += 0.185 * fftconvolve(mix[:, i], ir / np.linalg.norm(ir))[: len(mix)]
    n = round(HZ * 0.356)
    mix[-n:] *= np.linspace(1, 0, n)[:, None]
    return (29300 * np.tanh(1.61 * mix)).astype(np.int16)


CUES = (
    bank.ASS.partition("Dialogue:")[0]
    + r"""Dialogue: 0,0:00:00.36,0:00:04.05,Caption,,0,0,0,,{\fad(210,216)}那场内战撕开了时空。\N怪物从裂隙涌进城市。
Dialogue: 0,0:00:04.43,0:00:07.22,Place,,0,0,0,,{\fad(230,210)}多年后  ·  荒原  /  断桥集水城
Dialogue: 0,0:00:06.68,0:00:09.74,Caption,,0,0,0,,{\fad(170,250)}一整幅帆，只够绞出半碗水。
Dialogue: 0,0:00:11.31,0:00:14.37,Caption,,0,0,0,,{\fad(170,180)}怪物占了上游，水闸再没开过。
Dialogue: 0,0:00:14.72,0:00:17.88,Caption,,0,0,0,,{\fad(160,215)}得把新闸板送上去。
Dialogue: 0,0:00:21.62,0:00:24.80,Caption,,0,0,0,,{\fad(165,175)}守夜人修好了召唤装置。
Dialogue: 0,0:00:25.19,0:00:28.51,Caption,,0,0,0,,{\fad(190,200)}这一次，我们向别的时代求援。
Dialogue: 0,0:00:57.97,0:00:59.99,Title,,0,0,0,,{\fad(405,0)\an2\pos(270,817)}待旦
"""
)


def assemble(folder, target):
    folder = Path(folder).resolve()
    output = Path(target).resolve()
    if output.exists():
        raise FileExistsError(output)
    for i in range(1, 1441):
        path = folder / f"v3-{i:04}.png"
        if not path.is_file():
            raise FileNotFoundError(path)
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        write(base / "sound.wav", HZ, score())
        (base / "review.ass").write_text(CUES, encoding="utf-8")
        grade = bank.GRADE.replace("1.13", "1.08").replace("1.065", "1.018").replace("-0.035", "-0.021")
        subprocess.run(
            [
                get_ffmpeg_exe(),
                "-loglevel",
                "error",
                "-n",
                "-framerate",
                "24",
                "-start_number",
                "1",
                "-i",
                str(folder / "v3-%04d.png"),
                "-i",
                "sound.wav",
                "-filter_complex",
                grade,
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "16",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-movflags",
                "+faststart",
                "-t",
                "60",
                str(output),
            ],
            cwd=base,
            check=True,
        )


if __name__ == "__main__":
    assemble(sys.argv[1], sys.argv[2])
