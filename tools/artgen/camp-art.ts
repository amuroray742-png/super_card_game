/**
 * 营地主城的山城底图、建筑图层和居民图，本机 qwen-image2.1 出图。
 *
 *   npm run art:camp -- build [--ids a,b]   生成任务清单
 *   npm run art:camp -- run                 出图，支持续跑
 *   npm run art:camp -- publish             切层并发布到 public/camp/
 *
 * 先画一张鼎盛期原画，其余阶段都在它上面改，构图因此逐张对得上。
 * 山城底图里没有灶房，建筑从对应阶段的整图上按区域切成等大的透明图层。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp, { type Sharp } from 'sharp'
import { campBuildingArt, campCityArt, campDecorArt, campDecorLayer, campResidentArt } from '../../src/core/config/art.ts'
import { CAMP_STORIES } from '../../src/core/config/camp.ts'
import { hashSeed } from '../../src/core/rng.ts'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const OUT_DIR = join(ROOT, 'tools/artgen/local-out/camp')
const JOBS_FILE = join(OUT_DIR, 'jobs.json')
const PYTHON = process.env.SGW_PYTHON ?? 'C:\\Users\\wepie\\anaconda3\\envs\\qwen-image21\\python.exe'

const NO_TEXT = '画面中没有任何文字、字母、数字、水印、边框'
const SCENE = '史诗级国风幻想游戏主城全景原画，竖幅构图，半写实幻想厚涂，笔触厚重细腻，电影级光影，强烈的大气透视与前中后景层次。'
  + '镜头低，从城外半山腰平视并略微仰望整座城，建筑层层叠叠向高处堆起，巨大的体量感，远处的人家和灯火细小，用来衬托尺度。'
  + '黎明时分，左侧冷青蓝晨雾，右侧橙金朝阳，城中点点暖黄灯火，屋瓦与石墙受光面泛金。画面中没有任何文字、招牌、旗帜字样、水印、边框。'
  + '一座环绕巨大石环而建的雄伟山城。城后方正中矗立着一座顶天立地的残破古代圆环巨门，直径远高过所有楼阁，环身由灰白巨石与暗金金属构成，'
  + '断口处悬浮着碎石，环心流转着淡青色的光幕，照亮云雾。石环脚下是重檐主殿与宽阔的长阶，青瓦楼阁沿山势分列两侧，一条清亮水渠自主殿前笔直流向前景。'
  + '城的左侧是一级级金黄麦浪的宏伟梯田和一座高大的青瓦粮仓，右侧是依松林而建的多层木构大工坊，带有高高的木制吊架与堆积如山的原木，'
  + '前景中央是一座灯火通明的大型砖木灶房，双烟囱升起炊烟。'
const KEEP_STAGE = '保持原图的镜头、构图、山体轮廓、水渠走向、圆环位置大小、天空与光线方向完全不变，保持同样的厚涂画风。画面中没有任何文字、水印、边框。'
const KEEP_REST = '其余部分与原图完全一致：镜头、构图、山体、圆环、水渠、梯田、天空、光线和厚涂画风都不变。画面中没有任何文字、水印、边框。'
const SPRITE = '半写实厚涂CG国风手游的建筑素材图，约三十度俯视的四分之三视角，单独一座建筑完整居中，四周留出空白，'
  + '主光从右上方斜照，暖色受光、冷色背光，笔触细腻、轮廓清晰。背景是完全均匀的纯白色，没有地平线、没有投影、没有远景。'
  + `${NO_TEXT}、人物。`
const PORTRAIT = `半写实厚涂CG国风手游角色半身像，笔触细腻有厚度，黎明时分，左侧冷青蓝雾气、右侧橙金晨光。${NO_TEXT}。`

/** 整图。`from` 是在哪张上改，种子换了要重看切层区域 */
const SCENES: { id: string; from?: string; seed: number; prompt: string }[] = [
  { id: 'concept', seed: 51115, prompt: SCENE },
  {
    id: 'town_3', from: 'concept', seed: 52001,
    prompt: '修改这张游戏主城原画：' + KEEP_STAGE + '把前景的灶房改成一座华丽的国风两层大灶楼，青瓦歇山顶、飞檐翘角、红漆木柱、檐下一排暖黄灯笼，屋后两根砖烟囱冒着炊烟，门前石板庭院摆着陶缸。把右侧木工坊提亮，屋顶瓦面与木架被朝阳照亮，轮廓清晰。',
  },
  {
    id: 'town_1', from: 'concept', seed: 52002,
    prompt: '把这张游戏主城原画改成重建之前的荒废状态：' + KEEP_STAGE + '圆环熄灭，环心没有光幕，只能透过它看到天空，环身布满裂纹和藤蔓。山上的楼阁全部倒塌，只剩光秃的石台、断墙、残柱和荒草，长阶破碎，没有灯火。左侧梯田干涸荒芜，只有龟裂的黄土和枯草，粮仓只剩半截残墙。右侧工坊的位置是一片空地，只有一顶破旧布棚和几根圆木。前景灶房的位置只有一个石头垒的露天土灶，架着铁锅，燃着一小堆篝火。水渠几乎干涸，只有细细一线水流。',
  },
  {
    id: 'town_2', from: 'concept', seed: 52003,
    prompt: '把这张游戏主城原画改成重建到一半的状态：' + KEEP_STAGE + '圆环刚刚修复一部分，环心只有微弱稀薄的淡青光丝，环身搭着木制脚手架。山下半部已经建起青瓦房屋并亮起灯火，山上半部仍是空的石台、断墙和脚手架，主殿只立起了木梁框架。左侧梯田下面几级长着青绿的麦苗，上面几级仍是黄土，粮仓是一间茅草顶夯土仓。右侧是一座单层木柱草顶工棚和一小堆圆木。前景是一间茅草顶夯土墙的灶房，一根烟囱冒着炊烟。水渠有清亮的水流。',
  },
  { id: 'open_1', from: 'town_1', seed: 53001, prompt: '移除前景中央的石头土灶、铁锅、篝火和升起的烟，那里变成一片平整的空地，只有压实的黄土和零星碎石。' + KEEP_REST },
  { id: 'open_2', from: 'town_2', seed: 53002, prompt: '移除前景中央的茅草顶灶房、烟囱和升起的烟，那里变成一片平整的空地，只有压实的泥土和零星碎石，能看到空地后方的工棚与山脚房屋。' + KEEP_REST },
  { id: 'open_3', from: 'town_3', seed: 53003, prompt: '移除前景中央的两层灶楼、烟囱和升起的烟，那里变成一片平整开阔的石板空地，能看到空地后方的木料场与山脚楼阁。' + KEEP_REST },
  { id: 'woodlot_3', from: 'open_3', seed: 53011, prompt: '把右侧堆满木料的工坊改成一座宏伟的国风木作大工坊：三层木构楼阁依山而建，每层都有完整的青瓦飞檐屋顶和红漆立柱，敞开的底层透出暖黄灯火，楼旁立着一架高大的木制吊车，门前码着整齐的圆木垛，朝阳照亮瓦面与檐角，轮廓清晰。前景中央的石板空地保持空旷。' + KEEP_REST },
  { id: 'farm_1', from: 'open_1', seed: 53031, prompt: '左侧龟裂的黄土坡改成刚刚重新开垦的梯田：最下面两三级田垄整齐，冒出稀疏低矮的嫩绿麦苗，土壤湿润呈深褐色；上面几级仍是干土和枯草。坡顶有一间低矮简陋的茅草棚。水渠里有浅浅一层清亮的流水。' + KEEP_REST.replace('水渠、梯田、', '') },
  { id: 'waterwheel_scene', from: 'open_2', seed: 53021, prompt: '在画面左侧梯田与水渠之间的水渠左岸，添一架高大的国风木制水车，圆形轮辐清晰，轮缘挂着竹制水斗，下缘浸在渠水里，溅起白色水花。' + KEEP_REST },
]

const DECOR_PROMPTS: Record<string, string> = {
  waterwheel: '一架高大的国风木制水车，圆形轮辐清晰完整，轮缘挂着一圈竹制水斗，架在结实的木架和石砌基座上，水斗里洒下细细水流。',
}

const RESIDENT_PROMPTS: Record<string, string> = {
  姜满: '一位四十多岁的虚构村庄守渠女子，皮肤晒得黝黑，眼神沉稳带笑，头发用粗布巾简单扎起，'
    + '穿洗旧的靛蓝粗布短褐，袖口挽起，肩上扛一把铁锹，衣角沾着泥点，身后是石砌水渠和晨雾中的田地。',
}

type Kind = 'scene' | 'sprite' | 'portrait'

interface Job {
  id: string
  kind: Kind
  prompt: string
  width: number
  height: number
  seed: number
  from?: string
  /** 发布路径，整图另由 `LAYERS` 切 */
  target?: string
}

const W = 832
const H = 1088
/** 改图会在底边留下一条噪点，发布时裁掉。界面的 `ZONES` 按裁后的尺寸写 */
const PUBLISH_H = 1064

function jobs(): Job[] {
  const list: Job[] = SCENES.map((s) => ({ ...s, kind: 'scene', width: W, height: H }))
  for (const { decor, resident } of CAMP_STORIES) {
    if (!DECOR_PROMPTS[decor.id] || !RESIDENT_PROMPTS[resident.name]) throw new Error(`${decor.id} / ${resident.name} 缺提示词`)
    list.push({
      id: decor.id, kind: 'sprite', width: 512, height: 512, seed: hashSeed(`camp:${decor.id}`), target: campDecorArt(decor.id),
      prompt: SPRITE + DECOR_PROMPTS[decor.id],
    }, {
      id: `resident_${decor.id}`, kind: 'portrait', width: 512, height: 512, seed: hashSeed(`camp:resident_${decor.id}`),
      target: campResidentArt(decor.id), prompt: PORTRAIT + RESIDENT_PROMPTS[resident.name],
    })
  }
  return list
}

type Area = readonly (readonly [number, number])[]
/** 建筑各档共用同一块占地，坐标是整图上的百分比 */
const FARM: Area = [[-5, 41], [11, 38], [27, 38], [31, 54], [42.5, 59], [41.5, 65], [27, 87], [34, 105], [-5, 105]]
const WOODLOT: Area = [[70, 45], [78, 38], [105, 36], [105, 77], [79, 77], [67, 71], [66, 61]]
/** 灶房贴着轮廓切，不含炊烟：烟带着背后的山体，叠到别的底图上会露出补丁，由界面另画 */
const KITCHEN: Record<number, Area> = {
  1: [[49, 74], [68, 74], [69, 87], [49, 87]],
  2: [[56, 66], [62.5, 66], [62.5, 73], [75, 73], [87, 82], [87, 93], [59, 93], [39, 87], [39, 78], [50, 73], [56, 72]],
  3: [[56, 54], [66, 54], [66, 62], [78, 62], [83, 66], [88, 74], [88, 92], [60, 96], [36, 92], [37, 76], [42, 66], [48, 62], [56, 62]],
}
/** 满级工坊的主体，瓦面与背后山色接近，靠比对会漏出破洞 */
const WOODLOT_3_BODY: Area = [[70, 33.5], [73, 34], [88, 40.5], [86, 47], [90, 49], [89, 57], [90, 60], [90, 69], [48, 69], [48, 61.5], [56, 53], [52, 49], [62, 43], [59, 41]]
const WOODLOT_3: Area = [[43, 30], [105, 30], [105, 78], [64, 78], [43, 74]]
const WHEEL: Area = [[13, 57], [38, 57], [38, 92], [13, 92]]

/**
 * `without` 是同一阶段去掉该物的整图：只留两张图不同的地方，轮廓贴着物件走。
 * `solid` 之内整块保留，用来盖住底图上别的阶段的残留。
 */
const LAYERS: { target: string; from: string; area?: Area; without?: string; solid?: Area[] }[] = [
  ...[1, 2, 3].map((n) => ({ target: campCityArt(n), from: `open_${n}` })),
  ...[1, 2, 3].map((n) => ({ target: campBuildingArt('farm', n), from: n === 1 ? 'farm_1' : `open_${n}`, area: FARM })),
  ...[1, 2].map((n) => ({ target: campBuildingArt('woodlot', n), from: `open_${n}`, area: WOODLOT })),
  { target: campBuildingArt('woodlot', 3), from: 'woodlot_3', area: WOODLOT_3, without: 'open_3', solid: [WOODLOT, WOODLOT_3_BODY] },
  ...[1, 2, 3].map((n) => ({ target: campBuildingArt('kitchen', n), from: `town_${n}`, area: KITCHEN[n], without: `open_${n}` })),
  { target: campDecorLayer('waterwheel'), from: 'waterwheel_scene', area: WHEEL, without: 'open_2' },
]

const outOf = (id: string) => join(OUT_DIR, `${id}.png`)

function build(): void {
  const i = process.argv.indexOf('--ids')
  const only = i >= 0 ? new Set(process.argv[i + 1].split(',')) : null
  const items = jobs().filter((j) => !only || only.has(j.id)).map(({ id, prompt, width, height, seed, from }) => ({
    id, prompt, width, height, steps: 30, seed, out: outOf(id), ...(from ? { references: [outOf(from)] } : {}),
  }))
  mkdirSync(OUT_DIR, { recursive: true })
  writeFileSync(JOBS_FILE, JSON.stringify({ model: 'Qwen/Qwen-Image-2.1', items }, null, 2))
  console.log(`任务 ${items.length} 张 → ${JOBS_FILE}`)
}

/** 白边最宽几个像素 */
const FRINGE = 4
/** 围在建筑里的白底：至少这么多像素，平均亮度至少这么高 */
const HOLE_MIN = 40
const HOLE_WHITE = 246

/**
 * 抠掉与四边连通的白底，以及被棚架围住的成片纯白。白墙带阴影，达不到纯白，不受影响。
 * 边缘几个像素混有白色：取里侧最近的实色当前景，反推透明度，叠到深色底上才没有白边。
 */
async function cutout(file: string): Promise<Sharp> {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: w, height: h } = info
  const src = Uint8Array.from(data)
  /** 到白底的距离：0 为白底，1..FRINGE 为边缘，FRINGE+1 为实体 */
  const dist = new Uint8Array(w * h).fill(FRINGE + 1)
  const neighbors = (p: number) => {
    const x = p % w
    return [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w].filter((q) => q >= 0 && q < w * h)
  }
  const white = (p: number) => {
    const o = p * 4
    const low = Math.min(src[o], src[o + 1], src[o + 2])
    return low >= 228 && Math.max(src[o], src[o + 1], src[o + 2]) - low <= 14
  }
  let front: number[] = []
  for (let p = 0; p < w * h; p++) {
    const edge = p < w || p >= w * (h - 1) || p % w === 0 || p % w === w - 1
    if (edge && white(p)) { dist[p] = 0; front.push(p) }
  }
  for (let i = 0; i < front.length; i++) {
    for (const q of neighbors(front[i])) if (dist[q] !== 0 && white(q)) { dist[q] = 0; front.push(q) }
  }
  const visited = new Uint8Array(w * h)
  for (let p = 0; p < w * h; p++) {
    if (visited[p] || dist[p] === 0 || !white(p)) continue
    const patch = [p]
    visited[p] = 1
    let sum = 0
    for (let i = 0; i < patch.length; i++) {
      const o = patch[i] * 4
      sum += Math.min(src[o], src[o + 1], src[o + 2])
      for (const q of neighbors(patch[i])) if (!visited[q] && dist[q] !== 0 && white(q)) { visited[q] = 1; patch.push(q) }
    }
    if (patch.length < HOLE_MIN || sum / patch.length < HOLE_WHITE) continue
    for (const q of patch) { dist[q] = 0; front.push(q) }
  }
  for (const p of front) data[p * 4 + 3] = 0
  for (let d = 1; d <= FRINGE; d++) {
    front = front.flatMap((p) => neighbors(p).filter((q) => dist[q] > d && (dist[q] = d)))
  }
  const R = FRINGE + 3
  for (let p = 0; p < w * h; p++) {
    if (dist[p] === 0 || dist[p] > FRINGE) continue
    const x = p % w
    const y = (p - x) / w
    let best = -1
    let near = Infinity
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      if (x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue
      const q = p + dy * w + dx
      if (dist[q] > FRINGE && dx * dx + dy * dy < near) { near = dx * dx + dy * dy; best = q }
    }
    const o = p * 4
    // 比边缘还细的部分（草叶、枝条）里侧没有实色，按自身深浅定透明度
    const ink = [0, 1, 2].map((c) => 255 - (best < 0 ? Math.min(src[o + c], 120) : src[best * 4 + c]))
    const alpha = ink.reduce((sum, v, c) => sum + v * (255 - src[o + c]), 0) / ink.reduce((sum, v) => sum + v * v, 1)
    if (alpha >= 1) continue
    for (let c = 0; c < 3; c++) data[o + c] = 255 - ink[c]
    data[o + 3] = Math.round(Math.max(0, alpha) * 255)
  }
  return sharp(data, { raw: { width: w, height: h, channels: 4 } })
}

/** 单通道图：高斯模糊后按阈值二值化 */
async function threshold(px: Buffer, blur: number, min: number): Promise<Buffer> {
  return sharp(px, { raw: { width: W, height: H, channels: 1 } }).blur(blur).threshold(min).extractChannel(0).raw().toBuffer()
}

async function areaMask(area: Area, feather = 6): Promise<Buffer> {
  const points = area.map(([x, y]) => `${x / 100 * W},${y / 100 * H}`).join(' ')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%"/><polygon points="${points}" fill="#fff"/></svg>`
  return sharp(Buffer.from(svg)).blur(feather).removeAlpha().extractChannel(0).raw().toBuffer()
}

async function cutLayer({ from, area, without, solid: whole }: typeof LAYERS[number]): Promise<Sharp> {
  const rgb = await sharp(outOf(from)).removeAlpha().raw().toBuffer()
  if (!area) return sharp(rgb, { raw: { width: W, height: H, channels: 3 } })
  const mask = await areaMask(area)
  if (without) {
    const base = await sharp(outOf(without)).removeAlpha().raw().toBuffer()
    const diff = Buffer.alloc(W * H)
    for (let p = 0; p < W * H; p++) {
      diff[p] = Math.max(...[0, 1, 2].map((c) => Math.abs(rgb[p * 3 + c] - base[p * 3 + c])))
    }
    // 先去噪，再向外扩几个像素并羽化
    const solid = await threshold(await threshold(diff, 3, 20), 5, 60)
    const soft = await sharp(solid, { raw: { width: W, height: H, channels: 1 } }).blur(3).extractChannel(0).raw().toBuffer()
    for (let p = 0; p < W * H; p++) mask[p] = mask[p] * soft[p] / 255
    for (const a of whole ?? []) (await areaMask(a, 3)).forEach((v, p) => { mask[p] = Math.max(mask[p], v) })
  }
  const rgba = Buffer.alloc(W * H * 4)
  for (let p = 0; p < W * H; p++) {
    rgb.copy(rgba, p * 4, p * 3, p * 3 + 3)
    rgba[p * 4 + 3] = mask[p]
  }
  return sharp(rgba, { raw: { width: W, height: H, channels: 4 } })
}

async function publish(): Promise<void> {
  for (const layer of LAYERS) {
    const need = [layer.from, ...(layer.without ? [layer.without] : [])].filter((id) => !existsSync(outOf(id)))
    if (need.length > 0) { console.log(`${layer.target} 缺整图：${need.join('、')}`); continue }
    const out = await sharp(await (await cutLayer(layer)).png().toBuffer()).extract({ left: 0, top: 0, width: W, height: PUBLISH_H }).webp({ quality: 84, effort: 6 }).toBuffer()
    writeFileSync(join(ROOT, 'public', layer.target.slice(1)), out)
    console.log(`${layer.target}  ${Math.round(out.length / 1024)}KB`)
  }
  const all = jobs().filter((j): j is Job & { target: string } => !!j.target)
  const missing = all.filter((j) => !existsSync(outOf(j.id)))
  if (missing.length > 0) console.log(`缺产物，跳过：${missing.map((j) => j.id).join('、')}`)
  for (const job of all) {
    if (missing.includes(job)) continue
    const file = join(ROOT, 'public', job.target.slice(1))
    mkdirSync(dirname(file), { recursive: true })
    const image = job.kind === 'sprite'
      ? sharp(await (await cutout(outOf(job.id))).png().toBuffer()).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 8 })
      : sharp(readFileSync(outOf(job.id)))
    const width = job.kind === 'sprite' ? 420 : 256
    const out = await image.resize({ width, height: width, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84, effort: 6 }).toBuffer()
    writeFileSync(file, out)
    console.log(`${job.target}  ${Math.round(out.length / 1024)}KB`)
  }
}

const cmd = process.argv[2]
if (cmd === 'build') build()
else if (cmd === 'run') execFileSync(PYTHON, [join(ROOT, 'tools/artgen/qwen-runner.py'), '--jobs', JOBS_FILE], { stdio: 'inherit' })
else if (cmd === 'publish') await publish()
else {
  console.error('子命令：build / run / publish')
  process.exitCode = 1
}
