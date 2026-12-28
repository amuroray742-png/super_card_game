"""界面、养成、领取音效和两个战斗补充音，每种 A/B 两版。选用哪版写在 publish.py。"""
import json, os
os.environ['SGW_SFX_OUT'], os.environ['SGW_SFX_SEED'] = 'sfx-ui', '20261226'
from synth import *

glass = mix(*[(bell(rng.uniform(1400, 4600), rng.uniform(.2, .6), (1, 2.3, 3.9)), rng.random() ** 2 * .3, rng.uniform(.2, .5)) for _ in range(16)])
UI, GR, CL2, BT = '界面', '养成', '领取', '战斗补充'
def seqn(inst, fs, step, d, g=.7): return mix(*[(inst(f, d), i * step, g) for i, f in enumerate(fs)])
def click(f, d=.05, k=120): t = T(d); return norm(np.sin(2 * np.pi * f * t) * np.exp(-t * k) + filt(noise(d), 900, 5000) * np.exp(-t * 320) * .35)
save('tap-a', click(1150), 'tap', '木质轻敲', UI)
save('tap-b', mix((rec(R('metalClick'), 1.25, 500), 0, .7), (click(1900, .04, 160), 0, .4)), 'tap', '金属轻扣', UI)
save('tab-a', mix((click(820), 0, .7), (pluck(587, .3), .015, .6)), 'nav', '拨弦一声', UI)
save('tab-b', mix((rec(R('bookFlip2'), 1.25, 350), 0, 1),), 'nav', '翻页', UI)
save('open-a', mix((whoosh(.2, 500, 2300, .6), 0, .6), (pluck(440, .3), .06, .4), (pluck(659, .3), .1, .4)), 'nav', '轻扬拨弦', UI)
save('open-b', mix((rec(R('handleSmallLeather'), 1.1, 250), 0, 1), (click(700), .02, .3)), 'nav', '皮囊翻开', UI)
save('deny-a', mix((pluck(247, .3, .97, 2600), 0, .8), (pluck(208, .35, .97, 2600), .09, .8)), 'deny', '低音拨弦两声', UI)
save('deny-b', mix((click(330, .09, 55), 0, .9), (click(290, .11, 50), .11, .9), (thud(.07, 250, 1200, 60), 0, .3)), 'deny', '闷木敲两声', UI)
save('levelup-a', room(mix((seqn(pluck, (440, 587, 880), .06, .8), 0, .8), (whoosh(.3, 700, 3200, .7), 0, .25)), .25), 'grow', '上行拨弦', GR)
save('levelup-b', room(mix((rec(R('bookFlip1'), 1.2, 300), 0, .5), (seqn(bell, (880, 1175), .08, .8), .08, .5)), .25), 'grow', '翻书加清钟', GR)
save('enhance-a', room(mix((rec(CL[2], 1.1, 500), 0, .7), (thud(.12, 260, 2200), 0, .6), (bell(1240, .7), .02, .3)), .22), 'grow', '锤打一声', GR)
save('enhance-b', room(mix((rec(R('metalLatch'), 1, 300), 0, .8), (whoosh(.32, 800, 3800, .8, 3), .03, .4), (bell(988, .7), .2, .5)), .22), 'grow', '扣合后泛光', GR)
save('starup-a', room(mix((seqn(bell, (784, 988, 1175, 1568), .085, 1.1), 0, .6), (drum(110, .4), .255, .6), (whoosh(.4, 900, 4200, .8), 0, .25)), .3, True), 'big', '四声钟阶', GR)
save('starup-b', room(mix((seqn(pluck, (392, 494, 587, 784, 988), .055, 1), 0, .7), (bell(1568, 1.2), .28, .4), (drum(130, .3), .28, .5)), .3, True), 'big', '古筝扫弦', GR)
save('breakthrough-a', room(mix((whoosh(.5, 260, 3200, .9), 0, .6), (drum(76, .8, 4), .46, 1), (crack(.1), .46, .5), (norm(glass), .47, .35), (pad((147, 220, 294, 440), 1.5, .05), .46, .5), (bell(880, 1.4), .5, .3)), .35, True), 'big', '冲开屏障', GR)
save('breakthrough-b', room(mix((drum(95, .4), 0, .7), (drum(95, .4), .2, .8), (drum(76, .8), .4, 1), (seqn(pluck, (294, 440, 587, 880), .07, 1.2), .4, .7), (pad((147, 220, 294, 370), 1.6, .1), .4, .5)), .35, True), 'big', '三鼓齐鸣', GR)
save('claim-a', room(mix((rec(R('handleCoins'), 1.05, 400), 0, .8), (pluck(880, .5), .03, .35)), .12), 'claim', '钱币入袋', CL2)
save('claim-b', room(mix((seqn(bell, (1047, 1397), .07, .6), 0, .7), (rec(R('clothBelt'), 1.2, 400), 0, .25)), .16), 'claim', '两声清铃', CL2)
save('claimbig-a', room(mix((rec(R('handleCoins2'), 1, 300), 0, .8), (rec(R('handleCoins'), .9, 300), .12, .6), (seqn(pluck, (587, 740, 880, 1175), .07, .9), .05, .6), (drum(140, .3), .26, .4)), .25, True), 'claimbig', '满袋钱币加拨弦', CL2)
save('claimbig-b', room(mix((rec(R('metalLatch'), .9, 250), 0, .7), (rec(R('creak1'), 1.6, 350), .04, .25), (seqn(bell, (784, 988, 1175, 1568), .07, .9), .2, .6), (pad((294, 370, 440), 1, .15), .2, .35)), .3, True), 'claimbig', '开箱泛光', CL2)
save('weaken-a', room(mix((whoosh(.38, 2600, 380, .12), 0, .7), (seqn(pluck, (440, 349, 277), .07, .5), 0, .6)), .2), 'act', '下行拨弦', BT)
save('weaken-b', room(mix((bell(415, .6, (1, 1.41, 2.2, 3.3)), 0, .7), (whoosh(.32, 1700, 300, .08, 3), 0, .7)), .2), 'act', '沉哑钟声', BT)
save('chase-a', mix((rec(R('footstep03'), 1.3, 200), 0, .5), (rec(R('footstep05'), 1.4, 200), .08, .5), (whoosh(.22, 700, 3600, .7), .07, .9)), 'act', '急步加破风', BT)
save('chase-b', mix((rec(R('drawKnife2'), 1.3, 400), 0, .7), (whoosh(.18, 1000, 4000, .6), .05, .7)), 'act', '拔刃疾出', BT)
json.dump(index, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
