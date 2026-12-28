/** 开包演出的时间轴与音效表（铁律 #23） */
import { describe, expect, it } from 'vitest'
import { GACHA_SPRITE } from '../../src/core/config/audio-sprite.ts'
import {
  cuesBetween, flashAt, nextStop, planReveal, projectReveal, REVEAL_TIMING as T, revealCues, revealTier,
  shakeOffset, sparkAt, sparks, type RevealItem,
} from '../../src/presentation/utils/gacha-reveal.ts'

const pack = (...rarities: RevealItem['rarity'][]) =>
  planReveal(rarities.map((rarity, i) => ({ heroId: `h${i}`, rarity, isNew: true })))
const ten = pack('N', 'R', 'SR', 'N', 'SSR', 'R', 'N', 'SSR', 'N', 'R')

describe('排期', () => {
  it('稀有度决定档位，整包取最高档预告', () => {
    expect((['N', 'R', 'SR', 'SSR'] as const).map(revealTier)).toEqual(['plain', 'plain', 'glow', 'burst'])
    expect([pack('N', 'R').top, pack('N', 'SR').top, ten.top]).toEqual(['plain', 'glow', 'burst'])
  })

  it('全部发完才翻牌，一次只翻一张', () => {
    expect(projectReveal(ten.flipAt, ten).cards.every(c => c.deal === 1 && c.flip === 0)).toBe(true)
    expect(ten.events[0].startAt).toBe(ten.flipAt)
    for (let i = 1; i < ten.events.length; i++) {
      expect(ten.events[i].startAt).toBe(ten.events[i - 1].endAt)
      expect(ten.events[i].startAt).toBeGreaterThan(ten.events[i - 1].fxAt)
    }
  })

  it('只有传说有闸门，收尾等所有特效结束', () => {
    expect(pack('N', 'SR').gates).toEqual([])
    expect(ten.gates).toEqual([ten.events[4].fxEndAt, ten.events[7].fxEndAt])
    const last = pack('N', 'SR')
    expect(last.settleAt).toBe(last.events[1].fxEndAt)
    expect(ten.duration).toBe(ten.settleAt + T.SETTLE_MS)
  })

  it('空名册也能走完', () => {
    const plan = pack()
    expect(projectReveal(plan.duration, plan).done).toBe(true)
  })

  it('没有传说的十连不超过 7.5 秒', () => {
    expect(pack(...Array<'N'>(9).fill('N'), 'SR').duration).toBeLessThan(7500)
  })
})

describe('画面推导', () => {
  it('阶段按顺序推进', () => {
    const seen: string[] = []
    for (let t = 0; t <= ten.duration; t++) {
      const { phase } = projectReveal(t, ten)
      if (seen.at(-1) !== phase) seen.push(phase)
    }
    const ssr = ['omen', 'burst', 'hold', 'release']
    expect(seen).toEqual(['pack', 'tear', 'flash', 'deal', 'flip', ...ssr, 'flip', ...ssr, 'flip', 'settle', 'done'])
  })

  it('传说亮相前卡位只露卡背，不提前露脸', () => {
    const e = ten.events[4]
    for (let t = 0; t < e.fxAt; t += 20) expect(projectReveal(t, ten).cards[4].flip).toBe(0)
    expect(projectReveal(e.startAt + T.OMEN_MS / 2, ten).cards[4].omen).toBeGreaterThan(0)
    expect(projectReveal(e.fxAt + 10, ten).cards[4].away).toBe(true)
  })

  it('停住时金箔已揭完、姓名已落下，点击后收回卡位', () => {
    const e = ten.events[4]
    expect(projectReveal(e.fxEndAt, ten).burst).toMatchObject({ waiting: true, wipe: 1, named: 1, release: 0 })
    expect(projectReveal(e.fxEndAt + 1, ten)).toMatchObject({ phase: 'release', burst: { waiting: false } })
    const after = projectReveal(e.endAt, ten)
    expect(after.burst).toBeNull()
    expect(after.cards[4]).toMatchObject({ flip: 1, away: false })
    expect(after.cards[5].flip).toBe(0)
  })

  it('结束时全部翻开且没有残留特效', () => {
    const end = projectReveal(ten.duration, ten)
    expect(end).toMatchObject({ done: true, burst: null, focus: 0, flash: 0, packVisible: false })
    expect(end.cards.every(c => c.flip === 1 && c.glow === 0 && !c.away)).toBe(true)
    expect(Math.hypot(...Object.values(shakeOffset(ten.duration, ten)))).toBe(0)
  })

  it('光爆先冲顶再落下，火花可复现且会消失', () => {
    expect([flashAt(0), flashAt(1)]).toEqual([0, 0])
    expect(flashAt(0.12)).toBeCloseTo(1)
    expect(sparks(7, 5)).toEqual(sparks(7, 5))
    const [s] = sparks(7, 1)
    expect(sparkAt(s, 0, 500)).toBeNull()
    expect(sparkAt(s, 300, 500)?.alpha).toBeGreaterThan(0)
    expect(sparkAt(s, 700, 500)).toBeNull()
  })
})

describe('点击快进', () => {
  it('先到发牌，再停在每位传说之前，最后到收尾', () => {
    const [a, b] = [ten.events[4], ten.events[7]]
    const stops = [0]
    while (stops.at(-1)! < ten.duration) stops.push(nextStop(stops.at(-1)!, ten))
    expect(stops.slice(1)).toEqual([
      ten.dealAt, a.startAt, a.fxAt, a.fxEndAt, a.endAt, b.startAt, b.fxAt, b.fxEndAt, b.endAt, ten.settleAt, ten.duration,
    ])
  })
})

describe('音效', () => {
  const cues = revealCues(ten)
  it('每个声音都有素材，按时间排列', () => {
    for (const cue of cues) expect(GACHA_SPRITE).toHaveProperty(cue.name)
    expect(cues.map(c => c.at)).toEqual(cues.map(c => c.at).sort((a, b) => a - b))
  })

  it('开包声按最高稀有度区分', () => {
    const open = (plan: typeof ten) => revealCues(plan).filter(c => c.name.startsWith('open')).map(c => c.name)
    expect([open(pack('N')), open(pack('SR')), open(ten)]).toEqual([['open'], ['open-sr'], ['open-ssr']])
  })

  it('长铺垫在下一个重音前后结束，不会拖过去', () => {
    const length = (name: 'charge' | 'omen') => GACHA_SPRITE[name][0][1] * 1000
    expect(Math.abs(length('charge') - T.PACK_MS)).toBeLessThan(400)
    expect(Math.abs(length('omen') - T.OMEN_MS - T.RISE_MS)).toBeLessThan(400)
  })

  it('逐帧播放时每个声音恰好响一次，停住期间不重复', () => {
    const heard: string[] = []
    let from = -1
    for (let t = 0; t <= ten.duration + 16; t += 16) {
      for (const at of [t, t]) {
        heard.push(...cuesBetween(cues, from, at).map(c => c.name))
        from = at
      }
    }
    expect(heard).toEqual(cues.map(c => c.name))
  })

  it('快进后只播放落点上的声音', () => {
    const { startAt } = ten.events[4]
    expect(cuesBetween(cues, startAt - 0.01, startAt).map(c => c.name)).toEqual(['omen'])
  })
})
