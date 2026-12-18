/* 离线设计样例。切换角色只切换画面，不连接任何游戏接口。 */
const $ = (id) => document.getElementById(id),
  app = $('app'),
  sheet = $('sheet')
const { resources: R, heroes: H, stage: S } = sample
const symbols = {
  mail: 'M3 5h18v14H3z M3 6l9 7 9-7 M3 18l6-7m6 0 6 7',
  gear: 'M10 2h4l.6 2.8 2.3 1.3 2.6-.8 2 3.4-2 2.1v2.4l2 2.1-2 3.4-2.6-.8-2.3 1.3L14 22h-4l-.6-2.8-2.3-1.3-2.6.8-2-3.4 2-2.1v-2.4l-2-2.1 2-3.4 2.6.8 2.3-1.3z M15.3 12a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 1 1 6.6 0',
  expedition: 'M2 2l5 2 12 13-2 2L4 7z M15 20l5-5m-2 3 4 4 M2 22l8-9m4-4 5-5 3-2-2 5-4 4M4 15l5 5',
  camp: 'M2 19L12 6l10 13H2M12 6V1l7 1-7 2M8 19l4-7 4 7M4 22v-3m16 0v3',
  formation: 'M12 2l5 5-5 5-5-5z M5 10l5 5-5 5-4-5z M19 10l4 5-4 5-5-5zM9 19l3 3 3-3',
  bag: 'M6 6l-2 6v8c3 2 13 2 16 0v-8l-2-6zM8 6V3h8v3M4 11l8 3 8-3M12 13v4',
  legacy: 'M3 16q6 0 9 6 3-6 9-6M12 2l5 7-5 8-5-8zM12 5v8M2 7l3 6 4 3M22 7l-3 6-4 3',
  right: 'M9 5l7 7-7 7',
  left: 'M15 5l-7 7 7 7',
  close: 'M5 5l14 14M5 19L19 5',
  pick: 'M4 12l5 5L20 6',
  map: 'M2 6l6-3 8 3 6-3v15l-6 3-8-3-6 3zM8 3v15M16 6v15',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  sliders: 'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21c0-10 16-10 16 0',
  send: 'M3 10L21 3l-7 18-3-8zM11 13L21 3',
  list: 'M6 3h12v18H6zM9 7h6m-6 5h6m-6 5h4',
  box: 'M2 8h20v4H2zM4 12v9h16v-9M12 8v13M12 8C2 8 4-2 12 8c8-10 10 0 0 0',
  flag: 'M5 22V3c6-4 9 4 15 0v11c-6 4-9-4-15 0',
  trash: 'M3 6h18M9 6V3h6v3M5 6l2 15h10l2-15M10 10v7m4-7v7',
  plus: 'M4 12h16M12 4v16',
}
const icon = (key, s = 19) =>
  `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="${symbols[key]}"/></svg>`
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const number = (n) => n.toLocaleString('zh-CN'),
  image = (k) => `<img src="${R[k].art}" alt="${R[k].name}">`
const wallet = { silver: 50000, crystals: 6000 },
  pages = { expedition: '远征', camp: '营地', mail: '邮件中心', admin: '发奖后台' }
let letters = [
  {
    title: '关隘维护补偿',
    text: '上游闸口已修复。感谢领队耐心等候，请查收本次维护补偿。',
    left: '剩余 29 天',
    items: { crystals: 600, silver: 50000 },
  },
  {
    title: '远征队补给',
    text: '补给队带回了新的训练物资，请在出发前领取。',
    left: '剩余 8 小时',
    soon: true,
    items: { expBookSmall: 10, relicStoneTier1: 20 },
  },
  {
    title: '荒原之息 · 路线更新',
    text: '第一章路线图已开放。点击远征页的路线图，可以看到沿途聚落的通水进度。',
    left: '今日',
    items: {},
  },
  {
    title: '启程赠礼',
    text: '愿旅途顺利。',
    left: '昨日',
    read: true,
    taken: true,
    items: { silver: 2000 },
  },
  {
    title: '旧营补给',
    text: '本批物资的领取期限已过。',
    left: '已过期',
    read: true,
    expired: true,
    items: { expBookSmall: 5 },
  },
]
const can = (m) => !m.taken && !m.expired && Object.keys(m.items).length > 0,
  count = () => letters.filter(can).length
let view = 'expedition',
  prev = 'expedition',
  tab = 0,
  filter = '全部',
  collected = false,
  noticeTimer
const act = (fn, label, cls = '', extra = '') =>
  `<button type="button" class="${cls}" onclick="${fn}" ${extra}>${label}</button>`
function toast(text) {
  clearTimeout(noticeTimer)
  $('toast').textContent = text
  $('toast').className = 'on'
  noticeTimer = setTimeout(() => ($('toast').className = ''), 2300)
}
function dialog(title, html, actions = '') {
  sheet.innerHTML = `<header><h2>${title}</h2>${act('sheet.close()', icon('close'), 'square', 'aria-label="关闭"')}</header><section>${html}</section>${actions ? '<footer>' + actions + '</footer>' : ''}`
  if (!sheet.open) sheet.showModal()
}
sheet.onclick = (e) => {
  if (e.target === sheet && e.clientY < sheet.getBoundingClientRect().top) sheet.close()
}
function go(to) {
  sheet.close()
  if (view === 'camp' || view === 'expedition') prev = view
  tab = 0
  if (location.hash === '#/' + to) render()
  else location.hash = '/' + to
}
function switcher() {
  return Object.keys(pages)
    .map((k, i) =>
      act(
        `go('${k}')`,
        `<small>0${i + 1}</small>${pages[k]}${icon('right', 15)}`,
        view === k ? 'active' : '',
      ),
    )
    .join('')
}
function settings() {
  dialog(
    '界面试样',
    `<p>玩家 ID　10086　青崖</p><p>仅供体验，刷新后重置示例数据。</p><div class="choices">${switcher()}</div>`,
  )
}
function render() {
  const hash = location.hash.slice(2)
  view = Object.hasOwn(pages, hash) ? hash : 'expedition'
  if (view !== 'camp') filter = '全部'
  document.body.className = view === 'admin' ? 'ops' : 'game'
  document.title = '待旦 · ' + pages[view] + '试样'
  if (view === 'admin') return renderAdmin()
  const instructions = {
    expedition: '查看关卡、检查队伍战力，或先领回补给。点击顶栏信封进入邮箱。',
    camp: '搜索队员或按稀有度筛选，点击立绘查看队员资料。',
    mail: '打开信件后再领取，或直接全部领取。留意信封红点和资源余额。',
  }
  app.innerHTML = `<aside class="guide"><div class="stamp">待旦</div><h1>界面试样</h1><div class="choices">${switcher()}</div><p>${instructions[view]}</p><small>离线样例 · 刷新后重置</small></aside><main class="phone">
 <header class="wallet">${view === 'mail' ? act('go(prev)', icon('left'), 'square', 'aria-label="返回"') : ''}
 ${['silver', 'crystals'].map((k) => act(`resource('${k}')`, image(k) + number(wallet[k]), 'balance')).join('')}
 <i></i>${act("go('mail')", icon('mail', 22) + (count() ? '<em></em>' : ''), 'square', 'aria-label="邮件中心"')}
 ${act('settings()', icon('gear', 21), 'square', 'aria-label="设置与预览导航"')}</header>
 ${view === 'expedition' ? expedition() : view === 'camp' ? camp() : inbox()}
 <nav>${Object.entries({ expedition: '远征', camp: '营地', formation: '阵位', bag: '背包', legacy: '传承' })
   .map(([k, v]) =>
     act(pages[k] ? `go('${k}')` : `other('${v}')`, icon(k, 22) + v, view === k ? 'selected' : ''),
   )
   .join('')}</nav></main>`
}
function resource(k) {
  dialog(
    R[k].name,
    `<div class="bigitem">${image(k)}${k in wallet ? '当前持有 ' + number(wallet[k]) : R[k].name}</div>`,
  )
}
function other(k) {
  dialog(
    k,
    '<p>本次试样展示远征、营地、邮件中心和奖励发放。请选择要体验的页面。</p><div class="choices">' +
      switcher() +
      '</div>',
  )
}
function expedition() {
  const jobs = ['main', 'relic', 'skill', 'enhance'],
    runs = collected ? [0, 0, 0, 0] : [8, 2, 1, 1]
  return `<article class="journey"><section class="pass">
 <div class="passHead"><span>第一章　荒原之息</span>${act('mapInfo()', icon('map', 15) + '路线图', 'glass')}${act('mapInfo()', '关卡' + icon('right', 14), 'glass')}</div>
 <button class="stage" onclick="mapInfo()"><b>第${S.index}关</b>${S.name.split('·')[1]} ${icon('right', 18)}</button>
 <div class="team">出战队伍　6/6</div><div class="start"><div>队伍战力<div><strong>1,842</strong> / ${number(S.need)}</div><div class="meter"></div></div>${act('checkTeam()', icon('expedition', 18) + '挑战此关', 'gold')}</div></section>
 <div class="dungeons">${[
   ['relic', 'relic', '获得遗物'],
   ['skill', 'skillMatWater', '技能材料'],
   ['enhance', 'relicStoneTier1', '强化石'],
 ]
   .map(([k, img, desc], i) =>
     act(
       `dungeon('${k}','${img}')`,
       `${image(img)}<span><b>${sample.dungeons[k]}</b><small>${desc}</small></span>`,
       'door door' + i,
     ),
   )
   .join('')}</div>
 <section class="supply"><header><h2>${icon('box')}挂机补给</h2><small>已开启 4/4</small>${act('allJobs()', '详情' + icon('right', 13))}</header>
 ${jobs.map((key, i) => act(`allJobs('${key}')`, `<i></i><b>${sample.channels[key]}</b><span>${['第 6 关', '遗窟', '水系', '初阶'][i]}</span><strong>${runs[i]}</strong> 次 ${icon('right', 14)}`, 'job')).join('')}
 ${act('supplies()', collected ? '补给已领取' : '全部领取（12 次）', 'claim', collected ? 'disabled' : '')}
 <small>遗物今日额度剩余 ${collected ? 13 : 15} 件 · 手动挑战不限次数</small></section></article>`
}
function allJobs(key) {
  dialog(
    sample.channels[key] || '挂机补给',
    `<p>当前已开启 4 条补给线。领取会一起结算所有通道已完成的补给。</p>${rewards(collected ? {} : { silver: 1800, expBookSmall: 2, skillMatWater: 1, relicStoneTier1: 1, relic: 2 })}`,
    act('supplies()', collected ? '已领取' : '全部领取', 'gold', collected ? 'disabled' : ''),
  )
}
function supplies() {
  if (collected) return
  collected = true
  wallet.silver += 1800
  render()
  dialog(
    '补给已送达',
    rewards({ silver: 1800, expBookSmall: 2, skillMatWater: 1, relicStoneTier1: 1, relic: 2 }),
    act('sheet.close()', '收下', 'gold'),
  )
}
function dungeon(k, img) {
  dialog(
    sample.dungeons[k],
    `<div class="bigitem">${image(img)}${R[img].name}</div><p>已开启这条补给线。手动挑战和挂机领取分别结算。</p>`,
    act('allJobs()', '查看补给', 'gold'),
  )
}
function mapInfo() {
  dialog(
    '第一章 · 荒原之息',
    `<p>沿着窄堤前往上游水闸。前六关已经打通。</p><div class="steps">${[1, 2, 3, 4, 5, 6, 7].map((i) => '<b>' + i + '</b>').join('')}</div>`,
    act('checkTeam()', '查看出战队伍', 'gold'),
  )
}
function checkTeam() {
  dialog(
    '第 7 关 · 窄堤',
    `<p>队伍战力 1,842　建议战力 ${number(S.need)}</p><div class="teamGrid">${H.slice(0, 6)
      .map((h) => `<div><img src="${h.art}" alt="">${h.name}</div>`)
      .join('')}</div><p>本次体验到出战确认为止，不会消耗资源或改变进度。</p>`,
    act("go('camp')", '查看营地', 'outline') + act('sheet.close()', '返回远征', 'gold'),
  )
}
function camp() {
  return `<article class="camp"><section class="camphead"><div><h1>营地名册</h1><span>${H.length} / ${sample.total}</span></div>${act("other('每日任务')", '每日', 'glass')}${act("other('招募')", '前往召唤', 'gold')}</section>
 <section class="find"><label>${icon('search', 18)}<input type="search" id="query" placeholder="搜索队员姓名或拼音" aria-label="搜索队员姓名或拼音" oninput="results()"></label>${act('filters()', icon('sliders', 17) + (filter === '全部' ? '筛选' : filter), 'outline')}</section>
 <header class="sort"><span>出战 <b>6/6</b></span><small>SSR 4　SR 4　R 2　N 2</small><span id="found">共 12 位</span></header><section class="roster" id="grid">${H.map(card).join('')}</section></article>`
}
function card(h) {
  const i = H.indexOf(h)
  return act(
    'peek(' + i + ')',
    `<img src="${h.art}" alt=""><b>${h.rarity}</b>${i < 6 ? '<small>上阵</small>' : ''}<div><strong>${h.name} <small class="stars">${[3, 2, 3, 2, 2, 1, 3, 2, 1, 2, 1, 2][i]}★</small></strong><small>Lv.${h.level}　${h.role} · ${h.element}</small></div>`,
    'hero ' + h.rarity,
  )
}
function filters() {
  dialog(
    '稀有度筛选',
    '<div class="choices">' +
      ['全部', 'SSR', 'SR', 'R', 'N']
        .map((k) => act(`choose('${k}')`, k + (filter === k ? icon('pick') : '')))
        .join('') +
      '</div>',
  )
}
function choose(k) {
  filter = k
  const s = $('query').value
  sheet.close()
  render()
  $('query').value = s
  results()
}
function results() {
  const r = H.filter(
    (h) =>
      (filter === '全部' || h.rarity === filter) &&
      (h.name.includes($('query').value.trim()) ||
        h.pinyin.includes($('query').value.trim().toLowerCase())),
  )
  $('grid').innerHTML = r.map(card).join('') || '<p>没有找到匹配的队员</p>'
  $('found').textContent = '共 ' + r.length + ' 位'
}
function peek(i) {
  const h = H[i]
  dialog(
    h.name,
    `<img class="portrait" src="${h.art}" alt="${h.name}"><p>${h.rarity}　Lv.${h.level}　${h.role} · ${h.element}　${i < 6 ? '已上阵' : '未上阵'}</p>`,
    act('sheet.close()', '返回名册', 'gold'),
  )
}
function rewards(items) {
  return `<div class="loot">${Object.entries(items)
    .map(([k, v]) => act(`resource('${k}')`, image(k) + `<span>${R[k].name}<b>× ${number(v)}</b></span>`))
    .join('')}</div>`
}
function inbox() {
  const list = letters.filter((m) => !tab || (tab === 1 ? can(m) : m.taken))
  return `<article class="inbox"><div class="mailHero"><h1>邮件中心</h1><span>${count() ? '有 ' + count() + ' 封邮件待领取' : '暂无待领取的奖励'}</span></div>
 <div class="tabs">${['全部邮件', '待领取', '已领取'].map((n, i) => act('setTab(' + i + ')', n, i === tab ? 'on' : '')).join('')}</div>
 <div class="mails">${
   list
     .map((m) => {
       const i = letters.indexOf(m)
       return `<div class="letter ${m.taken || m.expired ? 'quiet' : ''}">
 ${act('openLetter(' + i + ')', `<strong>${m.read ? '' : '<i></i>'}${esc(m.title)}</strong><small class="${m.soon ? 'hot' : ''}">${m.left}</small>`, 'subject')}
 ${act('openLetter(' + i + ')', esc(m.text), 'excerpt')}
 <div class="attach">${Object.entries(m.items)
   .map(([k, v]) => act(`resource('${k}')`, image(k) + '×' + number(v)))
   .join('')}
 ${act(can(m) ? 'take(' + i + ')' : 'openLetter(' + i + ')', can(m) ? '领取' : m.taken ? '已领取' : m.expired ? '已过期' : '查看公告', can(m) ? 'tinygold' : 'read')}</div></div>`
     })
     .join('') || '<p class="empty">这里暂无邮件</p>'
 }</div>
 <footer>${act('clean()', icon('trash', 16) + '清理邮件', 'outline')}${act('take()', count() ? '全部领取（' + count() + '）' : '暂无可领取附件', 'gold', count() ? '' : 'disabled')}</footer></article>`
}
function setTab(n) {
  tab = n
  render()
}
function openLetter(i) {
  const m = letters[i]
  m.read = true
  render()
  dialog(
    esc(m.title),
    `<small>远征队 · ${m.left}</small><p>${esc(m.text)}</p>${rewards(m.items)}`,
    act(
      can(m) ? 'take(' + i + ')' : 'sheet.close()',
      can(m) ? '领取附件' : m.taken ? '已领取' : '关闭',
      'gold',
    ),
  )
}
function take(i) {
  const total = {}
  const rows = (i === undefined ? letters : [letters[i]]).filter(can)
  if (!rows.length) return
  for (const m of rows) {
    m.read = true
    m.taken = true
    for (const [k, v] of Object.entries(m.items)) {
      total[k] = (total[k] || 0) + v
      wallet[k] = (wallet[k] || 0) + v
    }
  }
  render()
  dialog('已领取 ' + rows.length + ' 封邮件', rewards(total), act('sheet.close()', '收下', 'gold'))
}
function removable(m) {
  return m.taken || m.expired || (!Object.keys(m.items).length && m.read)
}
function clean(ok) {
  const n = letters.filter(removable).length
  if (ok) {
    letters = letters.filter((m) => !removable(m))
    sheet.close()
    render()
    toast('已清理 ' + n + ' 封邮件')
    return
  }
  dialog(
    '清理邮件',
    '<p>将清理 ' + n + ' 封已领取、已过期的邮件和已读公告。待领取的奖励和未读公告会保留。</p>',
    act('sheet.close()', '取消', 'outline') + act('clean(true)', '确认清理', 'gold', n ? '' : 'disabled'),
  )
}
let snapshot
const draft = {
  title: '营地扩建补给',
  text: '新营地已经建成，感谢各位领队一路同行。补给随信送达，请在有效期内领取。',
  days: '30',
  target: 0,
  id: '10086',
  items: { crystals: 300, silver: 10000, expBookSmall: 5 },
}
const targets = ['全服已有玩家', '全服含新玩家', '指定玩家'],
  logs = []
const audience = () => (draft.target === 2 ? 1 : 1280)
const unit = (k) => (k === 'shards' ? '项羽同名碎片' : R[k].name)
function renderAdmin() {
  app.innerHTML = `<main class="desktop"><aside class="sidebar"><div class="brand"><b>旦</b>待旦 <span>运营后台</span></div>
 <div class="sidebuttons">${['数据概览', '玩家管理', '邮件管理', '奖励配置', '发放记录', '操作日志'].map((n, i) => act('side(' + i + ')', icon(['grid', 'user', 'mail', 'box', 'clock', 'list'][i]) + n, i === 2 ? 'current' : '')).join('')}</div>
 ${act("go('mail')", icon('left', 16) + '玩家邮箱试样', 'leave')}</aside>
 <section class="desk"><header><span>邮件管理　/　<b>新建邮件</b></span><small>离线演示</small>${icon('user')} 运营管理员</header>
 <div class="work"><div class="heading"><h1>新建邮件</h1><div>${snapshot ? act('restoreDraft()', '恢复草稿', 'link') : ''}${act('saveDraft()', '保存草稿', 'secondary')}</div></div>
 <div class="cols"><div><section class="paper"><h2>收件范围</h2><div class="options">${targets.map((n, i) => act('changeTarget(' + i + ')', n, i === draft.target ? 'chosen' : '')).join('')}</div>
 ${draft.target === 2 ? `<label>玩家 ID<input id="pid" value="${esc(draft.id)}" oninput="draft.id=this.value;review()"></label><p>试样仅提供玩家 10086（青崖）。</p>` : `<p>${draft.target ? '有效期内新建档的玩家也能收到邮件，共用原截止时间。' : '仅发送时已建档的玩家可领取，之后加入的玩家不补发。'}</p>`}</section>
 <section class="paper"><h2>邮件内容</h2><label>标题<input id="title" maxlength="36" value="${esc(draft.title)}" oninput="draft.title=this.value;review()"></label><label>正文<textarea id="msg" rows="3" maxlength="500" oninput="draft.text=this.value;review()">${esc(draft.text)}</textarea></label>
 <label>有效期<select onchange="draft.days=this.value;review()">${['1', '3', '7', '15', '30', '永久'].map((d) => `<option value="${d}" ${d === draft.days ? 'selected' : ''}>${d + (d === '永久' ? '' : ' 天')}</option>`).join('')}</select></label></section>
 <section class="paper"><header><h2>奖励附件</h2>${act('addItem()', icon('plus', 16) + '添加奖励', 'link')}</header>
 ${
   Object.entries(draft.items)
     .map(
       ([k, n]) =>
         `<div class="item">${image(k)}${unit(k)}<input type="number" min="1" step="1" aria-label="${unit(k)}数量" value="${n}" oninput="draft.items['${k}']=Number(this.value);review()">${act(`removeItem('${k}')`, icon('trash', 17), 'square', 'aria-label="删除附件"')}</div>`,
     )
     .join('') || '<p>没有附件时将作为公告发送。</p>'
 }</section></div>
 <div class="review" id="review"></div></div></div></section></main>`
  review()
}
function changeTarget(i) {
  draft.target = i
  render()
}
function saveDraft() {
  snapshot = structuredClone(draft)
  renderAdmin()
  toast('已暂存于本页，刷新后清空')
}
function restoreDraft() {
  Object.assign(draft, structuredClone(snapshot))
  renderAdmin()
}
function removeItem(k) {
  delete draft.items[k]
  render()
}
function addItem() {
  dialog(
    '选择奖励',
    '<div class="choices">' +
      Object.keys(R)
        .filter((k) => k !== 'relic' && !(k in draft.items))
        .map((k) => act(`appendItem('${k}')`, image(k) + unit(k)))
        .join('') +
      '</div>',
  )
}
function appendItem(k) {
  draft.items[k] = 1
  sheet.close()
  render()
}
function problem() {
  if (draft.target === 2 && draft.id !== '10086') return '未找到示例玩家，请输入 10086'
  if (!draft.title.trim() || !draft.text.trim()) return '请填写标题和正文'

  if (
    Object.values(draft.items).some(
      (n) => n < 1 || !Number.isSafeInteger(n) || !Number.isSafeInteger(n * audience()),
    )
  )
    return '请为每项奖励填写有效的正整数'
  return ''
}
function review() {
  const err = problem(),
    scope = draft.target === 2 ? '青崖 · 10086' : targets[draft.target],
    deadline = draft.days === '永久' ? '永久有效' : draft.days + ' 天内有效'
  $('review').innerHTML =
    `<section class="paper"><h2>玩家视角</h2><div class="inset"><small>${deadline}</small><h3>${esc(draft.title)}</h3><p>${esc(draft.text)}</p><div class="attach">${Object.entries(
      draft.items,
    )
      .map(([k, v]) => `<span title="${unit(k)}">${image(k)} ×${number(v)}</span>`)
      .join('')}</div></div></section>
 <section class="paper"><h2>发放核对</h2>${
   err
     ? `<p class="warn">${err}</p>`
     : `<div class="summary"><small>${scope}</small><div><b>${number(audience())}</b> 人</div></div>
 ${
   Object.keys(draft.items).length
     ? `<table><thead><tr><th>奖励</th><th>每人</th><th>${draft.target === 1 ? '当前合计' : '合计'}</th></tr></thead><tbody>${Object.entries(
         draft.items,
       )
         .map(
           ([k, n]) =>
             `<tr><td>${unit(k)}</td><td>${number(n)}</td><td>${number(n * audience())}</td></tr>`,
         )
         .join('')}</tbody></table>`
     : '<p>纯文字公告，无奖励附件。</p>'
 }
 <p class="warn">${draft.target === 1 ? (draft.days === '永久' ? '永久开放给新玩家，发放总量将持续增加。' : '新增收件人会增加总量。') : ''}发送后无法撤回或修改。</p>`
 }
 ${act('confirmSend()', icon('send', 16) + '预览并确认', 'solid', err ? 'disabled' : '')}</section>`
}
function confirmSend() {
  if (problem()) return
  dialog(
    '核对模拟发送',
    `<p>${esc(draft.title)} · ${draft.target === 2 ? '青崖（10086）' : targets[draft.target]} · ${number(audience())} 人</p>${Object.entries(
      draft.items,
    )
      .map(([k, n]) => `<p>${unit(k)}　每人 ${number(n)}　合计 ${number(n * audience())}</p>`)
      .join(
        '',
      )}<p>${draft.target === 1 ? '当前总量随新玩家加入而增加。' : ''}${draft.days === '永久' ? '永久有效' : draft.days + ' 天内有效'}。仅给示例邮箱添加一封邮件。</p>`,
    act('sheet.close()', '返回修改', 'secondary') + act('simulate()', '模拟发送', 'solid'),
  )
}
function simulate() {
  if (!sheet.open || problem()) return
  sheet.close()
  snapshot = undefined
  logs.unshift(esc(draft.title) + ' · ' + targets[draft.target] + ' · ' + number(audience()) + ' 人')
  letters.unshift({
    title: draft.title,
    text: draft.text,
    left: draft.days === '永久' ? '永久有效' : '剩余 ' + draft.days + ' 天',
    items: { ...draft.items },
  })
  go('mail')
  toast('已送达示例邮箱')
}
function side(i) {
  if (i === 2) return render()
  if (i === 3) return addItem()
  const info = [
    '示例账号 1,280 个，本页模拟发放 ' + logs.length + ' 批。',
    '青崖 · 玩家 ID 10086 · 已通关第 6 关。',
  ]
  dialog(
    ['数据概览', '玩家管理', '', '', '发放记录', '操作日志'][i],
    i <= 1
      ? '<p>' + info[i] + '</p>'
      : logs.map((m) => '<p>模拟发送　' + m + '</p>').join('') || '<p>当前页面还没有模拟发放记录。</p>',
  )
}
window.addEventListener('hashchange', () => {
  sheet.close()
  render()
})
render()
