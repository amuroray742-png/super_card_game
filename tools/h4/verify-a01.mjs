// H4「首位参与者」链路核验：让叫号表第一个号（h4a01）完整走一局，
// 用来核验**数据确实落库**（服务端存档 + 采集脚本都能读到）。
//
// ⚠⚠ **这不是真人数据**：真人局必须由玩家在浏览器/手机上玩。
//   本脚本只用来核验「链路通、数据入库」，验完**必须清掉这个账号的存档**
//   （一个号只给一个人用 ⇒ 这个号要留给真人的第一位）。
//
// 用法：npm run h4:verify -- h4a01 A
import { readFileSync } from 'node:fs'

const manifest = JSON.parse(readFileSync('server/data/h4/manifest.json', 'utf8'))
const username = process.argv[2] ?? 'h4a01'
const groupKey = (process.argv[3] ?? username[2].toUpperCase()) === 'B' ? 'B' : 'A'
const group = manifest.groups.find((g) => g.key === groupKey)
if (!group) throw new Error(`manifest 里没有 ${groupKey} 组`)
const base = `http://127.0.0.1:${group.apiPort}`
const PASSWORD = 'H4Greybox2026'
const PACK = 'pack_newbie_ten'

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
    json = { raw: text.slice(0, 160) }
  }
  return { status: res.status, body: json }
}
async function act(token, action) {
  seq += 1
  // ⚠ 必须带 token（漏了就是 401，动作全被拒 ⇒ 账号「有档但什么也没干」）
  return post('/api/action', { actionId: `v1-${username}-${seq}-${Date.now()}`, action }, token)
}

// ① 登录
const login = await post('/api/auth/login', { username, password: PASSWORD })
if (login.status !== 200) {
  console.log(`✗ 登录失败：${login.status} ${JSON.stringify(login.body).slice(0, 200)}`)
  process.exit(1)
}
const token = login.body.accessToken
console.log(`✓ 登录成功：${username}（${groupKey} 组 · 起始结晶 ${group.startCrystals}）`)

// ② 建档（服务端按变体写入起始结晶）
const created = await act(token, { type: 'save.create' })
console.log(`✓ 建档：ok=${created.body?.ok} ${created.body?.message ?? ''}`)

// ③ 抽两次十连（A 组口径 = 花掉起始池的一半）
let heroes = []
for (let i = 1; i <= 2; i += 1) {
  const r = await act(token, { type: 'gacha.openPack', packId: PACK })
  if (!r.body?.ok) {
    console.log(`✗ 第 ${i} 次十连失败：${r.body?.code} ${r.body?.message ?? ''}`)
    break
  }
  const items = r.body?.result?.items ?? r.body?.items ?? []
  if (!heroes.length) heroes = items.map((it) => it.heroId).filter(Boolean).slice(0, 6)
  console.log(`✓ 第 ${i} 次十连：抽到 ${items.length} 位英灵`)
}

// ④ 编队（6 槽）
if (heroes.length) {
  const slots = [null, null, null, null, null, null]
  heroes.forEach((h, k) => {
    slots[k] = h
  })
  const team = await act(token, { type: 'team.setSlots', slots })
  console.log(`✓ 编队：ok=${team.body?.ok}（${heroes.length} 人上阵）`)
}

// ⑤ 挑战第 1 关（⇒ 首胜 ⇒ 主线补给教学才会被触发）
const battle = await act(token, { type: 'campaign.challenge', stageId: 1 })
const win = battle.body?.result?.win ?? battle.body?.win
console.log(`✓ 挑战第 1 关：ok=${battle.body?.ok} · 首战${win ? '胜' : '败'}`)

// ⑥ 签到（+300 结晶 ⇒ 顺带验「起始池估计」里的小额收入）
const sign = await act(token, { type: 'daily.signIn' })
console.log(`✓ 签到：ok=${sign.body?.ok}`)

// ⑦ 回读服务端存档（对齐采集脚本的口径）
const res = await fetch(`${base}/api/save`, { headers: { authorization: `Bearer ${token}` } })
const body = await res.json()
const p = JSON.parse(body.payload)
const pulls = p.stats?.totalPulls ?? 0
const spent = pulls * 300
const pool = (p.player?.crystals ?? 0) + spent
console.log('')
console.log('— 服务端存档（核验用）—')
console.log(`  当前结晶=${p.player.crystals} · 抽数=${pulls} · 花费=${spent} · 起始池估计=${pool}（期望 ≈ ${group.startCrystals}）`)
console.log(`  通关数=${p.campaign.clearedStage} · 首胜=${(p.campaign?.clearedStage ?? 0) >= 1}`)
console.log(`  主线补给 started=${p.tutorial?.modules?.main_idle?.started} done=${p.tutorial?.modules?.main_idle?.done}`)
console.log(`  开场步=${p.tutorial?.openingStep} · 存档落库时间=${new Date(body.savedAt).toLocaleString('zh-CN')}`)
