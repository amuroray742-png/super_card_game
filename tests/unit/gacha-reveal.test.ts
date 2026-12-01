/**
 * 开包演出时间轴（纯逻辑，零 DOM —— 铁律 #20 / #23）。
 *
 * 覆盖：序幕阶段机、逐张翻牌、5 种入场姿势、落定归零、
 * SSR 独占 + 闸门停住、foil 镭射窗口、光束/光环分档、
 * 星屑可复现、震屏窗口、粒子可复现与衰减、跳过语义。
 */
import { describe, expect, it } from 'vitest'
import {
  AURA_BASE,
  burstParticles,
  chargeMotes,
  cubicBezier,
  entryTransform,
  entryVariantOf,
  FOIL_WIPE_END,
  FOIL_WIPE_START,
  foilAt,
  glowEnvelope,
  moteAt,
  NEUTRAL_ENTRY,
  particleAt,
  planReveal,
  projectReveal,
  REVEAL_TIMING,
  revealTier,
  shakeOffset,
  swayAt,
  twinkleAt,
  twinkleSpecs,
  type EntryVariant,
  type RevealItem,
} from '../../src/presentation/utils/gacha-reveal.ts'

const item = (heroId: string, rarity: RevealItem['rarity'], isNew = true): RevealItem => ({
  heroId,
  rarity,
  isNew,
})

/** 十连（新手保底必出 1 位 SSR，这里手动构造一份含 SSR 的名册） */
const tenItems = (): RevealItem[] => [
  item('a', 'N'),
  item('b', 'R'),
  item('c', 'SR'),
  item('d', 'N'),
  item('e', 'SSR'),
  item('f', 'R'),
  item('g', 'N'),
  item('h', 'R'),
  item('i', 'N'),
  item('j', 'R'),
]

describe('开包演出 · 档位', () => {
  it('SSR 走全屏爆点、SR 走光晕、其余安静翻开', () => {
    expect(revealTier('SSR')).toBe('burst')
    expect(revealTier('SR')).toBe('glow')
    expect(revealTier('R')).toBe('plain')
    expect(revealTier('N')).toBe('plain')
  })
})

describe('开包演出 · 排期', () => {
  it('序幕演完才开始翻第一张牌', () => {
    const plan = planReveal([item('a', 'R'), item('b', 'R')])
    expect(plan.preludeEndAt).toBe(
      REVEAL_TIMING.PACK_HOLD_MS +
        REVEAL_TIMING.TEAR_MS +
        REVEAL_TIMING.PILLAR_MS +
        REVEAL_TIMING.FLASH_MS,
    )
    expect(plan.events[0].startAt).toBe(plan.preludeEndAt)
  })

  it('一次只翻一张：下一张等上一张落定后才开始', () => {
    const plan = planReveal([item('a', 'R'), item('b', 'R')])
    const [first, second] = plan.events
    expect(second.startAt).toBe(first.entryEndAt + REVEAL_TIMING.STEP_MS)
    expect(second.startAt).toBeGreaterThan(first.entryEndAt)
  })

  it('入场姿势按卡序轮换 5 种', () => {
    const plan = planReveal(tenItems())
    expect(plan.events.map((e) => e.variant)).toEqual([0, 1, 2, 3, 4, 0, 1, 2, 3, 4])
    expect(entryVariantOf(7)).toBe(2)
  })

  it('SSR 爆点独占时间：下一张卡等爆点收束结束才翻', () => {
    const plan = planReveal([item('a', 'SSR'), item('b', 'R')])
    const [first, second] = plan.events
    expect(first.tier).toBe('burst')
    // ⚠ 闸门点在 **foil 落定之后**（终幕大卡裹着镭射卡皮登场 → 擦除 → 落定 → 才停住）
    expect(first.foilOnAt).toBe(first.fxAt + REVEAL_TIMING.BURST_FOIL_DELAY_MS)
    expect(first.foilDissolveAt).toBe(first.foilOnAt + REVEAL_TIMING.BURST_FOIL_HOLD_MS)
    expect(first.foilEndAt).toBe(first.foilDissolveAt + REVEAL_TIMING.BURST_FOIL_WIPE_MS)
    expect(first.fxEndAt).toBe(first.foilEndAt + REVEAL_TIMING.BURST_LAND_MS)
    // 点击继续后演一小段收束，再翻下一张
    expect(first.releaseEndAt).toBe(first.fxEndAt + REVEAL_TIMING.RELEASE_MS)
    expect(second.startAt).toBe(first.releaseEndAt)
  })

  it('闸门点 = 爆点动画结束时刻（时间轴推进到这里就冻结等点击）', () => {
    const plan = planReveal([item('a', 'SSR'), item('b', 'R')])
    expect(plan.gates).toEqual([plan.events[0].fxEndAt])
  })

  it('没有 SSR 就没有闸门', () => {
    const plan = planReveal([item('a', 'SR'), item('b', 'R')])
    expect(plan.gates).toEqual([])
  })

  it('非爆点卡没有收束（releaseEndAt = fxEndAt）', () => {
    const plan = planReveal([item('a', 'SR'), item('b', 'R')])
    expect(plan.events[0].releaseEndAt).toBe(plan.events[0].fxEndAt)
    expect(plan.events[1].releaseEndAt).toBe(plan.events[1].fxEndAt)
  })

  it('SR 光效不阻塞后续翻牌', () => {
    const plan = planReveal([item('a', 'SR'), item('b', 'R')])
    const [first, second] = plan.events
    expect(first.fxEndAt).toBe(first.fxAt + REVEAL_TIMING.GLOW_MS)
    expect(second.startAt).toBeLessThan(first.fxEndAt)
  })

  it('总时长 = 末张卡结束 + 收尾', () => {
    const plan = planReveal(tenItems())
    const last = plan.events[plan.events.length - 1]
    expect(plan.duration).toBe(
      Math.max(last.entryEndAt, last.releaseEndAt) + REVEAL_TIMING.SETTLE_MS,
    )
  })

  it('空名册不会崩，且仍有一段序幕时长', () => {
    const plan = planReveal([])
    expect(plan.events).toHaveLength(0)
    expect(plan.duration).toBe(plan.preludeEndAt + REVEAL_TIMING.SETTLE_MS)
  })
})

describe('开包演出 · 序幕阶段机', () => {
  const plan = planReveal(tenItems())

  it('按 pack → tear → pillar → flash → flip 的顺序推进', () => {
    expect(projectReveal(0, plan).phase).toBe('pack')
    expect(projectReveal(REVEAL_TIMING.PACK_HOLD_MS + 1, plan).phase).toBe('tear')
    expect(projectReveal(REVEAL_TIMING.PACK_HOLD_MS + REVEAL_TIMING.TEAR_MS + 1, plan).phase).toBe(
      'pillar',
    )
    expect(
      projectReveal(
        REVEAL_TIMING.PACK_HOLD_MS + REVEAL_TIMING.TEAR_MS + REVEAL_TIMING.PILLAR_MS + 1,
        plan,
      ).phase,
    ).toBe('flash')
    expect(projectReveal(plan.preludeEndAt + 1, plan).phase).toBe('flip')
  })

  it('序幕期间卡牌一张都没翻开', () => {
    const st = projectReveal(plan.preludeEndAt - 1, plan)
    expect(st.cards.every((c) => c.flip === 0 && !c.revealed)).toBe(true)
  })

  it('卡包在待机时可见，撕开后飞出并消失', () => {
    const during = projectReveal(100, plan)
    expect(during.pack.visible).toBe(true)
    expect(during.pack.opacity).toBe(1)
    const after = projectReveal(plan.preludeEndAt, plan)
    expect(after.pack.visible).toBe(false)
  })

  it('光柱升起时变宽、结束时淡出', () => {
    const mid = projectReveal(
      REVEAL_TIMING.PACK_HOLD_MS + REVEAL_TIMING.TEAR_MS + REVEAL_TIMING.PILLAR_MS * 0.6,
      plan,
    )
    expect(mid.pillar.scaleX).toBeGreaterThan(0.5)
    expect(mid.pillar.opacity).toBeGreaterThan(0.5)
    expect(projectReveal(plan.preludeEndAt + 10, plan).pillar.opacity).toBe(0)
  })

  it('光爆在 flash 段峰值最高，之后归零', () => {
    // 光爆在前 10% 冲到顶（参考站的 flash 关键帧）
    const peak = projectReveal(
      REVEAL_TIMING.PACK_HOLD_MS + REVEAL_TIMING.TEAR_MS + REVEAL_TIMING.PILLAR_MS + 80,
      plan,
    )
    expect(peak.flash).toBeGreaterThan(0.9)
    expect(projectReveal(plan.preludeEndAt + 10, plan).flash).toBe(0)
  })
})

describe('开包演出 · 状态推导', () => {
  const plan = planReveal([item('a', 'SSR'), item('b', 'R'), item('c', 'SR')])

  it('闸门点是纯函数：同一个 t 得到同一状态（画面不会自己乱动）', () => {
    const ev = plan.events[0]
    expect(projectReveal(ev.fxEndAt, plan)).toEqual(projectReveal(ev.fxEndAt, plan))
  })

  it('停在闸门点：画面停住等点击（进度停 1、收束为 0）', () => {
    const ev = plan.events[0]
    const atGate = projectReveal(ev.fxEndAt, plan)
    expect(atGate.phase).toBe('hold')
    expect(atGate.burst).not.toBeNull()
    expect(atGate.burst?.waiting).toBe(true)
    expect(atGate.burst?.progress).toBe(1)
    expect(atGate.burst?.release).toBe(0)
  })

  it('闸门之外不算「等点击」（waiting 只在闸门点上为真）', () => {
    const ev = plan.events[0]
    const after = projectReveal(ev.fxEndAt + 1, plan)
    expect(after.burst?.waiting).toBe(false)
    expect(after.burst?.release).toBeGreaterThan(0)
    expect(after.phase).toBe('release')
  })

  it('点击放行后：收束推进 → 爆点层撤掉 → 继续翻下一张', () => {
    const ev = plan.events[0]
    const mid = projectReveal(ev.fxEndAt + REVEAL_TIMING.RELEASE_MS * 0.5, plan)
    expect(mid.burst?.release).toBeCloseTo(0.5, 2)
    expect(mid.burst?.progress).toBe(1)

    const end = projectReveal(ev.releaseEndAt, plan)
    expect(end.burst).toBeNull()
    expect(end.phase).not.toBe('hold')
  })

  it('SSR 爆点窗口内，后一张卡不翻', () => {
    const ev = plan.events[0]
    const inside = projectReveal(ev.fxAt + 100, plan)
    expect(inside.burst?.event.index).toBe(0)
    expect(inside.cards[1].flip).toBe(0)
    expect(inside.cards[1].revealed).toBe(false)
  })

  it('跳过 = 把 t 设到末尾即为 done', () => {
    const st = projectReveal(plan.duration, plan)
    expect(st.phase).toBe('done')
    expect(st.done).toBe(true)
    expect(st.cards.every((c) => c.revealed)).toBe(true)
  })

  it('SR 光效强度先起后落', () => {
    const glowEvent = plan.events.find((e) => e.tier === 'glow')!
    const peak = projectReveal(glowEvent.fxAt + REVEAL_TIMING.GLOW_MS * 0.24, plan)
    const idx = glowEvent.index
    expect(peak.cards[idx].glow).toBeGreaterThan(0.6)
    expect(projectReveal(glowEvent.fxAt, plan).cards[idx].glow).toBeCloseTo(0, 3)
    expect(projectReveal(glowEvent.fxEndAt + 1, plan).cards[idx].glow).toBe(0)
  })

  it('光效包络在窗口外恒为 0', () => {
    expect(glowEnvelope(-1)).toBe(0)
    expect(glowEnvelope(REVEAL_TIMING.GLOW_MS + 1)).toBe(0)
    expect(glowEnvelope(REVEAL_TIMING.GLOW_MS / 2)).toBeGreaterThan(0)
  })
})

describe('开包演出 · 入场姿势', () => {
  const plan = planReveal(tenItems())

  it('每张卡在自己的入场窗口内从 0 走到 1', () => {
    for (const e of plan.events) {
      const before = projectReveal(e.startAt - 1, plan)
      expect(before.cards[e.index].entry).toBe(0)
      const after = projectReveal(e.entryEndAt, plan)
      expect(after.cards[e.index].entry).toBe(1)
    }
  })

  it('落定后变换归零（不是停在一个歪着的姿势上）', () => {
    for (const e of plan.events) {
      const st = projectReveal(e.entryEndAt, plan)
      expect(st.cards[e.index].transform).toEqual(NEUTRAL_ENTRY)
    }
  })

  it('五种姿势在入口处姿态各不相同（不是同一个动画换参数）', () => {
    const seen = new Set<string>()
    for (const v of [0, 1, 2, 3, 4] as EntryVariant[]) {
      const tf = entryTransform(v, 0)
      seen.add(`${tf.ty}|${tf.ry}|${tf.rz}|${tf.rx}|${tf.s}`)
    }
    expect(seen.size).toBe(5)
  })

  it('入场进度推到 1 时各姿势都归零', () => {
    for (const v of [0, 1, 2, 3, 4] as EntryVariant[]) {
      expect(entryTransform(v, 1)).toEqual(NEUTRAL_ENTRY)
    }
  })

  it('入场过程中至少有一个分量在动（不是恒等变换）', () => {
    for (const v of [0, 1, 2, 3, 4] as EntryVariant[]) {
      const tf = entryTransform(v, 0.5)
      const moved =
        tf.tx !== 0 || tf.ty !== 0 || tf.rz !== 0 || tf.ry !== 0 || tf.rx !== 0 || tf.s !== 1
      expect(moved).toBe(true)
    }
  })
})

describe('开包演出 · 落定待机（微摆 + 扫光）', () => {
  it('摆动幅度很小（是「活着的卡」，不是乱甩）', () => {
    for (let t = 0; t < 9000; t += 120) {
      const s = swayAt(t)
      expect(Math.abs(s.rx)).toBeLessThanOrEqual(3)
      expect(Math.abs(s.ry)).toBeLessThanOrEqual(9)
    }
  })

  it('周期 9s 后回到原点（可复现）', () => {
    expect(swayAt(0)).toEqual(swayAt(9000))
  })

  it('相位偏移让不同卡摆得不一样', () => {
    // 取摆动区间内的一个时刻（0–42% 是静止段）
    expect(swayAt(5000, 0)).not.toEqual(swayAt(5000, 430))
  })

  it('扫光位置在 5%~130% 之间扫过', () => {
    let min = Infinity
    let max = -Infinity
    for (let t = 0; t < 9000; t += 60) {
      const s = swayAt(t)
      min = Math.min(min, s.sheen)
      max = Math.max(max, s.sheen)
    }
    expect(min).toBeLessThan(10)
    expect(max).toBeGreaterThan(120)
  })
})

describe('开包演出 · foil 镭射（终幕专属）', () => {
  it('foil 只挂在终幕大卡上，卡阵里的卡没有', () => {
    const plan = planReveal([item('a', 'N'), item('b', 'SSR')])
    const plain = plan.events[0]
    const burst = plan.events[1]
    // 非爆点事件没有 foil 时刻
    expect(plain.foilOnAt).toBe(-1)
    expect(plain.foilDissolveAt).toBe(-1)
    expect(plain.foilEndAt).toBe(-1)
    // 爆点事件有完整的 foil 时刻，且套上 → 擦除 → 落定严格递增
    expect(burst.foilOnAt).toBeGreaterThan(burst.fxAt)
    expect(burst.foilDissolveAt).toBeGreaterThan(burst.foilOnAt)
    expect(burst.foilEndAt).toBeGreaterThan(burst.foilDissolveAt)
    // 闸门点在 foil 落定之后 ⇒ 停住时卡面已经完全露出来
    expect(burst.fxEndAt).toBeGreaterThan(burst.foilEndAt)
  })

  it('卡阵里的卡不带 foil 蒙皮（表现层不得再取 card.foil）', () => {
    const plan = planReveal([item('a', 'N'), item('b', 'SR')])
    const state = projectReveal(plan.events[1].entryEndAt + 10, plan)
    for (const card of state.cards) {
      expect((card as { foil?: unknown }).foil).toBeUndefined()
    }
  })

  it('套上前不可见，擦除完成后退场', () => {
    const plan = planReveal([item('a', 'SSR')])
    const e = plan.events[0]
    const at = (t: number) => foilAt(t, e.foilOnAt, e.foilDissolveAt, e.foilEndAt)
    expect(at(e.foilOnAt - 1).visible).toBe(false)
    expect(at(e.foilOnAt + 10).visible).toBe(true)
    expect(at(e.foilEndAt + 10).visible).toBe(false)
  })

  it('擦除区间对齐参考站：-6% → 106%', () => {
    const plan = planReveal([item('a', 'SSR')])
    const e = plan.events[0]
    const at = (t: number) => foilAt(t, e.foilOnAt, e.foilDissolveAt, e.foilEndAt)
    // 停留期：完全盖住（-6% ⇒ mask 全黑 ⇒ 不透出卡面）
    expect(at(e.foilOnAt + 10).wipe).toBe(FOIL_WIPE_START)
    // 擦除中：严格递增
    const mid = at(e.foilDissolveAt + (e.foilEndAt - e.foilDissolveAt) / 2).wipe
    expect(mid).toBeGreaterThan(FOIL_WIPE_START)
    expect(mid).toBeLessThan(FOIL_WIPE_END)
    // 终点：完全退场
    expect(at(e.foilEndAt - 1).wipe).toBeLessThanOrEqual(FOIL_WIPE_END)
    expect(FOIL_WIPE_START).toBe(-6)
    expect(FOIL_WIPE_END).toBe(106)
  })

  it('擦除位置是 t 的纯函数（同一时刻同一结果）', () => {
    const t = 1500
    expect(foilAt(t, 1000, 1400, 1800)).toEqual(foilAt(t, 1000, 1400, 1800))
  })

  it('虹彩渐变随时间流动', () => {
    const a = foilAt(0, 0, 100, 200)
    const b = foilAt(800, 0, 100, 200)
    expect(a.bgX).not.toBe(b.bgX)
  })

  it('终幕主卡在 foil 套上之前不露卡面', () => {
    const plan = planReveal([item('a', 'SSR')])
    const e = plan.events[0]
    const before = projectReveal(e.foilOnAt - 10, plan)
    expect(before.burst?.cardOn).toBe(false)
    const after = projectReveal(e.foilOnAt + 10, plan)
    expect(after.burst?.cardOn).toBe(true)
    expect(after.burst?.foil.visible).toBe(true)
  })
})

describe('开包演出 · 光束 / 光环分档', () => {
  it('光环基础不透明度按稀有度分级', () => {
    expect(AURA_BASE.plain).toBeLessThan(AURA_BASE.glow)
    expect(AURA_BASE.glow).toBeLessThan(AURA_BASE.burst)
  })

  it('N/R 不出光束，SR 与 SSR 出', () => {
    const plan = planReveal([item('a', 'N'), item('b', 'SR'), item('c', 'SSR')])
    const plain = projectReveal(plan.events[0].entryEndAt + 10, plan)
    expect(plain.rays.visible).toBe(false)
    const sr = projectReveal(plan.events[1].entryEndAt + 10, plan)
    expect(sr.rays.visible).toBe(true)
    expect(sr.rays.opacity).toBeGreaterThan(0)
  })

  it('SSR 的光束比 SR 更强（rays-keep > rays-in）', () => {
    const plan = planReveal([item('a', 'SR'), item('b', 'SSR')])
    const sr = projectReveal(plan.events[0].entryEndAt + 200, plan)
    const ssr = projectReveal(plan.events[1].entryEndAt + 200, plan)
    expect(ssr.rays.opacity).toBeGreaterThan(sr.rays.opacity)
  })

  it('光束持续旋转（角度随时间推进）', () => {
    const plan = planReveal([item('a', 'SR')])
    const e = plan.events[0]
    const a = projectReveal(e.entryEndAt + 100, plan)
    const b = projectReveal(e.entryEndAt + 1100, plan)
    expect(a.rays.rotate).not.toBe(b.rays.rotate)
  })
})

describe('开包演出 · 星屑', () => {
  it('同一 seed 生成同一组参数', () => {
    expect(twinkleSpecs(1234, 20)).toEqual(twinkleSpecs(1234, 20))
    expect(twinkleSpecs(1234, 20)).not.toEqual(twinkleSpecs(1235, 20))
  })

  it('星屑按周期闪烁，透明度在 0~1 之间', () => {
    const spec = twinkleSpecs(9, 1)[0]
    for (let t = 0; t < spec.period + spec.delay + 200; t += 37) {
      const f = twinkleAt(spec, t)
      expect(f.opacity).toBeGreaterThanOrEqual(0)
      expect(f.opacity).toBeLessThanOrEqual(1)
    }
  })

  it('星屑始终落在画面内', () => {
    for (const spec of twinkleSpecs(42, 30)) {
      const f = twinkleAt(spec, 1234)
      expect(f.x).toBeGreaterThanOrEqual(0)
      expect(f.x).toBeLessThanOrEqual(1)
      expect(f.y).toBeGreaterThanOrEqual(0)
      expect(f.y).toBeLessThanOrEqual(1)
    }
  })
})

describe('开包演出 · 震屏', () => {
  const plan = planReveal([item('a', 'SSR')])

  it('只在爆点窗口内震，且爆点外位移为 0', () => {
    expect(shakeOffset(0, plan)).toEqual({ x: 0, y: 0 })
    const s = shakeOffset(plan.events[0].fxAt + 60, plan)
    expect(Math.abs(s.x) + Math.abs(s.y)).toBeGreaterThan(0)
    expect(shakeOffset(plan.events[0].fxEndAt + 1, plan)).toEqual({ x: 0, y: 0 })
  })

  it('同一时刻的位移可复现（纯函数）', () => {
    const t = plan.events[0].fxAt + 137
    expect(shakeOffset(t, plan)).toEqual(shakeOffset(t, plan))
  })
})

describe('开包演出 · 粒子', () => {
  it('同一 seed 生成同一组参数', () => {
    expect(burstParticles(1234, 20)).toEqual(burstParticles(1234, 20))
    expect(burstParticles(1234, 20)).not.toEqual(burstParticles(1235, 20))
  })

  it('粒子随时间扩散、透明度衰减到 0', () => {
    const p = burstParticles(7, 12)[0]
    // 粒子有随机延迟，必须过了 delay 才出现
    const early = particleAt(p, p.delay + 20)
    const mid = particleAt(p, p.delay + 300)
    expect(early.alpha).toBeGreaterThan(0)
    expect(mid.alpha).toBeLessThan(early.alpha)
    expect(Math.hypot(mid.x, mid.y)).toBeGreaterThan(Math.hypot(early.x, early.y))
    expect(particleAt(p, 5000).alpha).toBe(0)
  })

  it('延迟未到的粒子不可见', () => {
    const p = { ...burstParticles(9, 4)[0], delay: 200 }
    expect(particleAt(p, 100).alpha).toBe(0)
    expect(particleAt(p, 260).alpha).toBeGreaterThan(0)
  })

  it('蓄力光点按自身周期循环上升且始终在画面内', () => {
    const m = chargeMotes(11, 5)[0]
    const period = 1000 / m.speed
    expect(moteAt(m, 0).y).toBeCloseTo(moteAt(m, period).y, 6)
    for (let t = 0; t < 4000; t += 137) {
      const f = moteAt(m, t)
      expect(f.y).toBeGreaterThanOrEqual(0)
      expect(f.y).toBeLessThanOrEqual(1)
      expect(f.alpha).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('开包演出 · 缓动', () => {
  it('三次贝塞尔缓动：端点固定、单调递增', () => {
    const fn = cubicBezier(0.14, 0.8, 0.2, 1)
    expect(fn(0)).toBeCloseTo(0, 5)
    expect(fn(1)).toBeCloseTo(1, 5)
    let prev = -Infinity
    for (let p = 0; p <= 1.0001; p += 0.05) {
      const v = fn(p)
      expect(v).toBeGreaterThanOrEqual(prev - 1e-9)
      prev = v
    }
  })
})
