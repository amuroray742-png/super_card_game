/**
 * **个人特长配置**（设计稿 §4）。
 *
 * 铁律 #3：新增英灵 / 改行为**只加配置**，不改战斗逻辑；
 * 战斗系统按 `TraitDef.kind` 分派，**禁止硬编码角色 id**。
 *
 * ⚠ 每条特长都必须被战斗代码真正读取 —— 「配置齐全 ≠ 功能可用」
 *   （历史教训同铁律 #18 / #22）。`tests/unit/traits.test.ts` 逐条守护。
 */
import { PVE_TACTICS } from './economy.ts'
import type { TraitDef, TraitKind } from '../model/types.ts'

/** 特长定义表（key = 英灵 id）。 */
export const HERO_TRAITS: Record<string, TraitDef> = {
  // ─────────── 项羽 · SSR 土系猛将 ───────────
  xiangyu: {
    kind: 'shieldBreakFollowup',
    name: '破阵追亡',
    desc:
      '本次直接命中击碎目标护盾时，若目标仍存活，对同一目标追加一次追击。' +
      '追击限定原目标——目标倒下则不再追击。',
    params: {
      /** 追击倍率（相对施术者攻击；0 = 与触发技能同倍率） */
      followUpRatio: 0,
    },
  },

  // ─────────── 李白 · SSR 火系猛将 ───────────
  libai: {
    kind: 'executeRedirect',
    name: '转剑他处',
    desc:
      '单体直接攻击完成击败后，可转击另一名存活敌人；一次主动行动最多追加一次。' +
      '面对单一高血量目标时没有转击对象。',
    params: {
      /** 转击倍率（相对施术者攻击；0 = 与触发技能同倍率） */
      followUpRatio: 0,
    },
  },

  // ─────────── 韩信 · SSR 金系统帅 ───────────
  hanxin: {
    kind: 'columnGuard',
    name: '同列相护',
    desc:
      '本人在前排且存活时，每回合首次指向同列后排队友的敌方单体直接攻击，改由本人承受。' +
      '换一列即可指定保护对象。',
    params: {
      /** 每回合可触发次数（设计稿 §4「每回合首次」） */
      perRound: 1,
    },
  },

  // ─────────── 拿破仑 · SSR 火系统帅 ───────────
  napoleon: {
    kind: 'buffRetain',
    name: '整军续接',
    desc:
      '「整军」给存活友方加攻，并逐个结算五行相生；' +
      '已有同源效果且受益者仍能吃到本轮加成时，续接而不是叠加。',
    params: {
      /** 续接时额外保留的回合数（0 = 只刷新到配置时长） */
      keepTurns: 1,
    },
  },

  // ─────────── 诸葛亮 · SSR 水系谋士 ───────────
  zhugeliang: {
    kind: 'interrupt',
    name: '八阵破势',
    desc:
      '默认先削防；开启「打断」偏好后，把可打断的关键技能留给仍在蓄力的敌人，' +
      '取消其已预告的那次重击。',
    params: {
      /** 蓄力中的敌人是否值得用控制技（0 = 有即可） */
      minWindUpTurns: 1,
    },
  },

  // ─────────── 圣女贞德 · SSR 火系医者 ───────────
  jeannedarc: {
    kind: 'healThreshold',
    name: '圣旗护佑',
    desc:
      '轮到本人时，治疗生命比例低于阈值的最低者；' +
      '面对已预告的群攻，可为受威胁的友方提前上盾。',
    params: {
      /** 治疗触发线（血量比例）；0 = 用全局 BATTLE.HEAL_HP_THRESHOLD */
      healThreshold: 0,
    },
  },

  // ─────────── 毕昇 · R 木系器者 ───────────
  bisheng: {
    kind: 'markSpread',
    name: '活字传墨',
    desc:
      '对本体施加墨印；印记有效期内，本体召出的援军入场时各获得同源墨印，' +
      '首次在下一次回合末结算持续伤害。',
    params: {
      /** 墨印每回合结算的持续伤害占施术者攻击的比例（0 = 与技能倍率一致） */
      markRatio: 0,
      /** 墨印持续回合 */
      turns: PVE_TACTICS.inkTurns,
    },
  },
}

/** 按 kind 取特长定义（引擎分派用）。 */
export function traitByKind(kind: TraitKind): TraitDef {
  for (const def of Object.values(HERO_TRAITS)) {
    if (def.kind === kind) return def
  }
  throw new Error(`未知特长类型：${kind}`)
}

/** 取英灵的长处定义（没有则 undefined）。 */
export function getHeroTrait(heroId: string): TraitDef | undefined {
  return HERO_TRAITS[heroId]
}

/**
 * **敌方特长**（key = 敌人 id）。
 *
 * ⚠ 与英灵特长**同一套机制**（战斗系统按 `TraitDef.kind` 分派，铁律 #3）。
 *   敌人也能援护，只是默认布局把敌人都放在前排 ⇒ 敌方从不同列互相援护
 *   ⇒「合围：封住它的下一次援护」的机制后果永远不会被消费。
 */
export const ENEMY_TRAITS: Record<string, TraitDef> = {
  // ─────────── 冻岩守卫 · 第 7 章「霜寂山原」 ───────────
  ice_guard: {
    kind: 'columnGuard',
    name: '同列相护',
    desc:
      '本人在前排且存活时，每回合首次指向同列后排队友的敌方单体直接攻击，改由本人承受。' +
      '需要同列存在后排同伴时才会触发。',
    params: {
      /** 每回合可触发次数（与英灵同列援护一致） */
      perRound: 1,
    },
  },
}

/** 取敌方特长定义（没有则 undefined）。 */
export function getEnemyTrait(enemyId: string): TraitDef | undefined {
  return ENEMY_TRAITS[enemyId]
}
