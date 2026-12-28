"""开包演出的音效。音高取 D 小调，与招募音乐一致。时长与 gacha-reveal.ts 的 REVEAL_TIMING 对应。"""
import json, os
os.environ['SGW_SFX_OUT'], os.environ['SGW_SFX_SEED'] = 'sfx-gacha', '20261228'
from synth import *
LEVEL.update(tick=-25, card=-22, note=-23, charge=-20, open=-15, mid=-17, soft=-20, ssr=-13)

D, F, G, A, C = 293.66, 349.23, 392.0, 440.0, 523.25
def chord(inst, fs, step, d, fall=.0): return mix(*[(inst(f, d), i * step, .8 - fall * i) for i, f in enumerate(fs)])
def swell(x, d, power=2.2): x = x[:int(d * SR)]; return x * (np.arange(len(x)) / len(x)) ** power
def rise(d, f0, f1):
    """上行的弦乐式铺底，越来越亮"""
    t = T(d); f = f0 * (f1 / f0) ** (t / d) ** 1.6; ph = 2 * np.pi * np.cumsum(f) / SR
    return norm(sum(np.sin(ph * k + k) / k ** 1.3 * (t / d) ** (k * .35) for k in range(1, 9)) * (t / d) ** 1.5)
def boom(f=46, d=1.5):
    t = T(d); fr = f * (1 + 1.6 * np.exp(-t * 16)); return norm(np.tanh(1.8 * np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t * 3.4 / d)))
def sparkle(d, n, lo, hi, k=2):
    return norm(mix(*[(bell(rng.uniform(lo, hi), rng.uniform(.25, .7), (1, 2.4, 4.1)), rng.random() ** k * d, rng.uniform(.2, .7)) for _ in range(n)]))
def roll(d, f=92, n=13):
    """越来越密、越来越响的滚鼓"""
    return norm(mix(*[(drum(f, .3), d * (1 - (1 - i / n) ** 1.7), .15 + .85 * (i / n) ** 1.6) for i in range(n)]))
paper = lambda p=1.: rec(R('bookFlip2'), p, 400)

# 蓄力 1.15 秒，撕包开始时戛然而止
save('charge', room(mix((swell(whoosh(1.15, 240, 3000, .96), 1.15, 1), 0, .5), (rise(1.13, 146.8, 440), 0, .5), (swell(sparkle(1, 16, 1500, 4200, .6), 1.1), 0, .35), (drum(70, .3), .38, .35), (drum(70, .3), .76, .6)), .15), 'charge', '蓄力', '开包')
save('tear', room(mix((rec(R('clothBelt2'), 1.35, 700), 0, .6), (swell(filt(noise(.34), 1600, 8500) * (.45 + .55 * (np.sin(2 * np.pi * 46 * T(.34)) > 0)), .34, .8), .02, .32), (paper(1.5), .22, .7), (crack(.06), .34, .7)), .1), 'mid', '撕开封口', '开包')
save('open', room(mix((drum(82, .5), 0, .9), (whoosh(.5, 3200, 500, .06), 0, .5), (chord(pluck, (D, A, D * 2), .03, 1.1), .02, .6)), .3, True), 'mid', '开包 普通', '开包')
save('open-sr', room(mix((drum(76, .6), 0, .9), (whoosh(.6, 3800, 500, .06), 0, .5), (chord(bell, (D * 2, A * 2, D * 4), .05, 1.4), .02, .55), (pad((D / 2, A / 2, D, F), 1.2, .02), 0, .3)), .35, True), 'open', '开包 史诗', '开包')
save('open-ssr', room(mix((boom(48, 1.2), 0, .9), (crack(.1), 0, .5), (whoosh(.8, 4200, 380, .05), 0, .5), (chord(bell, (D * 2, F * 2, A * 2, D * 4), .055, 1.8), .02, .5), (pad((D / 2, A / 2, D, F, A), 1.8, .03), 0, .45), (sparkle(1, 18, 2300, 5600), .1, .3)), .4, True), 'open', '开包 传说', '开包')
save('deal', mix((paper(1.9)[:int(.12 * SR)], 0, 1), (whoosh(.13, 900, 3600, .5), 0, .5)), 'tick', '发牌', '开包')
save('flip', mix((paper(1.55)[:int(.17 * SR)], 0, .8), (whoosh(.16, 700, 3000, .5), 0, .5), (thud(.05, 500, 3200, 90), .12, .55)), 'card', '翻牌', '开包')
save('note', room(mix((pluck(D, .9), 0, .8), (bell(D * 2, .6), 0, .22)), .22), 'note', '翻牌音阶', '开包')
save('sr', room(mix((chord(bell, (F * 2, A * 2, C * 2, F * 4), .05, 1.3), 0, .6), (chord(pluck, (F, A, C), .05, .9), 0, .55), (whoosh(.35, 900, 5200, .5), 0, .3), (sparkle(.6, 10, 2600, 5600), .1, .25)), .35, True), 'mid', '史诗亮相', '开包')
# 传说登场前 1.14 秒，亮相时停下
save('omen', room(mix((roll(1.08), 0, .75), (swell(whoosh(1.12, 180, 4200, .97), 1.12, 1.4), 0, .55), (rise(1.12, 73.4, 293.7), 0, .5), (swell(bell(D * 2, 1.4)[::-1], 1.12, 2.5), 0, .3)), .12), 'mid', '传说将至', '开包')
save('ssr', room(mix((boom(40, 2), 0, 1), (drum(62, .7, 4, .6, 3), 0, .7), (crack(.12), 0, .5), (whoosh(1.1, 5200, 300, .04), 0, .45), (pad((D / 2, A / 2, D, F, A, D * 2), 2.6, .02), 0, .6), (chord(bell, (D * 2, A * 2, D * 4, F * 4), .06, 2.4), .03, .5), (bell(D / 2, 2.6, bright=.72), 0, .5)), .42, True), 'ssr', '传说亮相', '开包')
save('wipe', room(mix((whoosh(.74, 1500, 7600, .75), 0, .5), (sparkle(.68, 26, 2000, 6200, .9), 0, .5), (chord(pluck, (D, F, G, A, C, D * 2, F * 2, G * 2, A * 2, C * 2, D * 4), .058, .8), 0, .5)), .3, True), 'soft', '揭开金箔', '开包')
save('name', room(mix((drum(98, .4), 0, .8), (bell(D, 2.2, bright=.7), 0, .6), (chord(bell, (A * 2, D * 4), .04, 1.6), 0, .4), (pad((D / 2, A / 2, D, A), 1.5, .05), 0, .3)), .4, True), 'mid', '落名', '开包')
save('back', room(mix((whoosh(.4, 3200, 600, .25), 0, .7), (thud(.08, 300, 2200, 50), .38, .6)), .12), 'soft', '收回卡位', '开包')
save('finish', room(mix((chord(pluck, (D, A, D * 2, F * 2, A * 2), .06, 1.3), 0, .6), (bell(D * 4, 1.4), .3, .35), (whoosh(.6, 900, 4200, .6), 0, .25)), .3, True), 'mid', '收尾', '开包')
save('skip', mix((whoosh(.22, 3400, 700, .2), 0, .7), (paper(1.6)[:int(.15 * SR)], .02, .6)), 'soft', '跳过', '开包')
json.dump(index, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
