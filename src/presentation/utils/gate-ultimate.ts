import type { GateStyle, GateTechnique } from '../../core/config/art.ts'
import type { BattleLogKind } from '../../core/model/types.ts'
import { TAU, clamp, glow, ring } from './gate-effects.ts'

type Pen = CanvasRenderingContext2D
export const accents: Record<GateStyle | GateTechnique, [string, string]> = {
  dune: ['#ffe685', '#975334'],
  spur: ['#fcb96c', '#803811'],
  quill: ['#ffdfa2', '#62263c'],
  edict: ['#ffd35c', '#651437'],
  statute: ['#8bdbff', '#101964'],
  reform: ['#95ffbc', '#115344'],
  ox: ['#ff6535', '#7d1521'],
  hawkeye: ['#ffc664', '#744626'],
  wall: ['#d8c6ff', '#32335a'],
  banquet: ['#ff9457', '#591632'],
  night: ['#92bfff', '#1c286a'],
  mace: ['#ffb654', '#61341c'],
  pact: ['#c59aff', '#391868'],
  wealth: ['#ffd766', '#0a6159'],
  mirror: ['#a8ffff', '#0b4574'],
  truce: ['#ffd8ac', '#591f60'],
  codex: ['#aaff93', '#28542e'],
  lodestone: ['#6cffde', '#053f57'],
  type: ['#d3a5ff', '#4b1663'],
  paper: ['#b2ffec', '#215c5b'],
  cosmos: ['#7ad9ff', '#1b227a'],
  pilgrimage: ['#ffdd93', '#702425'],
  bronze: ['#ffe381', '#654416'],
  elegy: ['#f6c6ff', '#5c386a'],
  annals: ['#a4e8ff', '#18436d'],
  academy: ['#b9ffc3', '#275854'],
  jade: ['#67ffad', '#06604e'],
  harvest: ['#fffc9a', '#665416'],
  sails: ['#84dcff', '#0d4367'],
  heart: ['#ff8b71', '#6c132b'],
  fortress: ['#ff9969', '#6b2236'],
  herbal: ['#89ffb3', '#0a5443'],
  peaks: ['#a2f5da', '#165369'],
  quake: ['#ff782e', '#76141c'],
  standard: ['#ffd36a', '#583106'],
  ink: ['#ff593c', '#681423'],
  coil: ['#77dfff', '#2b308a'],
  leaf: ['#7cffbb', '#075953'],
  scroll: ['#82ceff', '#14256b'],
  dragon: ['#75e8ff', '#12387a'],
  roar: ['#ff5737', '#490e28'],
  falcon: ['#ffe495', '#9f3710'],
  woodbird: ['#ffb252', '#63321f'],
  trigram: ['#86ffe1', '#0d3a59'],
  lute: ['#ffa6c6', '#721e50'],
  orbit: ['#84f5ff', '#11296e'],
  manual: ['#ffe08b', '#4e311c'],
  solar: ['#ffb142', '#5f1639'],
  salvo: ['#ff7452', '#501c34'],
  laurel: ['#ffd955', '#762a09'],
  pincer: ['#ff8b64', '#70172b'],
  fulcrum: ['#99e5ff', '#25366a'],
  banner: ['#fffbb1', '#7a4523'],
  lamp: ['#ffdf84', '#095952'],
  cipher: ['#59ffcb', '#142454'],
  volley: ['#ffbe57', '#82332c'],
  flood: ['#6ff6ff', '#0c4066'],
  route: ['#8fffd0', '#365225'],
  fleet: ['#83ddff', '#192778'],
  scope: ['#b2a8ff', '#211965'],
  glider: ['#f4c578', '#602538'],
  guard: ['#ffd374', '#601d21'],
  fire: ['#ff6838', '#780720'],
  gravity: ['#b89cff', '#29215d'],
  radium: ['#69ffbe', '#064953'],
  decoy: ['#ffa453', '#4c1659'],
  rush: ['#82efff', '#062e76'],
  senate: ['#ffcb87', '#651d44'],
  logic: ['#88ceff', '#351c70'],
  pulse: ['#81ffae', '#155248'],
  rampart: ['#ffc769', '#29355e'],
  dialogue: ['#9beaff', '#173d71'],
}

export function ray(c: Pen, x: number, y: number, ex: number, ey: number, width: number, color: string) {
  const angle = Math.atan2(ey - y, ex - x)
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  const length = Math.hypot(ex - x, ey - y)
  c.fillStyle = color
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(length * 0.22, -width)
  c.lineTo(length, 0)
  c.lineTo(length * 0.22, width)
  c.closePath()
  c.fill()
  c.restore()
}

export function petal(c: Pen, length: number, width: number, fill: string, outline = 0.85) {
  c.beginPath()
  c.moveTo(0, 0)
  c.bezierCurveTo(length * 0.38, -width, length * 0.74, -width, length, 0)
  c.bezierCurveTo(length * 0.57, width * 0.5, length * 0.28, width, 0, 0)
  c.fillStyle = fill
  c.fill()
  c.strokeStyle = '#fff3c4'
  c.lineWidth = outline
  c.stroke()
}

/** 立绘背后的纹样与命中特效复用各自的形状。所有轨迹以中心为原点。 */
export function sigil(c: Pen, style: GateStyle | GateTechnique, r: number, turn: number) {
  c.save()
  c.rotate(turn)
  const [light] = accents[style]
  ring(c, 0, 0, r, r, light, 1.2)
  ring(c, 0, 0, r * 0.94, r * 0.94, '#fff5ce', 0.65)
  const count =
    style === 'leaf' || style === 'woodbird' ? 12 : style === 'scroll' || style === 'trigram' ? 8 : 24
  if (style === 'trigram') {
    c.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) * TAU) / 8
      c.lineTo(r * 1.31 * Math.cos(a), r * 1.31 * Math.sin(a))
    }
    c.closePath()
    c.strokeStyle = light
    c.lineWidth = 2
    c.stroke()
  }
  for (let i = 0; i < count; i++) {
    c.rotate(TAU / count)
    c.save()
    c.translate(r, 0)
    if (style === 'leaf') petal(c, r * 0.32, r * 0.13, light + 'a0')
    else if (style === 'woodbird') {
      c.fillStyle = light
      c.fillRect(0, -r * 0.086, r * 0.15, r * 0.172)
      ray(c, -r * 0.13, 0, -r * 0.55, 0, 2, light)
    } else if (style === 'lute' || style === 'falcon') {
      c.rotate(style === 'lute' ? 0.66 : -0.47)
      petal(c, r * (i % 2 ? 0.12 : 0.29), r * (style === 'lute' ? 0.072 : 0.035), light + '99')
    } else if (style === 'scroll' || style === 'trigram') {
      for (let j = 0; j < 3; j++) {
        c.fillStyle = '#ffe8aa'
        c.fillRect(r * (0.05 + j * 0.052), -r * 0.107, 1.7, r * 0.214)
        if ((i >> j) & 1) {
          c.fillStyle = '#0e2147'
          c.fillRect(r * (0.05 + j * 0.052), -r * 0.024, 1.7, r * 0.048)
        }
      }
    } else
      ray(
        c,
        0,
        0,
        i % 3 ? r * 0.074 : r * 0.24,
        style === 'ink' || style === 'dragon' ? r * 0.17 : 0,
        i % 3 ? 1 : 3,
        light,
      )
    c.restore()
  }
  c.restore()
}

function arcFlash(c: Pen, x: number, y: number, r: number, tilt: number, color: string) {
  c.save()
  c.translate(x, y)
  c.rotate(tilt)
  for (const n of [1, 0.45, 0.18]) {
    c.fillStyle = n === 1 ? color : '#fff9dd'
    c.beginPath()
    c.moveTo(-r, -r * 0.35)
    c.quadraticCurveTo(0, r * (0.53 + n * 0.12), r, -r * 0.46)
    c.quadraticCurveTo(0, r * (0.53 - n * 0.12), -r, -r * 0.35)
    c.fill()
  }
  c.restore()
}

function thunder(c: Pen, r: number, p: number) {
  const tick = Math.floor(p * 14)
  for (let j = 0; j < 4; j++) {
    const stream = new Path2D()
    stream.moveTo(0, 0)
    for (let i = 1; i <= 16; i++) {
      const x = r * (((j - 1.5) * i) / 23 + Math.sin(i * 35 + j * 3 + tick) * 0.18)
      const y = -r * i * 0.156
      stream.lineTo(x, y)
      if (i % 4 === 2) {
        stream.lineTo(x + (j % 2 ? 1 : -1) * r * 0.34, y + r * 0.11)
        stream.moveTo(x, y)
      }
    }
    c.lineJoin = 'round'
    for (const line of [9, 4, 1.8]) {
      c.lineWidth = line
      c.strokeStyle = line === 9 ? '#345aff65' : line === 4 ? '#47c4ff' : '#faffff'
      c.stroke(stream)
    }
  }
}

/** 起势随本人移动，命中特效另以实际受击者为锚点。 */
export function ultimateChannel(
  c: Pen,
  style: GateStyle | GateTechnique,
  x: number,
  y: number,
  size: number,
  p: number,
) {
  const [light] = accents[style]
  c.save()
  c.translate(x, y - size * 0.42)
  c.globalAlpha *= Math.sin(Math.PI * p) * 0.82
  c.globalCompositeOperation = 'lighter'
  const r = size * (0.44 + p * 0.1)
  if (
    style === 'scroll' ||
    style === 'leaf' ||
    style === 'woodbird' ||
    style === 'trigram' ||
    style === 'falcon' ||
    style === 'lute'
  ) {
    sigil(c, style, r, p * 2.8)
  } else if (style === 'coil') {
    for (let i = 0; i < 3; i++) {
      c.rotate(p * 2 + TAU / 3)
      ring(c, 0, 0, r * 1.24, r * 0.32, light, 1.5)
      glow(c, 0, -r * 0.32, 8, '#ddffff', 0.94)
    }
  } else if (style === 'ink') {
    for (let i = 0; i < 3; i++)
      arcFlash(
        c,
        0,
        r * (0.52 - i * 0.31),
        r * (1.18 - i * 0.18),
        p * 3.5 + i * 0.32,
        i === 1 ? '#98e9ff' : light,
      )
  } else {
    for (let j = -5; j <= 5; j++) {
      const d = j * r * 0.19
      const height = r * (0.5 + (((j + 6) * 0.74 + p * 1.5) % 1))
      ray(c, d, r, d + (style === 'quake' || style === 'roar' ? d * 0.42 : 0), -height, 2.6, light)
    }
  }
  c.restore()
}

/** 只在本次施法给出的真实受击或支援点绘制。负时间是聚能，零时刻才点亮落点。 */
export function ultimateImpact(
  c: Pen,
  style: GateStyle,
  kind: BattleLogKind,
  x: number,
  y: number,
  radius: number,
  age: number,
  fast: boolean,
) {
  const support = kind === 'heal' || kind === 'shield' || kind === 'buff'
  if (kind === 'heal') style = 'leaf'
  if (kind === 'shield') style = 'standard'
  const status = kind === 'buff' || kind === 'debuff' || kind === 'control' || kind === 'dot'
  if (status) style = 'scroll'
  const duration = fast ? 235 : support ? 520 : 425
  if (age < (fast ? 0 : -215) || age >= duration) return
  const p = clamp(age / duration)
  const gather = clamp(1 + age / 215)
  const [light, dark] = accents[style]
  c.save()
  c.translate(x, y)
  c.globalAlpha *= gather * (1 - p * p)
  const r = radius * (0.73 + 0.32 * Math.sin(Math.PI * p))
  if (age < 0) {
    c.globalAlpha *= 0.72
    if (style === 'coil' || style === 'scroll' || support)
      sigil(c, style, r * (1.6 - 0.62 * gather), gather * 0.84)
    else
      for (let j = 0; j < 8; j++) {
        c.rotate(TAU / 8)
        ray(c, r * (1.55 - gather), 0, r * (1.86 - gather), -4, 1.5, light)
      }
    c.restore()
    return
  }
  c.globalCompositeOperation = 'lighter'
  glow(c, 0, 0, r * 1.3, light, (1 - p) * 0.45)
  if (status) {
    const tint = kind === 'buff' ? '#ffdb57' : kind === 'dot' ? '#cc83ff' : '#ff765e'
    sigil(c, style, r * (1.2 - 0.34 * p), p * 1.7)
    c.scale(1, kind === 'buff' ? -1 : 1)
    for (let i = -1; i <= 1; i++) {
      const y = r * (i * 0.32 + p - 0.43)
      ray(c, -r * 0.48, y, 0, y + r * 0.18, 3, tint)
      ray(c, r * 0.48, y, 0, y + r * 0.18, 3, tint)
    }
  } else if (style === 'leaf') {
    c.translate(0, r * (0.5 - p * 0.62))
    for (let j = 0; j < 9; j++) {
      c.save()
      c.rotate(-Math.PI / 2 + (j - 4) * (0.17 + p * 0.29))
      petal(c, r * (0.85 + (j % 2) * 0.3 + p * 0.35), r * 0.18, '#54df7d96')
      c.restore()
    }
    ring(c, 0, 0, r * (0.75 + p), r * 0.22, light, 2)
    for (let i = 0; i < 11; i++) {
      c.fillStyle = '#e7ff9f'
      c.fillRect(Math.sin(14 * i + p) * r, -r * (2 * p + (i % 4) * 0.36), 2, 6)
    }
  } else if (style === 'scroll') {
    sigil(c, style, r * (1.26 - p * 0.35), -p * 1.8)
    for (let j = 0; j < 3; j++) {
      const side = r * (1.05 - j * 0.18)
      c.rotate(0.87 + p * 0.45)
      c.strokeStyle = j === 1 ? '#ffe498' : light
      c.lineWidth = 1.8
      c.strokeRect(-side, -side, side * 2, side * 2)
      for (const sign of [-1, 1]) glow(c, side * sign, side * sign, 11, '#fff3b0', 0.98)
    }
  } else if (style === 'coil') {
    thunder(c, r, p)
    for (let j = 0; j < 3; j++) {
      c.rotate(p * 2.1 + Math.PI / 3)
      ring(c, 0, 0, r * 1.22, r * 0.47, j === 0 ? '#ffa351' : light, 2.3)
    }
  } else if (style === 'standard') {
    if (kind === 'shield') {
      for (let j = 0; j < 3; j++) {
        const k = r * (0.86 + j * 0.14 + p * 0.22)
        c.beginPath()
        for (let i = 0; i < 6; i++) c.lineTo(Math.sin((i * TAU) / 6) * k, Math.cos((i * TAU) / 6) * k)
        c.closePath()
        c.fillStyle = '#ffd47820'
        c.fill()
        c.lineWidth = j === 1 ? 2.8 : 1
        c.strokeStyle = j === 1 ? '#fff4bb' : light
        c.stroke()
      }
    } else {
      for (let j = -3; j <= 3; j++) {
        const ox = r * (j * 0.76)
        const oy = r * (1.72 - Math.abs(j) * 0.19)
        ray(c, ox, oy, -ox * 0.35, -oy * 0.36, 5, light)
        ray(c, ox, oy, -ox * 0.35, -oy * 0.36, 1.5, '#fff9d6')
      }
    }
  } else if (style === 'ink') {
    c.globalCompositeOperation = 'source-over'
    for (let j = 0; j < 46; j++) {
      c.rotate(2.39)
      c.fillStyle = j % 3 ? '#130e22e0' : dark
      const d = r * (0.66 + p * 0.91 + (j % 8) * 0.057)
      c.fillRect(d, 0, 3 + (j % 5), 2 + (j % 4))
    }
    arcFlash(c, 0, 9, r * 1.81, -0.68 + p * 0.24, '#170c18')
    c.globalCompositeOperation = 'lighter'
    arcFlash(c, 0, 0, r * 1.83, -0.68 + p * 0.24, light)
    arcFlash(c, 5, 0, r * 1.45, 0.85 - p * 0.1, '#92e7ff')
  } else {
    for (let j = 0; j < 10; j++) {
      const theta = (TAU * j) / 10
      const dx = Math.sin(theta) * r,
        dy = Math.cos(theta) * r
      c.strokeStyle = j % 2 ? '#fff0af' : light
      c.lineWidth = (1 - p) * 3.5
      c.beginPath()
      c.moveTo(0, 0)
      for (let i = 1; i <= 5; i++) {
        c.lineTo(dx * i * 0.34 + Math.sin(i * 8 + j) * 9, dy * i * 0.26 + Math.sin(i * 7 + j) * 6)
      }
      c.stroke()
    }
    arcFlash(c, 0, 0, r * 1.72, 1.07, light)
    c.globalCompositeOperation = 'source-over'
    for (let i = 0; i < 14; i++) {
      c.save()
      c.translate(Math.sin(i * 23) * r * (0.84 + p), Math.cos(i * 16) * r * 0.68 + r * (3 * p * p - 2.3 * p))
      c.rotate(i * 23 + p * 4)
      ray(c, -4, -6, 8, 12, 6, '#48211b')
      ray(c, -4, -6, 6, 10, 2, '#ffbf55')
      c.restore()
    }
  }
  c.restore()
}
