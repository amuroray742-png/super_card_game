// H4：单个账号的「一局」模拟（机器人代玩）——用来验证**样本入库链路**。
// ⚠ 这**不是真人数据**：真人局必须由玩家在浏览器/手机上玩。
//
// 用法：npm run h4:one -- h4a01 [A|B]
//   A = A 组（起始 6,000，花 50%）· B = B 组（起始 20,000，花 15%）
//
// 动作链与服务端协议一致：登录 → 建档 → 十连 → 编队 → 通关第 1 关 → 签到
// ⇒ 采集脚本应能看到该账号「有档 / 抽数 10 / 首胜 ✓ / 进主线补给 ✓」
import { readFileSync } from 'node:fs'

const manifest = JSON.parse(readFileSync('server/data/h4/manifest.json', 'utf8'))
const username = process.argv[2] ?? 'h4a01'
const groupKey = (process.argv[3] ?? username[2].toUpperCase()) === 'B' ? 'B' : 'A'
const group = manifest.groups.find((g) => g.key === groupKey)
if (!group) throw new Error(`manifest 里没有 ${groupKey} 组`)
const base = `http://127.0.0.1:${group.apiPort}`
const PASSWORD = 'H4Greybox2026'

let seq = 0
async function post(path, body, token) {
  const headers = { 'content-type': 'application/json' }
  if (token) headers.authorization = 'Bearer ' + token
  const res = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) })
  const text = await res.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    json = { raw: text.slice(0, 200) }
  }
  return { status: res.status, body: json }
}

async function act(token, action) {
  seq += 1
  return post('/api/action', { actionId: `one-${username}-${seq}-${Date.now()}`, action }, token)
}

// ① 登录（种子账号，口令是公开的测试口令）
const login = await post('/api/auth/login', { username, password: PASSWORD })
if (login.status !== 200) {
  console.log(`✗ 登录失败：${login.status} ${JSON.stringify(login.body).slice(0, 200)}`)
  process.exit(1)
}
const token = login.body.accessToken
console.log(`✓ 登录成功：${username}（${groupKey} 组）`)

// ② 建档（服务端按变体写入起始结晶）
const created = await act(token, { type: 'save.create' })
console.log(`✓ 建档：${created.status}`)

// ③ 十连（新手十连包）
const pulled = await act(token, { type: 'gacha.openPack', packId: 'pack_newbie_ten' })
const items = pulled.body?.result?.items ?? pulled.body?.items ?? []
const heroes = items.map((it) => it.heroId).filter(Boolean).slice(0, 6)
console.log(`✓ 十连：${pulled.status} · 抽到 ${items.length} 位英灵（取前 ${heroes.length} 位编队）`)

// ④ 编队（6 槽）
if (heroes.length > 0) {
  const slots = [null, null, null, null, null, null]
  heroes.forEach((h, i) => {
    slots[i] = h
  })
  const team = await act(token, { type: 'team.setSlots', slots })
  console.log(`✓ 编队：${team.status}`)

  // ⑤ 通关第 1 关（⇒ 主线补给教学被触发）
  const battle = await act(token, { type: 'campaign.challenge', stageId: 1 })
  const win = battle.body?.result?.win ?? battle.body?.win
  console.log(`✓ 挑战第 1 关：${battle.status} · 胜=${win}`)
}

// ⑥ 签到（+300 结晶 ⇒ 顺带验「起始池估计」里的小额收入）
const sign = await act(token, { type: 'daily.signIn' })
console.log(`✓ 签到：${sign.status}`)

// ⑦ 回读存档：把关键字段打出来（对齐采集脚本的口径）
const save = await fetch(base + '/api/save', { headers: { authorization: 'Bearer ' + token } })
const body = await save.json()
const p = JSON.parse(body.payload)
console.log(
  `· 当前结晶=${p.player.crystals} 抽数=${p.stats.totalPulls} 通关=${p.campaign.clearedStage} ` +
    `主线补给started=${p.tutorial?.modules?.main_idle?.started} done=${p.tutorial?.modules?.main_idle?.done}`,
)
