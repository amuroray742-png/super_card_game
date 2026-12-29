import { ARCHETYPES } from '../../core/config/archetypes.ts'
import { TRIOS } from '../../core/config/trios.ts'
import type { CloseupMode } from '../../core/model/types.ts'
import {
  GATE_ART,
  GATE_ULTIMATE_ART,
  portraitPath,
  gateVictoryFrame,
  gateStanceFrame,
  gateAttackFrame,
  gateStancePath,
  gateLandscape,
  gateVictoryPath,
  gateDungeon,
  type BattleStageId,
  gateFrame,
  gateLeapFrame,
  gateMotionPath,
  gateSprite,
  gateTechniqueFrame,
  type GateSprite,
} from '../../core/config/art.ts'
import {
  projectState,
  startedCount,
  tweenedHp,
  type BattleState,
  type BattleEffect,
  type BattleTimeline,
} from './battle-timeline.ts'
import { directGate, gatePosition, gateMoment } from './gate-director.ts'
import { leapPose } from './gate-melee.ts'
import {
  barrier,
  disperse,
  launchAt,
  missile,
  shotPose,
  staggerAt,
  transitionFrame,
  weaponFlight,
  weaponShot,
} from './gate-weapons.ts'
import { bossMoment, bossPose, EASED_TITLES, summonRanks } from './gate-boss.ts'
import { briar, chapterWeather, chapterAttack, chapterFall, drawSummon, drawRegen } from './gate-chapters.ts'
import { gazeField, gazeHit, weaveSummon } from './gate-dream-abyss.ts'
import { cameraAt, impactFocus } from './gate-camera.ts'
import {
  duelThemes,
  duelPosition,
  duelTravel,
  duelPhase,
  duelAtmosphere,
  faceoff,
  retreat,
  spotlight,
} from './gate-duel.ts'
import { dungeonName, dungeonWeather, dungeonBolt } from './gate-dungeon.ts'
import { victoryAt, celebratingTeam, drawVictory } from './gate-victory.ts'
import { comboLabel, strike } from './gate-impact.ts'
import { conditionBadges, conditionPulse, elementalImpact, groundTrace, tracesAt } from './gate-elements.ts'
import { bossBackdrop, bossFront, bossTitle, collapse, thunderHit } from './gate-boss-effects.ts'
import { drawCutin } from './gate-cutin.ts'
import { blastAt, drawBlast } from './gate-detonate.ts'
import { ensemblePose, duetAt, fullDuet } from './gate-ensemble.ts'
import { drawDuet, landing, partnerTrails } from './gate-partner-effects.ts'
import { drawTrio, drawTrioCutin, fullTrio, trioAt, trioRush } from './gate-trio.ts'
import { ultimateChannel, ultimateImpact } from './gate-ultimate.ts'
import { techniqueFlight, techniqueImpact, techniqueOrigin, techniquePose } from './gate-techniques.ts'
import {
  PALETTE,
  burst,
  clamp,
  flourish,
  projectile,
  glow,
  label,
  meleeStrike,
  ring,
  shield,
  TAU,
} from './gate-effects.ts'

type Pen = CanvasRenderingContext2D
type World = ReturnType<typeof import('./gate-world.ts').createWorld>

export function limitedMemory() {
  return ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4) <= 2
}

async function load(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}

/** 同造型的配色只在载入时生成一行，逐帧绘制不跑滤镜。旧浏览器仍可显示原配色。 */
function costume(image: HTMLImageElement, sprite: GateSprite) {
  const first = gateFrame(sprite, 0)
  if (sprite.hue) {
    const strip = document.createElement('canvas')
    strip.width = image.width
    strip.height = first.h
    const pen = strip.getContext('2d')
    if (pen && 'filter' in pen) {
      pen.filter = 'hue-rotate(' + sprite.hue + 'deg)'
      pen.drawImage(image, 0, -first.y)
      return { image: strip, sprite: { ...sprite, row: 0 } }
    }
  }
  return { image, sprite }
}

/** 三层都用同一时刻。WebGL 不可用、上下文丢失或设备内存有限时保留可观战的二维场景。 */
export async function prepareGate(
  tl: BattleTimeline,
  terrain: HTMLCanvasElement,
  redraw: () => void,
  mode: CloseupMode,
  stageId: BattleStageId | undefined,
) {
  const plan = directGate(tl)
  const atlases = new Map<string, HTMLImageElement>()
  const splashes = new Map<string, HTMLImageElement>()
  const motions = new Map<string, HTMLImageElement>()
  const stances = new Map<string, HTMLImageElement>()
  const cheers = new Map<string, HTMLImageElement>()
  const survivors =
    tl.victoryAt === undefined
      ? undefined
      : new Set(celebratingTeam(tl, projectState(tl, tl.victoryAt)).map((u) => u.id))
  const strips = new Set(
    plan.ultimates.flatMap(({ ultimate }) => (ultimate.motion ? [gateMotionPath(ultimate.motion)] : [])),
  )
  for (const cast of plan.casts) {
    if (cast.weapon?.path && (cast.leap || weaponShot(cast))) strips.add(cast.weapon.path)
  }
  const sheets = new Set(
    plan.ultimates
      .filter((c) => !c.ultimate.wide && (mode === 'all' || (mode === 'first' && c.first)))
      .map((c) => c.ultimate.art.path),
  )
  for (const cue of plan.duets) {
    if (fullDuet(cue, mode, 1)) for (const key of cue.keys) sheets.add(GATE_ULTIMATE_ART[key].path)
  }
  for (const cue of plan.trios) {
    if (fullTrio(cue, mode, 1)) for (const key of cue.keys) sheets.add(GATE_ULTIMATE_ART[key].path)
  }
  const keys = new Set(tl.roster.map((u) => gateSprite(u)!.atlas))
  const hasBoss = !!plan.boss
  const dungeon = gateDungeon(stageId)
  const field = tl.duel?.field
  const horizon = field ? duelThemes[field].horizon : 0.429
  const star = tl.duel?.mvp
  const setting = typeof stageId === 'number' ? gateLandscape(stageId) : undefined
  const background = field ? GATE_ART[field] : (dungeon?.path ?? (setting && GATE_ART[setting]))
  if (!background) throw new Error('未登记战场')
  const enemyRear = tl.roster.some((u) => u.side === 'enemy' && u.slot >= 3)
  const terrainModule =
    !limitedMemory() && typeof WebGL2RenderingContext !== 'undefined'
      ? import('./gate-world.ts').catch(() => null)
      : null
  // 补帧图集缺失也可以用基础出手帧完成跳斩。
  const [landscape, leapSheet, fracture, portrait] = await Promise.all([
    load(background),
    tl.roster.some((u) => gateSprite(u)?.leapSheet) ? load(GATE_ART.leap).catch(() => null) : null,
    keys.has('colossus') ? load(GATE_ART.fracture).catch(() => null) : null,
    star ? load(portraitPath(star.actor.defId)).catch(() => null) : null,
    ...tl.roster.map(async (u) => {
      const key = gateSprite(u)?.splash
      if (!key || (u.side !== 'ally' && !u.mirror)) return
      const [sheet, cheer] = await Promise.all([
        load(gateStancePath(key)).catch(() => null),
        u.mirror || survivors?.has(u.id) ? load(gateVictoryPath(key)).catch(() => null) : null,
      ])
      if (sheet) stances.set(u.id, sheet)
      if (cheer) cheers.set(u.id, cheer)
    }),
    ...[...strips].map(async (path) => {
      const strip = await load(path).catch(() => null)
      if (strip) motions.set(path, strip)
    }),
    ...[...keys].map(async (key) => {
      atlases.set(key, await load(GATE_ART[key]))
    }),
    ...[...sheets].map(async (path) => {
      const art = await load(path).catch(() => null)
      if (art) splashes.set(path, art)
    }),
  ])
  // 可选图集失效时保留战场动作，跳过对应的立绘和慢镜头。
  for (const { ultimate } of plan.ultimates) {
    if (!splashes.has(ultimate.art.path)) ultimate.wide = true
  }
  for (const cue of [...plan.duets, ...plan.trios]) {
    if (cue.keys.some((key) => !splashes.has(GATE_ULTIMATE_ART[key].path))) cue.wide = true
  }
  const actors = new Map(
    tl.roster.map((u) => {
      const sprite = gateSprite(u)!
      return [u.id, costume(atlases.get(sprite.atlas)!, sprite)]
    }),
  )
  let world: World = null
  let disposed = false
  if (terrainModule) {
    void terrainModule
      .then((module) => {
        if (disposed || !module) return
        world = module.createWorld(terrain, landscape, horizon)
        redraw()
      })
      .catch(() => {
        world = null
      })
  }
  function lost() {
    world?.dispose()
    world = null
    redraw()
  }
  terrain.addEventListener('webglcontextlost', lost)
  function dispose() {
    disposed = true
    terrain.removeEventListener('webglcontextlost', lost)
    world?.dispose()
    world = null
  }
  // 固定阵位仅随画布尺寸改变。两翼援军移动期间依旧按战报时刻计算坐标。
  const layout = (w: number, h: number, ranks?: ReturnType<typeof summonRanks>) =>
    new Map(
      tl.roster.map((u) => [u.id, field ? duelPosition(u, w, h) : gatePosition(u, w, h, enemyRear, ranks)]),
    )
  let fixed: { w: number; h: number; positions: ReturnType<typeof layout> } | undefined
  function draw(
    c: Pen,
    w: number,
    h: number,
    t: number,
    state: BattleState,
    effects: BattleEffect[],
    mode: CloseupMode,
    speed: number,
    win: boolean,
  ) {
    const moment = gateMoment(plan, state, t, mode, speed)
    const { cast, warning, focus, cinematic, recent, contact: impact, combo, intro, slow } = moment
    const victory = win ? victoryAt(tl, t) : undefined
    const chief = bossMoment(plan.boss, state, t)
    const duet = duetAt(plan.duets, t)
    const blast = blastAt(plan.blasts, t)
    const trio = trioAt(plan.trios, t)
    const fast = speed > 2
    const phase = duelPhase(plan, t, fast)
    if (phase?.kind === 'mvp') {
      spotlight(c, w, h, phase.star, portrait ?? undefined, phase.p)
      return { renderer: world ? 'webgl' : 'layers', camera: 'mvp', phase }
    }
    const climax =
      chief && !fast && ['arrival', 'enrage', 'break', 'eased', 'fall'].includes(chief.phase)
        ? Math.sin(chief.p * Math.PI)
        : 0
    const ranks = summonRanks(plan.boss, t)
    if (!ranks && (fixed?.w !== w || fixed.h !== h)) fixed = { w, h, positions: layout(w, h) }
    const positions = ranks ? layout(w, h, ranks) : fixed!.positions
    const owner = tl.roster.find((u) => u.id === cast?.entry.actorId)
    const active = owner && positions.get(owner.id)
    const leap = cast?.leap
    const target = leap && positions.get(leap.hit.entry.targetId)
    const jump =
      leap && active && target && t >= leap.start && t < leap.end && state.units[cast.entry.actorId]?.alive
        ? leapPose(leap, t, active, target, w)
        : undefined
    const center = jump ? { x: jump.x, y: jump.feet } : active
    const color = owner ? PALETTE[owner.element] : '#ffdb90'
    const age = impact ? t - impact.at : Infinity
    const strength = clamp(1 - age / 155)
    const finish = chief?.phase === 'fall' && !fast ? Math.sin(Math.PI * chief.p) ** 2 : 0
    const destination =
      target ??
      (cast &&
        positions.get(
          cast.ultimate?.effects.find((e) => e.at === cast.slow?.hit)?.entry.targetId ??
            cast.targets[0]?.entry.targetId,
        ))
    const locked = !!(
      duet ||
      trio ||
      (chief && ['fall', 'arrival', 'break', 'enrage', 'eased', 'summon'].includes(chief.phase))
    )
    const lens = cameraAt(
      moment,
      t,
      speed,
      w,
      h,
      active,
      destination,
      jump,
      locked,
      climax * 0.07 + finish * 0.075,
      victory,
      field && owner?.side,
    )
    const { dx, dy, zoom } = lens
    if (world) {
      world.draw(
        w,
        h,
        dx,
        dy,
        zoom,
        center ? center.x / w : 0.5,
        center ? center.y / h : 0.5,
        color,
        focus + strength,
      )
    } else {
      // 景深分段随镜头偏移，地平线处连续。
      const depth = 1.05 + zoom
      const split = landscape.height * horizon
      const edge = h * (0.5 + (horizon - 0.5) * depth + dy)
      c.drawImage(
        landscape,
        0,
        0,
        landscape.width,
        split,
        w * (0.5 - depth / 2 + dx * 0.42),
        edge - h * depth * horizon,
        w * depth,
        h * depth * horizon + 1,
      )
      c.drawImage(
        landscape,
        0,
        split,
        landscape.width,
        landscape.height - split,
        w * (0.5 - depth / 2 + dx),
        edge,
        w * depth,
        h * depth * (1 - horizon),
      )
    }
    c.save()
    const shade = c.createLinearGradient(0, 0, 0, h)
    shade.addColorStop(0, '#14131e82')
    shade.addColorStop(0.2, '#13183208')
    shade.addColorStop(0.48, '#27162920')
    shade.addColorStop(1, '#170f1d7a')
    c.fillStyle = shade
    c.fillRect(0, 0, w, h)
    if (chief?.enraged || climax > 0 || chief?.warning) {
      const aura = c.createLinearGradient(0, 0, 0, h * 0.68)
      aura.addColorStop(0, chief?.enraged ? '#b5263277' : '#0c0c3296')
      aura.addColorStop(1, '#0a0b1f00')
      c.save()
      c.globalAlpha *= chief?.phase === 'fall' ? 1 - chief.p : chief?.enraged || chief?.warning ? 1 : climax
      c.fillStyle = aura
      c.fillRect(0, 0, w, h)
      c.restore()
    }
    if (focus > 0) {
      c.fillStyle = 'rgba(9,8,25,' + focus * 0.26 + ')'
      c.fillRect(0, 0, w, h)
    }
    if (finish > 0) {
      const shadow = c.createRadialGradient(w * 0.5, h * 0.32, 0, w * 0.5, h * 0.32, h * 0.56)
      shadow.addColorStop(0, '#0e0a2500')
      shadow.addColorStop(1, '#09061eb3')
      c.save()
      c.globalAlpha = finish
      c.fillStyle = shadow
      c.fillRect(0, 0, w, h)
      c.restore()
    }
    if (field) duelAtmosphere(c, field, w, h, t, fast)
    else if (dungeon) dungeonWeather(c, dungeon, w, h, t, fast)
    else if (setting && setting !== 'gate') chapterWeather(c, setting, w, h, t, fast)
    else
      for (let i = 0; i < (fast ? 16 : 46); i++) {
        const x = ((i * 0.618 + t * 0.000013) % 1) * w
        const y = (1 - ((i * 0.397 + t * 0.00004) % 1)) * h
        c.fillStyle = i % 4 === 0 ? '#fff1b9bc' : '#ffdf8d92'
        c.fillRect(x, y, (i % 3) + 0.5, 1.5)
      }
    if (victory !== undefined) {
      drawVictory(c, w, h, victory, fast, celebratingTeam(tl, state), positions, actors, stances, cheers)
      c.restore()
      return { renderer: world ? 'webgl' : 'layers', camera: lens.mode, victory }
    }
    if (dungeon) dungeonName(c, dungeon, w)
    if (chief?.atlas === 'watcher') gazeField(c, chief, w, h, t, fast)
    const lane = warning?.telegraph?.column
    if (lane !== undefined) {
      const x = w * (0.5 + (lane - 1) * 0.306)
      c.save()
      c.fillStyle = 'rgba(240,67,20,' + (0.16 + 0.06 * Math.sin(t * 0.012)) + ')'
      c.beginPath()
      c.moveTo(x - w * 0.085, h * 0.46)
      c.lineTo(x + w * 0.085, h * 0.46)
      c.lineTo(x + w * 0.147, h)
      c.lineTo(x - w * 0.147, h)
      c.closePath()
      c.fill()
      c.setLineDash([7, 5])
      c.lineDashOffset = -t * 0.033
      c.lineWidth = 2
      c.strokeStyle = '#ffcf70'
      c.stroke()
      c.restore()
    }
    if (warning?.telegraph?.scope === 'rear') {
      // 越阵仅预告后排范围，具体承受者等实际事件发生后再亮起。
      c.save()
      const top = Math.min(
        ...tl.roster
          .filter((u) => u.side === 'ally' && u.slot >= 3 && state.units[u.id]?.visible)
          .map((u) => positions.get(u.id)!.minTop),
      )
      if (Number.isFinite(top)) {
        c.fillStyle = 'rgba(240,67,20,' + (0.14 + 0.05 * Math.sin(t * 0.012)) + ')'
        c.fillRect(0, top, w, h - top)
        c.strokeStyle = '#ffdc90'
        c.lineWidth = 2
        c.setLineDash([8, 5])
        c.lineDashOffset = -t * 0.033
        c.strokeRect(2, top, w - 4, h - top - 4)
      }
      c.restore()
    }
    // 人物、飞行物和落点使用同一个镜头，名牌只随锚点平移，字幕与操作区保持固定。
    c.save()
    c.translate(lens.left, lens.top)
    c.scale(lens.scale, lens.scale)
    const byId = (id: string) => {
      const point = positions.get(id)
      return point && { x: point.x, y: point.y - point.height * 0.53 }
    }
    // 跳斩回撤时，反伤跟随当前帧的人物位置。
    const centers = new Map<string, { x: number; y: number }>()
    const traces = tracesAt(plan.strikes, t, fast)
    for (const { hit, age } of traces) {
      const pos = positions.get(hit.target.id)
      if (pos && state.units[hit.target.id]?.visible) groundTrace(c, hit, pos, age, fast)
    }
    const shot = cast && weaponShot(cast)
    const weaponSheet = cast?.weapon?.path && motions.get(cast.weapon.path)
    let releasePoint: ReturnType<typeof techniqueOrigin> | undefined
    const units = tl.roster
      .filter((u) => state.units[u.id]?.visible)
      .sort((a, b) => {
        if (jump && (a === owner || b === owner)) return Number(a === owner) - Number(b === owner)
        return positions.get(a.id)!.y - positions.get(b.id)!.y
      })
    for (const u of units) {
      const st = state.units[u.id]
      const death = st.deathAt === undefined ? 0 : clamp((t - st.deathAt) / 320)
      if (death >= 1) continue
      const { sprite, image } = actors.get(u.id)!
      const pos = positions.get(u.id)!
      const isActor = cast && owner === u
      const pose = isActor ? jump : undefined
      const ally = u.side === 'ally'
      const boss = !!u.mechanic
      const moment = chief?.actor.id === u.id ? chief : undefined
      const hitEvent = recent.find((ev) => t - ev.at < 255 && plan.contacts.get(ev.at)?.target === u)
      const hit = hitEvent && plan.contacts.get(hitEvent.at)
      const source = hit && byId(hit.actor.id)
      const kick = hit && source && !death && !pose ? staggerAt(hit, source, byId(u.id)!, t, fast) : undefined
      const hurt = kick && kick.frame < 4
      const ranged = isActor && shot && !hurt && !death ? shotPose(shot, cast, t) : undefined
      const attack = ranged && !ranged.rest && weaponSheet
      const contact = isActor ? cast.contact : 0
      const recovery = isActor ? clamp((cast.end - t) / Math.max(1, cast.end - contact)) : 0
      const windup = isActor ? clamp((t - cast.at) / Math.max(1, contact - cast.at)) : 0
      const launch = isActor && leap ? 0 : Math.sin((Math.PI / 2) * clamp((windup - 0.5) * 2)) * recovery
      const attacking = windup > 0.67 && recovery > 0.22
      const frame = hurt || death ? 3 : attacking ? 2 : (isActor && windup < 0.67) || st.warning ? 1 : 0
      const special = isActor ? cast.ultimate?.technique : undefined
      const motion = isActor ? cast.ultimate?.motion : undefined
      const techniques = motion && motions.get(gateMotionPath(motion))
      const dedicated = motion && techniques && !hurt && !death && (!leap || t < leap.start)
      const stance = moment && bossPose(moment, frame, !!fracture)
      // 普通远程出手和受击仍用本人的起势与落地姿态。腾空和终结技优先用独立出招帧。
      const teamSheet = !pose && !dedicated && !st.warning && stances.get(u.id)
      const joined = trio?.actors.includes(u) && !cast
      const rush = joined && !fast && !death ? trioRush(trio!, u, t, (id) => positions.get(id)!) : undefined
      const linked = joined || (duet && (duet.cue.actor === u || duet.cue.partner === u))
      const link = joined ? (rush ? 1 : 0) : linked ? duet!.p : undefined
      const resting = teamSheet ? ensemblePose(u.slot, sprite.style, t, plan.arrival, speed, link) : undefined
      const facing = u.mirror && !pose && !dedicated && cheers.get(u.id)
      const sheet =
        attack ||
        facing ||
        teamSheet ||
        (stance?.extra && fracture ? fracture : dedicated ? techniques : image)
      const src =
        attack && ranged
          ? gateAttackFrame(ranged.frame)
          : facing
            ? gateVictoryFrame(hurt || death || attacking || resting?.frame === 0 ? 0 : 2)
            : resting
              ? gateStanceFrame(
                  hurt || death
                    ? 0
                    : ranged
                      ? ranged.stance
                      : isActor && !linked
                        ? attacking
                          ? 1
                          : recovery > 0.22
                            ? 0
                            : 2
                        : resting.frame,
                )
              : dedicated && cast
                ? gateTechniqueFrame(motion, leap ? 0 : techniquePose(motion, t, cast.at, contact, cast.end))
                : gateFrame(sprite, stance?.frame ?? frame)
      const breath = Math.sin(t * (boss ? 0.0031 : 0.0047) + u.slot * 2.3)
      const scale =
        1 + (isActor ? focus * (leap ? 0.1 : 0.2) : 0) + launch * 0.065 - (pose?.reach ?? 0) * 0.06
      const size = Math.min(pos.size * scale, pos.minTop && !pose ? pos.y - pos.minTop - 1 : Infinity)
      const height = (size * src.h) / src.w
      const entry = resting || field ? 0 : (1 - clamp(t / 255)) ** 2
      const travel = phase && duelTravel(u, phase)
      const stagger =
        moment?.phase === 'break' && !fast ? Math.sin(moment.p * 21) * (1 - moment.p) * size * 0.043 : 0
      const retreatStep = field && !fast ? death * death : 0
      const x =
        (pose?.x ?? pos.x) +
        (kick?.x ?? 0) +
        stagger +
        (rush?.x ?? 0) +
        (resting?.x ?? 0) * size +
        ((u.slot % 3) - 1) * size * 0.16 * retreatStep
      const advance = ally ? (u.slot < 3 ? 0.39 : 0.13) : boss ? 0.045 : 0.22
      const ground =
        pose?.ground ??
        pos.y +
          (kick?.y ?? 0) +
          (ally ? 1 : -1) * (-(ranged?.advance ?? launch * advance) * pos.height + entry * 22)
      // 援军落脚不能冲到自己的血条下方。攻击姿势和飞行轨迹仍按行动时刻绘制。
      const groundLimit = ranks && !ally && !boss ? Math.min(pos.y, ground) : ground
      const feet =
        (pos.minTop && !pose ? Math.max(groundLimit, pos.minTop + height + 1) : groundLimit) + (rush?.y ?? 0)
      const arrival = moment?.phase === 'arrival' && !fast ? moment.p : 1
      const drop =
        height *
        (0.19 * (1 - clamp(arrival / 0.43) ** 2) - 0.04 * Math.sin(Math.PI * clamp((arrival - 0.43) / 0.29)))
      const lift = resting
        ? Math.min(resting.lift * size, pos.minTop && !rush ? Math.max(0, feet - pos.minTop - height) : Infinity)
        : 0
      const y = pose
        ? pose.feet
        : feet +
          Math.round((resting?.breath ?? breath) * (boss ? 4 : 1)) -
          (boss ? 2 : 0) -
          drop -
          lift +
          (travel?.dy ?? 0) * size
      centers.set(u.id, { x, y: y - height * 0.5 })
      if (special) releasePoint = techniqueOrigin(special, x, y, size)
      c.save()
      c.globalAlpha =
        moment && !fast ? clamp(arrival * 4) : (resting?.alpha ?? 1) * (1 - death) * (travel?.alpha ?? 1)
      if (field) {
        const tint = ally ? '#71ecf3' : duelThemes[field].color
        ring(c, x, feet, size * 0.38, size * 0.069, tint + (isActor ? 'e0' : '75'), 1.5)
        if (u.mirror) glow(c, x, y - height * 0.49, size * 0.66, tint, 0.36)
      }
      const radius = (size * (boss ? 0.39 : 0.41)) / (1 + (pose?.lift ?? 0) / size)
      const shadow = c.createRadialGradient(x, feet, 0, x, feet, radius)
      shadow.addColorStop(0, '#150c1faa')
      shadow.addColorStop(1, '#150c1f00')
      c.fillStyle = shadow
      c.save()
      c.translate(x, feet)
      c.scale(1, 0.23)
      c.translate(-x, -feet)
      c.beginPath()
      c.arc(x, feet, radius, 0, TAU)
      c.fill()
      c.restore()
      if (moment) bossBackdrop(c, moment, x, y, size, t, fast)
      if (resting && resting.land < 1) landing(c, x, feet, size, resting.land, PALETTE[u.element])
      const summoned = chief?.phase === 'summon' && chief.cue?.event.entry.targetId === u.id
      if (summoned) {
        const source = positions.get(chief.actor.id)!
        const side = pos.x < source.x ? -1 : 1
        const summon = chief.atlas === 'weaver' ? weaveSummon : drawSummon
        summon(
          c,
          { x: source.x + side * source.size * 0.32, y: source.y - source.height * 0.51 },
          { x, y: feet },
          size,
          chief.p,
          fast,
        )
        c.save()
        c.globalAlpha *= clamp((chief.p - 0.08) * 2)
        c.beginPath()
        c.rect(x - size, y - height, size * 2, height)
        c.clip()
        c.translate(0, height * (1 - clamp((chief.p - 0.08) / 0.75)) ** 2)
      }
      if (isActor && cast.ultimate && intro === undefined) {
        const channel = (t - cast.at) / (cast.end - cast.at)
        ultimateChannel(c, special ?? cast.ultimate.style, x, y, size, channel)
      }
      if (!boss && (isActor || st.warning)) {
        const tint = st.warning ? '#ff8e36' : color
        glow(c, x, y - height / 2, height * 0.72, tint, 0.42)
        const baseX = pose ? pos.x : x
        const baseY = pose ? pos.y : feet
        ring(c, baseX, baseY, size * 0.42, height * 0.093, tint, 2)
        ring(c, baseX, baseY, size * 0.48, height * 0.113, tint + '88')
      }
      c.imageSmoothingEnabled = false
      if (pose && leap && target) {
        const extra = sprite.leapSheet && leapSheet
        // 没有单独跳斩图集的普攻用本人蹲伏、迎风、起势、落地帧，避免腾空时服饰变色。
        const basic = !weaponSheet && !techniques && !extra && stances.get(u.id)
        const drawPose = (p: typeof pose, px: number, py: number, opacity: number, time: number) => {
          const rest = weaponSheet ? transitionFrame(leap, time) : undefined
          const landing = rest !== undefined && stances.get(u.id)
          const rect =
            landing && rest !== undefined
              ? gateStanceFrame(rest)
              : weaponSheet
                ? gateAttackFrame(p.frame)
                : motion && techniques
                  ? gateTechniqueFrame(motion, p.frame)
                  : extra
                    ? gateLeapFrame(leap.style, p.frame)
                    : basic
                      ? gateStanceFrame(p.frame === 1 ? 3 : p.frame === 2 ? 1 : 0)
                      : gateFrame(sprite, p.frame === 0 || p.frame === 3 ? 1 : 2)
          c.save()
          c.globalAlpha *= opacity
          c.translate(Math.round(px), Math.round(py))
          c.scale(p.facing, 1)
          if (basic) c.rotate(p.frame === 2 ? 0.16 : p.frame === 1 ? -0.09 : 0)
          c.drawImage(
            landing || weaponSheet || techniques || extra || basic || image,
            rect.x,
            rect.y,
            rect.w,
            rect.h,
            -Math.round(size / 2),
            -Math.round(height),
            Math.round(size),
            Math.round(height),
          )
          c.restore()
        }
        if (speed <= 2 && t > leap.takeoff && t < leap.hit.at + 42) {
          for (const delay of leap.heavy ? [72, 48, 24] : [46, 23]) {
            if (t - delay <= leap.takeoff) continue
            const echo = leapPose(leap, t - delay, pos, target, w)
            drawPose(echo, echo.x, echo.feet, 0.27 - delay * 0.0028, t - delay)
          }
        }
        drawPose(pose, x, y, 1, t)
      } else if (attack) {
        const aim = shot && byId(shot.target)
        c.save()
        c.translate(Math.round(x), Math.round(y))
        c.scale(aim && aim.x < x ? -1 : 1, 1)
        c.drawImage(attack, src.x, src.y, src.w, src.h, -size / 2, -height, size, height)
        c.restore()
      } else if (retreatStep) {
        // 只在实际死亡事件后后撤。退场光点按本人的颜色散开，收尾时不再把已退场者画回来。
        c.save()
        c.translate(x, y + height * retreatStep * (ally ? 0.34 : -0.34))
        c.rotate((ally ? -1 : 1) * death * 0.18)
        c.drawImage(sheet, src.x, src.y, src.w, src.h, -size / 2, -height, size, height)
        c.restore()
      } else if (death && !boss && !fast) {
        disperse(c, sheet, src, x, y, size, height, death)
      } else if (moment?.phase === 'fall' && !fast && moment.p > 0.2) {
        if (setting && setting !== 'gate' && setting !== 'ravine')
          chapterFall(c, setting, sheet, src, x, y, size, height, moment.p)
        else collapse(c, sheet, src, x, y, size, height, moment.p)
      } else
        c.drawImage(
          sheet,
          src.x,
          src.y,
          src.w,
          src.h,
          Math.round(x - size / 2),
          Math.round(y - height),
          Math.round(size),
          Math.round(height),
        )
      if (summoned) c.restore()
      if (moment) bossFront(c, moment, x, y, size, t, fast)
      if (moment?.phase === 'regen') drawRegen(c, x + size * 0.017, y - height * 0.396, size, moment.p, fast)
      if (st.shield && st.shield > 0 && !boss) {
        shield(c, x - size * 0.26, y - height * 0.61, size * 0.165, t, false)
      }
      c.restore()
      if (death && !boss)
        burst(c, x, y - height / 2, death, field ? PALETTE[u.element] : '#ffdda4', size * 0.53)
    }
    if (owner && cast && active) {
      const origin = byId(owner.id)!
      const heavy = !!cast.entry.charge?.spent
      for (const hit of cast.ultimate?.effects ?? cast.targets) {
        // 引爆有自己的轨迹，不再补一发飞行物
        if (leap?.hit === hit || cast.entry.bossCue === 'release' || hit.entry.detonate) continue
        const target = byId(hit.entry.targetId)
        if (!target) continue
        const bolt = missile(cast.weapon?.kind, hit.entry)
        const start = bolt ? launchAt(bolt, cast.at, hit.at) : Math.max(cast.at, hit.at - (heavy ? 320 : 205))
        if (t >= start && t < hit.at) {
          const sprite = actors.get(owner.id)!.sprite
          const p = (t - start) / (hit.at - start)
          if (bolt) {
            weaponFlight(c, bolt, centers.get(owner.id) ?? origin, target, active.size, p, color, fast)
          } else if (cast.ultimate?.technique) {
            if (speed <= 2 && releasePoint)
              techniqueFlight(
                c,
                cast.ultimate.technique,
                hit.entry.actorId === owner.id
                  ? releasePoint
                  : (centers.get(hit.entry.actorId) ?? releasePoint),
                target,
                hit.at - t,
                hit.entry.kind,
              )
          } else if (owner.side === 'enemy' && hit.entry.kind === 'damage' && dungeon) {
            dungeonBolt(c, dungeon, origin, target, p)
          } else if (owner.side === 'enemy' && hit.entry.kind === 'damage' && setting && setting !== 'gate') {
            chapterAttack(c, setting, sprite.style, origin, target, p)
          } else if (sprite.projectile && hit.entry.kind === 'damage') {
            projectile(c, sprite.projectile, origin, target, p, color, heavy)
          } else {
            flourish(c, sprite.style, origin, target, p, color, heavy)
          }
        }
      }
    }

    c.save()
    c.beginPath()
    c.rect(0, hasBoss ? 93 : 75, w, h)
    c.clip()
    if (chief?.phase === 'thorns' && chief.cue) {
      const root = centers.get(chief.actor.id)
      const target = centers.get(chief.cue.event.entry.targetId)
      if (root && target) briar(c, root, target, chief.p, true)
    }
    if (chief?.impacts.length) {
      const origin = centers.get(chief.actor.id)
      const beam = chief.atlas === 'watcher' ? gazeHit : thunderHit
      for (const hit of chief.impacts) {
        const target = centers.get(hit.entry.targetId)
        if (origin && target) beam(c, chief, origin, target, t - hit.at, fast)
      }
    }
    if (duet) partnerTrails(c, duet.cue, duet.p, centers, fast)
    // 余光可以跨越行动边界，每个受击者或受益者均使用自己的事件时刻。
    for (let i = startedCount(plan.ultimates, t) - 1; i >= 0; i--) {
      const action = plan.ultimates[i]
      if (action.end + 520 < t) break
      for (const hit of action.ultimate.effects) {
        if (hit.at > t) break
        if (hit.entry.absorbed) continue
        const point = positions.get(hit.entry.targetId)
        if (!point) continue
        const radius = hit.entry.kind === 'damage' ? Math.min(w * 0.207, point.height * 0.54) : w * 0.112
        const impactArgs = [
          hit.entry.kind,
          point.x,
          point.y - point.height * 0.53,
          radius,
          t - hit.at,
          speed > 2,
        ] as const
        if (action.ultimate.technique) techniqueImpact(c, action.ultimate.technique, ...impactArgs)
        else ultimateImpact(c, action.ultimate.style, ...impactArgs)
      }
    }
    for (const ev of recent) {
      barrier(c, ev.entry, centers, t - ev.at, fast)
      const unit = centers.get(ev.entry.targetId)
      if (ev.entry.condition && unit && state.units[ev.entry.targetId]?.alive)
        conditionPulse(c, ev.entry.condition, unit, t - ev.at, fast)
      const hit = plan.contacts.get(ev.at)
      if (!hit) continue
      const dest = centers.get(hit.target.id)
      if (dest) {
        if (state.units[hit.target.id]?.alive) elementalImpact(c, hit, dest, t - hit.at, fast)
        strike(c, hit, dest, t, fast)
      }
    }
    if (trio) drawTrio(c, trio, t, centers, (id) => positions.get(id)!.size, fast)
    if (blast) drawBlast(c, blast, t, centers, positions.get(blast.target.id)!.size, fast)
    c.restore()
    for (const { entry: e, at } of recent) {
      const dest = byId(e.targetId)
      if (!dest || e.bossCue === 'regen') continue
      const p = (t - at) / 420
      const heal = e.kind === 'heal'
      if (
        p < 1 &&
        (heal || (e.kind === 'damage' && !plan.contacts.has(at)) || e.kind === 'shield') &&
        e.amount > 0
      ) {
        const tint = heal
          ? '#74ffc4'
          : e.shieldState?.broken
            ? '#ffe092'
            : e.absorbed || e.kind === 'shield'
              ? '#9be0ff'
              : '#ff976b'
        burst(c, dest.x, dest.y, p, tint, e.shieldState?.broken ? 66 : 32, heal)
      }
      if (e.shieldState?.broken && e.targetId !== plan.boss?.actor.id)
        label(c, '破盾', dest.x, dest.y + 29, '#ffdd80', 16)
      if (e.kind === 'interrupt') label(c, '打断', dest.x, dest.y, '#ffd488', 16)
    }
    if (jump && leap && target && active && !cast?.ultimate?.technique) {
      const contact = { x: target.x, y: target.y - target.height * 0.53 }
      meleeStrike(c, leap.style, contact, jump.facing, active.size, t - leap.hit.at, leap.heavy)
    }
    c.restore()
    const screen = (point: { x: number; y: number }) => ({
      x: point.x * lens.scale + lens.left,
      y: point.y * lens.scale + lens.top,
    })
    if (lens.pulse && destination)
      impactFocus(
        c,
        w,
        h,
        screen({ x: destination.x, y: destination.y - destination.height * 0.53 }),
        lens.pulse,
        color,
      )
    // 姓名、蓄力、生命同一套阵位锚点，镜头推近也保留可读字号。
    for (const u of units) {
      const st = state.units[u.id]
      if (st.deathAt !== undefined || phase?.kind === 'defeat' || phase?.kind === 'faceoff') continue
      const { x, y } = screen(positions.get(u.id)!)
      const anchor = centers.get(u.id)
      if (st.conditions && anchor) {
        const point = screen(anchor)
        const margin = st.conditions.length * 8.5 + 3
        conditionBadges(
          c,
          st.conditions,
          Math.min(w - margin, Math.max(margin, point.x)),
          Math.max(hasBoss ? 112 : 89, point.y - positions.get(u.id)!.height * lens.scale * 0.35),
          t,
          fast,
        )
      }
      const hp = tweenedHp(st, t) / st.maxHp
      if (u.mechanic) {
        const bar = w * 0.71
        if (chief?.phase !== 'arrival' || fast)
          label(
            c,
            chief?.eased ? `${u.name} · ${EASED_TITLES[u.mechanic]}` : chief?.enraged ? u.name + ' · 狂暴' : u.name,
            w / 2,
            23,
            chief?.eased ? '#9ff0ff' : chief?.enraged ? '#ffb493' : '#ffebbd',
            16,
          )
        c.fillStyle = '#1b131a'
        c.fillRect(w / 2 - bar / 2 - 2, 46, bar + 4, 9)
        c.strokeStyle = '#e5bd71'
        c.lineWidth = 1
        c.strokeRect(w / 2 - bar / 2 - 2, 46, bar + 4, 9)
        c.fillStyle = '#e25338'
        c.fillRect(w / 2 - bar / 2, 48, bar * hp, 5)
        if (chief?.phase === 'regen') {
          const start = st.hpFrom / st.maxHp
          c.fillStyle = '#75ffcb'
          c.fillRect(w / 2 - bar / 2 + bar * start, 48, bar * (hp - start), 5)
        }
        c.fillStyle = '#ffad7f'
        c.fillRect(w / 2 - bar / 2, 48, bar * hp, 1)
        if (st.shield) {
          c.fillStyle = '#ffcd71'
          c.fillRect(w / 2 - bar / 2, 56, bar * clamp(st.shield / st.maxHp), 3)
        }
        continue
      }
      const width = Math.min(55, w * 0.145)
      c.fillStyle = '#18131bd8'
      c.fillRect(x - width / 2 - 1, y, width + 2, 6)
      c.fillStyle = u.side === 'ally' ? '#82eab5' : '#ff8660'
      c.fillRect(x - width / 2, y + 1, width * hp, 4)
      if (st.shield) {
        c.fillStyle = '#93deff'
        c.fillRect(x - width / 2, y - 2, width * clamp(st.shield / st.maxHp), 2)
      }
      c.save()
      for (let i = 0; i < st.chargeMax; i++) {
        const px = x + (i - (st.chargeMax - 1) / 2) * 9
        c.fillStyle = i < st.charge ? '#fff8ab' : '#322631'
        c.strokeStyle = i < st.charge ? '#ffb039' : '#a48d77'
        if (st.charge === st.chargeMax) glow(c, px, y + 11, 7, '#ffbe41', 0.92)
        c.beginPath()
        c.arc(px, y + 11, 2.45, 0, TAU)
        c.fill()
        c.lineWidth = 0.9
        c.stroke()
      }
      c.restore()
      const name = u.name
      const size = Math.min(12, Math.floor((w * 0.29 - 4) / name.length))
      c.fillStyle = '#21191ab5'
      c.fillRect(x - (name.length * size + 10) / 2, y + 16, name.length * size + 10, 17)
      label(c, name, x, y + 25, owner === u ? '#ffe087' : '#fff3d8', size)
    }
    // 同一目标同时出现吸收与溢出伤害时，从首行往下排，避开顶部技能栏。
    const floats = new Map<string, number>()
    for (const e of effects) {
      if (!e.kind.startsWith('float-') || e.value <= 0) continue
      const pt = positions.get(e.targetId)
      if (!pt) continue
      const [prefix, tint] =
        e.kind === 'float-heal'
          ? ['+', '#85ffd0']
          : e.kind === 'float-absorb'
            ? ['吸收 ', '#b0edff']
            : e.kind === 'float-crit'
              ? ['暴击 ', '#ffe278']
              : e.kind === 'float-blast'
              ? ['引爆 ', '#ffb0a0']
              : e.kind === 'float-blast-absorb'
              ? ['引爆 · 吸收 ', '#b0edff']
              : e.kind === 'float-chain'
              ? ['连携 ', '#ffd98a']
              : e.kind === 'float-trio'
              ? ['合击 ', '#ffe9a6']
              : e.kind === 'float-shield'
                ? ['盾 ', '#89d9ff']
                : ['−', '#fff6e9']
      const anchor = screen(pt)
      const py = Math.max(
        floats.get(e.targetId) ?? (pt.minTop ? pt.minTop + 10 : hasBoss ? 108 : 88),
        anchor.y - pt.height * lens.scale * 0.8 - 18 * e.progress,
      )
      floats.set(e.targetId, py + 20)
      const bossFloat = e.targetId === plan.boss?.actor.id
      const floatX = bossFloat && !ranks?.flanks ? anchor.x - w * 0.248 : anchor.x
      const text = prefix + Math.round(e.value)
      const blastFloat = e.kind === 'float-blast' || e.kind === 'float-blast-absorb' || e.kind === 'float-trio'
      const fontSize =
        blastFloat || e.kind === 'float-crit' ? (blastFloat ? 24 : 21) + (fast ? 0 : Math.round(5 * (1 - clamp(e.progress * 6)))) : 15
      const size = Math.min(fontSize, Math.floor((w * (bossFloat ? 0.5 : 0.4)) / text.length))
      const margin = size * text.length * 0.5 + 4
      c.save()
      c.globalAlpha = 1 - e.progress ** 3
      label(c, text, Math.max(margin, Math.min(w - margin, floatX)), py, tint, size)
      c.restore()
    }
    if (combo && intro === undefined && chief?.phase !== 'fall') comboLabel(c, combo, t, w, h, fast)
    const link = recent.find(
      ({ entry: e, at }) => (e.bond || ((e.detonate || e.trio) && e.kind === 'tactic') || (e.chain && e.kind === 'followup')) && (!cast || at >= cast.at),
    )
    const caption = link?.entry.bond
      ? '羁绊 · ' + link.entry.bond.name
      : link?.entry.trio
      ? '合击 · ' + TRIOS[link.entry.trio].name
      : link?.entry.chain
        ? `${ARCHETYPES[link.entry.chain].name}连携 · ${tl.roster.find((u) => u.id === link.entry.actorId)?.name}`
        : link && plan.blasts.find((b) => b.at === link.at)?.caption
    const line =
      (chief?.phase === 'summon' ||
      chief?.phase === 'regen' ||
      chief?.phase === 'thorns' ||
      chief?.phase === 'armor' ||
      chief?.phase === 'eased' ||
      chief?.phase === 'restored' ||
      chief?.phase === 'fall'
        ? chief.cue?.event.entry.text
        : undefined) ??
      warning?.text ??
      (caption
        ? caption
        : cast?.entry.skill && owner
          ? (field ? (owner.side === 'ally' ? '我方  ' : duelThemes[field].foe + '  ') : '') +
            owner.name +
            '  ·  ' +
            cast.entry.skill.name
          : '')
    if (line) {
      const size = Math.min(cinematic ? 17 : 14, Math.floor((w - 24) / line.length))
      // 中线留给接敌轨迹。栏位固定，前后两招不会上下跳动。
      const bandY = hasBoss ? 79 : 60
      const band = c.createLinearGradient(0, 0, w, 0)
      const base = warning ? '#651e11ee' : '#180f17df'
      band.addColorStop(0, '#100d1300')
      band.addColorStop(0.2, base)
      band.addColorStop(0.8, base)
      band.addColorStop(1, '#100d1300')
      c.fillStyle = band
      c.fillRect(0, bandY - 15, w, 30)
      c.fillStyle = (warning ? '#ff9755' : '#fdd484') + 'b5'
      c.fillRect(w * 0.27, bandY + 14, w * 0.46, 1)
      const tint = field && owner ? (owner.side === 'ally' ? '#71ecf3' : duelThemes[field].color) : '#ffedc2'
      label(c, line, w / 2, bandY, warning ? '#ffcf88' : tint, size)
    }
    if (chief) bossTitle(c, chief, w, h, fast)
    const pairShot =
      duet && fullDuet(duet.cue, mode, speed) && !warning && intro === undefined && chief?.phase !== 'fall'
    if (duet && pairShot) drawDuet(c, duet.cue, duet.p, w, h, splashes)
    const splash = intro === undefined ? undefined : cast?.ultimate
    if (splash && intro !== undefined) {
      drawCutin(c, w, h, splash, intro, splashes.get(splash.art.path))
      if (field)
        label(
          c,
          splash.actor.side === 'ally' ? '我方' : duelThemes[field].foe,
          w / 2,
          61,
          splash.actor.side === 'ally' ? '#71ecf3' : duelThemes[field].color,
          16,
        )
    }
    const trioShot = trio && t < trio.cut && fullTrio(trio, mode, speed)
    if (trio && trioShot) drawTrioCutin(c, trio, t, w, h, splashes)
    if (field && phase?.kind === 'faceoff') faceoff(c, field, w, h, phase.p)
    if (phase?.kind === 'defeat') retreat(c, w, h, phase.p, tl.roster, positions)
    c.restore()
    return {
      renderer: world ? 'webgl' : 'layers',
      camera: lens.mode,
      phase,
      camp: field && owner?.side,
      slow: !!slow && !locked,
      intro: splash?.actor.id,
      boss: chief,
      impact,
      weapon: jump || (shot && t >= shot.at && t < shot.hit) ? cast?.weapon?.kind : undefined,
      element: traces[0]?.age < 300 ? traces[0].hit.actor.element : undefined,
      conditions: units.flatMap((u) => state.units[u.id].conditions ?? []).join(' '),
      combo: combo?.combo,
      bond: duet?.cue.name,
      blast: blast?.archetype,
      trio: trio && (trioShot ? 'cutin' : 'strike'),
      duo: pairShot && duet && duet.p < 0.76,
    }
  }
  return { draw, dispose, plan }
}
