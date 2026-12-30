"""《井里有一条江》原创器乐与拟音。python tools/audiogen/make_opening.py
依赖 numpy、scipy、imageio-ffmpeg。两条单声道从同一零点起，分开遵循音乐和音效设置。
"""
from pathlib import Path
import subprocess
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from imageio_ffmpeg import get_ffmpeg_exe

SR = 32000
OUT = Path(__file__).resolve().parents[2] / "artifacts/opening-cg-v1-audio"
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(4472)
music = np.zeros(SR * 45)
sfx = np.zeros_like(music)
tau = np.pi * 2


def clock(d):
    return np.arange(round(d * SR)) / SR


def unit(x):
    return x / max(1e-8, np.max(np.abs(x)))


def noise(d, low, high):
    f = butter(3, [low, high], btype="band", output="sos", fs=SR)
    return unit(sosfilt(f, rng.normal(size=len(clock(d)))))


def put(track, at, wave, level):
    start = round(at * SR)
    target = track[start:start + len(wave)]
    target += unit(wave)[:len(target)] * level


def bow(at, midi, duration, level):
    # 三支轻微错开的弓弦，逐渐起弓
    t = clock(duration)
    amp = np.sin(np.pi * t / duration) ** 1.35
    f = 440 * 2 ** ((midi - 69) / 12)
    x = np.zeros_like(t)
    for detune in [-.32, .23, .51]:
        ph = tau * (f + detune) * t + .054 * np.sin(tau * 4.8 * t + detune * 10)
        for i in range(1, 9):
            x += np.sin(i * ph + rng.uniform(0, tau)) / i ** 1.7
    put(music, at, x * amp, level)


def pluck(at, midi, level):
    t = clock(3.5)
    f = 440 * 2 ** ((midi - 69) / 12)
    p = tau * f * t + .12 * np.sin(26 * t) * np.minimum(1, t * 2)
    wave = sum(np.sin(p * n * (1 + .00011 * n*n)) * np.exp(-t*(1.4 + .56*n)) / n**1.16
               for n in range(1, 12))
    put(music, at, wave * (1 - np.exp(-t * 120)), level)


# D 小调。前段留给井声，装置亮起后才展开旋律，车轮停下后只余泛音。
for start, length, chord, level in [
    (1, 8, (38, 45), .08), (6, 7, (34, 41, 50), .085), (11, 7, (33, 40), .09),
    (15.6, 7, (38, 45, 53), .115), (20, 7, (34, 41, 50, 57), .105),
    (25, 7, (41, 48, 53, 57), .10), (30, 6.5, (36, 43, 52, 55), .115),
    (34, 6, (38, 45, 50, 53), .135), (38, 6.1, (34, 41, 50), .075)]:
    for j, key in enumerate(chord):
        bow(start + j * .095, key, length, level / (1 + .24 * j))
for at, key in [(3, 62), (5.6, 57), (7.1, 50), (12, 45), (14.5, 52), (16.6, 57),
                (17, 50), (18.2, 53), (19, 57), (19.65, 60), (20.3, 62), (21.4, 69),
                (22, 74), (23.25, 72), (23.9, 69), (25.1, 65), (26.4, 62),
                (27, 65), (28.25, 69), (29.5, 72), (31.4, 67), (32, 60), (32.6, 64),
                (33.25, 67), (34.4, 69), (35, 65), (35.6, 62), (36.35, 57),
                (37, 50), (39.5, 57), (41.9, 62), (42.04, 69)]:
    pluck(at, key, .15 if key > 55 else .21)


def air(at, d, low, high, level):
    t = clock(d)
    put(sfx, at, noise(d, low, high) * np.sin(np.pi*t/d)**1.2 * (1 + .15*np.sin(6*t)), level)


def drop(at, pitch, level):
    t = clock(.22)
    put(sfx, at, (np.sin(tau*pitch*(t + 5*t*t)) + .28*noise(.22, 700, 5500))
        * np.exp(-t*37) * np.minimum(1, t*1500), level)


def impact(at, f, level):
    t = clock(1.7)
    put(sfx, at, (np.sin(tau*f*(t - .03*np.exp(-45*t))) + .75*noise(1.7, 70, 420))
        * np.exp(-t*4.5) * np.minimum(1, t*300), level)
    air(at, .12, 200, 3600, level*.4)


def chime(at, f, level):
    t = clock(3)
    x = sum(np.sin(tau*f*r*t) * np.exp(-t*(1.9+i)) / (i+1)
            for i, r in enumerate((1, 2.02, 2.73, 4.18, 5.37)))
    put(sfx, at, x*np.minimum(1, t*200), level)


for at in [0, 21.65]:
    air(at, 3.2, 80, 3700, .22)
    air(at+.4, 2.2, 1600, 8000, .12)
    drop(at+1.24, 470, .18)
for at in [2.65, 3.23, 12.31, 35.03, 35.58]:
    t = clock(.61)
    phase = tau*(174*t + 67*t*t + .006*np.sin(182*t))
    put(sfx, at, (np.sin(phase)+.6*np.sin(2*phase)+.33*noise(.61, 300, 1400))
        * np.sin(np.pi*t/.61)**2 * (.55+.45*np.sin(90*t)), .095)
air(3.9, 2.4, 420, 4300, .14)
for n in range(34):
    drop(4.1 + n*.045, rng.uniform(580, 1800), .048)
for at in (5.92, 6.47, 7.02, 7.57, 42.46):
    drop(at, 710, .17)
for at, d in [(6.4, 6), (11, 6.3), (31, 6), (36.5, 6)]:
    air(at, d, 120, 960, .15)
for at, f, level in [(8.1, 62, .2), (10.47, 49, .4), (12, 108, .23),
                     (17.12, 74, .2), (21.87, 55, .23), (32, 65, .28),
                     (35.85, 82, .35), (36.97, 95, .21)]:
    impact(at, f, level)
for at in [10.5, 35.85]:
    for i in range(26):
        air(at + rng.random()**2, .055, 480, 3800, .1/(1+i*.13))
for at, f in [(14.6, 880), (16.95, 587), (18.2, 880), (20.1, 1174), (26.85, 880),
              (27.52, 1174), (29.2, 293.66), (42.5, 1174)]:
    chime(at, f, .1)
air(19.7, 2.8, 280, 4500, .16)
air(30.8, 1.9, 210, 1800, .19)
air(36.4, .7, 100, 1300, .17)

for name, stem, wet in [('music', music, .34), ('sfx', sfx, .17)]:
    ir = noise(2.4, 180, 5200)*np.exp(-clock(2.4)*3.2)
    stem += wet * fftconvolve(stem, ir/np.linalg.norm(ir))[:len(stem)]
    stem *= np.clip((44.65 - clock(45)) / 1.25, 0, 1)
    subprocess.run([get_ffmpeg_exe(), '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR),
                    '-ac', '1', '-i', '-', '-b:a', '64k', str(OUT / f'opening-{name}.mp3')],
                   input=(unit(stem)*.42).astype('<f4').tobytes(), check=True)
