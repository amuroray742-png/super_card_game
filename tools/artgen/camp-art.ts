/**
 * 营地聚落的全景、建筑和居民图，本机 qwen-image2.1 出图。
 *
 *   npm run art:camp -- build [--ids a,b]   生成任务清单
 *   npm run art:camp -- run                 出图，支持续跑
 *   npm run art:camp -- publish             发布到 public/camp/
 *
 * 建筑画在纯白底上，发布时从四边向内抠掉白底，叠到全景的空地上。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp, { type Sharp } from 'sharp'
import { CAMP_SCENE_ART, campBuildingArt, campDecorArt, campResidentArt } from '../../src/core/config/art.ts'
import { CAMP_BUILDINGS, CAMP_STORIES } from '../../src/core/config/camp.ts'
import { CAMP } from '../../src/core/config/economy.ts'
import type { CampBuildingId } from '../../src/core/model/types.ts'
import { hashSeed } from '../../src/core/rng.ts'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const OUT_DIR = join(ROOT, 'tools/artgen/local-out/camp')
const JOBS_FILE = join(OUT_DIR, 'jobs.json')
const PYTHON = process.env.SGW_PYTHON ?? 'C:\\Users\\wepie\\anaconda3\\envs\\qwen-image21\\python.exe'

const NO_TEXT = '画面中没有任何文字、字母、数字、水印、边框'
const SCENE = '半写实厚涂CG国风手游场景原画，笔触细腻有厚度，光影层次丰富，黎明时分，左侧冷青蓝雾气、右侧橙金晨光，'
  + `主光从右上方斜照，非平涂非像素非水墨。${NO_TEXT}、人物。`
const SPRITE = '半写实厚涂CG国风手游的建筑素材图，约三十度俯视的四分之三视角，单独一座建筑完整居中，四周留出空白，'
  + '主光从右上方斜照，暖色受光、冷色背光，笔触细腻、轮廓清晰。背景是完全均匀的纯白色，没有地平线、没有投影、没有远景。'
  + `${NO_TEXT}、人物。`
const PORTRAIT = `半写实厚涂CG国风手游角色半身像，笔触细腻有厚度，黎明时分，左侧冷青蓝雾气、右侧橙金晨光。${NO_TEXT}。`

/** 每座建筑从简陋到完备的样子，档数与 `CAMP.LOOK_LEVELS` 一致 */
const BUILDING_PROMPTS: Record<CampBuildingId, readonly string[]> = {
  farm: [
    '一小片刚翻过的方形菜地，几垄稀疏的麦苗，旁边一间低矮简陋的茅草棚，竹篱笆有缺口，一只木水桶。',
    '一片整齐的方形农田，几垄齐腰的青绿麦苗，中间有引水的小石渠，旁边一间夯土墙茅草顶的农舍，竹篱笆完整，门口放着锄头和箩筐。',
    '一片丰收的方形农田，金黄饱满的麦浪，石砌引水渠环绕，旁边一座青瓦白墙的大谷仓，门前堆着麦垛和装满谷子的粮袋。',
  ],
  woodlot: [
    '一小块林间空地，一顶打着补丁的粗布棚子，旁边几根刚砍下的圆木和两个树桩，一把斧头插在树桩上。',
    '一处伐木场，一座木柱草顶的工棚，整齐堆叠的圆木垛，一座锯木架上架着半锯开的原木，旁边两棵松树。',
    '一座完备的国风木料场，青瓦木构大工棚，棚内码着整齐的木板和梁柱，旁边高大的圆木垛与木制吊架，四周几棵挺拔松树。',
  ],
  kitchen: [
    '一座简陋的露天灶台，几块石头垒成的土灶上架着一口铁锅，上方用木棍撑着一块粗布遮雨，旁边一小堆柴火和一只陶罐。',
    '一间夯土墙茅草顶的小灶房，一根砖烟囱冒着淡淡炊烟，门口有土灶和案板，旁边码着柴堆和两只陶缸。',
    '一座宽敞的国风砖木灶房，青瓦屋顶，两根砖烟囱冒着淡淡炊烟，敞开的门内透出暖黄灶火，檐下挂着成串干粮和灯笼，门前整齐码着柴堆与大陶缸。',
  ],
}

const DECOR_PROMPTS: Record<string, string> = {
  waterwheel: '一架高大的国风木制水车，圆形轮辐清晰完整，轮缘挂着一圈竹制水斗，架在结实的木架和石砌基座上，水斗里洒下细细水流。',
}

const RESIDENT_PROMPTS: Record<string, string> = {
  姜满: '一位四十多岁的虚构村庄守渠女子，皮肤晒得黝黑，眼神沉稳带笑，头发用粗布巾简单扎起，'
    + '穿洗旧的靛蓝粗布短褐，袖口挽起，肩上扛一把铁锹，衣角沾着泥点，身后是石砌水渠和晨雾中的田地。',
}

/** 选定的种子。全景的空地位置与界面坐标对应，换种子要同步改 CampView 的 SPOTS */
const PICKED_SEEDS: Record<string, number> = { settlement: 4200, farm_1: 4201, kitchen_3: 4202 }

type Kind = 'scene' | 'sprite' | 'portrait'

interface Job {
  id: string
  kind: Kind
  prompt: string
  width: number
  height: number
  /** 发布路径 */
  target: string
}

function jobs(): Job[] {
  const list: Job[] = [{
    id: 'settlement', kind: 'scene', width: 960, height: 800, target: CAMP_SCENE_ART,
    prompt: `${SCENE}高处俯瞰的山谷聚落全景：一条石砌水渠从画面右上方的远处闸口流下，弯弯曲曲穿过谷地流向左下角，渠水清亮；`
      + '三块平整好的空地分布在画面左侧中部、右侧中部和下方中央，空地上只有压实的泥土和少量碎石，没有房屋；'
      + '土路把三块空地连起来；四周是低矮的夯土围墙残段、枯草和几棵老松，远处是层叠山影与雾。',
  }]
  for (const { id } of CAMP_BUILDINGS) {
    const prompts = BUILDING_PROMPTS[id]
    if (prompts.length !== CAMP.LOOK_LEVELS.length) throw new Error(`${id} 的外观提示词与档数不符`)
    prompts.forEach((text, i) => list.push({
      id: `${id}_${i + 1}`, kind: 'sprite', width: 512, height: 512, prompt: SPRITE + text, target: campBuildingArt(id, i + 1),
    }))
  }
  for (const { decor, resident } of CAMP_STORIES) {
    if (!DECOR_PROMPTS[decor.id] || !RESIDENT_PROMPTS[resident.name]) throw new Error(`${decor.id} / ${resident.name} 缺提示词`)
    list.push({
      id: decor.id, kind: 'sprite', width: 512, height: 512, target: campDecorArt(decor.id),
      prompt: SPRITE + DECOR_PROMPTS[decor.id],
    }, {
      id: `resident_${decor.id}`, kind: 'portrait', width: 512, height: 512, target: campResidentArt(decor.id),
      prompt: PORTRAIT + RESIDENT_PROMPTS[resident.name],
    })
  }
  return list
}

const outOf = (id: string) => join(OUT_DIR, `${id}.png`)

function build(): void {
  const i = process.argv.indexOf('--ids')
  const only = i >= 0 ? new Set(process.argv[i + 1].split(',')) : null
  const items = jobs().filter((j) => !only || only.has(j.id)).map(({ id, prompt, width, height }) => ({
    id, prompt, width, height, steps: 30, seed: PICKED_SEEDS[id] ?? hashSeed(`camp:${id}`), out: outOf(id),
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

async function publish(): Promise<void> {
  const all = jobs()
  const missing = all.filter((j) => !existsSync(outOf(j.id)))
  if (missing.length > 0) console.log(`缺产物，跳过：${missing.map((j) => j.id).join('、')}`)
  for (const job of all) {
    if (missing.includes(job)) continue
    const file = join(ROOT, 'public', job.target.slice(1))
    mkdirSync(dirname(file), { recursive: true })
    const image = job.kind === 'sprite'
      ? sharp(await (await cutout(outOf(job.id))).png().toBuffer()).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 8 })
      : sharp(readFileSync(outOf(job.id)))
    const width = job.kind === 'scene' ? 960 : job.kind === 'sprite' ? 420 : 256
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
