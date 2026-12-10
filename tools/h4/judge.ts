/**
 * H4 判定的**纯逻辑**：Fisher 精确检验 + 四档判定 + 变体自检。
 *
 * ⚠ **为什么单独成文件**：`collect.ts` 是**脚本**（import 即执行 `main()`）
 *   ⇒ 判定逻辑没法在单测里直接钉住 ⇒ 阈值被手改（尤其是显著性门槛）时**没人拦得住**。
 *   抽成纯函数后，四档判定 / 显著性门槛 / 变体自检都能在 Node 下钉死
 *   （见 `tests/unit/h4-judge.test.ts`）。
 *
 * ⚠ **本模块零 DOM / 零网络**：只吃数字、只出数字与结论（铁律 #1）。
 */

/** 判定门槛（pp = 百分点）：两组「首日进入主线补给」的比例差 */
export const VERDICT_THRESHOLD_PP = 15

/**
 * 显著性门槛（Fisher 精确检验的双侧 p 值）
 *
 * ⚠ **为什么是 0.05 而不是 0.2**：p = 0.155 这样的值**在统计上并不显著**
 *   （常规显著水平都是 α ≤ 0.05）⇒ 若把 0.2 当门槛，就会把「看起来差很多、
 *   其实分不清是不是噪声」的样本判成「可拍板」⇒ **拿噪声改玩法**。
 *   每组 20 人时要 p < 0.05，样本仍要接近完全分离（如 20/20 对 11/20）
 *   ⇒ 达不到这个档，本轮结论就是「**再跑一轮**」，不拍板。
 */
export const SIGNIFICANCE_P = 0.05

/**
 * 「首战胜率」要差多少个百分点才算**混淆项够大**（pp）
 *
 * ⚠ **为什么必须把首战胜率当一等混淆项**：主指标的触发谓词是
 *   `campaign.clearedStage >= 1`（`core/systems/tutorial.ts` 的 `main_idle`）
 *   ⇒ **必须先赢下第一场战斗**，主指标才可能被点亮。
 *   ⇒ 两组首战胜率一旦差得显著，主指标的差异就**可能整段来自战斗运气**，
 *   而不是「起始资源花掉的占比」⇒ 这种情况下**不许拍板**。
 *
 * ⚠ 门槛与主指标判据同值（15pp）：低于它的差异即便 p 很小也只是小噪声，
 *   不足以把一条「显著」的主指标结论整个推翻。
 */
export const CONFOUND_MIN_DIFF_PP = 15

/**
 * **每组最少「实际玩过」的人数**（低于它就不给结论）
 *
 * ⚠ **为什么要有这条**：主指标的分母是**建号总数**（20），但没打开游戏的人
 *   既没进主线补给、也没赢 ⇒ 他们只是把比例稀释了，**不是**有效样本。
 *   ⇒ 判定必须按**实际玩过的人数**设门槛。
 *
 * ⚠ **不设门槛会出什么事（实测）**：只跑了 1 个人时，脚本照样打出
 *   「**未达判据：两组差异不足 15pp ⇒ H4 未被证实 ⇒ B1 继续暂缓**」
 *   —— 一句**看着像结论**的话，底下只有 1 个样本。
 *   ⇒ 「H4 未被证实」和「H4 已被证实」一样，都必须建立在够大的样本上。
 *
 * ⚠ 取 10 的理由：每组 10 人时，Fisher 检验连 40pp 的差都常常不显著
 *   （8/10 对 4/10 的 p ≈ 0.23）⇒ 低于这个量，判定**本来就没有区分力**，
 *   与其给一个会被误读的结论，不如明说「样本不足」。
 */
export const MIN_PLAYED_PER_GROUP = 10

/**
 * 变体自检的容差（结晶）
 *
 * ⚠ 口径 = 「当前结余 + 已花掉的结晶」= 起始池 + 小额收入（签到等）
 *   ⇒ **与抽数无关**（抽得多的组，两项同向变动，差值不变）。
 *
 * ⚠ **容差为什么是 1,000**：一局 10–15 分钟里**结晶收入只有三处**
 *   —— 每日签到 **+300**、主线首通 **普通关 +10 / BOSS +300**（`FIRST_CLEAR_CRYSTALS`）、
 *   以及**掉落表不含结晶**（`DropTableDef` 只有 silver 与 items）⇒
 *   两组的收入差最多几百 ⇒ 容差 1,000 足够放过它；
 *   而 14,000 的变体差里即使错 1,000 也仍差 13,000 ⇒ **变体没生效时照样会被抓住**。
 */
export const VARIANT_CHECK_TOLERANCE = 1_000

/** 五档判定 */
export type VerdictTier =
  /** 差异不足 15pp ⇒ 未达判据 */
  | 'below-threshold'
  /** 差异够了，但 p ≥ α ⇒ 统计上不显著（像噪声） */
  | 'not-significant'
  /** 差异够了且显著，但**两组首战胜率本身差得显著** ⇒ 差异可能来自战斗运气 ⇒ 不可拍板 */
  | 'confounded'
  /** 差异够了、显著，且首战胜率不构成显著混淆 ⇒ 可拍板 */
  | 'significant'
  /** **样本不够**（任一组实际玩过的人数 < 10）⇒ 不给任何结论 */
  | 'insufficient-sample'

export interface H4Counts {
  /** A 组「进入主线补给」的人数 */
  aStart: number
  /** A 组样本数（建号总数） */
  aN: number
  /** B 组「进入主线补给」的人数 */
  bStart: number
  /** B 组样本数（建号总数） */
  bN: number
  /**
   * A 组**实际玩过**的人数（没打开游戏的人不算有效样本）
   *
   * ⚠ 缺省 = `aN`（老口径）⇒ 但新采集一律显式传。
   */
  aPlayed?: number
  /** B 组**实际玩过**的人数 */
  bPlayed?: number
}

/**
 * 「首战胜率」计数（**混淆项**）
 *
 * ⚠ **分母 = 实际玩过的人**（有存档的账号），**不是**建号总数：
 *   没打开游戏的人既没赢也没输，混进来只会把「参与率」的噪声塞进混淆项。
 */
export interface H4FirstWinCounts {
  /** A 组首胜人数 */
  aWin: number
  /** A 组实际玩过的人数 */
  aN: number
  /** B 组首胜人数 */
  bWin: number
  /** B 组实际玩过的人数 */
  bN: number
}

/** 首战胜率的混淆判定结果 */
export interface H4Confound {
  rateA: number
  rateB: number
  /** 差值（B − A），单位百分点 */
  diffPp: number
  /** Fisher 精确检验双侧 p 值 */
  p: number
  /** 能不能判定（任一组没人玩过 ⇒ 分母为 0 ⇒ 判不了） */
  applicable: boolean
  /** 是否构成「显著混淆」⇒ 主指标即使显著也不可拍板 */
  confounding: boolean
  /** 一句话结论（可直接进报告） */
  summary: string
}

export interface H4Verdict {
  rateA: number
  rateB: number
  /** 差值（B − A），单位百分点 */
  diffPp: number
  /** Fisher 精确检验双侧 p 值 */
  p: number
  tier: VerdictTier
  /** 一句话结论（可直接进报告） */
  summary: string
}

/** 带混淆判定的判定结果 */
export interface H4VerdictWithConfound extends H4Verdict {
  /** 首战胜率的混淆判定 */
  confound: H4Confound
}

/** Fisher 精确检验（双侧）—— n ≤ 24 ⇒ 直接算组合数即可 */
export function fisherTwoSided(a: number, b: number, c: number, d: number): number {
  const n = a + b + c + d
  if (n === 0) return 1
  const row1 = a + b
  const col1 = a + c
  const choose = (n0: number, k: number): number => {
    if (k < 0 || k > n0) return 0
    let r = 1
    for (let i = 1; i <= k; i += 1) r = (r * (n0 - k + i)) / i
    return r
  }
  const hyper = (k: number): number => (choose(row1, k) * choose(n - row1, col1 - k)) / choose(n, col1)
  const pObs = hyper(a)
  let p = 0
  for (let k = Math.max(0, col1 - (n - row1)); k <= Math.min(row1, col1); k += 1) {
    const pk = hyper(k)
    if (pk <= pObs + 1e-12) p += pk
  }
  return Math.min(1, p)
}

/**
 * 基础判定（**只看主指标**，不做混淆降级）。
 *
 * | 档 | 条件 | 能不能据此拍板 |
 * |---|---|---|
 * | `insufficient-sample` | 任一组实际玩过的人数 < `MIN_PLAYED_PER_GROUP` | **不能**（样本不够 ⇒ 任何结论都是噪声） |
 * | `below-threshold` | 差异 < 15pp | **不能**（H4 未被证实 ⇒ 维持现状） |
 * | `not-significant` | 差异 ≥ 15pp 且 p ≥ α | **不能**（像噪声 ⇒ 再跑一轮） |
 * | `significant` | 差异 ≥ 15pp 且 p < α | 可以（仍须写上已知混淆） |
 *
 * ⚠ **本函数不会返回 `confounded`** ⇒ 现场判定请用
 *   **`judgeH4WithConfound()`**（它才把「首战胜率」这条混淆算进去）。
 */
export function judgeH4(counts: H4Counts): H4Verdict {
  const { aStart, aN, bStart, bN } = counts
  const aPlayed = counts.aPlayed ?? aN
  const bPlayed = counts.bPlayed ?? bN
  const rateA = aN > 0 ? aStart / aN : 0
  const rateB = bN > 0 ? bStart / bN : 0
  const diffPp = (rateB - rateA) * 100
  const p = fisherTwoSided(aStart, Math.max(0, aN - aStart), bStart, Math.max(0, bN - bStart))
  const reached = Math.abs(diffPp) >= VERDICT_THRESHOLD_PP
  const noise = p >= SIGNIFICANCE_P

  let tier: VerdictTier
  let summary: string
  // ⚠ **样本量门槛先判**：样本不够时，下面任何一档的结论都不成立
  //   （实测：只跑 1 个人就打出「H4 未被证实 ⇒ B1 继续暂缓」——看着像结论）
  if (aPlayed < MIN_PLAYED_PER_GROUP || bPlayed < MIN_PLAYED_PER_GROUP) {
    tier = 'insufficient-sample'
    summary =
      `⇒ **样本不足，不给结论**：A 组实际玩过 **${aPlayed}** 人 / B 组 **${bPlayed}** 人` +
      `（门槛：每组 ≥ ${MIN_PLAYED_PER_GROUP} 人）` +
      ' ⇒ 此时的差异与 p 值**都只是噪声** ⇒ **既不能说 H4 成立，也不能说 H4 未被证实**' +
      ' ⇒ **先继续叫人**，两组都跑够人再采集。'
  } else if (!reached) {
    tier = 'below-threshold'
    summary = `⇒ **未达判据**：两组差异不足 ${VERDICT_THRESHOLD_PP}pp ⇒ H4 未被证实 ⇒ **B1 的「零消耗第 0 步」继续暂缓**。`
  } else if (noise) {
    tier = 'not-significant'
    summary =
      `⇒ 差异达到了 ${VERDICT_THRESHOLD_PP}pp，但 **p = ${p.toFixed(3)} ≥ ${SIGNIFICANCE_P}** ⇒ 每组 ${aN} 人时这种差异**统计上不显著**\n` +
      '  （分不清是「花掉的占比」还是噪声）⇒ 按 §13.7「单次对照不作数」：**再跑一轮**' +
      '  （每组 20+ 人，或换个时间再跑一轮）⇒ **先不拍板**。'
  } else {
    tier = 'significant'
    const dir = diffPp > 0 ? 'B 组（花 15%）更高 ⇒ H4 成立' : 'A 组（花 50%）更高 ⇒ H4 不成立'
    summary =
      `⇒ **达到判据且统计上显著**（p = ${p.toFixed(3)} < ${SIGNIFICANCE_P}）：${dir}` +
      ' ⇒ 可据此拍板 B1（见 artifacts/h4-greybox-plan.md 的拍板模板）。'
  }
  return { rateA, rateB, diffPp, p, tier, summary }
}

/**
 * 判定「首战胜率」这条**混淆项**。
 *
 * ⚠ **分母为 0（有一组没人玩过）⇒ 判不了** ⇒ `applicable = false`
 *   （这不是「没有混淆」，而是「没数据」⇒ 报告里必须写出来，不能装作干净）。
 */
export function judgeConfound(firstWin: H4FirstWinCounts): H4Confound {
  const { aWin, aN, bWin, bN } = firstWin
  const applicable = aN > 0 && bN > 0
  const rateA = aN > 0 ? aWin / aN : 0
  const rateB = bN > 0 ? bWin / bN : 0
  const diffPp = (rateB - rateA) * 100
  const p = applicable
    ? fisherTwoSided(aWin, Math.max(0, aN - aWin), bWin, Math.max(0, bN - bWin))
    : 1
  const bigEnough = Math.abs(diffPp) >= CONFOUND_MIN_DIFF_PP
  const significant = p < SIGNIFICANCE_P
  const confounding = applicable && bigEnough && significant

  let summary: string
  if (!applicable) {
    summary =
      '⇒ **首战胜率判不了**：有一组**没人玩过**（分母为 0）⇒ 混淆项**无法排除**' +
      ' ⇒ 结论只能到「值得重视」，**不许当成干净的因果结论**。'
  } else if (confounding) {
    summary =
      `⇒ ⚠⚠ **构成显著混淆**：两组首战胜率差 **${Math.abs(diffPp).toFixed(1)}pp**（p = ${p.toFixed(3)} < ${SIGNIFICANCE_P}）` +
      ' ⇒ 主指标（首胜之后才会触发）**可能整段来自战斗运气**，而不是「起始资源花掉的占比」' +
      ' ⇒ **不可拍板**。'
  } else if (bigEnough) {
    summary =
      `⇒ 首战胜率差 **${Math.abs(diffPp).toFixed(1)}pp**（≥ ${CONFOUND_MIN_DIFF_PP}pp）但 **p = ${p.toFixed(3)} ≥ ${SIGNIFICANCE_P}**` +
      ' ⇒ 差异够大但**统计上分不清是不是运气** ⇒ 记为**待排除的混淆**，不许当干净的因果结论。'
  } else {
    summary =
      `⇒ 首战胜率差 **${Math.abs(diffPp).toFixed(1)}pp**（< ${CONFOUND_MIN_DIFF_PP}pp，p = ${p.toFixed(3)}）` +
      ' ⇒ **不构成显著混淆** ⇒ 主指标的差异不太可能整段来自战斗运气。'
  }
  return { rateA, rateB, diffPp, p, applicable, confounding, summary }
}

/**
 * 完整判定（**主指标 + 样本量门槛 + 首战胜率混淆**）。
 *
 * | 档 | 条件 | 能不能据此拍板 |
 * |---|---|---|
 * | `insufficient-sample` | 任一组实际玩过的人数 < 10 | **不能**（样本不够 ⇒ 不给结论） |
 * | `below-threshold` | 主指标差异 < 15pp | **不能**（H4 未被证实 ⇒ 维持现状） |
 * | `not-significant` | 主指标差异 ≥ 15pp 但 p ≥ α | **不能**（像噪声 ⇒ 再跑一轮） |
 * | `confounded` | 主指标显著，**但两组首战胜率差 ≥ 15pp 且其 p < α** | **不能**（差异可能来自战斗运气） |
 * | `significant` | 主指标显著，且首战胜率不构成显著混淆 | 可以（仍须写上「不加第三组」那条混淆） |
 */
export function judgeH4WithConfound(
  counts: H4Counts,
  firstWin: H4FirstWinCounts,
): H4VerdictWithConfound {
  const base = judgeH4(counts)
  const confound = judgeConfound(firstWin)

  if (base.tier === 'significant' && confound.confounding) {
    // ⚠ 方向一致更致命：主指标与首战胜率**同向**差 ⇒ 整段差异都可能由战斗运气解释
    const sameDir = Math.sign(base.diffPp) === Math.sign(confound.diffPp)
    return {
      ...base,
      tier: 'confounded',
      summary:
        `⇒ **主指标达到判据且显著**（差 ${base.diffPp.toFixed(1)}pp，p = ${base.p.toFixed(3)} < ${SIGNIFICANCE_P}），` +
        `但 ${confound.summary}\n` +
        `  （两处差异${sameDir ? '**方向一致** ⇒ 整段差异都可能是战斗运气' : '方向相反 ⇒ 战斗运气不足以单独解释，但仍是未排除的混淆'}）\n` +
        '  ⇒ **不可拍板 B1**：要么**补测到两组首战胜率对齐**，要么**加第三组**把「花掉的占比」与「起始资源更多」拆开。',
      confound,
    }
  }

  // 非显著档位：把混淆项一并写进结论（显著与否都要写，不能挑着报）
  return { ...base, summary: `${base.summary}\n  （混淆项：${confound.summary}）`, confound }
}

/**
 * 变体自检：两组「起始池估计」（当前结余 + 已花掉的中位数）应当差 `expectedGap`。
 *
 * ⚠ **不要用「当前结晶」比**：它会随两组抽数不同而漂移（抽得多的一组结余自然低）
 *   ⇒ 数据完全正常也会报假警。
 */
export function checkVariant(
  poolA: number,
  poolB: number,
  expectedGap: number,
  tolerance: number = VARIANT_CHECK_TOLERANCE,
): { ok: boolean; gap: number } {
  const gap = poolB - poolA
  return { ok: Math.abs(gap - expectedGap) <= tolerance, gap }
}
