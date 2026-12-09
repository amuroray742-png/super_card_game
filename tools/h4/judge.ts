/**
 * H4 判定的**纯逻辑**：Fisher 精确检验 + 三档判定 + 变体自检。
 *
 * ⚠ **为什么单独成文件**：`collect.ts` 是**脚本**（import 即执行 `main()`）
 *   ⇒ 判定逻辑没法在单测里直接钉住 ⇒ 阈值被手改（尤其是显著性门槛）时**没人拦得住**。
 *   抽成纯函数后，三档判定 / 显著性门槛 / 变体自检都能在 Node 下钉死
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
 *   每组 12 人时要 p < 0.05，样本几乎要完全分离（如 12/12 对 7/12）
 *   ⇒ 达不到这个档，本轮结论就是「**再跑一轮**」，不拍板。
 */
export const SIGNIFICANCE_P = 0.05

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

/** 三档判定 */
export type VerdictTier =
  /** 差异不足 15pp ⇒ 未达判据 */
  | 'below-threshold'
  /** 差异够了，但 p ≥ α ⇒ 统计上不显著（像噪声） */
  | 'not-significant'
  /** 差异够了，且 p < α ⇒ 达标且显著 */
  | 'significant'

export interface H4Counts {
  /** A 组「进入主线补给」的人数 */
  aStart: number
  /** A 组样本数 */
  aN: number
  /** B 组「进入主线补给」的人数 */
  bStart: number
  /** B 组样本数 */
  bN: number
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
 * 三档判定。
 *
 * | 档 | 条件 | 能不能据此拍板 |
 * |---|---|---|
 * | `below-threshold` | 差异 < 15pp | **不能**（H4 未被证实 ⇒ 维持现状） |
 * | `not-significant` | 差异 ≥ 15pp 且 p ≥ α | **不能**（像噪声 ⇒ 再跑一轮） |
 * | `significant` | 差异 ≥ 15pp 且 p < α | 可以（仍须写上已知混淆） |
 */
export function judgeH4(counts: H4Counts): H4Verdict {
  const { aStart, aN, bStart, bN } = counts
  const rateA = aN > 0 ? aStart / aN : 0
  const rateB = bN > 0 ? bStart / bN : 0
  const diffPp = (rateB - rateA) * 100
  const p = fisherTwoSided(aStart, Math.max(0, aN - aStart), bStart, Math.max(0, bN - bStart))
  const reached = Math.abs(diffPp) >= VERDICT_THRESHOLD_PP
  const noise = p >= SIGNIFICANCE_P

  let tier: VerdictTier
  let summary: string
  if (!reached) {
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
