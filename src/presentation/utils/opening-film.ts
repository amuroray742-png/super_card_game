/** 《井里有一条江》。画面只取影片时间（秒），可直接定位任意帧，不累计粒子或镜头状态。 */
import { OPENING_ART, OPENING_CAST, portraitPath } from '../../core/config/art.ts'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import { GAME_TITLE } from '../../core/config/game-terms.ts'

export const OPENING_STILLS = {
  ...OPENING_ART,
  ...Object.fromEntries(Object.entries(OPENING_CAST).map(([role, id]) => [role, portraitPath(id)])),
} as Record<keyof typeof OPENING_ART | keyof typeof OPENING_CAST, string>
export type FilmImages = Record<keyof typeof OPENING_STILLS, HTMLImageElement>
export const FILM_LENGTH = 45
export const SHOTS = [
  [0, 'river'], [4, 'well'], [8, 'gate'], [12, 'watchman'], [17, 'rift'],
  [22, 'surveyor'], [27, 'nurse'], [32, 'escort'], [37, 'letter'], [42, 'dawn'],
] as const
export function shotAt(seconds: number) {
  let i = SHOTS.length - 1
  while (i && seconds < SHOTS[i][0]) i--
  return { shot: SHOTS[i][1], local: seconds - SHOTS[i][0], length: (SHOTS[i + 1]?.[0] ?? FILM_LENGTH) - SHOTS[i][0] }
}

const W = 504, H = 896, TAU = 2 * Math.PI
const clamp = (x: number) => Math.min(1, Math.max(0, x))
function smooth(x: number) {
  x = clamp(x)
  return x * x * (3 - 2 * x)
}
const frac = (x: number) => x - Math.floor(x)
const rand = (i: number) => frac(Math.sin(234.4 * i + 47.92) * 8842.1)
const FONT = 'KaiTi, STKaiti, "Kaiti SC", "Songti SC", SimSun, serif'
type Context = CanvasRenderingContext2D
type Cast = keyof typeof OPENING_CAST

/** 用同一坐标系绘制竖屏画幅。两侧各留 52px，超长屏由播放器居中裁切。 */
export function paintFilm(c: Context, art: FilmImages, seconds: number) {
  const { shot, local: t, length } = shotAt(seconds)
  const u = clamp(t / length)
  c.save()
  c.setTransform(c.canvas.width / W, 0, 0, c.canvas.height / H, 0, 0)
  c.fillStyle = '#080c13'
  c.fillRect(0, 0, W, H)
  c.textAlign = 'center'
  c.textBaseline = 'middle'

  function layer(alpha: number, draw: () => void) {
    if (alpha <= 0) return
    c.save()
    c.globalAlpha *= clamp(alpha)
    draw()
    c.restore()
  }

  // 三联画边缘留出采样余量，避免插值时隔壁场景漏出一根亮线。
  function plate(sheet: keyof typeof OPENING_ART, column: number, zoom = 1, x = 256, y = 512, effects?: () => void) {
    c.save()
    c.translate(W / 2, H / 2)
    c.scale(zoom, zoom)
    c.translate(-x, -y)
    c.drawImage(art[sheet], column * 512 + 2, 0, 508, 1024, 2, 0, 508, 1024)
    effects?.()
    c.restore()
  }

  function oval(x: number, y: number, rx: number, ry: number) {
    c.beginPath()
    c.ellipse(x, y, rx, ry, 0, 0, TAU)
  }

  function light(x: number, y: number, r: number, alpha: number, tone = '#ffb855') {
    layer(alpha, () => {
      c.globalCompositeOperation = 'lighter'
      const g = c.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, '#fff2bf')
      g.addColorStop(.18, tone + '88')
      g.addColorStop(1, tone + '00')
      c.fillStyle = g
      c.fillRect(x-r, y-r, 2*r, 2*r)
    })
  }

  function shade(top: number, bottom: number, opacity: number) {
    const g = c.createLinearGradient(0, top, 0, bottom)
    g.addColorStop(0, '#060b1200')
    g.addColorStop(1, 'rgba(4,8,14,' + opacity + ')')
    c.fillStyle = g
    c.fillRect(0, 0, W, H)
  }

  /** 环形波向外扩散。次波延迟到达，亮线与暗面随距离衰减。 */
  function ripples(x: number, y: number, age: number, radius: number, ratio: number) {
    for (let i = 0; i < 4; i++) {
      const v = age - i * .105
      if (v <= 0 || v >= 1) continue
      const r = radius * v ** .78
      layer(.78 * (1-v) * (1-i*.16), () => {
        for (const [dy, color] of [[2, '#173543'], [0, '#ffefc7']] as const) {
          oval(x, y+dy, r, r*ratio)
          c.lineWidth = (1-v)*2 + .4
          c.strokeStyle = color
          c.stroke()
        }
      })
    }
  }

  /** 远处尘埃慢而细，近景粒子随侧风横掠。 */
  function drift(wind: number, color = '#ffe1a1', base = 0) {
    layer(1, () => {
      c.fillStyle = color
      const a = c.globalAlpha
      for (let i = 0; i < 78; i++) {
        const z = .15 + rand(i)*.85
        const x = frac(rand(i+201) + seconds*wind*z/W) * (W+30)-15
        const y = base + frac(rand(i+89)-seconds*z*.084)*(H-base) + 9*Math.sin(i+seconds*z)
        c.globalAlpha = a*z*(.35+.32*Math.sin(seconds*2+i))
        oval(x, y, z*(1.2 + Math.abs(wind)/105), z*1.5)
        c.fill()
      }
    })
  }

  /** 落竿的水花和闸顶碎石共用抛体轨迹。发射时差和景深随粒子编号固定。 */
  function spray(age: number, x: number, y: number, stone: boolean) {
    if (age < 0 || age > 1.9) return
    for (let i = 0; i < 84; i++) {
      const dt = age - rand(i) * (stone ? .69 : .15)
      if (dt <= 0) continue
      const z = .38 + rand(i+7) * .72
      const dx = (rand(i+21) - .48) * (stone ? 124 : 318)
      const dy = -(stone ? 60 : 240) * rand(i+41)
      const h = dy*dt + 372*dt*dt
      if (!stone && h > 8) continue
      layer((1-smooth(dt/1.25))*z, () => {
        c.translate(x+dx*dt+(rand(i+8)-.5)*(stone ? 260 : 23), y+h)
        c.rotate(Math.atan2(744*dt+dy, dx))
        c.fillStyle = stone ? '#403a35' : '#f3ffff'
        oval(0, 0, z*(3 + Math.abs(744*dt+dy)*.012), z*1.64)
        c.fill()
      })
    }
  }

  function caption(copy: string, at = 0, end = length, y = 736) {
    layer(smooth((t-at)/.32)*smooth((end-t)/.33), () => {
      shade(y-145, y+95, .85)
      c.fillStyle = '#fff6da'
      c.shadowColor = '#000'
      c.shadowBlur = 7
      c.font = 'bold 25px ' + FONT
      c.fillText(copy, W/2, y, W-119)
      c.fillStyle = '#e6bc73'
      c.translate(W/2, y+33)
      c.fillRect(-40, 0, 31, 1)
      c.fillRect(9, 0, 31, 1)
      c.rotate(Math.PI/4)
      c.fillRect(-2.5, -2.5, 5, 5)
    })
  }

  function actor(role: Cast, scale: number, x: number, y: number) {
    const img = art[role]
    c.drawImage(img, W/2 - x*scale, H/2-y*scale, img.width*scale, img.height*scale)
  }

  function signature(role: Cast, begin: number, end: number) {
    const hero = HERO_INDEX.get(OPENING_CAST[role])!
    const era = role === 'nurse' ? hero.era + hero.region : hero.era
    const appear = smooth((t-begin)/.44)
    layer(appear*smooth((end-t)/.33), () => {
      c.translate(92, (role === 'nurse' ? 600 : 474)+12*(1-appear))
      const g = c.createLinearGradient(0, -65, 0, hero.name.length*48+52)
      g.addColorStop(0, '#07101600')
      g.addColorStop(.24, '#071016e0')
      g.addColorStop(.79, '#071016cf')
      g.addColorStop(1, '#07101600')
      c.fillStyle = g
      c.fillRect(-31, -65, 90, 117+hero.name.length*48)
      c.fillStyle = '#ffe5ad'
      c.font = 'bold 41px ' + FONT
      for (const [i, ch] of [...hero.name].entries()) c.fillText(ch, 0, i*48+25)
      c.fillStyle = '#992f20'
      c.fillRect(28, 3, 25, era.length*22 + 11)
      c.font = '19px ' + FONT
      c.fillStyle = '#ffedca'
      for (const [i, ch] of [...era].entries()) c.fillText(ch, 40.5, 20+i*22)
    })
  }

  // 同一段落竿动作出现两次。第一次随桶缩回井中，第二次才透过倒影看到测水人。
  function river(age: number, reveal = 0) {
    plate('river', 0, 1.19-age*.038, 253, 539-age*24, () => {
      light(333, 94, 198, .27+.09*Math.sin(age*4))
      for (let i=0; i<95; i++) {
        const f = frac(age*(.61 + rand(i)) + rand(i+101))
        const x = 34 + rand(i+32)*440 + f*34
        const y = 525 + rand(i+52)*410 - Math.sin(Math.PI*f)*68
        layer(Math.sin(f*Math.PI)*.8, () => {
          oval(x, y, 1+rand(i)*1.5, 1.4+rand(i)*2)
          c.fillStyle = '#faffff'
          c.fill()
        })
      }
    })
    const dip = smooth((age-.48)/.76)
    layer(smooth((age-.32)/.6), () => actor('surveyor', 1.18-.12*reveal, 255+22*reveal, 440 + 40*(1-dip)))
    // 前景的水面，留出完整脸庞。
    layer(smooth((age-.35)/.7)*(1-reveal), () => {
      c.beginPath()
      c.moveTo(0, 720)
      for (let x=0;x<=W;x+=4) c.lineTo(x, 722+7*Math.sin(age*5+x*.04)+5*Math.sin(age*8-x*.07))
      c.lineTo(W,H)
      c.lineTo(0,H)
      c.clip()
      plate('river', 0, 1.07, 256, 534)
      ripples(76, 742, (age-1.24)/1.64, 410, .28)
    })
    spray(age-1.24, 76, 726, false)
  }

  function bowl(age: number, finish = false) {
    const zoom = finish ? 2.48-.23*smooth(age/3) : 1.49-.4*smooth(age/4)
    plate('well', 1, zoom, finish ? 200 : 182+64*smooth(age/4), finish ? 766 : 639-age*23, () => {
      if (!finish) {
        const falling = frac((age+.28)/.55)
        const y = 487 + 281 * falling**2
        c.fillStyle = '#d6efff'
        oval(138, y, 2, 2+falling*5)
        c.fill()
        ripples(138, 762, falling, 66, .17)
      } else {
        ripples(198, 749, (age-.46)/2.32, 145, .24)
      }
    })
  }

  function cutToWhite(age: number) {
    layer(smooth(age), () => {
      c.fillStyle = '#fff4d8'
      c.fillRect(0,0,W,H)
    })
  }

  switch (shot) {
    case 'river': {
      if (t < 1.56) river(t)
      else {
        const pull = smooth((t-1.56)/1.83)
        const zoom = 1.09 + 2.4*(1-pull)**2
        plate('well', 0, zoom, 255+5*Math.sin(t*4)*pull, 500+pull*12, () => {
          layer(1, () => {
            oval(254, 504, 175, 146)
            c.clip()
            layer(1-.85*smooth((t-2.44)/1.32), () => {
              c.translate(254,504)
              const scale = .297 + .5*pull
              c.scale(scale,scale)
              c.translate(-W/2,-H/2)
              river(t)
            })
            ripples(254, 511, (t-1.62)/1.68, 202, .82)
          })
        })
      }
      break
    }
    case 'well':
      bowl(t)
      caption('村里的井，快见底了。')
      break
    case 'gate': {
      const fall = Math.max(0,t-2.47)
      const shake = Math.sin(fall*48)*Math.exp(-fall*5)*11
      plate('well', 2, 1.36-.31*smooth(u), 228+27*smooth(u), 681-240*smooth(u)+shake,
        () => spray(fall, 256, 289, true))
      drift(-112, '#dcb480', 280)
      caption('水还在上游。', .32)
      break
    }
    case 'watchman':
      plate('camp', 0, 1.08 + .26*smooth((t-1)/4), 244-31*smooth(u), 511+118*smooth(u), () => {
        light(420,867,210,.36 + .08*Math.sin(t*9))
        light(207,786,61 + 35*u,.4 + .39*Math.sin(t*4)**2)
      })
      drift(42)
      caption('领队，天一亮就得把闸板送上去。', 0, 4.55, 815)
      light(244, 656, 610, smooth((t-4.45)/.55))
      break
    case 'rift': {
      const dive = smooth((t-3.66)/1.34)
      plate('camp', 1, 1.06 + .09*t + 5.6*dive**3, 263, 469-22*t-19*dive, () => {
        for (let i=0;i<3;i++) {
          const a = 2*t+i*TAU/3
          light(268+Math.cos(a)*96,364+Math.sin(a)*96,23,.74)
        }
        light(268,364,123+60*Math.cos(t*3),.87)
      })
      drift(-16)
      caption('裂隙撕开了时空。', 0, 1.8)
      caption('这台装置，能把信送到别的时代。', 1.7, 4.75)
      cutToWhite((t-4.48)/.52)
      break
    }
    case 'surveyor': {
      river(t, smooth((t-1.18)/2.65))
      if (t>1.55) ripples(79, 799, (t-1.55)/2.25, 360, .17)
      drift(20, '#fffcce',540)
      signature('surveyor', 1.42,4.74)
      const f = smooth((t-3.09)/1.91)
      light(304-161*f, 744-260*f, 26+544*f**6, f*1.23)
      cutToWhite(1-t/.41)
      break
    }
    case 'nurse': {
      actor('nurse', 1.17-.08*u, 261-7*t, 418+11*t)
      light(82, 510, 170, .28 + .06*Math.sin(t*8))
      light(143,484,570,1-t/.66)
      layer(smooth((t-2.25)/.58), () => {
        plate('river', 1, 1.17, 242, 467+22*(t-2.25), () => light(198,312,180,.37+.1*Math.sin(t*8)))
      })
      signature('nurse', .26, 2.6)
      drift(8)
      break
    }
    case 'escort': {
      actor('escort', 1.05+.073*t, 329, 428-13*t)
      layer(smooth((t-2.15)/.51), () => {
        const kick = smooth((t-3.52)/.58)
        plate('river', 2, 1.12+.085*(t-2), 279-44*kick, 416+38*(t-2)+18*kick, () => {
          light(79,490,160,.5)
          if (t>3.46) {
            for (let i=0; i<75; i++) {
              const d = Math.max(0,t-3.46-rand(i)*.55)
              const y = 838-d*rand(i+65)*291+210*d*d
              layer(Math.sin(clamp(d)*Math.PI), () => {
                oval(248-rand(i+113)*213*d, y, rand(i)*3+1,2)
                c.fillStyle='#ffc784'
                c.fill()
              })
            }
          }
        })
      })
      signature('escort', .28,2.38)
      drift(-121)
      break
    }
    case 'letter': {
      plate('camp', 2, 1.29-.25*smooth(t/1.84), 245+10*smooth(u), 365+116*smooth(t/1.84), () => {
        light(242,183,96,.58+.17*Math.cos(4*t))
        c.font = 'bold 27px ' + FONT
        c.fillStyle = '#322321'
        c.fillText('天亮，我们去夺回水闸。', 247, 522)
        c.fillText('有人愿意同行吗？', 247, 581)
        layer(smooth(t-1.3), () => {
          c.translate(245,707)
          c.rotate(-.045)
          c.lineWidth = 2
          c.strokeStyle = c.fillStyle = '#8f3927'
          c.strokeRect(-49,-21,98,42)
          c.font = 'bold 23px ' + FONT
          c.fillText('未发送',0,0)
        })
      })
      drift(11)
      break
    }
    case 'dawn':
      bowl(t,true)
      c.fillStyle = '#061522a8'
      c.fillRect(0,0,W,H)
      light(176+44*t,343,540,.5*smooth(t))
      layer(smooth(t/.64), () => {
        const ink = c.createLinearGradient(0, 365, 0, 535)
        ink.addColorStop(0,'#fffada')
        ink.addColorStop(.5,'#ffdc8b')
        ink.addColorStop(1,'#be8143')
        c.fillStyle = ink
        c.font = 'bold 129px '+FONT
        c.shadowColor = '#120b05'
        c.shadowBlur = 10
        for (const [i,ch] of [...GAME_TITLE].entries()) c.fillText(ch,W/2 + (i-.5)*(142+12*u),439)
        c.fillRect(184,530,136,1)
      })
      drift(18)
  }

  // 帷幕自左向右掠过，接上赤披风。各层都由相同的时间参数取样。
  if (seconds>31 && seconds<32.82) {
    const edge = (seconds-31)*890
    layer(1, () => {
      c.beginPath()
      c.moveTo(edge-975,0)
      c.bezierCurveTo(edge-1120,260,edge-808,655,edge-912,H)
      c.lineTo(edge,H)
      c.bezierCurveTo(edge-191,540,edge+114,350,edge-53,0)
      c.clip()
      c.drawImage(art.river, 515,2,122,169,0,0,W,H)
      shade(400,0,.54)
    })
  }
  shade(193,0,.39)
  shade(785,H,.4)
  // 井、闸、信笺用短暗切。裂隙和灯光用上面的亮切。
  const dark = Math.max(1-smooth(seconds/.33), ...[4,8,12,37,42].map(at=>.86*(1-smooth(Math.abs(seconds-at)/.29))))
  layer(dark, () => {
    c.fillStyle = '#070b10'
    c.fillRect(0,0,W,H)
  })
  c.restore()
}
