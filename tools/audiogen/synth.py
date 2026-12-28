"""音效合成的公共工具。输出目录和随机种子由调用脚本在导入前设置，同一种子结果逐字节相同。"""
import os, glob, json, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly
SR = 48000
HERE = os.environ.get('SGW_AUDIO_LAB', r'C:\Users\wepie\sgw-audio-lab')
OUT = os.path.join(HERE, os.environ['SGW_SFX_OUT']); os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(int(os.environ['SGW_SFX_SEED']))

def T(d): return np.arange(int(d * SR)) / SR
def filt(x, lo=None, hi=None, order=2):
    if lo: x = sosfilt(butter(order, lo, 'high', fs=SR, output='sos'), x)
    if hi: x = sosfilt(butter(order, hi, 'low', fs=SR, output='sos'), x)
    return x
def noise(d): return rng.standard_normal(int(d * SR))
def norm(x, p=1.0): return x * (p / (np.max(np.abs(x)) + 1e-9))
def mix(*parts):
    """parts: (信号, 起点秒, 增益)"""
    n = max(int(s * SR) + len(x) for x, s, g in parts); o = np.zeros(n)
    for x, s, g in parts:
        i = int(s * SR); o[i:i + len(x)] += x * g
    return o
_cache = {}
def rec(path, pitch=1.0, lo=60):
    if path not in _cache:
        x, sr = sf.read(os.path.join(HERE, 'raw', path)); x = x.mean(1) if x.ndim > 1 else x
        if sr != SR: x = resample_poly(x, SR, sr)
        loud = np.flatnonzero(np.abs(x) > 0.03 * np.abs(x).max())
        _cache[path] = norm(x[max(0, loud[0] - 96):loud[-1] + 1])
    x = _cache[path]
    x = np.interp(np.arange(0, len(x) - 1, pitch), np.arange(len(x)), x)
    return norm(filt(x, lo))
SW = [f'sword/sword - StarNinjas/sword.{i}.ogg' for i in range(1, 11)]
CL = [f'clash/sword_clash.{i}.ogg' for i in range(1, 11)]
R = lambda n: f'rpg/OGG/{n}.ogg'

def whoosh(d, f0, f1, peak=.45, q=1.6):
    """带通中心随时间滑动的风声，状态变量滤波逐样本推进"""
    x = noise(d); n = len(x); u = np.arange(n) / n
    fc = f0 * (f1 / f0) ** u; g = 2 * np.sin(np.pi * np.minimum(fc, SR / 6.5) / SR); lo = bd = 0.; o = np.empty(n)
    for i in range(n):
        lo += g[i] * bd; hi = x[i] - lo - bd / q; bd += g[i] * hi; o[i] = bd
    env = np.where(u < peak, (u / peak) ** 2, (1 - (u - peak) / (1 - peak)) ** 2.2)
    return norm(o * env)
def drum(f=70, d=.45, sweep=3.2, snap=.35, drive=2.2):
    t = T(d); fr = f * (1 + sweep * np.exp(-t * 38)); body = np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t * 5.2 / d)
    over = np.sin(2 * np.pi * np.cumsum(fr * 2.31) / SR) * np.exp(-t * 11 / d) * .45
    hit = filt(noise(d), 300, 3800) * np.exp(-t * 95) * snap
    return norm(np.tanh(drive * (body + over + hit)))
def thud(d=.16, lo=180, hi=1500, k=30): return norm(filt(noise(d), lo, hi) * np.exp(-T(d) * k))
def crack(d=.05): return norm(filt(noise(d), 1800, 9000) * np.exp(-T(d) * 110))
def bell(f, d=1.2, ratios=(1, 2.0, 2.76, 4.07, 5.43, 6.8), bright=.6):
    t = T(d); o = sum(np.sin(2 * np.pi * f * r * t + i) * bright ** i * np.exp(-t * (3.2 + 2.4 * i) / d)
                      for i, r in enumerate(ratios) if f * r < 16000)
    return norm(o * np.minimum(1, t / .002))
def pluck(f, d=.9, damp=.996, bright=5200):
    """Karplus-Strong 拨弦"""
    n = int(d * SR); p = SR / f - .5; N = int(p); frac = p - N
    b = filt(rng.uniform(-1, 1, N + 1), None, bright); y = np.zeros(n + N + 2); y[:N + 1] = b
    y = y.tolist(); g = damp ** (440 / f)
    for i in range(N + 2, n):
        a = y[i - N] * (1 - frac) + y[i - N - 1] * frac; c = y[i - N - 1] * (1 - frac) + y[i - N - 2] * frac
        y[i] = g * .5 * (a + c)
    y = np.array(y[:n]); y *= np.minimum(1, np.arange(n)[::-1] / (SR * .05)); return norm(filt(y, 70))
def pad(fs, d, att=.25):
    t = T(d); o = np.zeros(len(t))
    for f in fs:
        for det in (-.004, 0, .0045):
            ph = f * (1 + det) * t + rng.random(); o += 2 * (ph % 1) - 1
    return norm(filt(o, 90, 2400) * np.minimum(1, t / att) * np.minimum(1, (d - t) / (d * .45)))
def debris(d=.5, n=14, f=(700, 3200), k=5):
    o = np.zeros(int(d * SR))
    for _ in range(n):
        at = int(rng.random() ** 1.6 * (d - .07) * SR); l = int(.06 * SR); t = np.arange(l) / SR
        fr = rng.uniform(*f); g = (np.sin(2 * np.pi * fr * t) * .4 + noise(.06)[:l] * .4) * np.exp(-t * rng.uniform(60, 130))
        o[at:at + l] += g * np.exp(-k * at / SR) * rng.uniform(.3, 1)
    return norm(filt(o, 250))
def ir(d, hi=5200):
    t = T(d); x = filt(noise(d), 220, hi) * np.exp(-t * 6.9 / d); return x / np.sqrt((x ** 2).sum())
IR_S, IR_L = ir(.35), ir(1.5, 4200)
def room(x, wet=.16, big=False):
    r = fftconvolve(x, IR_L if big else IR_S); y = np.zeros(len(r)); y[:len(x)] = x; return y + r * wet

# 每类目标响度（最响 50ms 的 RMS, dBFS）。相对关系在这里统一调。
LEVEL = dict(release=-23, hit=-16, crit=-13.5, kill=-13, element=-21, shield=-18, brk=-14, heal=-20, cue=-17, ult=-14, sting=-16,
             tap=-27, nav=-25, deny=-23, grow=-19, big=-16, claim=-20, claimbig=-17, act=-21)
index = []
def save(name, x, kind, label, group):
    x = filt(x, 45); n = int(.05 * SR)
    # 截掉不可闻尾巴并淡出
    a = np.abs(x); last = np.flatnonzero(a > a.max() * .0025)[-1]; x = x[:last + 1].copy()
    f = min(len(x) // 3, int(.03 * SR)); x[-f:] *= np.linspace(1, 0, f)
    e = np.sqrt(np.convolve(x ** 2, np.ones(n) / n)); x *= 10 ** (LEVEL[kind] / 20) / e.max()
    pk = np.abs(x).max()
    if pk > .84: x = np.where(np.abs(x) > .55, np.sign(x) * (.55 + .29 * np.tanh((np.abs(x) - .55) / .29)), x)
    sf.write(os.path.join(OUT, name + '.wav'), x, SR, subtype='PCM_16')
    index.append(dict(name=name, label=label, group=group, kind=kind))

