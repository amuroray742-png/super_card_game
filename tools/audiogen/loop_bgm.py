"""从原始生成曲里截整小节循环，并测接缝、响度、起伏。输出 loops/*.wav（前后各带 0.25s 周期延拓，编码补白不影响循环）。"""
import glob, json, os, sys, numpy as np, soundfile as sf
from scipy.signal import stft
from scipy.ndimage import uniform_filter1d
os.chdir(os.environ.get('SGW_AUDIO_LAB', r'C:\Users\wepie\sgw-audio-lab'))
PAD = .25; os.makedirs('loops', exist_ok=True); rows = []
def feats(m, sr, hop=480):
    _, _, Z = stft(m, sr, nperseg=2048, noverlap=2048 - hop); S = np.log1p(200 * np.abs(Z))
    edges = np.unique(np.geomspace(2, S.shape[0] - 1, 49).astype(int))
    return np.stack([S[a:b].mean(0) for a, b in zip(edges, edges[1:])]).T
def lufs(x, sr):
    # BS.1770 K 加权 + 门限（48k 系数）
    from scipy.signal import lfilter
    y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585], x, axis=0)
    y = lfilter([1, -2, 1], [1, -1.99004745483398, .99007225036621], y, axis=0)
    n, h = int(.4 * sr), int(.1 * sr); p = np.array([(y[i:i + n] ** 2).mean(0).sum() for i in range(0, len(y) - n, h)])
    l = -.691 + 10 * np.log10(p + 1e-12); g = p[l > -70]; r = -.691 + 10 * np.log10(g.mean()) - 10
    return -.691 + 10 * np.log10(p[(l > -70) & (l > r)].mean())
def midshare(x, sr):
    S = np.abs(np.fft.rfft(x.mean(1))) ** 2; fr = np.fft.rfftfreq(len(x), 1 / sr); return 100 * S[(fr > 200) & (fr < 4000)].sum() / S.sum()
def master(x, sr):
    for cut in (6, 8, 10, 12):
        y = _master(x, sr, cut)
        if midshare(y, sr) >= 42: break
    return y
def _master(x, sr, cut):
    # 环形处理，不破坏循环：低频搁架衰减、中频微提，再把大起伏收窄一半
    fr = np.fft.rfftfreq(len(x), 1 / sr); lf = np.log2(np.maximum(fr, 1))
    db = -cut / (1 + np.exp((lf - np.log2(150)) * 4)) + 2.5 * np.exp(-((lf - np.log2(1800)) / 1.3) ** 2)
    H = 10 ** (db / 20) / np.sqrt(1 + (38 / np.maximum(fr, 1)) ** 6)
    y = np.fft.irfft(np.fft.rfft(x, axis=0) * H[:, None], len(x), axis=0)
    r = np.sqrt(np.maximum(uniform_filter1d((y ** 2).mean(1), int(2.5 * sr), mode='wrap'), 1e-8)); g = uniform_filter1d(np.clip((np.median(r) / r) ** .55, .6, 2.2), int(1.5 * sr), mode='wrap')
    return y * g[:, None]
for f in sorted(glob.glob('bgm-raw/*.flac')):
    name = os.path.basename(f)[:-5]; meta = json.load(open(f[:-5] + '.json')); x, sr = sf.read(f)
    if x.ndim == 1: x = np.stack([x, x], 1)
    m = x.mean(1); F = feats(m, sr); hop = 480; fps = sr / hop
    on = np.maximum(0, np.diff(F, axis=0)).sum(1); on -= on.mean()
    # 实际速度：在要求速度 ±6% 内找 16 拍自相关峰
    best = max(np.arange(meta['bpm'] * .94, meta['bpm'] * 1.06, .05), key=lambda b: sum(np.dot(on[:-k], on[k:]) / (len(on) - k) for k in [int(round(60 / b * q * fps)) for q in (4, 8, 16)]))
    bar = 240 / best; G = F - F.mean(0); W = int(2.0 * fps); rms = np.sqrt(np.maximum(uniform_filter1d(m ** 2, sr), 0))[::hop]
    med = np.median(rms); cands = []; E2 = np.concatenate([[0], np.cumsum((G ** 2).sum(1))]); lowc = np.concatenate([[0], np.cumsum(rms < med * .35)])
    # 主界面和召唤较慢、较短
    calm = {'lobby': (56, 88), 'gacha': (32, 60)}.get(name.split('-')[0])
    for bars in range(12, 41, 4) if calm else range(32, 49, 4):
        L0 = bars * bar
        if not (calm or (60, 88))[0] <= L0 <= (calm or (60, 88))[1]: continue
        starts = (np.arange(4, len(m) / sr - L0 - 5, bar / 4) * fps).astype(int); h = W // 2
        for d in range(-4, 5):
            lag = int(round(L0 * fps)) + d; ok = starts[starts + lag + h < len(G)]
            if not len(ok): continue
            dot = np.concatenate([[0], np.cumsum((G[:-lag] * G[lag:]).sum(1))])
            for a in ok:
                b = a + lag; sim = (dot[a + h] - dot[a - h]) / np.sqrt((E2[a + h] - E2[a - h]) * (E2[b + h] - E2[b - h]) + 1e-9)
                dip = lowc[b] - lowc[a]
                cands.append((sim - dip / lag - .5 * abs(np.log((rms[a] + 1e-6) / (rms[b] + 1e-6))), sim, a / fps, lag / fps, bars))
    if not cands: print(name, 'no loop'); continue
    _, sim, s, L, bars = max(cands); i, n = int(s * sr), int(L * sr)
    # 采样级对齐
    w = int(.15 * sr); ref = m[i - w:i + w]; k = int(.012 * sr)
    n += max(range(-k, k + 1, 2), key=lambda d: np.dot(ref, m[i + n + d - w:i + n + d + w]))
    seg = x[i:i + n].copy(); xf = int(.12 * sr); u = np.linspace(0, 1, xf)[:, None]
    seg[-xf:] = seg[-xf:] * np.cos(u * np.pi / 2) ** 1 + x[i - xf:i] * np.sin(u * np.pi / 2) ** 1
    raw_mid = midshare(seg, sr); seg = master(seg, sr)
    L_in = lufs(seg, sr); seg *= 10 ** ((-16 - L_in) / 20); pk = np.abs(seg).max()
    if pk > .89: seg = np.where(np.abs(seg) > .7, np.sign(seg) * (.7 + .19 * np.tanh((np.abs(seg) - .7) / .19)), seg)
    p = int(PAD * sr); sf.write(f'loops/{name}.wav', np.concatenate([seg[-p:], seg, seg[:p]]), sr)
    rr = np.sqrt(np.maximum(uniform_filter1d((seg ** 2).mean(1), sr, mode='wrap'), 1e-9))[::hop]
    jump = np.abs(seg[0] - seg[-1]).max() / (np.abs(np.diff(m)).max() + 1e-9)
    S = np.abs(np.fft.rfft(seg.mean(1))) ** 2; fr = np.fft.rfftfreq(len(seg), 1 / sr)
    rows.append(dict(name=name, bpm=round(float(best), 1), loop=n / sr, bars=bars, sim=round(float(sim), 3), lufs=round(float(lufs(seg, sr)), 1), peak=round(float(20 * np.log10(np.abs(seg).max())), 1),
        raw_mid=round(float(raw_mid)), jump=round(float(jump), 2), range_db=round(float(20 * np.log10(np.percentile(rr, 90) / np.percentile(rr, 10))), 1), mid=round(float(100 * S[(fr > 200) & (fr < 4000)].sum() / S.sum())), style=meta['caption'].split(', instrumental')[0]))
    print({k: v for k, v in rows[-1].items() if k != 'style'}, flush=True)
json.dump(rows, open('loops/index.json', 'w'), indent=1)
