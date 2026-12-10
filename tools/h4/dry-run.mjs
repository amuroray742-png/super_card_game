// H4 **满规模干跑**：40 个账号各跑一局「机器人代玩」，用来在真人局之前
// 把整条链路（建档 → 十连 → 编队 → 战斗 → 签到 → 采集）在**满样本量**下压一遍。
//
// ⚠⚠ **这不是真人数据**：真人局必须由玩家在浏览器/手机上玩。
//   本脚本产出的报告只能用来验证**管道与判定**，**绝不可**用来拍板 B1。
//
// 用法：npm run h4:dry   （必须在仓库根目录跑：它按相对路径读本轮清单）
import { readFileSync } from 'node:fs'

const manifest = JSON.parse(readFileSync('server/data/h4/manifest.json', 'utf8'))
const PASSWORD = 'H4Greybox2026'
const PACK = 'pack_newbie_ten'

/** 每组的账号数（与 `h4:seed` 的口径一致） */
const perGroup = 20

async function post(base, path, body, token) {
  const headers = { 'content-type': 'application/json' }
  if (token) headers.authorization = 'Bearer ' + token
  const res = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) })
  const text = await res.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    json = { raw: text.slice(0, 120) }
  }
  return { status: res.status, body: json }
}

/**
 * 一个账号的一局（行为按序号变化，模拟不同玩家的节奏）：
 * - 十连次数：1 + (i % 3) 次 ⇒ A 组资源少，第三次常常**余额不够**（这本身就是真实差异）
 * - 签到：偶数序号才签
 * - 打完第 1 关就退：i % 5 === 3 的账号**不挑战**（直接退出）
 */
async function play(base, username, groupKey, i) {
  let seq = 0
  const act = async (action) => {
    seq += 1
    // ⚠ 必须带 token（漏了就是 401，动作全被拒 ⇒ 账号「有档但什么也没干」）
    return post(base, '/api/action', { actionId: `dry-${username}-${seq}`, action }, token)
  }

  const login = await post(base, '/api/auth/login', { username, password: PASSWORD })
  if (login.status !== 200) return { username, groupKey, error: `登录失败 ${login.status}` }
  const token = login.body.accessToken

  await act({ type: 'save.create' })

  const wantPulls = 1 + (i % 3)
  let pulls = 0
  let heroes = []
  for (let p = 0; p < wantPulls; p += 1) {
    const r = await act({ type: 'gacha.openPack', packId: PACK })
    if (!r.body?.ok) break // 余额不够 ⇒ 抽不了更多（真实情况）
    pulls += 1
    const items = r.body?.result?.items ?? r.body?.items ?? []
    if (!heroes.length) heroes = items.map((it) => it.heroId).filter(Boolean).slice(0, 6)
  }

  if (heroes.length) {
    const slots = [null, null, null, null, null, null]
    heroes.forEach((h, k) => {
      slots[k] = h
    })
    await act({ type: 'team.setSlots', slots })
  }

  let win = null
  if (i % 5 !== 3 && heroes.length) {
    const r = await act({ type: 'campaign.challenge', stageId: 1 })
    win = r.body?.result?.win ?? r.body?.win ?? null
  }

  if (i % 2 === 0) await act({ type: 'daily.signIn' })

  return { username, groupKey, pulls, win }
}

const results = []
for (const g of manifest.groups) {
  const base = `http://127.0.0.1:${g.apiPort}`
  const prefix = g.key === 'A' ? 'h4a' : 'h4b'
  for (let i = 1; i <= perGroup; i += 1) {
    const username = `${prefix}${String(i).padStart(2, '0')}`
    const r = await play(base, username, g.key, i)
    results.push(r)
    console.log(
      `${r.error ? '✗' : '✓'} ${r.username} 抽${r.pulls} 次十连` +
        (r.win === null ? ' · 未挑战' : ` · 首战${r.win ? '胜' : '败'}`) +
        (r.error ? ` · ${r.error}` : ''),
    )
  }
}

const wins = results.filter((r) => r.win === true).length
const played = results.filter((r) => r.win !== null).length
console.log('')
console.log(`干跑完成：${results.length} 个账号 · 挑战了 ${played} 场 · 首胜 ${wins}`)
