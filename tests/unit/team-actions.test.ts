/**
 * 编队动作与自动编队方案的**纯函数**回归（core）。
 *
 * ## 为什么守这几条
 *
 * - `team.setSlots` 是**整队覆盖**语义（一次动作写完 6 个槽）。
 *   它和 `team.setSlot`（改一位）**共用** `applyTeamSlots` 这一份落库实现 ——
 *   两处各写一套必然对不上（铁律 #26）。
 * - 「交换两个槽位」在**增量**语义下会丢人（A 的人被搬到 B，A 空了），
 *   所以交换必须走整队覆盖 ⇒ 这里专门守「交换后两个人都还在」。
 * - 自动编队方案是纯函数：先凑流派三人核心，再按定位偏好和个人战力补满。
 */
import { beforeEach, describe, expect, it } from 'vitest'
import type { SaveData } from '../../src/core/model/types.ts'
import { applyAction, type ActionContext } from '../../src/core/systems/actions.ts'
import { parseGameAction } from '../../src/core/systems/action-protocol.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { applyTeamSlots, preferredSlotForRole } from '../../src/core/systems/team.ts'
import { buildTeamPower, planAutoTeam, teamPowerOfSlots } from '../../src/core/systems/derive.ts'
import { teamArchetypes } from '../../src/core/systems/archetype.ts'
import { HERO_INDEX } from '../../src/core/config/heroes/index.ts'
import { Rng } from '../../src/core/rng.ts'

const NOW = 1_700_000_000_000
const SEED = 20241117

function makeCtx(save: SaveData): ActionContext {
  return {
    now: NOW,
    rng: Rng.fromSnapshot(save.rng.seed || SEED, save.rng.counter),
    randomSeed: () => 987654321,
  }
}

function makeSave(): SaveData {
  return createNewSave(NOW, SEED)
}

/** 塞一个已拥有的英灵进去 */
function owned(save: SaveData, id: string, level = 1): void {
  save.heroes[id] = { ...createHeroState(id, NOW), level }
}

/** 定位偏好（测试里独立算一遍，避免「用被测代码验证被测代码」） */
function preferFront(id: string): boolean {
  return preferredSlotForRole(HERO_INDEX.get(id)!.role) === 'front'
}

describe('applyTeamSlots：编队落库的**唯一**实现', () => {
  let save: SaveData

  beforeEach(() => {
    save = makeSave()
  })

  it('未拥有的英灵 ⇒ 整队拒绝，存档一个字节都不变', () => {
    const before = JSON.stringify(save.team.slots)
    const res = applyTeamSlots(save, ['nobody', null, null, null, null, null])

    expect(res.ok).toBe(false)
    expect(JSON.stringify(save.team.slots)).toBe(before)
  })

  it('同一个人占两个槽位 ⇒ 保留最靠前的，其余置空并计数', () => {
    owned(save, 'xiangyu')
    const res = applyTeamSlots(save, ['xiangyu', 'xiangyu', null, null, null, null])

    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.dropped).toBe(1)
    expect(save.team.slots[0]).toBe('xiangyu')
    expect(save.team.slots[1]).toBe(null)
  })

  it('槽位数组按 TEAM_SIZE 归一（缺位补空）', () => {
    owned(save, 'xiangyu')
    const res = applyTeamSlots(save, ['xiangyu'])

    expect(res.ok).toBe(true)
    expect(save.team.slots).toHaveLength(6)
    expect(save.team.slots[0]).toBe('xiangyu')
    expect(save.team.slots[5]).toBe(null)
  })
})

describe('team.setSlot：语义不变（改一位 + 从旧槽位移除）', () => {
  let save: SaveData

  beforeEach(() => {
    save = makeSave()
    owned(save, 'xiangyu')
    owned(save, 'hanxin')
  })

  it('放到目标槽位，并从旧槽位摘掉他', () => {
    const ctx = makeCtx(save)
    applyAction(save, { type: 'team.setSlot', index: 0, heroId: 'xiangyu' }, ctx)
    applyAction(save, { type: 'team.setSlot', index: 3, heroId: 'xiangyu' }, ctx)

    expect(save.team.slots[0]).toBe(null)
    expect(save.team.slots[3]).toBe('xiangyu')
  })

  it('目标槽位原来有人 ⇒ 覆盖掉（不产生重复上阵）', () => {
    const ctx = makeCtx(save)
    applyAction(save, { type: 'team.setSlot', index: 0, heroId: 'xiangyu' }, ctx)
    applyAction(save, { type: 'team.setSlot', index: 0, heroId: 'hanxin' }, ctx)

    const used = save.team.slots.filter(Boolean)
    expect(used).toHaveLength(new Set(used).size)
    expect(save.team.slots[0]).toBe('hanxin')
  })
})

describe('team.setSlots：整队覆盖（一次动作写完 6 个槽）', () => {
  let save: SaveData

  beforeEach(() => {
    save = makeSave()
    owned(save, 'xiangyu')
    owned(save, 'hanxin')
    owned(save, 'zhugeliang')
  })

  it('6 个槽位逐位等于入参', () => {
    const ctx = makeCtx(save)
    const res = applyAction(
      save,
      { type: 'team.setSlots', slots: ['xiangyu', 'hanxin', 'zhugeliang', null, null, null] },
      ctx,
    )

    expect(res.ok).toBe(true)
    expect(save.team.slots).toEqual(['xiangyu', 'hanxin', 'zhugeliang', null, null, null])
  })

  it('**交换两个槽位后两个人都还在**（增量语义会在这里丢人）', () => {
    const ctx = makeCtx(save)
    applyAction(save, { type: 'team.setSlots', slots: ['xiangyu', 'hanxin', null, null, null, null] }, ctx)

    // 交换 0 / 1
    applyAction(save, { type: 'team.setSlots', slots: ['hanxin', 'xiangyu', null, null, null, null] }, ctx)

    expect(save.team.slots[0]).toBe('hanxin')
    expect(save.team.slots[1]).toBe('xiangyu')
    const used = save.team.slots.filter(Boolean)
    expect(used).toHaveLength(2)
  })

  it('未拥有的英灵 ⇒ 动作失败，存档不变', () => {
    const ctx = makeCtx(save)
    const before = JSON.stringify(save.team.slots)
    const res = applyAction(
      save,
      { type: 'team.setSlots', slots: ['nobody', null, null, null, null, null] },
      ctx,
    )

    expect(res.ok).toBe(false)
    expect(JSON.stringify(save.team.slots)).toBe(before)
  })

  it('协议层：形状必须是 6 槽（长度不对 / 不是字符串都拒绝）', () => {
    expect(
      parseGameAction({ type: 'team.setSlots', slots: ['xiangyu', null, null, null, null, null] }),
    ).toEqual({ type: 'team.setSlots', slots: ['xiangyu', null, null, null, null, null] })
    expect(parseGameAction({ type: 'team.setSlots', slots: ['xiangyu'] })).toBeNull()
    expect(parseGameAction({ type: 'team.setSlots', slots: [1, 2, 3, 4, 5, 6] })).toBeNull()
    expect(parseGameAction({ type: 'team.setSlots' })).toBeNull()
  })
})

describe('team.applyPreset：落库也走**同一份**实现', () => {
  it('预设里有重复上阵 ⇒ 去重（不产生重复上阵）', () => {
    const save = makeSave()
    owned(save, 'xiangyu')
    owned(save, 'hanxin')
    save.team.presets = [
      { id: 'p1', name: '主力', slots: ['xiangyu', 'xiangyu', null, null, null, null] },
    ]

    const res = applyAction(save, { type: 'team.applyPreset', presetId: 'p1' }, makeCtx(save))
    expect(res.ok).toBe(true)
    const used = save.team.slots.filter(Boolean)
    expect(used, '应用预设后同一个人占了两个槽位').toHaveLength(new Set(used).size)
    expect(save.team.slots[0]).toBe('xiangyu')
  })
})

describe('planAutoTeam：一键编队方案（纯函数）', () => {
  let save: SaveData

  beforeEach(() => {
    save = makeSave()
  })

  it('前排放 front 偏好位、后排放 back 偏好位', () => {
    owned(save, 'xiangyu', 60) // 猛将 → 前排
    owned(save, 'hanxin', 60) // 统帅 → 前排
    owned(save, 'zhugeliang', 60) // 谋士 → 后排
    owned(save, 'tesla', 60) // 器者 → 后排

    const plan = planAutoTeam(save)
    const frontIds = plan.slots.slice(0, 3).filter((id): id is string => id !== null)
    const backIds = plan.slots.slice(3).filter((id): id is string => id !== null)

    expect(frontIds.length).toBe(2)
    expect(backIds.length).toBe(2)
    expect(frontIds.every(preferFront)).toBe(true)
    expect(backIds.every((id) => !preferFront(id))).toBe(true)
    // 空出来的槽位必须留在原位（前排 3 / 后排 3）
    expect(plan.slots[2]).toBe(null)
    expect(plan.slots[5]).toBe(null)
  })

  it('某一侧人数不足 ⇒ 用剩余候选按战力补齐', () => {
    owned(save, 'xiangyu', 60) // 前排
    owned(save, 'zhugeliang', 60) // 后排
    owned(save, 'tesla', 60) // 后排
    owned(save, 'turing', 60) // 后排

    const plan = planAutoTeam(save)
    // 4 个人 ⇒ 4 个槽位有人，且互不重复
    expect(plan.heroIds).toHaveLength(4)
    expect(new Set(plan.heroIds).size).toBe(4)
    expect(plan.slots.filter((id) => id !== null)).toHaveLength(4)
  })

  it('战力最高的人一定排前面', () => {
    owned(save, 'xiangyu', 1)
    owned(save, 'libai', 240)
    owned(save, 'hannibal', 1)

    const plan = planAutoTeam(save)
    expect(plan.slots[0]).toBe('libai')
  })

  it('优先凑出制造者、利用者和保队的人，核心没练起来时按战力排', () => {
    // 六名利用者单看战力最高，但没人给他们制造状态
    for (const id of ['xiangyu', 'libai', 'hannibal', 'zhugeliang', 'tesla', 'archimedes']) owned(save, id, 60)
    owned(save, 'nangdengel', 60)
    owned(save, 'suqin', 60)
    const plan = planAutoTeam(save)
    const designate = teamArchetypes(plan.heroIds.map((id) => HERO_INDEX.get(id)!)).find((t) => t.id === 'designate')!
    expect(designate).toMatchObject({ formed: true, makers: ['suqin'], users: ['hannibal'] })
    expect(plan.heroIds).toContain('nangdengel')

    save.heroes.suqin.level = 1
    expect(planAutoTeam(save).heroIds).not.toContain('suqin')
  })

  it('一个英灵都没有 ⇒ 返回空方案，不抛异常', () => {
    const plan = planAutoTeam(save)
    expect(plan.heroIds).toHaveLength(0)
    expect(plan.slots.every((id) => id === null)).toBe(true)
    expect(plan.power).toBe(0)
  })
})

describe('teamPowerOfSlots：按给定槽位算战力', () => {
  it('与当前编队一致时，数值必须与 buildTeamPower 相等（同一把尺）', () => {
    const save = makeSave()
    owned(save, 'xiangyu', 60)
    owned(save, 'hanxin', 60)
    save.team.slots[0] = 'xiangyu'
    save.team.slots[1] = 'hanxin'

    expect(teamPowerOfSlots(save, save.team.slots)).toBe(buildTeamPower(save))
  })

  it('空阵容 ⇒ 0', () => {
    const save = makeSave()
    expect(teamPowerOfSlots(save, [null, null, null, null, null, null])).toBe(0)
  })

  it('羁绊按**这组槽位自己的阵容**算（不吃当前编队的羁绊）', () => {
    const six = ['xiangyu', 'hanxin', 'zhugeliang', 'tesla', 'turing', 'zhangqian']
    const five = ['xiangyu', 'hanxin', 'zhugeliang', 'tesla', 'turing']

    // 当前队 6 人 ⇒ 众志成城激活；预设只有 5 人 ⇒ 没有众志成城
    const save = makeSave()
    for (const id of six) owned(save, id, 60)
    save.team.slots = [...six]

    // 对照组：当前队本来就是空的，同样 5 个人
    const control = makeSave()
    for (const id of five) owned(control, id, 60)

    expect(teamPowerOfSlots(save, [...five, null])).toBe(
      teamPowerOfSlots(control, [...five, null]),
    )
  })
})
