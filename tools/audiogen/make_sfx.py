"""战斗音效候选：CC0 实录 + 物理建模合成分层。固定随机种子，可重复产出。"""
import os, glob, json, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly
SR = 48000
HERE = os.environ.get('SGW_AUDIO_LAB', r'C:\Users\wepie\sgw-audio-lab')
OUT = os.path.join(HERE, 'sfx-game'); os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(20261225)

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
LEVEL = dict(release=-23, hit=-16, crit=-13.5, kill=-13, element=-21, shield=-18, brk=-14, heal=-20, cue=-17, ult=-14, sting=-16)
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

HITS = '命中'; REL = '出手'
for i in range(3):
    p = 1 + (i - 1) * .06
    save(f'rel-blade-{i}', mix((rec(SW[i * 3], p, 300), 0, .75), (whoosh(.2, 700, 3600), 0, .5)), 'release', '刀剑', REL)
    save(f'rel-pole-{i}', mix((whoosh(.3, 320 * p, 1900 * p), 0, 1), (rec(R('cloth' + str(i + 1)), .8, 200), .02, .25)), 'release', '长兵', REL)
    save(f'rel-bow-{i}', mix((pluck(190 * p, .22, .97, 3000), 0, .8), (rec(R('dropLeather'), 1.5 * p, 300), 0, .4), (whoosh(.17, 2600, 1300, .2), .015, .7)), 'release', '弓弩', REL)
    save(f'rel-blunt-{i}', mix((whoosh(.34, 190 * p, 900 * p, .6), 0, 1)), 'release', '重击', REL)
    save(f'rel-magic-{i}', mix((whoosh(.36, 900 * p, 4200 * p, .7, 4), 0, .6), (bell(880 * p, .5), .03, .35), (bell(1320 * p, .45), .1, .25)), 'release', '法术', REL)
for i in range(4):
    p = .92 + i * .055
    save(f'hit-blade-{i}', room(mix((rec(R('knifeSlice' if i % 2 else 'knifeSlice2'), p, 250), 0, .8), (rec(CL[i * 2], p * 1.05, 700), 0, .33), (thud(.13), .004, .7), (drum(120 * p, .16), .004, .55), (crack(), 0, .35))), 'hit', '刀剑', HITS)
    save(f'hit-pole-{i}', room(mix((rec(R('chop'), 1.12 * p, 150), 0, .75), (thud(.12, 260, 2300), 0, .7), (rec(CL[i * 2 + 1], p * .9, 900), .006, .22), (drum(135 * p, .15), .003, .5))), 'hit', '长兵', HITS)
    save(f'hit-arrow-{i}', room(mix((rec(R('chop'), 1.7 * p, 300), 0, .7), (crack(.04), 0, .5), (thud(.09, 350, 2600, 45), 0, .7), (pluck(150 * p, .16, .95, 1600), .008, .3))), 'hit', '弓弩', HITS)
    save(f'hit-blunt-{i}', room(mix((drum(92 * p, .34), 0, .9), (thud(.2, 150, 1200, 22), 0, .85), (rec(R(f'doorClose_{i + 1}'), 1.15, 140), 0, .5), (crack(.05), 0, .3), (debris(.3, 7), .04, .25))), 'hit', '重击', HITS)
    save(f'hit-magic-{i}', room(mix((whoosh(.3, 3600, 500, .06), 0, .7), (thud(.15, 250, 2600), 0, .55), (bell(620 * p, .55), 0, .4), (bell(930 * p, .45), .02, .28), (drum(125 * p, .2), 0, .45)), .24), 'hit', '法术', HITS)
for i in range(3):
    p = .94 + i * .06
    save(f'crit-{i}', room(mix((rec(CL[i + 3], p, 350), 0, .75), (crack(.07), 0, .7), (drum(105 * p, .4), .006, 1), (thud(.2, 200, 2200, 20), .006, .7), (bell(1500 * p, .7), .01, .22)), .3), 'crit', '暴击', '结果')
    save(f'shield-{i}', room(mix((rec(R(f'metalPot{i + 1}'), 1.2, 300), 0, .7), (bell(520 * p, .5, (1, 1.52, 2.4, 3.7)), 0, .5), (thud(.1), 0, .4))), 'shield', '护盾吸收', '结果')
save('kill', room(mix((drum(74, .6), 0, 1), (thud(.3, 150, 1500, 14), 0, .7), (rec(CL[8], .7, 300), 0, .4), (debris(.6, 16), .08, .5), (whoosh(.5, 1600, 250, .1), .03, .35)), .35, True), 'kill', '击倒', '结果')
glass = mix(*[(bell(rng.uniform(1400, 4600), rng.uniform(.2, .6), (1, 2.3, 3.9)), rng.random() ** 2 * .3, rng.uniform(.2, .5)) for _ in range(16)])
save('shield-break', room(mix((norm(glass), 0, .8), (crack(.1), 0, .9), (drum(100, .4), 0, .8), (debris(.6, 20, (1800, 6000)), .03, .5)), .3), 'brk', '破盾', '结果')
save('interrupt', room(mix((rec(CL[5], 1.3, 500), 0, .7), (whoosh(.3, 3800, 400, .05), 0, .7), (drum(150, .2), 0, .5))), 'shield', '打断', '结果')
save('heal', room(mix(*[(pluck(f, .9, .997, 3800), i * .07, .6) for i, f in enumerate((523, 659, 784))], (bell(1047, .9, bright=.4), .2, .3)), .35, True), 'heal', '治疗', '结果')
save('buff', room(mix(*[(pluck(f, .6), i * .055, .6) for i, f in enumerate((294, 440, 587))], (whoosh(.45, 500, 2600, .7), 0, .35)), .25), 'heal', '增益', '结果')
save('bond', room(mix((drum(150, .22), 0, .5), (drum(190, .22), .11, .5), (pluck(392, .8), .22, .7), (pluck(587, .8), .23, .6), (bell(784, .9), .24, .35)), .3, True), 'cue', '羁绊', '结果')
EL = '五行叠层'
save('el-metal', mix((bell(1240, .5, (1, 1.48, 2.6, 3.9)), 0, 1), (bell(1860, .4), .01, .4)), 'element', '金', EL)
save('el-wood', mix((rec(R('creak2'), 2.1, 400), 0, .3), (thud(.09, 500, 2400, 40), 0, .8), (debris(.3, 14, (500, 1500)), 0, .7)), 'element', '木', EL)
t = T(.3); drops = mix(*[(np.sin(2 * np.pi * np.cumsum(f * (1 + 1.6 * T(.09) / .09)) / SR) * np.exp(-T(.09) * 42), rng.random() * .2, .5) for f in (420, 560, 700, 880, 640)])
save('el-water', mix((norm(drops), 0, .9), (whoosh(.32, 1800, 600, .1), 0, .6)), 'element', '水', EL)
save('el-fire', mix((norm(filt(noise(.45), 200, 3200) * np.exp(-T(.45) * 8) * (1 + .7 * np.sign(filt(noise(.45), None, 40)))), 0, .9), (debris(.4, 22, (2000, 5200)), 0, .5)), 'element', '火', EL)
save('el-earth', mix((debris(.45, 24, (220, 900)), 0, .9), (thud(.25, 120, 700, 16), 0, .8)), 'element', '土', EL)
BO = '首领与终结技'
save('ult-charge', room(mix((whoosh(.62, 260, 3200, .88), 0, .8), (drum(66, .5), 0, .7), (pad((147, 220, 294), .62, .5), 0, .35)), .25, True), 'ult', '终结技起势', BO)
save('ult-impact', room(mix((drum(62, .9, 4), 0, 1), (drum(118, .35), 0, .6), (crack(.12), 0, .8), (thud(.4, 160, 1800, 11), 0, .8), (rec(CL[7], .8, 300), 0, .4), (debris(.7, 18), .06, .4)), .4, True), 'ult', '终结技命中', BO)
save('telegraph', room(mix((drum(82, .4), 0, .8), (drum(82, .4), .22, .9), (pad((110, 116.5, 233), .8, .5), 0, .6)), .3, True), 'cue', '蓄力预告', BO)
save('boss-arrive', room(mix((drum(56, 1.1, 4), 0, 1), (drum(56, 1.1, 4), .42, 1), (pad((73.4, 110, 146.8, 155.6), 1.7, .15), .05, .8), (bell(110, 2, (1, 2.1, 2.9, 4.3, 5.4)), .42, .5)), .4, True), 'ult', '首领登场', BO)
save('enrage', room(mix((whoosh(.6, 200, 1700, .85), 0, .7), (drum(60, .9), .52, 1), (norm(np.tanh(5 * pad((82.4, 123.5, 130.8), 1.2, .08))), .5, .55)), .35, True), 'ult', '首领狂暴', BO)
# 短旋律的单音样本。游戏按各招式的音高表变调播放，三种音色对应低、中、高音区。
NO = '短旋律单音'
save('note-drum', room(drum(150, .5), .2), 'cue', '鼓 150Hz', NO)
save('note-pluck', room(pluck(440, 1), .25), 'cue', '拨弦 440Hz', NO)
save('note-bell', room(bell(880, .9), .25), 'cue', '钟 880Hz', NO)
ST = '胜负短曲'
def melody(ns, inst, step, d=1.1): return mix(*[(inst(f, d), t * step, g) for t, f, g in ns])
save('win', room(mix((melody([(0, 294, .8), (1, 392, .8), (2, 440, .8), (3, 587, 1), (3, 440, .6), (3, 294, .6)], pluck, .15, 1.6), 0, .8), (drum(70, .6), 0, .6), (drum(70, .8), .45, .9), (pad((147, 220, 294, 370), 2.4, .1), .45, .5), (bell(1175, 1.5), .47, .2)), .35, True), 'sting', '胜利', ST)
save('lose', room(mix((melody([(0, 294, .9), (1, 233, .9), (2, 196, .9), (3, 147, 1)], pluck, .28, 1.8), 0, .8), (pad((73.4, 110, 174.6), 2.6, .5), .3, .5), (drum(56, 1), .84, .6)), .4, True), 'sting', '失败', ST)
json.dump(index, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(index))
