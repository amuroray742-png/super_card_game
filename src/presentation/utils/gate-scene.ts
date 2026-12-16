import type { CloseupMode } from '../../core/model/types.ts'
import { GATE_ART, gateFrame, gateSprite } from '../../core/config/art.ts'
import { tweenedHp, type BattleState, type BattleEffect, type BattleTimeline } from './battle-timeline.ts'
import { directGate, gatePosition, gateMoment } from './gate-director.ts'
import { PALETTE, burst, clamp, flourish, glow, label, ring, shield, TAU } from './gate-effects.ts'

type Pen = CanvasRenderingContext2D
type World = ReturnType<typeof import('./gate-world.ts').createWorld>

async function load(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}

/** 三层都用同一时刻。WebGL 不可用、上下文丢失或设备内存有限时保留可观战的二维场景。 */
export async function prepareGate(tl: BattleTimeline, terrain: HTMLCanvasElement, redraw: () => void) {
  const plan = directGate(tl)
  const atlases = new Map<string, HTMLImageElement>()
  const keys = new Set(tl.roster.map((u) => gateSprite(u)!.atlas))
  const [landscape] = await Promise.all([
    load(GATE_ART.gate),
    ...[...keys].map(async (key) => {
      atlases.set(key, await load(GATE_ART[key]))
    }),
  ])
  let world: World = null
  let disposed = false
  const device = navigator as Navigator & { deviceMemory?: number }
  if ((device.deviceMemory ?? 4) > 2 && typeof WebGL2RenderingContext !== 'undefined') {
    void import('./gate-world.ts')
      .then(({ createWorld }) => {
        if (disposed) return
        world = createWorld(terrain, landscape)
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
    const { cast, warning, focus, zoom: push, cinematic, recent } = gateMoment(plan, state, t, mode, speed)
    const positions = new Map(tl.roster.map((u) => [u.id, gatePosition(u, w, h)]))
    const owner = tl.roster.find((u) => u.id === cast?.entry.actorId)
    const active = owner && positions.get(owner.id)
    const color = owner ? PALETTE[owner.element] : '#ffdb90'
    const impact = recent.find((ev) => ev.entry.kind === 'damage' && ev.entry.amount > 0)
    const age = impact ? t - impact.at : Infinity
    const strength = clamp(1 - age / 155)
    const quake =
      speed > 2 || !impact ? 0 : strength * (impact.entry.crit ? 4 : cast?.entry.charge?.spent ? 2.5 : 0.6)
    const dx = (active ? focus * (0.5 - active.x / w) * 0.072 : 0) + (Math.sin(t * 0.113) * quake) / w
    const dy = (active ? focus * (0.5 - active.y / h) * 0.06 : 0) + (Math.cos(t * 0.097) * quake) / h
    const zoom = push * 0.079
    if (world) {
      world.draw(
        w,
        h,
        dx,
        dy,
        zoom,
        active ? active.x / w : 0.5,
        active ? active.y / h : 0.5,
        color,
        focus + strength,
      )
    } else {
      // 景深分段随镜头偏移，地平线处连续。
      const depth = 1.05 + zoom
      const split = landscape.height * 0.429
      const edge = h * (0.5 - 0.071 * depth + dy)
      c.drawImage(
        landscape,
        0,
        0,
        landscape.width,
        split,
        w * (0.5 - depth / 2 + dx * 0.42),
        edge - h * depth * 0.429,
        w * depth,
        h * depth * 0.429 + 1,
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
        h * depth * 0.571,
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
    if (focus > 0) {
      c.fillStyle = 'rgba(9,8,25,' + focus * 0.26 + ')'
      c.fillRect(0, 0, w, h)
    }
    for (let i = 0; i < 46; i++) {
      const x = ((i * 0.618 + t * 0.000013) % 1) * w
      const y = (1 - ((i * 0.397 + t * 0.00004) % 1)) * h
      c.fillStyle = i % 4 === 0 ? '#fff1b9bc' : '#ffdf8d92'
      c.fillRect(x, y, (i % 3) + 0.5, 1.5)
    }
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
    const byId = (id: string) => {
      const point = positions.get(id)
      return point && { x: point.x, y: point.y - point.height * 0.53 }
    }
    const units = tl.roster
      .filter((u) => state.units[u.id]?.visible)
      .sort((a, b) => positions.get(a.id)!.y - positions.get(b.id)!.y)
    for (const u of units) {
      const st = state.units[u.id]
      const death = st.deathAt === undefined ? 0 : clamp((t - st.deathAt) / 320)
      if (death >= 1) continue
      const sprite = gateSprite(u)!
      const pos = positions.get(u.id)!
      const isActor = cast && owner === u
      const ally = u.side === 'ally'
      const boss = !!u.mechanic
      const hurt = effects.find((e) => e.targetId === u.id && e.kind === 'hit')
      const contact = isActor ? cast.contact : 0
      const recovery = isActor ? clamp((cast.end - t) / Math.max(1, cast.end - contact)) : 0
      const windup = isActor ? clamp((t - cast.at) / Math.max(1, contact - cast.at)) : 0
      const launch = Math.sin((Math.PI / 2) * clamp((windup - 0.5) * 2)) * recovery
      const attacking = windup > 0.67 && recovery > 0.22
      const winPose = win && ally && t >= tl.duration - 260
      const frame =
        hurt || death ? 3 : attacking || winPose ? 2 : (isActor && windup < 0.67) || st.warning ? 1 : 0
      const src = gateFrame(sprite, frame)
      const breath = Math.sin(t * (boss ? 0.0031 : 0.0047) + u.slot * 2.3)
      const size = pos.size * (1 + (isActor ? focus * 0.2 : 0) + launch * 0.065)
      const height = (size * src.h) / src.w
      const offset = hurt ? Math.sin(hurt.progress * Math.PI) * (boss ? 4 : 7) : 0
      const entry = (1 - clamp(t / 255)) ** 2
      const x = pos.x + dx * w + (pos.x - w / 2) * zoom * 0.37
      const advance = ally ? (u.slot < 3 ? 0.39 : 0.13) : boss ? 0.045 : 0.22
      const feet = pos.y + h * dy + (ally ? 1 : -1) * (offset - launch * pos.height * advance + entry * 22)
      const y = feet + Math.round(breath * (boss ? 4 : 1)) - (boss ? 2 : 0)
      c.save()
      c.globalAlpha = 1 - death
      const radius = size * (boss ? 0.39 : 0.41)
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
      if (isActor || st.warning) {
        const tint = st.warning ? '#ff8e36' : color
        glow(c, x, y - height / 2, height * 0.72, tint, 0.42)
        ring(c, x, feet, size * 0.42, height * 0.093, tint, 2)
        ring(c, x, feet, size * 0.48, height * 0.113, tint + '88')
      }
      c.imageSmoothingEnabled = false
      c.drawImage(
        atlases.get(sprite.atlas)!,
        src.x,
        src.y,
        src.w,
        src.h,
        Math.round(x - size / 2),
        Math.round(y - height),
        Math.round(size),
        Math.round(height),
      )
      if (st.shield && st.shield > 0) {
        shield(c, x - size * (boss ? 0.31 : 0.26), y - height * 0.61, size * (boss ? 0.104 : 0.165), t, boss)
      }
      c.restore()
      if (death) burst(c, x, y - height / 2, death, '#ffdda4', size * 0.53)
    }
    if (owner && cast && active) {
      const origin = byId(owner.id)!
      const heavy = !!cast.entry.charge?.spent
      for (const hit of cast.targets) {
        const target = byId(hit.entry.targetId)
        if (!target) continue
        const start = Math.max(cast.at, hit.at - (heavy ? 320 : 205))
        if (t >= start && t < hit.at)
          flourish(c, gateSprite(owner)!.style, origin, target, (t - start) / (hit.at - start), color, heavy)
      }
    }

    for (const { entry: e, at } of recent) {
      const dest = byId(e.targetId)
      if (!dest) continue
      const p = (t - at) / 420
      const heal = e.kind === 'heal'
      if (p < 1 && (heal || e.kind === 'damage' || e.kind === 'shield') && e.amount > 0) {
        const tint = heal
          ? '#74ffc4'
          : e.shieldState?.broken
            ? '#ffe092'
            : e.absorbed || e.kind === 'shield'
              ? '#9be0ff'
              : e.crit
                ? '#ffe882'
                : '#ff976b'
        burst(c, dest.x, dest.y, p, tint, e.crit || e.shieldState?.broken ? 66 : 32, heal)
      }
      if (e.shieldState?.broken) label(c, '破盾', dest.x, dest.y + 29, '#ffdd80', 16)
      if (e.kind === 'interrupt') label(c, '打断', dest.x, dest.y, '#ffd488', 16)
      if (e.bond && p < 1) {
        for (const id of [e.bond.initiator, e.bond.partner]) {
          const from = byId(id)
          if (from) flourish(c, 'standard', from, dest, p, '#ffdc78', false)
        }
      }
    }
    // 姓名、蓄力、生命同一套阵位锚点，镜头推近也保留可读字号。
    for (const u of units) {
      const st = state.units[u.id]
      if (st.deathAt !== undefined) continue
      const { x, y } = positions.get(u.id)!
      const hp = tweenedHp(st, t) / st.maxHp
      if (u.mechanic) {
        const bar = w * 0.71
        label(c, u.name, w / 2, 23, '#ffebbd', 16)
        c.fillStyle = '#1b131a'
        c.fillRect(w / 2 - bar / 2 - 2, 46, bar + 4, 9)
        c.strokeStyle = '#e5bd71'
        c.lineWidth = 1
        c.strokeRect(w / 2 - bar / 2 - 2, 46, bar + 4, 9)
        c.fillStyle = '#e25338'
        c.fillRect(w / 2 - bar / 2, 48, bar * hp, 5)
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
    const floats = new Map<string, number>()
    for (const e of effects) {
      if (!e.kind.startsWith('float-') || e.value <= 0) continue
      const pt = positions.get(e.targetId)
      if (!pt) continue
      const n = floats.get(e.targetId) ?? 0
      floats.set(e.targetId, n + 1)
      const [prefix, tint] =
        e.kind === 'float-heal'
          ? ['+', '#85ffd0']
          : e.kind === 'float-absorb'
            ? ['吸收 ', '#b0edff']
            : e.kind === 'float-crit'
              ? ['暴击 ', '#ffe278']
              : e.kind === 'float-shield'
                ? ['盾 ', '#89d9ff']
                : ['−', '#fff6e9']
      const py = pt.y - pt.height * 0.8 - 18 * e.progress - n * 18
      c.save()
      c.globalAlpha = 1 - e.progress ** 3
      label(
        c,
        prefix + Math.round(e.value),
        Math.max(49, Math.min(w - 49, pt.x)),
        Math.max(75, py),
        tint,
        e.kind === 'float-crit' ? 21 : 15,
      )
      c.restore()
    }
    const bond = recent.find((ev) => ev.entry.bond)?.entry.bond
    const line =
      warning?.text ??
      (bond
        ? '羁绊 · ' + bond.name
        : cast?.entry.skill && owner
          ? owner.name + '  ·  ' + cast.entry.skill.name
          : '')
    if (line) {
      const size = Math.min(cinematic ? 17 : 14, Math.floor((w - 24) / line.length))
      const bandY = h * 0.495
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
      label(c, line, w / 2, bandY, warning ? '#ffcf88' : '#ffedc2', size)
    }
    c.restore()
    return world ? 'webgl' : 'layers'
  }
  return { draw, dispose }
}
