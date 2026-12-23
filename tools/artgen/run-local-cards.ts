/**
 * 英灵卡面的本机出图流水线（qwen-image2.1）。
 *
 * 用法：npm run art:cards -- <子命令>
 *
 *   build    生成任务清单  [--ids a,b] [--rarity SSR] [--takes 1,2] [--ref] [--steps N]
 *   edit     在候选图上修改  --ids a --from 4,3 --note "修改要求" [--takes 5,6]
 *            第一张是底图，其余作参考；结果按新的 take 命名
 *   run      调起 Python 执行器，已有的图自动跳过  [--limit N] [--force]
 *   sheet    候选图拼版，附 72px 头像裁切  [--ids a,b] [--old] [--columns N] [--out x.png]
 *   publish  按 picks.json 发布，72 人必须全部选定
 *
 * 候选图命名为 `<id>.<take>.png`，take 决定种子；带参考图的候选为 `<id>.<take>r.png`。
 * 选定结果写在 `local-out/cards/picks.json`：{ "xiangyu": "2", ... }。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { hashSeed } from '../../src/core/rng.ts'
import { AVATAR_CROP, gateUltimateArt, portraitPath } from '../../src/core/config/art.ts'
import { ROSTER } from '../../src/core/config/heroes/roster.ts'
import { encodeCard } from './card-encode.ts'
import { buildCardPrompt } from './prompt.ts'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const DIR = join(ROOT, 'tools/artgen/local-out/cards')
const JOBS = join(DIR, 'jobs.json')
const PICKS = join(DIR, 'picks.json')
const PYTHON = process.env.SGW_PYTHON ?? 'C:\\Users\\wepie\\anaconda3\\envs\\qwen-image21\\python.exe'
const SIZE = { width: 768, height: 1024 }

const flag = (name: string) => process.argv.includes(`--${name}`)
function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const list = (name: string) => arg(name)?.split(',').map((s) => s.trim()).filter(Boolean)

function selected() {
  const ids = list('ids')
  const unknown = ids?.filter((id) => !ROSTER.some((h) => h.id === id)) ?? []
  if (unknown.length) throw new Error(`未知英灵：${unknown.join(', ')}`)
  const rarity = list('rarity')
  return ROSTER.filter((h) => (!ids || ids.includes(h.id)) && (!rarity || rarity.includes(h.rarity)))
}

async function build() {
  mkdirSync(DIR, { recursive: true })
  const useRef = flag('ref')
  const items = []
  for (const take of list('takes') ?? ['1']) {
    for (const { id } of selected()) {
      let reference: string | undefined
      if (useRef) {
        reference = join(DIR, `${id}.ref.png`)
        const art: { path: string; x?: number; width?: number; height?: number } = gateUltimateArt(id)
        const source = sharp(join(ROOT, 'public', art.path))
        // 早期立绘两人共用一张图，按登记的裁切框取本人
        if (art.width && art.height) {
          source.extract({ left: art.x ?? 0, top: 0, width: art.width, height: art.height })
        }
        await source.flatten({ background: '#777' }).png().toFile(reference)
      }
      const name = `${id}.${take}${useRef ? 'r' : ''}`
      const prompt = buildCardPrompt(id)
      items.push({
        id: name,
        prompt: useRef
          ? `参考图只用于沿用人物的面貌、发型和服装配色，重新设计姿势、构图和背景。\n${prompt}`
          : prompt,
        seed: hashSeed(`card:${id}:${take}`),
        steps: Number(arg('steps') ?? 30),
        ...SIZE,
        references: reference && [reference],
        out: join(DIR, `${name}.png`),
      })
    }
  }
  writeJobs(items)
}

function writeJobs(items: { id: string }[]) {
  writeFileSync(JOBS, JSON.stringify({ model: 'Qwen/Qwen-Image-2.1', items }, null, 2), 'utf8')
  console.log(`任务清单 ${items.length} 张 → ${JOBS}`)
}

function edit() {
  const note = arg('note')
  const from = list('from')
  const takes = list('takes')
  const heroes = selected()
  if (!note || !from || !takes || heroes.length !== 1) throw new Error('edit 需要单个 --ids，以及 --from、--takes、--note')
  const { id } = heroes[0]
  const references = from.map((take) => join(DIR, `${id}.${take}.png`))
  const lost = references.filter((file) => !existsSync(file))
  if (lost.length) throw new Error(`找不到候选图：${lost.join('、')}`)
  writeJobs(takes.map((take) => ({
    id: `${id}.${take}`,
    prompt: note,
    seed: hashSeed(`card:${id}:${take}`),
    steps: Number(arg('steps') ?? 30),
    ...SIZE,
    references,
    out: join(DIR, `${id}.${take}.png`),
  })))
}

function run() {
  const args = [join(ROOT, 'tools/artgen/qwen-runner.py'), '--jobs', JOBS]
  const limit = arg('limit')
  if (limit) args.push('--limit', limit)
  if (flag('force')) args.push('--force')
  execFileSync(PYTHON, args, { stdio: 'inherit', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } })
}

const label = (text: string, width: number) =>
  Buffer.from(
    `<svg width="${width}" height="26"><text x="4" y="19" font-size="16" fill="#fff" font-family="Microsoft YaHei">${text}</text></svg>`,
  )

/** 按 AVATAR_CROP 裁出战斗头像，验证脸是否落在圆内。 */
async function avatar(file: string) {
  const { width = 0, height = 0 } = await sharp(file).metadata()
  const side = Math.round(width * AVATAR_CROP.hero.sizeRatio)
  return sharp(file)
    .extract({
      left: Math.round((width - side) / 2),
      top: Math.round(height * AVATAR_CROP.hero.topRatio),
      width: side,
      height: side,
    })
    .resize(72, 72)
    .png()
    .toBuffer()
}

async function sheet() {
  const W = 300
  const H = 400
  const ROW = H + 30
  const cards: { text: string; file: string }[] = []
  const files = readdirSync(DIR)
  for (const { id, name } of selected()) {
    const takes = files.filter((f) => new RegExp(`^${id}\\.\\d+r?\\.png$`).test(f)).sort()
    if (!takes.length) continue
    if (flag('old')) cards.push({ text: `${name} · 旧`, file: join(ROOT, 'public', portraitPath(id)) })
    for (const f of takes) cards.push({ text: `${name} · ${f.split('.')[1]}`, file: join(DIR, f) })
  }
  if (!cards.length) throw new Error('没有候选图')
  const columns = Number(arg('columns') ?? 6)
  const layers = []
  for (const [i, card] of cards.entries()) {
    const left = (i % columns) * (W + 6)
    const top = Math.floor(i / columns) * ROW
    layers.push(
      { input: await sharp(card.file).resize(W, H, { fit: 'cover' }).png().toBuffer(), left, top },
      { input: await avatar(card.file), left: left + W - 76, top: top + H - 76 },
      { input: label(card.text, W), left, top: top + H },
    )
  }
  const out = join(DIR, arg('out') ?? 'sheet.png')
  await sharp({
    create: {
      width: Math.min(columns, cards.length) * (W + 6),
      height: Math.ceil(cards.length / columns) * ROW,
      channels: 3,
      background: '#1b1b1d',
    },
  })
    .composite(layers)
    .png()
    .toFile(out)
  console.log(`拼版 ${cards.length} 张 → ${out}`)
}

/** 先全部编码再写入，避免中途失败留下新旧混用的卡面。 */
async function publish() {
  const picks: Record<string, string> = existsSync(PICKS) ? JSON.parse(readFileSync(PICKS, 'utf8')) : {}
  const fileOf = (id: string) => join(DIR, `${id}.${picks[id]}.png`)
  const missing = ROSTER.filter(({ id }) => !picks[id] || !existsSync(fileOf(id)))
  if (missing.length) throw new Error(`尚未选定 ${missing.length} 张：${missing.map((h) => h.name).join('、')}`)
  const cards = await Promise.all(
    ROSTER.map(async ({ id }) => ({
      path: join(ROOT, 'public', portraitPath(id)),
      data: await encodeCard(readFileSync(fileOf(id))),
    })),
  )
  for (const card of cards) writeFileSync(card.path, card.data)
  const bytes = cards.reduce((sum, card) => sum + card.data.length, 0)
  console.log(`已发布 ${cards.length} 张，共 ${(bytes / 1024 / 1024).toFixed(1)}MB`)
}

const commands: Record<string, () => void | Promise<void>> = { build, edit, run, sheet, publish }
const command = commands[process.argv[2] ?? '']
if (!command) {
  console.error('可用子命令：build / edit / run / sheet / publish')
  process.exit(1)
}
await command()
