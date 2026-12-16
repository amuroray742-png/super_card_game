/** npx tsx tools/perf/battle-replay.ts。只量 CPU 回放推导，浏览器帧率另用隔离截图工具。 */
import { GATE_BOSS_DEMOS } from '../../src/core/config/art.ts'
import { previewGate } from '../../src/core/systems/gate-preview.ts'
import { buildTimeline, collectEffects, projectState } from '../../src/presentation/utils/battle-timeline.ts'
import { directGate, gateMoment, advanceGateTime } from '../../src/presentation/utils/gate-director.ts'
import { bossMoment } from '../../src/presentation/utils/gate-boss.ts'

const samples = 4096
const trials = GATE_BOSS_DEMOS.map(({ stage }) => {
  const b = previewGate(stage, 1001, 'boss')
  const tl = buildTimeline(b.log, b.roster)
  const plan = directGate(tl)
  // 交错查询早、晚回合和不同倍速，包含非顺序跳转。每轮取同一批时刻。
  function measure() {
    const start = performance.now()
    let checksum = 0
    for (let i = 0; i < samples; i++) {
      const t = (tl.duration * ((i * 2659) % samples)) / samples
      const speed = 1 << i % 4
      const state = projectState(tl, t)
      const frame = gateMoment(plan, state, t, 'first', speed)
      const boss = bossMoment(plan.boss, state, t)
      const next = advanceGateTime(plan, t, 16, 'first', speed)
      checksum +=
        state.round +
        state.eventIndex +
        frame.recent.length +
        (boss?.impacts.length ?? 0) +
        collectEffects(tl, t).length +
        Math.floor(next)
    }
    return { ms: performance.now() - start, checksum }
  }
  return { stage, events: tl.events.length, measure }
})
for (const trial of trials) trial.measure()
const results = trials.map(({ stage, events, measure }) => {
  const times = Array.from({ length: 5 }, measure).sort((a, b) => a.ms - b.ms)
  return { stage, events, medianMs: +times[2].ms.toFixed(2), checksum: times[2].checksum }
})
console.table(results)
console.log(
  '十章各 ' + samples + ' 帧，中位耗时合计 ' + results.reduce((n, r) => n + r.medianMs, 0).toFixed(2) + ' ms',
)
