"""《待旦》第二稿预演。仅为审片混音。全部声部用振荡器和滤波噪声生成。"""

from pathlib import Path
import subprocess
import sys
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io.wavfile import write
from imageio_ffmpeg import get_ffmpeg_exe

HZ = 44100
TAU = 2 * np.pi
mix = np.zeros((45 * HZ, 2))
rng = np.random.default_rng(2407)
rf = rng.uniform


def clock(d):
    return np.arange(round(HZ * d)) / HZ


def put(at, x, level, pan=0):
    a = round(HZ * at)
    out = mix[a : a + len(x)]
    if len(out):
        out += x[: len(out), None] * level * np.sqrt([1 - pan, 1 + pan]) / max(1e-9, np.max(abs(x)))


def breeze(at, d, lo, hi, amp, curve="air", pan=0):
    t = clock(d)
    x = sosfilt(butter(3, [lo, hi], fs=HZ, btype="bandpass", output="sos"), rng.normal(size=t.size))
    env = np.sin(np.pi * t / d) ** 1.4 if curve == "air" else np.exp(-6 * t / d) * np.minimum(t * 1900, 1)
    put(at, x * env, amp, pan)


def impact(at, f, amp):
    t = clock(1.43)
    put(at, np.sin(TAU * (f * t - 1.91 * np.exp(-37 * t))) * np.exp(-4.5 * t) * np.minimum(t * 412, 1), amp)
    breeze(at, 0.93, 50, 392, amp * 0.55, "hit")
    breeze(at, 0.159, 837, 5041, amp * 0.184, "hit")


def chime(at, f, amp, pan=0):
    t = clock(2.8)
    x = sum(
        np.sin(TAU * t * f * p) * np.exp(-t * (2.36 + i * 0.716)) / (1.32 + i)
        for i, p in enumerate([1, 1.994, 2.732, 4.127, 5.73])
    )
    put(at, x * np.minimum(t * 400, 1), amp, pan)


def note(at, key, d, amp):
    f = 440 * 2 ** ((key - 69) / 12)
    t = clock(d)
    ph = TAU * t * f + 0.083 * np.sin(TAU * 4 * t)
    x = sum(
        np.sin((ph + t * k) * i + rf(0, TAU)) / (i**1.62) for i in range(1, 7) for k in [-1.32, 0.364, 1.11]
    )
    put(at, x * np.sin(t * np.pi / d) ** 1.36, amp)


def click(t, level=1):
    for q, p in [(0, 353), (0.059, 739)]:
        breeze(t + q, 0.143, 1400, 6340, 0.148 * level, "hit")
        chime(t + q, p, 0.059 * level)


def score():
    mix.fill(0)
    rng.bit_generator.state = np.random.default_rng(2407).bit_generator.state
    for t, d, chord, amp in [
        (0, 7.9, [26, 33, 38, 39], 0.161),
        (3.58, 4.62, [31, 36, 42], 0.09),
        (8, 6, [38, 45, 50], 0.08),
        (10.76, 6.1, [33, 38, 53], 0.094),
        (14.37, 6.36, [34, 41, 50], 0.086),
        (18.13, 6.33, [38, 45, 57], 0.09),
        (22.3, 5.6, [41, 48, 57, 60], 0.085),
        (26.46, 4.15, [36, 43, 52], 0.097),
        (31.71, 6.19, [38, 45, 50, 57, 62], 0.124),
        (35.42, 5.88, [34, 41, 50, 53], 0.174),
        (38.351, 4.5, [36, 43, 52, 55], 0.155),
        (40.51, 4.45, [38, 45, 50, 57, 65], 0.227),
        (42.89, 2.25, [50, 62, 69, 74], 0.121),
    ]:
        for j, k in enumerate(chord):
            note(t + 0.051 * j, k, d, amp / (1 + j * 0.22))
    for t in [0.085, 30.152]:
        for d, p in [(0, 123), (0.43, 92)]:
            impact(t + d, p * 0.565, 0.372)
            chime(t + d, p, 0.235)
            breeze(t + d, 1.12, 185, 3513, 0.155, "hit")
    breeze(0.19, 3, 71, 2300, 0.24)
    for t in [1.28, 2.34, 3.323, 4.251, 5.53, 6.92, 13.374, 14.867, 17.9, 22.105, 36.957, 38.912, 44.31]:
        impact(t, rf(44, 83), 0.51 if t in (36.957, 38.912) else 0.31)
    for t in [2.25, 6.1, 13.39, 36.97, 38.96]:
        for _ in range(28):
            breeze(
                t + rf(0, 0.62),
                rf(0.035, 0.309),
                312,
                rf(1422, 7103),
                rf(0.02, 0.119),
                "hit",
                rf(-0.78, 0.78),
            )
    breeze(4.58, 3.39, 31, 1198, 0.28)
    breeze(7.46, 4.54, 276, 2107, 0.117)
    for t in [9.326, 9.64]:
        impact(t, 117, 0.124)
        chime(t, 324, 0.076)
    breeze(10, 3.096, 88, 2355, 0.208)
    for t in [17.366, 18.053, 21.626, 22.16, 28.436, 28.9, 34.49, 35.68, 42.092]:
        click(t, 1.57 if t == 42.092 else 0.68)
    for t in [
        16.318,
        16.674,
        17.092,
        17.551,
        17.932,
        25.94,
        26.452,
        32.683,
        33.066,
        33.367,
        34.923,
        35.446,
        35.906,
        36.361,
    ]:
        breeze(t, 0.38, 87, 927, 0.163, "hit")
    for t in [18.18, 21.723, 23.314, 27.59, 31.082, 35.394, 37.764, 39.173]:
        breeze(t, 1.39, 85, 2320, 0.148)
    for i, f in enumerate([293.66, 440, 587.33, 880]):
        chime(22.137 + 0.413 * i, f, 0.118)
        chime(28.118 + 0.476 * i, f, 0.111, -0.48 + 0.28 * i)
    chime(32.12, 587.33, 0.087)
    chime(36.963, 213, 0.32)
    chime(37.052, 568, 0.25)
    breeze(37.04, 0.765, 1100, 3710, 0.166, "hit")
    for i in range(11):
        t = 39.078 + i * 0.504
        impact(t, 49 if i % 2 == 0 else 73, 0.217 if i % 2 == 0 else 0.142)
        for j in range(5):
            breeze(
                t + rf(0, 0.46), rf(0.145, 0.42), 69, rf(558, 1728), rf(0.034, 0.151), "hit", rf(-0.8, 0.8)
            )
    breeze(39.11, 4.68, 327, 3013, 0.136)
    chime(43.156, 293.66, 0.242)
    for ch in range(2):
        t = clock(1.427)
        ir = rng.normal(size=len(t)) * np.exp(-4.8 * t) * (t > 0.043)
        ir /= np.linalg.norm(ir)
        mix[:, ch] += 0.185 * fftconvolve(mix[:, ch], ir)[: len(mix)]
    mix[-int(0.5 * HZ) :] *= np.linspace(1, 0, int(0.5 * HZ))[:, None]
    return (np.tanh(mix * 1.63) * 29300).astype(np.int16)


ASS = r"""[Script Info]
ScriptType: v4.00+
PlayResX: 540
PlayResY: 960
WrapStyle: 2
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,Microsoft YaHei,30,&H00F1FAFF,&H00FFFFFF,&H65200E08,&H8119100A,0,0,0,0,100,100,1,0,1,1.6,1.8,2,20,20,112,1
Style: Place,Microsoft YaHei,22,&H00CEE6FF,&H00FFFFFF,&H7727180D,&H80180F06,0,0,0,0,100,100,2.3,0,1,1.2,1,7,36,36,87,1
Style: Title,KaiTi,92,&H00BFEBFF,&H00FFFFFF,&H66322213,&H68251303,-1,0,0,0,100,100,12,0,1,1.1,2,8,0,0,56,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.34,0:00:03.95,Caption,,0,0,0,,{\fad(160,180)}内战时，人们借运粮的通道\N偷袭敌后。
Dialogue: 0,0:00:04.18,0:00:07.79,Caption,,0,0,0,,{\fad(150,200)}通道失控。\N怪物从裂隙涌进了城市。
Dialogue: 0,0:00:08.11,0:00:10.31,Place,,0,0,0,,{\fad(170,240)}多年后  ·  荒原
Dialogue: 0,0:00:10.35,0:00:13.93,Caption,,0,0,0,,{\fad(140,160)}怪物占了上游水闸。\N村井快干了。
Dialogue: 0,0:00:14.10,0:00:17.70,Caption,,0,0,0,,{\fad(180,150)}领队，得把这块闸板送上去。
Dialogue: 0,0:00:19.02,0:00:23.12,Caption,,0,0,0,,{\fad(160,200)}从裂隙里捡来的召唤装置，\N终于修好了。
Dialogue: 0,0:00:24.12,0:00:26.78,Place,,0,0,0,,{\fad(200,210)}十九世纪  ·  战地医院
Dialogue: 0,0:00:27.04,0:00:29.94,Caption,,0,0,0,,{\fad(150,160)}它能向别的时代求援。
Dialogue: 0,0:00:43.09,0:00:44.98,Title,,0,0,0,,{\fad(400,0)}待旦
"""
GRADE = (
    "eq=contrast=1.13:saturation=1.065:brightness=-0.035,"
    "colorbalance=rs=-0.044:gs=0.008:bs=0.041:rh=0.01:gh=0.01:bh=-0.012,"
    "vignette=PI/5.9,format=gbrp,split[base][h];[h]curves=all='0/0 0.67/0 1/1',"
    "gblur=sigma=13[glow];[base][glow]blend=all_mode=screen:all_opacity=0.18,"
    "ass=review.ass,format=yuv420p"
)


def render(folder, target):
    folder = Path(folder).resolve()
    if not all((folder / "frames" / f"take-{i:04d}.png").is_file() for i in range(1, 1081)):
        raise FileNotFoundError("需要先从 Blender 渲染全部 1080 帧到 frames/take-0001.png 等文件。")
    write(folder / "cue.wav", HZ, score())
    (folder / "review.ass").write_text(ASS, encoding="utf-8")
    cmd = [
        get_ffmpeg_exe(),
        "-hide_banner",
        "-loglevel",
        "error",
        "-n",
        "-framerate",
        "24",
        "-start_number",
        "1",
        "-i",
        "frames/take-%04d.png",
        "-i",
        "cue.wav",
        "-filter_complex",
        GRADE,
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
        "45",
        str(Path(target).resolve()),
    ]
    subprocess.run(cmd, cwd=folder, check=True)


if __name__ == "__main__":
    render(sys.argv[1], sys.argv[2])
