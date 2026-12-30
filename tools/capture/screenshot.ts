/**
 * 界面截图工具（可复用，替代一次性脚本）。
 *
 * ## 为什么要有这个工具
 *
 * 历史上写过若干一次性 Playwright 截图脚本，其中一个打开了
 * `http://localhost:5173/#/gacha` 并**真的点了一次十连**——那是玩家正在游玩的
 * dev server origin，于是脚本把玩家的存档抽走了（3000 结晶清零、10 位英灵入库）。
 *
 * 根因不是游戏逻辑，而是**工具和玩家共用同一个 origin**：
 * localStorage 按 origin 隔离，`localhost:5173` 的存档对所有访问该 origin 的
 * 上下文都是同一份。
 *
 * 因此本工具内置两条硬约束：
 * 1. **origin 守卫**：禁止对玩家可能正在使用的 origin 截图（默认禁 `localhost:5173`）；
 * 2. **隔离上下文**：每次都用全新的 browser context（空 localStorage），
 *    截图需要存档时自行在隔离环境里造，绝不碰玩家的真实存档。
 *
 * 用法：
 * ```bash
 * # 先起一个隔离的预览服务（端口与玩家正在用的 dev server 不同）
 * npm run build
 * npm run preview -- --port 4188 --host 127.0.0.1
 *
 * npx tsx tools/capture/screenshot.ts --route /gacha --out artifacts/art-preview/gacha.png
 * npx tsx tools/capture/screenshot.ts --route /gacha --pull --out artifacts/art-preview/gacha-result.png
 *
 * # 观战场景（需要一台隔离的后端：注册账号 → 十连 → 编队 → 推征页点「观战」）
 * npx tsx tools/capture/screenshot.ts --battle --api http://127.0.0.1:8791 \
 *   --url http://127.0.0.1:4188 --out artifacts/art-preview/battle.png
 *
 * # 英灵详情场景（注册账号 → 十连 → 编队 → 手动通关解锁挂机 → 真实挂机领取 → 喂经验书 → 圣殿英灵页）
 * npx tsx tools/capture/screenshot.ts --hero --api http://127.0.0.1:8791 \
 *   --url http://127.0.0.1:4188 --out artifacts/art-preview/hero.png
 *
 * # 抽卡券场景（注册账号 → 买十连包扣光结晶 → 召唤页看按钮禁用态）
 * npx tsx tools/capture/screenshot.ts --gacha-ticket --api http://127.0.0.1:8791 \
 *   --url http://127.0.0.1:4188 --out artifacts/art-preview/gacha-ticket.png
 *
 * # 卡包货架场景（注册账号 → 召唤页「买卡包」的货架首屏）
 * npx tsx tools/capture/screenshot.ts --gacha-shelf --api http://127.0.0.1:8791 \
 *   --url http://127.0.0.1:4188 --out artifacts/art-preview/gacha-shelf.png
 *
 * # 开包演出场景（注册账号 → 买十连包 → 抓「卡包待机」「撕封+光柱」「光爆」「逐张翻牌」
 * #   「SSR 全屏镭射仪式」「爆点停住等点击」六帧）
 * npx tsx tools/capture/screenshot.ts --gacha-reveal --api http://127.0.0.1:8791 \
 *   --url http://127.0.0.1:4188 --out artifacts/art-preview/gacha-reveal.png
 *
 * # 遗物场景（注册账号 → 导入前置（60 件遗物）→ 仓库：套装进度 / 每日额度 / 保底 → 遗物副本页 → 英灵页）
 * npx tsx tools/capture/screenshot.ts --relic --api http://127.0.0.1:8791 \
 *   --url http://127.0.0.1:4188 --out artifacts/art-preview/relic.png
 *
 * # 背包场景（导入前置 → 背包 5 分类 + 五行筛选 + 材料→副本直达 + 副本页）
 * npx tsx tools/capture/screenshot.ts --backpack --api http://127.0.0.1:8791 \
 *   --url http://127.0.0.1:4188 --out artifacts/art-preview/backpack.png
 *
 * # 每日任务场景（注册账号 → 十连 → 每日页：签到 / 每日任务 / 周目标）
 * npx tsx tools/capture/screenshot.ts --daily --api http://127.0.0.1:8791 \
 *   --url http://127.0.0.1:4188 --out artifacts/art-preview/daily.png
 *
 * # 演武场场景（注册账号 → 十连 → 演武场页：三队编成 / 敌方梯队 / 挑战）
 * npx tsx tools/capture/screenshot.ts --ladder --api http://127.0.0.1:8791 \
 *   --url http://127.0.0.1:4188 --out artifacts/art-preview/ladder.png
 *
 * npx tsx tools/capture/screenshot.ts --dungeon-challenge --api http://127.0.0.1:8791 \
 *   --url http://127.0.0.1:4188 --out artifacts/art-preview/dungeon.png
 *
 * # 背包页「主操作在首屏」场景（背包页一屏化 v14）
 * #   导入前置 → 5 个分类逐个**量**主操作按钮的底边，超出首屏直接报错
 * #   ⚠ 预览端口必须 4188（CORS 白名单只放行它，用别的端口会落离线模式）
 * npx tsx tools/capture/screenshot.ts --backpack-one-screen --viewport 360x640 \
 *   --api http://127.0.0.1:8792 --url http://127.0.0.1:4188 \
 *   --out artifacts/art-preview/backpack-one-screen-360x640.png
 *
 * # 圣殿页「主操作在首屏」场景（圣殿页交互优化 v15）
 * #   导入前置（24 位英灵）→ **量**概览/每日/筛选的底边 + 首屏完整可见的英灵件数
 * npx tsx tools/capture/screenshot.ts --temple-one-screen --viewport 360x640 \
 *   --api http://127.0.0.1:8792 --url http://127.0.0.1:4188 \
 *   --out artifacts/art-preview/temple-one-screen-360x640.png
 *
 * # 阵位页「整页零滚动」场景（阵位页交互优化 v16）
 * #   导入前置（24 位英灵 / 满编 6 人 / 1 套预设）→ **量**内容区零滚动 + 概览/操作/6 槽的底边
 * npx tsx tools/capture/screenshot.ts --formation-one-screen --viewport 360x640 \
 *   --api http://127.0.0.1:8792 --url http://127.0.0.1:4188 \
 *   --out artifacts/art-preview/formation-one-screen-360x640.png
 *
 * # 浏览器兼容性测量（Safari 引擎 / 微信 UA / 低端 Android + 4G 首屏）
 * npx tsx tools/capture/screenshot.ts --compat --route /login \
 *   --url http://127.0.0.1:4188 --compat-out artifacts/baselines/browser-compat.json
 *
 * # 遗物「一键清理」场景（背包页 · v17）：筛选抽屉 / 预览态 / 二次确认框三张
 * npx tsx tools/capture/screenshot.ts --relic-cleanup --viewport 360x640 \
 *   --api http://127.0.0.1:8792 --url http://127.0.0.1:4188 \
 *   --out artifacts/art-preview/relic-cleanup-360x640.png
 *
 * # 新手引导场景（P3 截图验收）：开场三步 + 三条模块教学，
 * #   **量**说明卡有没有盖住目标 / 溢出视口（超了直接报错）
 * #   ⚠ 必须**先导入、再打开页面**（save.import 只对「服务端还没有存档」的账号开放）
 * #   ⚠ 不传 `--viewport` 时**两档都跑**：360x640（最窄机型）与 430x932（默认）
 * npx tsx tools/capture/screenshot.ts --tutorial --api http://127.0.0.1:8791 \
 *   --url http://127.0.0.1:4188 --out artifacts/art-preview/tutorial.png
 *
 * # 关卡一览页「一屏余量」量测（首章叙事反馈 v0.2 的 P0 前置）
 * #   十连 → 满编 6 人 → 手动挑战第 1 关 → **量** `/stages` 的溢出与余量
 * #   （浏览 + 选关两个模式；判据是「节点条一行 28px 放不放得下」）
 * npx tsx tools/capture/screenshot.ts --stages-one-screen --viewport 360x640 \
 *   --api http://127.0.0.1:8791 --url http://127.0.0.1:4188 \
 *   --out artifacts/art-preview/stages-one-screen-360x640.png
 *
 * # 路线图场景（首章叙事反馈）：导入前置（主线打到第 10 关）→ 打开 `/chapter-route`
 * #   → **量** 11 个节点一屏放不放得下 + 状态色对不对（不传 `--viewport` 就两档都跑）
 * npx tsx tools/capture/screenshot.ts --chapter-route --api http://127.0.0.1:8791 \
 *   --url http://127.0.0.1:4188 --out artifacts/art-preview/chapter-route.png
 *
 * # 「未完成的教学」场景（R6）：导入前置（教学未完成）→ 营地页「未完成的教学」入口
 * #   → 点开底部抽屉 → **量**概览行横向溢出 / 「前往招募」在不在首屏 / 抽屉溢不溢出视口
 * npx tsx tools/capture/screenshot.ts --guide-pending --api http://127.0.0.1:8791 \
 *   --url http://127.0.0.1:4188 --out artifacts/art-preview/guide-pending.png
 * ```
 */
import { chromium, webkit, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { assertSafeOrigin, ISOLATED_PREVIEW_URL } from './origin-guard.ts'
import { buildRelicFixture, buildBackpackFixture, importRelicFixture } from './relic-fixture.ts'
import { buildTempleFixture, importTempleFixture } from './temple-fixture.ts'
import { buildFormationFixture, importFormationFixture } from './formation-fixture.ts'
import { GATE_DEMO_STAGES, GATE_SHOWCASE_STAGE, hasGateScene } from '../../src/core/config/art.ts'
import { measureGate } from './gate-performance.ts'
import { captureGateSound } from './gate-recording.ts'
import { BATTLE } from '../../src/core/config/economy.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { buildDungeonFixture, importDungeonFixture } from './dungeon-fixture.ts'
import {
  buildModuleFixture,
  buildOpeningStep1Fixture,
  buildOpeningStep2Fixture,
  buildOpeningStep3Fixture,
  buildRebirthFixture,
  importTutorialFixture,
} from './tutorial-fixture.ts'
import { buildChapterRouteFixture, importChapterRouteFixture } from './chapter-route-fixture.ts'
import { TUTORIAL_MODULE_INDEX } from '../../src/core/config/tutorial.ts'
import { dungeonStageId, dungeonStagesOf } from '../../src/core/config/dungeons.ts'
import { ITEM_BY_ELEMENT, RELIC_STONE_ITEM_BY_TIER } from '../../src/core/config/items.ts'
import type { SaveData } from '../../src/core/model/types.ts'

/** 隔离预览服务默认端口（与 dev server 刻意不同） */
const DEFAULT_URL = ISOLATED_PREVIEW_URL

/** --settled 用已完成教学的隔离存档验收常驻界面，保留默认场景的教学验证。 */
function screenFixture(save: SaveData, opts: Options): SaveData {
  if (opts.settled) {
    save.campaign.clearedStage = Math.max(1, save.campaign.clearedStage)
    save.tutorial = {
      openingStep: 4,
      modules: Object.fromEntries([...TUTORIAL_MODULE_INDEX.keys()].map(id => [id, { started: true, done: true }])),
    }
  }
  return save
}

interface Options {
  settled: boolean
  url: string
  route: string
  out: string
  pull: boolean
  battle: boolean
  /** 英灵详情场景（登录 → 十连 → 圣殿点开第一个英灵） */
  hero: boolean
  /** 抽卡券场景：召唤页「结晶耗尽 → 十连改用抽卡券」 */
  gachaTicket: boolean
  /** 卡包货架场景：抓「买卡包」的货架首屏 */
  gachaShelf: boolean
  /** 开包演出场景：抓「卡包待机 / 撕封 / 逐张翻牌 / SSR 全屏仪式 / 停住」五帧 */
  gachaReveal: boolean
  /** 遗物场景：登录 → 十连 → 编队 → 推征产遗物 → 铸造页 + 英灵页 */
  relic: boolean
  /** 背包场景：导入前置 → 背包 5 分类 + 五行筛选 + 材料→副本直达 + 副本页 */
  backpack: boolean
  /** 每日任务场景：登录 → 十连 → 每日页（签到 / 每日任务 / 周目标） */
  daily: boolean
  /** 演武场场景：登录 → 十连 → 演武场页（三队编成 / 敌方梯队 / 挑战） */
  ladder: boolean
  /** 副本挑战场景：登录 → 十连 → 副本页（42 关列表 / 挑战 / 设为挂机通道） */
  dungeonChallenge: boolean
  /** 推征页一屏场景：登录 → 十连 → 编队 → 推征首屏（并**量**有没有纵向滚动） */
  expeditionOneScreen: boolean
  /** 背包页首屏场景：导入前置 → 5 个分类逐个**量**主操作在不在首屏 */
  backpackOneScreen: boolean
  /** 圣殿页首屏场景：导入前置 → **量**概览/筛选/主操作在不在首屏 + 首屏几件英灵 */
  templeOneScreen: boolean
  /** 阵位页首屏场景：导入前置 → **量**整页零滚动 + 概览/操作/6 槽在不在首屏 */
  formationOneScreen: boolean
  /** 遗物「一键清理」场景：导入前置 → 拍筛选抽屉 / 预览态 / 二次确认框三张 */
  relicCleanup: boolean
  /**
   * **蓄力点场景**：导入前置 → 关卡详情「战斗预览」→ 等蓄力推进到 2 格
   *   → 拍**画布特写**（蓄力点是 4px 的小点，不特写根本看不清）。
   */
  battleCharge: boolean
  /** 闸口战斗试映，用 --stage 指定样板关卡。 */
  gate: boolean
  /** 连同截图保存隔离浏览器的无声 WebM。 */
  recordGate: boolean
  /** 从首轮大招开始录制第 31 关。 */
  ultimates: boolean
  /** 追加的连放试映队伍，取 BATTLE.GATE_ENSEMBLES 的 key。 */
  ensemble?: string
  dungeonField?: string
  duel?: string
  tier?: string
  arrival: boolean
  soundtrack: boolean
  moment?: string
  /** 使用第二队，搭配 --ultimates 走设置页连放，否则走关卡详情。 */
  chapterTeam: boolean
  /** --boss 指定首领演出阶段，直接按画布的阶段进度取帧。 */
  bossPhase?: string
  /**
   * **新手引导场景**（P3 截图验收）：导入前置 → 开场三步 + 两条模块教学，
   * **量**说明卡有没有盖住目标 / 有没有溢出视口（细化稿 §11.3）。
   */
  tutorial: boolean
  /**
   * **关卡一览页 `/stages` 的「一屏余量」量测场景**（首章叙事反馈 v0.2 的 P0 前置）：
   * 量 `.body` 溢出 + **版面余量**（还能塞多高的节点条而不破零滚动契约）。
   */
  stagesOneScreen: boolean
  /**
   * **路线图场景**（首章叙事反馈）：导入前置（主线打到第 10 关）
   * → 打开 `/chapter-route` → **量** 11 个节点一屏放不放得下 + 状态色对不对。
   */
  chapterRoute: boolean
  /**
   * **「未完成的教学」场景**（R6 · 细化稿 §6.6）：导入前置（教学未完成）
   * → 营地页「未完成的教学」入口 + 底部抽屉清单
   * → **量**概览行横向溢出 / 「前往招募」在不在首屏 / 抽屉有没有溢出视口 / 清单可不可滚。
   */
  guidePending: boolean
  /** 浏览器兼容性测量模式（Safari 引擎 / 微信 UA / 低端 Android + 4G 首屏） */
  compat: boolean
  /** 兼容性报告的输出路径（JSON） */
  compatOut: string
  /** 隔离后端地址（观战场景要注册账号） */
  api: string
  /** 视口尺寸（`宽x高`）；不填用默认的手机尺寸 */
  viewport: string
  /** 指定关卡 id（走关卡详情页的「战斗预览」；不填则走推征页的「观战」） */
  stage: string
  fullPage: boolean
  /** 截图前把内部滚动容器滚到底（长页面用；容器是 .body，不是整页） */
  scrollBottom: boolean
  waitMs: number
}

function parseArgs(argv: string[]): Options {
  const get = (flag: string): string | undefined => {
    const i = argv.indexOf(flag)
    return i >= 0 ? argv[i + 1] : undefined
  }
  return {
    url: get('--url') ?? DEFAULT_URL,
    route: get('--route') ?? '/expedition',
    out: get('--out') ?? 'artifacts/art-preview/screenshot.png',
    pull: argv.includes('--pull'),
    battle: argv.includes('--battle'),
    hero: argv.includes('--hero'),
    gachaTicket: argv.includes('--gacha-ticket'),
    gachaShelf: argv.includes('--gacha-shelf'),
    gachaReveal: argv.includes('--gacha-reveal'),
    relic: argv.includes('--relic'),
    backpack: argv.includes('--backpack'),
    daily: argv.includes('--daily'),
    ladder: argv.includes('--ladder'),
    dungeonChallenge: argv.includes('--dungeon-challenge'),
    expeditionOneScreen: argv.includes('--expedition-one-screen'),
    backpackOneScreen: argv.includes('--backpack-one-screen'),
    templeOneScreen: argv.includes('--temple-one-screen'),
    formationOneScreen: argv.includes('--formation-one-screen'),
    relicCleanup: argv.includes('--relic-cleanup'),
    battleCharge: argv.includes('--battle-charge') || argv.includes('--gate'),
    gate: argv.includes('--gate'),
    recordGate: argv.includes('--gate') && argv.includes('--record'),
    ultimates: argv.includes('--ultimates') || argv.includes('--ensemble'),
    ensemble: get('--ensemble'),
    dungeonField: get('--dungeon-field'),
    duel: get('--duel'),
    tier: get('--duel-tier'),
    arrival: argv.includes('--arrival'),
    soundtrack: argv.includes('--soundtrack'),
    moment: get('--moment'),
    chapterTeam: argv.includes('--chapter-team'),
    bossPhase: get('--boss'),
    tutorial: argv.includes('--tutorial'),
    stagesOneScreen: argv.includes('--stages-one-screen'),
    chapterRoute: argv.includes('--chapter-route'),
    guidePending: argv.includes('--guide-pending'),
    compat: argv.includes('--compat'),
    compatOut: get('--compat-out') ?? 'artifacts/baselines/browser-compat.json',
    api: get('--api') ?? '',
    viewport: get('--viewport') ?? '',
    settled: argv.includes('--settled'),
    stage: get('--stage') ?? '',
    fullPage: argv.includes('--full-page'),
    scrollBottom: argv.includes('--scroll-bottom'),
    waitMs: Number(get('--wait') ?? 1200),
  }
}

/** 默认手机视口（常见机型逻辑宽度附近） */
const DEFAULT_VIEWPORT = { width: 430, height: 932 }

/**
 * 解析 `--viewport 360x800`。
 *
 * ⚠ 为什么要能改视口：顶栏资源条是**按最窄的机型**设计的——
 *   360px（低端 Android）比 430px 少 70px，
 *   「6 项资源能不能全露出来」只在最窄机型上才验得出来。
 */
function parseViewport(raw: string): { width: number; height: number } {
  const m = /^(\d{2,5})\s*[x×*]\s*(\d{2,5})$/.exec(raw.trim())
  if (!m) return { ...DEFAULT_VIEWPORT }
  const width = Number(m[1])
  const height = Number(m[2])
  if (width < 240 || height < 200) throw new Error(`视口尺寸不合法：${raw}（形如 360x800）`)
  return { width, height }
}

/** origin 守卫：命中玩家可能正在使用的 origin 直接拒绝执行（实现见 origin-guard.ts） */
export { assertSafeOrigin }

/** 在隔离上下文里造一份存档：开包需要结晶与保底资格 */
async function prepareIsolatedSave(page: Page, pull: boolean): Promise<void> {
  if (!pull) return
  // 打开召唤页 → 买新手十连包（新手保底会消耗资格并给出 1 位传说英灵）
  await page.goto(`${page.url().split('#')[0]}#/gacha`, { waitUntil: 'networkidle' })
  if (await page.getByTestId('opening-skip').isVisible()) await page.getByTestId('opening-skip').click()
  await page.waitForTimeout(600)
  const buyBtn = page.getByTestId('gacha-buy-pack_newbie_ten')
  if ((await buyBtn.count()) > 0) {
    await buyBtn.click()
    await page.waitForTimeout(900)
  }
}

// ─────────────────────────── 观战场景 ───────────────────────────

interface ShotSession {
  accessToken: string
  refreshToken: string
  user: { id: number; username: string }
}

/** 在隔离后端上注册一个临时账号（账号只存在于隔离后端的临时库里） */
async function registerSession(api: string): Promise<ShotSession> {
  const username = `shot_${Math.random().toString(36).slice(2, 10)}`
  const res = await fetch(`${api.replace(/\/$/, '')}/api/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: 'shot-password-1' }),
  })
  if (res.status !== 201) {
    throw new Error(`注册失败：${res.status} ${await res.text()}`)
  }
  return (await res.json()) as ShotSession
}

/**
 * 注入登录态。
 *
 * 会话与后端地址必须在**导航前**写入（路由守卫靠它们恢复登录态）。
 *
 * @param session 已有会话（截图场景要先用同一个会话导入前置存档时传进来）；
 *                 不传就现注册一个。
 */
async function injectSession(
  context: BrowserContext,
  opts: Options,
  session?: ShotSession,
): Promise<ShotSession> {
  const sess = session ?? await registerSession(opts.api)
  await context.addInitScript(
    ({ apiBase, sess }: { apiBase: string; sess: ShotSession }) => {
      localStorage.setItem('sgw.apiBase', apiBase)
      // ⚠ 只在还没有会话时注入：refresh token 是一次性轮换的，
      //   无条件覆盖会把页面刚轮换出来的新 token 换回最初那个 → 立刻失效。
      if (!localStorage.getItem('sgw.session')) {
        localStorage.setItem('sgw.session', JSON.stringify(sess))
      }
    },
    { apiBase: opts.api.replace(/\/$/, ''), sess },
  )
  return sess
}

/**
 * 准备一个可用的登录态 + 一批英灵（注册 → 注入会话 → 买新手十连包）。
 */
async function setupAccount(context: BrowserContext, page: Page, opts: Options): Promise<string> {
  await injectSession(context, opts)

  const base = opts.url.replace(/\/$/, '')
  await page.goto(`${base}/#/gacha`, { waitUntil: 'networkidle' })
  await page.getByTestId('opening-skip').click()
  await page.getByTestId('gacha-buy-pack_newbie_ten').click()
  // ⚠ 抽卡演出会**停在 SSR 爆点等玩家点击**（不会自己演完），
  //   不跳过的话「收下」按钮永远不出现，脚本会一直等到超时。
  const skip = page.getByTestId('gacha-skip')
  await skip.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
  if (await skip.isVisible().catch(() => false)) {
    await skip.click({ timeout: 3000 }).catch(() => {})
  }
  await page.getByRole('button', { name: '收下' }).click()
  await page.waitForTimeout(400)
  return base
}

/**
 * 卡包货架场景：注册 → 召唤页 → 抓货架（卡包封面 + 购买按钮）。
 *
 * 货架是「买卡包」的第一屏：卡包封面、规格、价格都要看得清。
 */
async function runGachaShelfScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  await injectSession(context, opts)
  const base = opts.url.replace(/\/$/, '')
  await page.goto(`${base}/#/gacha`, { waitUntil: 'networkidle' })
  await page.getByTestId('opening-skip').click()
  await page.getByTestId('gacha-shelf').waitFor({ state: 'visible', timeout: 15_000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: outPath })
  return ''
}

/**
 * 开包演出场景：注册 → 买新手十连包 → 抓七帧。
 *
 * - `pack`  ：卡包封面待机（微摆 + 扫光）
 * - `tear`  ：封口撕开 + 卡包飞出
 * - `flash` ：序幕白光爆
 * - `cards` ：逐张翻牌（落定后微摆）
 * - `foil`  ：传说队员裹着金箔登场，卡面还没露出来
 * - （主图） ：金箔揭开，卡面完全露出
 * - `hold`  ：停住等玩家点击
 *
 * ⚠ **按演出阶段取帧，不按墙钟**：
 *   截图本身要花几百毫秒（deviceScaleFactor=2 的全页 PNG），
 *   累加 `waitForTimeout` 会越抓越偏 ⇒ 之前「撕封」帧实际抓到的是光爆。
 *   演出阶段是**事实**（`projectReveal(t).phase`），已暴露成根节点的 `data-phase`，
 *   按它取帧才稳。
 *   foil 两帧按元素出现/消失取（`.foil`），同理。
 *
 * 新手保底让**首个十连包必出 1 位 SSR**，所以这条链路一定有全屏爆点可拍。
 */
async function runGachaRevealScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  await injectSession(context, opts)
  const base = opts.url.replace(/\/$/, '')
  await page.goto(`${base}/#/gacha`, { waitUntil: 'networkidle' })
  await page.getByTestId('opening-skip').click()

  // ⚠ **在点开之前**就把阶段记录器装上：
  //   序幕的几个阶段最短只有 170ms，晚一步装就永远错过。
  //   `data-phase` 是 `projectReveal(t).phase` 的事实投影（铁律 #20）。
  // ⚠ 回调里**不能定义具名函数**（`const f = () => {}`）——
  //   esbuild 的 keepNames 会把它改写成 `__name(f, "f")`，而浏览器里没有 `__name`
  //   ⇒ `page.evaluate` 直接抛 `ReferenceError: __name is not defined`。
  await page.evaluate(() => {
    const list: string[] = []
    ;(window as unknown as { __phases: string[] }).__phases = list
    new MutationObserver(() => {
      const el = document.querySelector('[data-testid="gacha-reveal"]')
      const p = el?.getAttribute('data-phase')
      if (p && list[list.length - 1] !== p) list.push(p)
    }).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-phase'],
    })
  })

  await page.getByTestId('gacha-buy-pack_newbie_ten').click()

  /** 等某个演出阶段**出现过**（不是「当前正处于」） */
  const waitPhase = async (phase: string): Promise<void> => {
    await page.waitForFunction(
      (p) => {
        const list = (window as unknown as { __phases?: string[] }).__phases ?? []
        return list.includes(p)
      },
      phase,
      { timeout: 25_000, polling: 80 },
    )
  }

  // 演出层出现 = 演出 t=0
  await page.getByTestId('gacha-reveal').waitFor({ state: 'visible' })
  // ① 卡包待机
  await waitPhase('pack')
  await page.screenshot({ path: outPath.replace(/\.png$/, '-pack.png') })
  // ② 封口撕开 + 卡包飞出
  await waitPhase('tear')
  await page.screenshot({ path: outPath.replace(/\.png$/, '-tear.png') })
  // ③ 序幕白光爆
  await waitPhase('flash')
  await page.screenshot({ path: outPath.replace(/\.png$/, '-flash.png') })
  // ④ 逐张翻牌
  await waitPhase('flip')
  await page.waitForTimeout(900)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-cards.png') })

  // ⑤ 传说队员裹着金箔登场
  await page.locator('.foil').waitFor({ state: 'visible', timeout: 25000 })
  await page.waitForTimeout(280)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-foil.png') })
  // ⑥ 金箔揭开，卡面完全露出
  await page.locator('.foil').waitFor({ state: 'detached', timeout: 25000 })
  await page.waitForTimeout(140)
  await page.screenshot({ path: outPath })

  // 停住：爆点动画放完后画面停住等玩家点击，提示「点击任意处继续」
  await page.getByTestId('gacha-hold-hint').waitFor({ state: 'visible', timeout: 25000 })
  await page.waitForTimeout(260)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-hold.png') })

  return ''
}

/**
 * 结晶耗尽场景：注册 → 买新手十连包（扣光 3000 结晶）→ 回召唤页。
 *
 * 截图用于验收「结晶不够时卡包购买按钮禁用」：
 * 按钮的扣费文案仍是「结晶 3000」，但处于禁用态，资源条显示结晶 0。
 */
async function runGachaTicketScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const base = await setupAccount(context, page, opts)
  await page.goto(`${base}/#/gacha`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  await page.screenshot({ path: outPath })
  return ''
}

/**
 * 英灵详情场景：登录 → 十连 → 编队 → 推征攒经验 → 圣殿点开第一个英灵。
 *
 * 详情页要有属性面板与提升预览，截图用于验收养成信息的可读性。
 *
 * ⚠ 为什么要先推征：喂经验的**唯一来源**是玩家经验池，
 *   新号经验池是 0 → 喂经验按钮全禁用、提示「经验不足（0 / 1,000）」，
 *   截出来的图看不到真实可用状态。
 * ⚠ 至少编 3 人：实测 2 人队在第 1 关每轮只打 3 场就卡关，攒不到经验。
 */
/**
 * 等「全部领取」攒出可领次数。
 *
 * ⚠ **验收脚本不得假设「点一下就有结果」**（AGENTS.md 铁律 #13）：
 *   挂机不创造时间，一次掷奖 = `IDLE.SECONDS_PER_ROLL` 秒，
 *   而在线时长按 3 倍倍率计量 ⇒ 实际要等几个心跳周期。
 *
 * ⚠ 按钮上的次数是**服务端账本的真值**（心跳回执带回），
 *   所以这里直接读它 —— 读不到非 0 就说明还没攒够，继续等。
 */
async function waitForClaimable(page: Page, timeoutMs = 90_000): Promise<number> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const text = await page.getByTestId('idle-claim-all').innerText().catch(() => '')
    const matched = /(\d+)\s*次/.exec(text)
    const rolls = matched ? Number(matched[1]) : 0
    if (rolls > 0) return rolls
    await page.waitForTimeout(1000)
  }
  return 0
}

/**
 * 英灵详情场景：注册账号 → 十连 → 编队 → **手动通关解锁主线通道** →
 * **真实挂机 + 全部领取**拿经验书 → 圣殿点开第一个英灵 → 喂经验书 → 截图。
 *
 * ## 为什么必须走真实挂机链路
 *
 * ⚠ 历史教训：旧版这里点的是「**推征 10 场**」——那个按钮在**挂机改版 v11**
 *   里已经被「**全部领取**」取代了，脚本却还在点它
 *   ⇒ Playwright 一直等那个不存在的按钮 ⇒ 场景直接卡死超时。
 *   （AGENTS.md 铁律 #13 记的就是这一类「脚本流程陈旧」：
 *   后端日志全是 200，看着像后端坏了，实际是脚本在点一个不存在的按钮。）
 *
 * v11 的真实链路是：
 *   ① **手动挑战**第 1 关（主线推进的唯一路径）⇒ 主线通道才有可挂的目标；
 *   ② 挂机按掉落表逐次掷奖（不跑战斗）；
 *   ③ **「全部领取」**把三通道的待结算收益一次入库（经验书 / 银两）。
 *
 * ⚠ 玩家经验池在 v10 已退役，经验改由「经验书 → 直接进英灵」产出 ⇒
 *   攒到书之后还要**喂一次**，英灵详情页的经验条与等级才有内容可截。
 */
async function runHeroScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const base = await setupAccount(context, page, opts)

  // 编队（满编 6 人，保证推征打得赢）
  await fillFormationSlots(page, base, 6)

  // ① 手动挑战第 1 关（v11：主线推进的唯一路径）⇒ 主线通道解锁（跟随模式 → 目标 = 第 1 关）
  await page.goto(`${base}/#/expedition`, { waitUntil: 'networkidle' })
  await page.getByTestId('campaign-challenge').click()
  // 战斗回放由服务端执行后一次性回传 ⇒ 面板会晚一点出现（等服务端往返）
  const replay = page.getByTestId('challenge-replay')
  await replay.waitFor({ state: 'visible', timeout: 30_000 })
  // 收起回放：它会把下面的挂机面板顶下去，截图只需要最终页面
  await page.getByTestId('challenge-replay-close').click()

  // ② 等真实挂机攒够（**不创造时间**：读按钮上的服务端真值）
  const rolls = await waitForClaimable(page)
  if (rolls <= 0) {
    throw new Error('挂机没攒出可领取的次数（60 秒内按钮一直是 0 次）')
  }

  // ③ 「全部领取」：经验书 / 银两入账
  //    ⚠ 顺带核对「按钮上写的次数 ≤ 服务端实发次数」——
  //      那是挂机次数显示的硬不变量（AGENTS.md 铁律 #62）：
  //      按钮**只可能少写**（读的是上一次心跳的快照），**绝不能多写**。
  const [claimResponse] = await Promise.all([
    page.waitForResponse((r) => {
      if (r.request().method() !== 'POST') return false
      if (new URL(r.url()).pathname !== '/api/action') return false
      const body = r.request().postDataJSON() as { action?: { type?: string } } | null
      return body?.action?.type === 'idle.tick'
    }),
    page.getByTestId('idle-claim-all').click(),
  ])
  const claimed = (await claimResponse.json()) as { result?: { rolls?: number } }
  const granted = claimed.result?.rolls ?? 0
  if (granted <= 0) {
    throw new Error('「全部领取」没有发下任何产出（服务端回包 rolls = 0）')
  }
  if (granted < rolls) {
    throw new Error(`按钮上写的次数（${rolls}）比服务端实发（${granted}）还多 —— 界面在多报`)
  }
  await page.waitForTimeout(800)

  // ④ 喂经验书：经验池已退役，英灵的经验只能靠书喂进去
  await page.goto(`${base}/#/temple`, { waitUntil: 'networkidle' })
  // ⚠ 圣殿页 v15：点卡片先开速览抽屉，再点「查看详情」进详情页
  await openHeroDetailFromTemple(page)

  // ★ **属性六宫格**单独截一张（2026-12-01 卡面扩到六维）。
  //   ⚠ 为什么必须单独截：本场景的主截图落在**喂经验 / 技能区**（页面被滚下去了），
  //     属性面板根本不在视野里 ⇒ 「六项能不能全放下」在窄机型上就看不到。
  //   窄机型（360px）才是布局的真考场（比默认机型少 70px）。
  const statGrid = page.locator('[data-testid="hero-stat-grid"]')
  if (await statGrid.count()) {
    await statGrid.waitFor({ state: 'visible', timeout: 10_000 })
    await statGrid.scrollIntoViewIfNeeded()
    await page.waitForTimeout(300)
    await page.screenshot({ path: outPath.replace(/\.png$/, '-stats.png') })
    // 量一次：六宫格横向不能溢出（超宽内容会把格子挤出视口）
    const overflow = await statGrid.evaluate((el) => el.scrollWidth - el.clientWidth)
    console.log(`[属性] 六宫格横向溢出 ${overflow}px`)
    if (overflow > 1) throw new Error(`属性六宫格横向溢出 ${overflow}px`)
  }

  const feed = page.getByTestId('feed-books')
  await feed.waitFor({ state: 'visible', timeout: 10_000 })
  if (await feed.isEnabled()) {
    await feed.click()
    await page.waitForTimeout(600)
  }
  // 等提示条（toast 2.2s 自动消失）淡出，否则会盖住「经验不足」这类行内提示
  await page.waitForTimeout(2600)
  await page.screenshot({ path: outPath, fullPage: opts.fullPage })
  return ''
}

/**
 * 观战场景：登录 → 十连 → 编队 → 推征页点「观战」。
 *
 * 为什么要一整套编排：观战画布要**有编队、有登录态**才会出现，
 * 光导航到 /expedition 只能截到登录页或「请先在阵位中编队」。
 */
async function runBattleScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const base = await setupAccount(context, page, opts)

  // 2) 编队：**满编 6 人**（前排 3 + 后排 3），
  //    少编就看不到三排纵向排布，遮挡类问题会漏检
  await fillFormationSlots(page, base, 6)

  // 3) 进战斗：
  //    - 指定 --stage → 走**关卡详情弹窗**的「战斗预览」（客户端本地预览，不发奖）
  //    - 不指定 → 走推征页的「挑战此关」（**服务端真实战斗** → 回放一次性回传 → 页面级回放面板）
  //
  // ⚠ **挂机改版 v11：关卡详情改成弹窗**（`StageDetailModal.vue`），
  //   **推征页一屏化 v13：关卡网格已下沉到二级页 `/stages`**（推征页只留一屏，
  //   31 格网格塞不进去）⇒ 截图要先走 `/stages` 再点格子。
  //   深链 `/#/stage/:id` 仍在（`StageDetailView.vue` 是薄壳）但不再是主入口。
  //   ⇒ 截图走**弹窗**这条真实路径，才截得到玩家实际看到的界面。
  if (opts.stage) {
    await page.goto(`${base}/#/stages`, { waitUntil: 'networkidle' })
    await page.locator(`[data-testid="stage-cell-${opts.stage}"]`).first().click()
    await page.locator('[data-testid="stage-detail-modal"]').waitFor({ state: 'visible' })
    await page.getByRole('button', { name: '战斗预览', exact: true }).click()
  } else {
    await page.goto(`${base}/#/expedition`, { waitUntil: 'networkidle' })
    await page.getByTestId('campaign-challenge').click()
    // ⚠ 战斗在**服务端**执行，回放走响应的一次性 `replay` 字段 ⇒ 面板会晚一点出现
    await page.getByTestId('challenge-replay').waitFor({ state: 'visible', timeout: 30_000 })
  }
  await page.locator('canvas.battle-canvas').waitFor({ state: 'visible' })
  // 让演出推进几秒，好让画面上有伤害数字与血条变化
  await page.waitForTimeout(opts.waitMs)
  // 把战斗区滚进视口：画布 + 控制条 + 文字战报列表要一起入镜
  // （战报列表在画布下方，不滚动就只截到画布）
  await page.locator('.battle-box').scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await page.screenshot({ path: outPath })

  // 4) 结算面板：跳过演出后出战后结算
  await page.locator('[data-testid="battle-skip"]').first().click()
  await page.locator('.result-panel').waitFor({ state: 'visible' })
  // ⚠ 结算面板在画布 + 战报**下方**，不滚过去就只截到战报（结算那张图看不到结算）
  await page.locator('.result-panel').scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)

  return opts.out.replace(/\.png$/, '') + '-result.png'
}

/**
 * **蓄力点场景**（终结技蓄力可见化）。
 *
 * ## 为什么单独做一个场景
 *
 * 蓄力点是**头像下方 4px 的小点**——整页截图里根本看不清，
 * 而且「有没有画出蓄力点」和「点有没有压到名牌」是两件必须分开看的事
 * （铁律 #21：血条 / 名牌 / 点行三者不许互相压）。
 * ⇒ 这里拍**画布特写**（`canvas` 元素截图），并等蓄力真的推进到 2 格再拍。
 *
 * ⚠ 前置用**阵位前置存档**（强队：项羽 3★42 级…）——
 *   十连给的 1★ Lv1 队伍打 BOSS 会秒死，蓄不满 2 格就白等。
 * ⚠ 蓄力进度读 **core 给的** `data-charges`（`id:cur/max`），
 *   脚本不自己算（铁律 #16）。
 */
async function runBattleChargeScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const session = await registerSession(opts.api)
  const save = buildFormationFixture()
  const stage = opts.stage || String(GATE_SHOWCASE_STAGE)
  const mixed = opts.gate && !opts.duel && !opts.dungeonField && !opts.bossPhase && !opts.ultimates && (opts.chapterTeam || !GATE_DEMO_STAGES.some(id => id === Number(stage)))
  if (mixed) {
    if (!hasGateScene(Number(stage))) throw new Error('混编试映需要指定已开放像素战场的关卡')
    save.team.slots = [...BATTLE.GATE_TECHNIQUE_DEMO.ids]
    for (const id of save.team.slots) {
      if (id) save.heroes[id] = { ...createHeroState(id, Date.now()), level: Number(stage) }
    }
  }
  if (opts.gate) save.campaign.clearedStage = 1
  await importFormationFixture(opts.api, session.accessToken, save)
  await injectSession(context, opts, session)
  const base = opts.url.replace(/\/$/, '')

  // 关卡详情弹窗 → 「战斗预览」（客户端本地预览，不发奖；时序可控）
  if (opts.gate) {
    page.on('pageerror', err => console.error(err.message))
    const recording = opts.soundtrack ? await captureGateSound(page, outPath) : undefined
    if (opts.bossPhase === 'perf' || opts.bossPhase === 'perf-low') {
      await measureGate(page, base, outPath, opts.bossPhase === 'perf-low')
      return ''
    }
    if (opts.duel) {
      await page.goto(base + '/#/settings')
      if (opts.tier) await page.getByTestId('duel-tier').selectOption(opts.tier)
      await page.getByTestId('gate-duel-' + opts.duel).click()
    } else if (opts.dungeonField) {
      await page.goto(base + '/#/settings')
      await page.getByTestId('gate-dungeon-list').click()
      await page.getByTestId('gate-dungeon-' + opts.dungeonField).click()
    } else if (opts.bossPhase) {
      await page.goto(base + '/#/settings')
      await page.getByTestId('gate-boss-' + stage).click()
    } else if (mixed) {
      await page.goto(base + '/#/stage/' + stage)
      await page.getByRole('button', { name: '战斗预览', exact: true }).click()
    } else {
      await page.goto(base + '/#/settings')
      const demo = opts.ensemble ?? (opts.ultimates ? (opts.chapterTeam ? 'techniques' : 'ultimates') : stage)
      if (opts.arrival) await page.getByTestId('gate-from-opening').check()
      await page.getByTestId('gate-demo-' + demo).click()
    }
    const screen = page.locator('.gate-stage')
    const canvas = screen.locator('canvas.battle-canvas')
    await screen.locator('[data-renderer="layers"],[data-renderer="webgl"]').waitFor({ state: 'visible' })
    // 织梦者的援军可能坚持到第八回合，实测超过 50 秒。给首领慢镜和录屏留出余量。
    const bossTimeout = Math.max(50_000, Number(await canvas.getAttribute('data-duration')) + 15_000)
    if (opts.bossPhase === 'result') {
      await page.locator('.result-panel').waitFor({ state: 'visible', timeout: bossTimeout })
      await page.screenshot({ path: outPath })
      // 长录像的编码会落后画面。停在真实结算面板，给最后几帧留足时间。
      if (opts.recordGate) {
        await page.locator('.result-panel').scrollIntoViewIfNeeded()
        await page.waitForTimeout(4500)
      }
      return ''
    }
    if (opts.bossPhase) {
      await page.waitForFunction((phase) => {
        const data = document.querySelector<HTMLCanvasElement>('.gate-stage .battle-canvas')?.dataset
        // 狂暴等正中闪光淡去，保留变身后的轮廓和题字。
        // 满编试映等第二名援军入场，左右两翼同时入镜。
        if (phase === 'summon' && Number(data?.visibleUnits) < 9) return false
        const at = ['fall', 'enrage', 'summon'].includes(phase) ? 0.68 : 0.48
        return data?.bossPhase === phase && Number(data.bossProgress) >= at
      }, opts.bossPhase, { timeout: bossTimeout })
    } else if (opts.moment) {
      if (opts.duel && !opts.soundtrack && ['defeat','mvp'].includes(opts.moment)) await page.getByTestId('duel-outro').click()
      await page.waitForFunction((moment) => {
        const data = document.querySelector<HTMLCanvasElement>('.gate-stage .battle-canvas')?.dataset
        if (['faceoff','defeat','mvp'].includes(moment)) return data?.duel === moment && Number(data.duelProgress) >= 0.58
        if (moment === 'ally' || moment === 'enemy') return data?.camp === moment && data.camera === moment
        if (moment === 'victory') return Number(data?.victory) >= 0.43
        if (moment === 'salute') return Number(data?.victory) >= 0.86
        if (moment === 'follow') return data?.camera === 'follow'
        if (moment.startsWith('weapon-')) return data?.weapon === moment.slice(7)
        if (moment.startsWith('element-')) return data?.element === moment.slice(8)
        if (moment.startsWith('status-')) return data?.conditions?.split(' ').includes(moment.slice(7))
        if (moment.startsWith('blast-')) return moment.split('-')[2] ? data?.blast === moment.split('-')[2] : !!data?.blast
        if (moment === 'slow') return data?.slow === 'true' && data.camera === 'follow'
        return moment === 'duo' ? data?.duo === 'true'
          : moment === 'crit' ? data?.impact === 'crit'
          : moment.startsWith('combo-') ? data?.combo === moment.slice(6)
          : data?.intro === moment
      }, opts.moment, { timeout: bossTimeout })
      const offset = opts.duel && ['faceoff','defeat','mvp','ally','enemy'].includes(opts.moment) ? 0
        : opts.moment.startsWith('weapon-') ? 56
        : opts.moment.startsWith('element-') || opts.moment.startsWith('status-') ? 112
        : opts.moment.startsWith('blast-aim') ? 150 : opts.moment.startsWith('blast-hit') ? 330
        : opts.moment === 'duo' ? 295 : opts.moment === 'follow' ? 150
        : opts.moment === 'slow' ? 228 : ['victory', 'salute'].includes(opts.moment) ? 0
        : opts.moment.startsWith('combo-') || opts.moment === 'crit' ? 48 : 460
      if (offset) await page.waitForTimeout(offset)
    } else await page.waitForFunction((ms) => {
      const data = document.querySelector<HTMLCanvasElement>('.gate-stage .battle-canvas')?.dataset
      return data && Number(data.progress) * Number(data.duration) >= ms
    }, opts.waitMs, { timeout: opts.waitMs + 15_000 })
    await screen.getByTestId('battle-play').click()
    await recording?.()
    console.log('闸口试映', await canvas.getAttribute('data-renderer'), await canvas.getAttribute('data-progress'))
    await page.screenshot({ path: outPath })
    return ''
  }
  await page.goto(`${base}/#/stages`, { waitUntil: 'networkidle' })
  await page.locator(`[data-testid="stage-cell-${stage}"]`).first().click()
  await page.locator('[data-testid="stage-detail-modal"]').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '战斗预览', exact: true }).click()

  const canvas = page.locator('canvas.battle-canvas')
  await canvas.waitFor({ state: 'visible' })

  // ⚠ 等蓄力真的推进到 2 格（core 的战报推导 ⇒ 画布上的点）
  await page.waitForFunction(
    () => {
      const el = document.querySelector('canvas.battle-canvas')
      const raw = el?.getAttribute('data-charges') ?? ''
      return /:[2-9]\/\d+/.test(raw)
    },
    undefined,
    { timeout: 60_000 },
  )

  // 画布特写：蓄力点在这里面（整页截图里看不清）
  await canvas.screenshot({ path: outPath })

  // 整页视图：画布 + 控制条 + 战报角标（角标里也有「蓄力 x/3」）
  await page.locator('.battle-box').scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  return opts.out.replace(/\.png$/, '') + '-full.png'
}

/**
 * **推征页「一屏」场景**（推征页一屏化 v13）。
 *
 * ## 为什么单独做一个场景
 *
 * 「一屏」这件事**看截图容易漏**：第一屏露出的那几块看着都正常，
 * 被挤到第二屏的内容根本不在视野里 ⇒ 改成**量一次**
 * （内容区溢出量 + 六个关键 CTA 的底边），超了就直接报错。
 *
 * ⚠ **走真实链路**：十连 → 编队 → 手动挑战第 1 关
 *   ⇒ 主线推进了、挂机通道有目标了、战力条与羁绊有内容了，
 *   量出来的才是玩家真正看到的那一屏。
 */
async function runExpeditionOneScreenScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  if (opts.stage) {
    // --stage 指定已通关进度，覆盖连续推图未拿遗物的 5 / 10 / 20 关等状态。
    const save = buildFormationFixture()
    save.campaign.clearedStage = Number(opts.stage)
    save.tutorial = { openingStep: 4, modules: { main_idle: { started: true, done: true } } }
    const session = await registerSession(opts.api)
    await importFormationFixture(opts.api, session.accessToken, save)
    await injectSession(context, opts, session)
    await page.goto(`${opts.url.replace(/\/$/, '')}/#/expedition`, { waitUntil: 'networkidle' })
    await page.getByTestId('idle-claim-all').waitFor({ state: 'visible' })
  } else {
    const base = await setupAccount(context, page, opts)

    // 编队（满编 6 人：战力条与羁绊都要有内容）
    await fillFormationSlots(page, base, 6)

    // 手动挑战第 1 关 ⇒ 主线推进 + 主线挂机通道有了目标
    await page.goto(`${base}/#/expedition`, { waitUntil: 'networkidle' })
    await page.getByTestId('campaign-challenge').click()
    const replay = page.getByTestId('challenge-replay')
    await replay.waitFor({ state: 'visible', timeout: 30_000 })
    await page.getByTestId('challenge-replay-close').click()
    await page.waitForTimeout(600)
  }

  // 量：内容区有没有纵向滚动 + 六个关键 CTA 在不在首屏
  const measured = await page.evaluate(() => {
    const body = document.querySelector('.body') as HTMLElement | null
    const overflow = body ? body.scrollHeight - body.clientHeight : -1
    const ids = ['campaign-challenge', 'idle-claim-all', 'stage-stage-list', 'dungeon-entry-relic', 'dungeon-entry-skill', 'dungeon-entry-enhance']
    const ctas = ids.map((id) => {
      const el = document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null
      if (!el) return { id, bottom: -1, visible: false }
      const r = el.getBoundingClientRect()
      return { id, bottom: Math.round(r.bottom), visible: r.height > 0 }
    })
    return { overflow, ctas, viewport: window.innerHeight, bottom: body?.getBoundingClientRect().bottom ?? 0 }
  })
  console.log(`[一屏] 视口 ${measured.viewport}px · 内容区溢出 ${measured.overflow}px`)
  for (const c of measured.ctas) console.log(`[一屏] ${c.id} 底边 ${c.bottom}px`)

  if (measured.overflow > 4) {
    throw new Error(
      `推征页在 ${measured.viewport}px 高的视口下出现了 ${measured.overflow}px 的纵向滚动`,
    )
  }
  for (const c of measured.ctas) {
    if (!c.visible || c.bottom > measured.bottom) {
      throw new Error(`「${c.id}」不在首屏内（底边 ${c.bottom}px > 内容区底边 ${measured.bottom}px）`)
    }
  }

  await assertResourceBarFullyVisible(page)
  await page.waitForTimeout(400)
  await page.screenshot({ path: outPath })
  return ''
}

/**
 * **关卡一览页 `/stages` 的「一屏余量」量测场景**（首章叙事反馈 v0.2 的 P0 前置）。
 *
 * ## 为什么单独做一个场景
 *
 * v0.2 §4.3 拍板把节点条放在 `/stages`，而这一页**同样受零滚动契约约束**
 * （`tests/e2e/expedition-one-screen.spec.ts:104-106` 断言溢出 ≤ 4px；
 * `global.css` 的 7 列就是为了一屏专门选的）⇒ 施工前必须**量出余量**：
 * 还能塞多高的东西而不破契约（v0.2 §8.3 口径二）。
 *
 * ## 量什么
 *
 * - `.body` 的溢出量（契约口径，> 4px 直接报错）
 * - **余量** = `.body` 可见底边 − 最后一个内容块底边 − `.page` 下内边距。
 *   ⚠ 溢出量**量不出余量**：内容比容器矮时 `scrollHeight === clientHeight`，溢出恒为 0。
 * - 每一块的底边（标题 / 章节 chip / 章名行 / 31 格网格 / 挂机目标 / 羁绊行 / 选关提示）
 * - **两个模式都量**：浏览模式与选关模式（`?pick=main` 多一段提示 ⇒ 内容更多）
 * - **「假如加了什么」也量**：羁绊行是 `v-if`（这一轮十连未必凑得出羁绊）、
 *   节点条还没做 ⇒ 用**占位块**插进 `.page` 量一次再拔掉（不改任何源码，只量版面）。
 *   三种节点条厚度：紧凑 28px / 常规 36px / 带一句说明 50px。
 *
 * ⚠ 走真实链路：十连 → 满编 6 人 → 手动挑战第 1 关（本章已开线）。
 */

/** 模拟「羁绊行」：与 `StagesView` 模板同款（`tiny muted` + margin-top 8 + 一个 tag） */
const WHATIF_BONDS_ROW =
  '<div class="tiny muted" style="margin-top: 8px">当前羁绊：<span class="tag tag-sr" style="margin-right: 4px">搭档</span></div>'

/** 模拟「节点条」的三种厚度（v0.2 §8.3 口径二：一行 ≈ 28px） */
const WHATIF_NODE_STRIP: { label: string; html: string }[] = [
  { label: '紧凑 28px', html: '<div style="height: 28px"></div>' },
  { label: '常规 36px（上下各 4px 留白）', html: '<div style="height: 28px; margin: 4px 0"></div>' },
  {
    label: '带说明句 50px',
    html: '<div style="height: 28px"></div><div class="tiny muted" style="height: 18px; margin-top: 4px">路线节点 3/11</div>',
  },
]

async function runStagesOneScreenScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const base = await setupAccount(context, page, opts)

  // 满编 6 人：战力条与阵型都有内容（羁绊行是 `v-if`，凑不出羁绊时用占位块补量）
  await fillFormationSlots(page, base, 6)

  // 手动挑战第 1 关 ⇒ 主线开线（开场门禁放行 `/stages`，网格里也有已通关格）
  await page.goto(`${base}/#/expedition`, { waitUntil: 'networkidle' })
  await page.getByTestId('campaign-challenge').click()
  const replay = page.getByTestId('challenge-replay')
  await replay.waitFor({ state: 'visible', timeout: 30_000 })
  await page.getByTestId('challenge-replay-close').click()
  await page.waitForTimeout(600)

  /** 量一次当前版面（Node 侧闭包；**页面内不定义具名函数** —— esbuild `keepNames` 会注入 `__name`） */
  const measure = () =>
    page.evaluate(() => {
      const body = document.querySelector('.body') as HTMLElement | null
      const pageEl = document.querySelector('.page') as HTMLElement | null
      if (!body || !pageEl) return null
      const bodyRect = body.getBoundingClientRect()
      const padBottom = parseFloat(getComputedStyle(pageEl).paddingBottom) || 0
      const blocks = Array.from(pageEl.children) as HTMLElement[]
      const rows = blocks.map((el) => {
        const r = el.getBoundingClientRect()
        return {
          cls: String(el.className || el.tagName.toLowerCase()).slice(0, 32),
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          height: Math.round(r.height),
        }
      })
      const last = rows.length > 0 ? rows[rows.length - 1] : null
      return {
        overflow: body.scrollHeight - body.clientHeight,
        clientHeight: body.clientHeight,
        bodyBottom: Math.round(bodyRect.bottom),
        padBottom: Math.round(padBottom),
        rows,
        lastCls: last ? last.cls : '',
        lastBottom: last ? last.bottom : -1,
        slack: last ? Math.round(bodyRect.bottom - last.bottom - padBottom) : -1,
        viewport: window.innerHeight,
        guideLayer: document.querySelector('[data-testid="guide-layer"]') !== null,
      }
    })

  /** 往 `.page` 里插一块占位（`append` = 页面末尾；`before-grid` = 网格之前），只为量版面 */
  const inject = (where: 'append' | 'before-grid', html: string) =>
    page.evaluate(
      ({ where, html }: { where: string; html: string }) => {
        const pageEl = document.querySelector('.page') as HTMLElement | null
        if (!pageEl) return
        const holder = document.createElement('div')
        holder.setAttribute('data-whatif', where)
        holder.innerHTML = html
        const grid = pageEl.querySelector('.stage-grid')
        if (where === 'before-grid' && grid) pageEl.insertBefore(holder, grid)
        else pageEl.appendChild(holder)
      },
      { where, html },
    )

  const clearWhatIf = () =>
    page.evaluate(() => {
      document.querySelectorAll('[data-whatif]').forEach((el) => el.remove())
    })

  const modes = [
    { key: 'browse', hash: '#/stages' },
    { key: 'pick', hash: '#/stages?pick=main' },
  ] as const

  for (const mode of modes) {
    await page.goto(`${base}/${mode.hash}`, { waitUntil: 'networkidle' })
    // ⚠ hash 导航是**同文档导航**：`networkidle` 立刻满足，但 Vue 还没渲染新路由
    //   ⇒ 必须等目标元素真的出现再量（AGENTS.md 铁律 #13）。
    try {
      await page.locator('.stage-grid').waitFor({ state: 'visible', timeout: 15_000 })
    } catch {
      throw new Error(`「${mode.hash}」打不开 —— 可能是第 1 关战败，开场门禁还在拦 /stages`)
    }
    await page.waitForTimeout(400)

    // ⚠ 引导说明卡是**贴底的固定层**（不占 `.body` 的流式高度），但会挡住截图 ⇒ 收掉
    //   ⚠ 「收起」现在会留下一行**摘要行**（点它能再展开）⇒ 只点按钮**不彻底**
    //   ⇒ 收完再把整个引导层摘掉，别让摘要行压住截图底部
    const dismiss = page.getByTestId('guide-dismiss')
    if (await dismiss.isVisible().catch(() => false)) {
      await dismiss.click({ timeout: 3000 }).catch(() => {})
      await page.waitForTimeout(300)
    }
    await page
      .evaluate(() => {
        document.querySelector('[data-testid="guide-layer"]')?.remove()
      })
      .catch(() => {})

    const tag = `[关卡一览 · ${mode.key}]`
    const report = async (label: string, printRows = false) => {
      const m = await measure()
      if (!m) throw new Error('找不到内容区滚动容器 `.body` 或 `.page`')
      const verdict =
        m.overflow > 4
          ? `破契约（溢出 ${m.overflow}px）`
          : `未破契约（溢出 ${m.overflow}px · 余量 ${m.slack}px）`
      console.log(
        `${tag} ${label}：${verdict} · 末块 ${m.lastCls} 底 ${m.lastBottom}px · 内容区 ${m.clientHeight}px · 视口 ${m.viewport}px`,
      )
      if (printRows) {
        for (const r of m.rows) {
          console.log(`${tag}   块 ${r.cls}：高 ${r.height}px · 顶 ${r.top}px · 底 ${r.bottom}px`)
        }
        if (m.guideLayer) console.log(`${tag}   ⚠ 引导层在场（固定层，不影响 .body 几何）`)
      }
      return m
    }

    const baseline = await report('基线', true)
    if (baseline.overflow > 4) {
      throw new Error(
        `关卡一览页在 ${baseline.viewport}px 高的视口下出现了 ${baseline.overflow}px 的纵向滚动`,
      )
    }

    // ① 假如有羁绊行（`v-if` 没渲染时用占位块补量）
    await inject('append', WHATIF_BONDS_ROW)
    await report('＋羁绊行（占位）')
    await clearWhatIf()

    // ② 假如加节点条（三种厚度）
    for (const strip of WHATIF_NODE_STRIP) {
      await inject('before-grid', strip.html)
      await report(`＋节点条 ${strip.label}`)
      await clearWhatIf()
    }

    // ③ 最不利组合：羁绊行 + 节点条
    for (const strip of WHATIF_NODE_STRIP) {
      await inject('append', WHATIF_BONDS_ROW)
      await inject('before-grid', strip.html)
      await report(`＋羁绊行 ＋节点条 ${strip.label}（最不利）`)
      await clearWhatIf()
    }

    await page.screenshot({ path: outPath.replace(/\.png$/, `-${mode.key}.png`) })
  }

  await assertResourceBarFullyVisible(page)
  return ''
}

/**
 * **路线图场景**（首章叙事反馈 · 截图验收）。
 *
 * ## 验什么
 *
 * - 11 个节点（10 个路线节点 + 1 个章末节点）**一屏放得下**
 *   （360×640 的内容区只有 534px ⇒ 放不下就是版面事故）。
 * - 状态与摘要一致：前置是「主线第 10 关」⇒ **10 个已通水 + 1 个断水**，
 *   摘要写「已通水 10 / 11」。
 * - 两档视口各来一张（**宽机型通过 ≠ 窄机型通过**，AGENTS.md 铁律 #68）。
 *
 * ⚠ 走**导入前置**（`save.import`，不碰数据库）：主线打到第 10 关 ⇒
 *   10 个路线节点已通水、章末节点仍断水（一屏里两种状态都有 ⇒ 看得出配色差别）。
 * ⚠ **先导入、再打开页面**（导入只对「服务端还没有存档」的账号开放）。
 */
async function runChapterRouteScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const browser = context.browser()
  if (!browser) throw new Error('拿不到 browser 实例')
  const base = opts.url.replace(/\/$/, '')
  const stem = outPath.replace(/\.png$/, '')
  const viewports = opts.viewport
    ? [parseViewport(opts.viewport)]
    : [
        { width: 360, height: 640 },
        { width: 430, height: 932 },
      ]

  for (const vp of viewports) {
    const tag = `[路线图 · ${vp.width}x${vp.height}]`
    const ctx = await browser.newContext({
      viewport: vp,
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    })
    try {
      const p = await ctx.newPage()
      const session = await registerSession(opts.api)
      await importChapterRouteFixture(
        opts.api,
        session.accessToken,
        buildChapterRouteFixture(Date.now()),
      )
      await injectSession(ctx, opts, session)

      await p.goto(`${base}/#/chapter-route`, { waitUntil: 'networkidle' })
      // ⚠ hash 导航是**同文档导航**：`networkidle` 立刻满足，但 Vue 还没渲染新路由
      //   ⇒ 必须等目标元素真的出现（AGENTS.md 铁律 #13）。
      await p.getByTestId('chapter-route-node-ch1-end').waitFor({ state: 'visible', timeout: 15_000 })

      const m = await p.evaluate(() => {
        const body = document.querySelector('.body') as HTMLElement | null
        const nodes = Array.from(
          document.querySelectorAll('[data-testid^="chapter-route-node-"]'),
        ) as HTMLElement[]
        const progress = document.querySelector(
          '[data-testid="chapter-route-progress"]',
        ) as HTMLElement | null
        const pageEl = document.querySelector('.page') as HTMLElement | null
        const blocks = pageEl
          ? (Array.from(pageEl.children) as HTMLElement[]).map((el) => ({
              cls: String(el.className || el.tagName.toLowerCase()).slice(0, 24),
              height: Math.round(el.getBoundingClientRect().height),
            }))
          : []
        return {
          overflow: body ? body.scrollHeight - body.clientHeight : -1,
          clientHeight: body?.clientHeight ?? -1,
          viewport: window.innerHeight,
          nodes: nodes.length,
          nodeHeights: nodes.map((n) => Math.round(n.getBoundingClientRect().height)),
          blocks,
          flowing: nodes.filter((n) => n.getAttribute('data-state') === 'flowing').length,
          dry: nodes.filter((n) => n.getAttribute('data-state') === 'dry').length,
          progress: progress?.textContent?.trim() ?? '',
        }
      })

      console.log(
        `${tag} 节点 ${m.nodes} 个（已通水 ${m.flowing} / 断水 ${m.dry}）`
          + ` · 摘要「${m.progress}」· 溢出 ${m.overflow}px · 内容区 ${m.clientHeight}px`,
      )
      console.log(
        `${tag}   块 ${m.blocks.map((b) => `${b.cls} ${b.height}px`).join(' · ')}`,
      )
      console.log(`${tag}   节点行高 ${m.nodeHeights.join('/')}px`)

      if (m.nodes !== 11) {
        throw new Error(`${tag} 节点数应当是 11（10 路线 + 1 章末），实际 ${m.nodes}`)
      }
      if (m.flowing !== 10 || m.dry !== 1) {
        throw new Error(
          `${tag} 状态不对：已通水 ${m.flowing} / 断水 ${m.dry}（前置是主线第 10 关）`,
        )
      }
      if (!m.progress.includes('已通水 10 / 11')) {
        throw new Error(`${tag} 摘要不对：「${m.progress}」`)
      }
      if (m.overflow > 4) {
        throw new Error(`${tag} 出现了 ${m.overflow}px 的纵向滚动（11 个节点一屏放不下）`)
      }

      await p.screenshot({ path: `${stem}-${vp.width}x${vp.height}.png` })

      // 顺带拍一张**远征页**：路线图入口就在那儿（一个 ghost 按钮）⇒ 看得见它没把主卡挤变形
      await p.goto(`${base}/#/expedition`, { waitUntil: 'networkidle' })
      await p.getByTestId('chapter-route-entry').waitFor({ state: 'visible', timeout: 15_000 })
      await p.waitForTimeout(400)
      await p.screenshot({ path: `${stem}-expedition-${vp.width}x${vp.height}.png` })
    } finally {
      await ctx.close()
    }
  }

  // ⚠ 主流程收尾会读一次 `page` 的 localStorage（隔离自检）——
  //   这个 `page` 从没导航过，about:blank 的 opaque origin 读 localStorage 会抛 SecurityError
  //   ⇒ 把它放到隔离预览的公开页上，自检才读得到。
  await page.goto(`${base}/#/login`, { waitUntil: 'networkidle' })
  return ''
}

/**
 * **背包页「主操作在首屏」场景**（背包页一屏化 v14）。
 *
 * ## 为什么背包页的口径与推征页不同
 *
 * 推征页是「一屏决策页」⇒ 整页不许有纵向滚动。
 * 背包页是**列表型**页面（仓库 60 件 / 碎片按英灵分堆）⇒ 列表可以滚，
 * 但**主操作必须在首屏**——旧版「强化 +1」排在 1760px 的网格下面，
 * 手机上要滚 3 屏才摸得到。
 *
 * ## 这个场景量什么
 *
 * 逐个分类量「主操作按钮的底边」：
 * - 遗物：去遗物副本 / 图鉴摘要行；
 * - 技能材料：5 个「去副本」；
 * - 强化材料：3 个「去副本」；
 * - 经验书：「投喂」；
 * - 卡碎片：前 4 行碎片。
 *
 * ⚠ 底栏是 `.body` 的 flex 兄弟节点（**不叠内容**）⇒ 首屏底边 = 视口高 − 底栏高。
 *
 * ⚠ 走**导入前置**（同背包场景）：遗物 60 件 + 五行材料 + 三档强化石 +
 *   两种经验书 + 同名碎片一次到位 —— 不依赖真实时间与随机掉落。
 */
async function runBackpackOneScreenScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const session = await registerSession(opts.api)
  await importRelicFixture(opts.api, session.accessToken, screenFixture(buildBackpackFixture(), opts))
  await injectSession(context, opts, session)
  const base = opts.url.replace(/\/$/, '')

  /** 量一批元素：底边是否落在首屏内 */
  const measure = async (ids: string[]) =>
    page.evaluate((list) => {
      const tabBar = document.querySelector('.tabs') as HTMLElement | null
      const bottom = window.innerHeight - (tabBar?.getBoundingClientRect().height ?? 58)
      return list.map((id) => {
        const el = document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null
        if (!el) return { id, bottom: -1, visible: false }
        const r = el.getBoundingClientRect()
        return { id, bottom: Math.round(r.bottom), visible: r.height > 0 }
      })
    }, ids)

  /** 分类 → 该分类要量的主操作（testid） */
  // ⚠ 道具 id 一律走 core 的唯一口径（`ITEM_BY_ELEMENT` / `RELIC_STONE_ITEM_BY_TIER`），
  //   **不在脚本里就地写字符串 id**（铁律 #8）。
  const PLAN: { tab: string; ids: string[]; shot: string }[] = [
    {
      tab: 'relics',
      ids: ['relic-go-dungeon', 'relic-atlas-open'],
      shot: '-relics.png',
    },
    {
      tab: 'skillMat',
      ids: (['金', '木', '水', '火', '土'] as const).map(
        (el) => `backpack-go-dungeon-${ITEM_BY_ELEMENT[el]}`,
      ),
      shot: '-skillMat.png',
    },
    {
      tab: 'relicStone',
      ids: (['relicStoneTier1', 'relicStoneTier2', 'relicStoneTier3'] as const).map(
        (tier) => `backpack-go-dungeon-${RELIC_STONE_ITEM_BY_TIER[tier]}`,
      ),
      shot: '-relicStone.png',
    },
    {
      tab: 'expBook',
      ids: ['backpack-feed'],
      shot: '-expBook.png',
    },
    {
      tab: 'shards',
      ids: ['backpack-only-starable'],
      shot: '-shards.png',
    },
  ]

  for (const step of PLAN) {
    await page.goto(`${base}/#/forge?tab=${step.tab}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)

    const measured = await measure(step.ids)
    // ⚠ 底栏是 `nav.tabs`（App.vue）；**背包页自己也有一块 `.tabs`**（分类 pill 行），
    //   用 `.tabs` 会量到 pill 行 ⇒ 首屏底边算大 26px ⇒ 断言形同虚设。
    const tabBar = await page
      .locator('nav.tabs')
      .first()
      .evaluate((el) => el.getBoundingClientRect().height)
    const limit = (await page.evaluate(() => window.innerHeight)) - Math.round(tabBar)
    console.log(`[背包一屏] ${step.tab}：首屏底边 ${limit}px`)
    for (const m of measured) console.log(`[背包一屏] ${step.tab} · ${m.id} 底边 ${m.bottom}px`)

    for (const m of measured) {
      if (!m.visible) throw new Error(`「${m.id}」在「${step.tab}」分类里找不到`)
      if (m.bottom > limit) {
        throw new Error(
          `「${m.id}」不在首屏内（底边 ${m.bottom}px > 首屏底边 ${limit}px）`,
        )
      }
    }

    await assertResourceBarFullyVisible(page)
    await page.screenshot({ path: outPath.replace(/\.png$/, step.shot) })
  }

  // 遗物详情抽屉：点一下就升起来，「强化 +N」就在抽屉里
  await page.goto(`${base}/#/forge?tab=relics`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.getByTestId('relic-open').first().click()
  await page.getByTestId('relic-detail-sheet').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-relic-detail.png') })
  if (opts.settled) {
    await page.getByTestId('relic-equip').click()
    await page.getByTestId('relic-fit').first().waitFor({ state: 'visible' })
    await page.screenshot({ path: outPath.replace(/[.]png$/, '-fit.png') })
  }
  await page.getByTestId('relic-detail-close').click()

  // L2「套装与保底」（参考信息下沉后的那一页）
  await page.goto(`${base}/#/forge/sets`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-sets.png'), fullPage: opts.fullPage })

  await page.goto(`${base}/#/forge?tab=relics`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.screenshot({ path: outPath })
  return ''
}

/**
 * 在**阵位页**把槽位逐个填满。
 *
 * ⚠ 阵位页 v16：选人从「居中弹窗」改成了「**底部抽屉**」
 *   ⇒ 脚本里的按钮 / 选择器必须跟着界面一起改（AGENTS.md 铁律 #13：
 *   「脚本里的按钮必须跟着界面一起退役」）。
 * ⚠ 第 N 槽放的是列表里的**第 N 位**英灵 —— 选人列表的默认排序
 *   （稀有度↓ → 等级↓）与旧弹窗的 `store.ownedHeroes` **逐位一致**，
 *   所以「第几位」的语义没变。
 */
async function fillFormationSlots(page: Page, base: string, count = 6): Promise<void> {
  await page.goto(`${base}/#/formation`, { waitUntil: 'networkidle' })
  for (let slot = 0; slot < count; slot++) {
    // 第一位队员上阵后主线说明卡会挡住后排，先用游戏内按钮收起。
    const dismiss = page.getByTestId('guide-dismiss')
    if (await dismiss.isVisible()) await dismiss.click()
    await page.getByTestId(`formation-slot-${slot}`).click()
    const sheet = page.getByTestId('team-picker-sheet')
    await sheet.waitFor({ state: 'visible', timeout: 10_000 })
    await sheet.locator('.formation-pick-row').nth(slot).click()
    await sheet.waitFor({ state: 'detached', timeout: 10_000 })
  }
}

/**
 * **阵位页「整页零滚动」场景**（阵位页交互优化 v16）。
 *
 * ## 为什么阵位页也要量
 *
 * 阵位是**决策型**页面（内容固定）⇒ 口径是**整页不许有纵向滚动**
 * （AGENTS.md 铁律 #68），与圣殿（列表型，主操作在首屏）不同。
 *
 * 旧版阵位页把「总览 / 前排 / 后排 / 羁绊（12 条全平铺）/ 预设」五块面板
 * 纵向堆叠 ⇒ 页面被拉到三屏以上，编队主操作只在第一屏。
 *
 * ## 这个场景量什么
 *
 * - 内容区 `.body` 的 `scrollHeight` vs `clientHeight`（**零滚动**，超标报错）；
 * - 概览行 / 操作行 / 6 个槽位的**底边**是否落在首屏内；
 * - 顶栏资源条是否全可见（复用 `assertResourceBarFullyVisible`）。
 *
 * ⚠ 底栏是 `nav.tabs`（App.vue）；**阵位页自己也有 `.tabs` 同名类**的风险，
 *   量首屏底边必须用 `nav.tabs`（v14 在背包页踩过：量到分类 pill 行，虚高 26px）。
 *
 * ⚠ 走**导入前置**（同圣殿场景）：24 位英灵 / 满编 6 人 / 1 套预设
 *   —— 不依赖随机掉落。
 */
async function runFormationOneScreenScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const session = await registerSession(opts.api)
  await importFormationFixture(opts.api, session.accessToken, screenFixture(buildFormationFixture(), opts))
  await injectSession(context, opts, session)
  const base = opts.url.replace(/\/$/, '')

  await page.goto(`${base}/#/formation`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)

  // ⚠ 首屏底边 = 视口高 − 底栏高（底栏是 `.body` 的 flex 兄弟节点，不叠内容）
  const tabBar = await page
    .locator('nav.tabs')
    .first()
    .evaluate((el) => el.getBoundingClientRect().height)
  const limit = (await page.evaluate(() => window.innerHeight)) - Math.round(tabBar)
  console.log(`[阵位一屏] 首屏底边 ${limit}px`)

  // 决策型页面的硬指标：**整页零滚动**
  const overflow = await page.evaluate(() => {
    const el = document.querySelector('.body') as HTMLElement | null
    if (!el) return null
    return { scroll: el.scrollHeight, client: el.clientHeight }
  })
  if (!overflow) throw new Error('找不到内容区滚动容器 `.body`')
  console.log(`[阵位一屏] 内容区 内容 ${overflow.scroll}px / 可视 ${overflow.client}px`)
  if (overflow.scroll > overflow.client + 1) {
    throw new Error(
      `阵位页出现纵向滚动（内容 ${overflow.scroll}px > 可视 ${overflow.client}px）⇒ 决策型页面的版面契约破了`,
    )
  }

  const ids = [
    'formation-power',
    'formation-team-count',
    'formation-bond-open',
    'formation-autofill',
    'formation-preset-open',
    'formation-expedition',
    ...Array.from({ length: 6 }, (_, i) => `formation-slot-${i}`),
  ]
  const measured = await page.evaluate((testIds) => {
    return testIds.map((id) => {
      const el = document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null
      if (!el) return { id, bottom: -1, visible: false }
      const r = el.getBoundingClientRect()
      return { id, bottom: Math.round(r.bottom), visible: r.height > 0 }
    })
  }, ids)

  for (const m of measured) {
    if (!m.visible) throw new Error(`「${m.id}」在阵位页里找不到`)
    console.log(`[阵位一屏] ${m.id} 底边 ${m.bottom}px`)
    if (m.bottom > limit) {
      throw new Error(`「${m.id}」不在首屏内（底边 ${m.bottom}px > 首屏底边 ${limit}px）`)
    }
  }

  await assertResourceBarFullyVisible(page)
  await page.screenshot({ path: outPath })

  // 选人抽屉（有战力列 + 筛选 + 换位）
  await page.getByTestId('formation-slot-0').click()
  await page.getByTestId('team-picker-sheet').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-picker.png') })
  await page.getByTestId('team-picker-close').click()
  await page.waitForTimeout(300)

  // 羁绊抽屉（写清「还差几个」）
  await page.getByTestId('formation-bond-open').click()
  await page.getByTestId('team-bond-sheet').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-bond.png') })
  await page.getByTestId('team-bond-close').click()
  await page.waitForTimeout(300)

  // 预设抽屉（预设带战力）
  await page.getByTestId('formation-preset-open').click()
  await page.getByTestId('team-preset-sheet').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-preset.png') })
  await page.getByTestId('team-preset-close').click()
  await page.waitForTimeout(300)

  return ''
}

/**
 * **遗物「一键清理」场景**（背包页 · v17）。
 *
 * ## 为什么这个场景要单独拍
 *
 * 「一键清理」是**危险操作**：旧版一点即删，v17 改成
 * 「选条件 → 预览 → 二次确认」三段式。
 * 截图要能一眼验出三件事：
 *
 * ① **筛选抽屉**：稀有度（多选）/ 套装（多选）/ 等级上限档位都摆出来了；
 * ② **预览态**：件数、返还银两、稀有度构成、套装构成、样本清单、
 *    以及「另有 N 件已锁定 / 已装备，不会被清理」；
 * ③ **二次确认框**：件数 + 银两 + 构成 + 「已锁定与已装备的遗物不会被清理」。
 *
 * ## 走导入前置
 *
 * 用 `buildRelicFixture()`（12 套 × 5 件 = 60 件、等级错开、每 7 件锁 1 件）——
 * 一次就能同时看到多个稀有度 / 套装 / 等级档位，不依赖随机掉落。
 */
async function runRelicCleanupScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const session = await registerSession(opts.api)
  await importRelicFixture(opts.api, session.accessToken, buildRelicFixture())
  await injectSession(context, opts, session)
  const base = opts.url.replace(/\/$/, '')

  await page.goto(`${base}/#/forge?tab=relics`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)

  // ① 筛选抽屉（未预览：「清理 N 件」是禁用的）
  await page.getByTestId('relic-cleanup-open').click()
  await page.getByTestId('relic-cleanup-sheet').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-filter.png') })

  // 等级上限放到 ≤10 ⇒ 命中数够多，预览区才看得出构成与样本清单
  await page.getByTestId('relic-cleanup-level-10').click()
  await page.getByTestId('relic-cleanup-preview').click()
  await page.getByTestId('relic-cleanup-result').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(500)
  const summary = await page.evaluate(() => {
    const count = document.querySelector('[data-testid="relic-cleanup-count"]')?.textContent ?? ''
    const silver = document.querySelector('[data-testid="relic-cleanup-silver"]')?.textContent ?? ''
    const skipped = document.querySelector('[data-testid="relic-cleanup-skipped"]')?.textContent ?? ''
    return { count: count.trim(), silver: silver.trim(), skipped: skipped.trim() }
  })
  console.log(`[清理预览] 命中 ${summary.count} 件 · 银两 ${summary.silver} · ${summary.skipped}`)
  if (!summary.count || summary.count === '0') {
    throw new Error('清理预览命中 0 件 ⇒ 前置存档或筛选口径有问题')
  }
  await page.screenshot({ path: outPath.replace(/\.png$/, '-preview.png') })

  // ⚠ **稀有度是「≤ 阈值」**（v17.1）：界面上的 `≤R` 必须真的把 SSR/SR 挡掉。
  //   脚本顺手守住这两个界面不变量（AGENTS.md 铁律 #13）：
  //     ① 改条件 ⇒ 预览**立即作废**（结果区消失，必须重新预览）；
  //     ② 「不限」命中数 → 切 `≤R` → 必须**变少** → 切回「不限」→ 必须**变回原数**
  //        （否则「不限」被污染成了某个阈值，玩家会误清）。
  const readCount = async (): Promise<number> =>
    page.evaluate(
      () => Number(document.querySelector('[data-testid="relic-cleanup-count"]')?.textContent ?? '0'),
    )
  const allCount = await readCount()

  await page.getByTestId('relic-cleanup-rarity-R').click()
  // 改条件 ⇒ 预览作废（结果区被移除）
  await page.getByTestId('relic-cleanup-result').waitFor({ state: 'detached', timeout: 5_000 })
  await page.getByTestId('relic-cleanup-preview').click()
  await page.getByTestId('relic-cleanup-result').waitFor({ state: 'visible', timeout: 10_000 })
  const rCount = await readCount()
  if (!(rCount > 0 && rCount < allCount)) {
    throw new Error(
      `稀有度「≤R」没生效（不限 ${allCount} 件 → ≤R ${rCount} 件）⇒ 阈值语义或筛选接线有问题`,
    )
  }
  console.log(`[清理预览] 稀有度 ≤R ⇒ ${rCount} 件（不限时 ${allCount} 件）`)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-rarity.png') })

  // 切回「不限」⇒ 命中数必须变回原数
  await page.getByTestId('relic-cleanup-rarity-all').click()
  await page.getByTestId('relic-cleanup-result').waitFor({ state: 'detached', timeout: 5_000 })
  await page.getByTestId('relic-cleanup-preview').click()
  await page.getByTestId('relic-cleanup-result').waitFor({ state: 'visible', timeout: 10_000 })
  const backCount = await readCount()
  if (backCount !== allCount) {
    throw new Error(`切回「不限」后命中数没变回来（${allCount} → ${backCount} 件）`)
  }

  // ③ 二次确认框（危险操作的最后一道闸门）
  await page.getByTestId('relic-cleanup-run').click()
  await page.getByTestId('relic-cleanup-confirm').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(400)

  // ⚠ **实测**确认遮罩真的盖住整个视口（含顶栏与底栏）：
  //   顶栏底栏本身是 92% 不透明 + 背景模糊 ⇒ 叠上 62% 黑也「看着没变暗」，
  //   肉眼看截图会误判成「没盖住」。这里用几何 + 命中测试各量一次。
  const cover = await page.evaluate(() => {
    const mask = document.querySelector('.cleanup-confirm-mask') as HTMLElement | null
    const r = mask?.getBoundingClientRect()
    const elTop = document.elementFromPoint(180, 24) as HTMLElement | null
    const elTabs = document.elementFromPoint(180, 620) as HTMLElement | null
    return {
      rect: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      hitTop: elTop?.className ?? '',
      hitTabs: elTabs?.className ?? '',
    }
  })
  console.log(`[清理预览] 确认遮罩 ${JSON.stringify(cover.rect)} / 视口 ${JSON.stringify(cover.viewport)}`)
  if (!cover.rect) throw new Error('找不到二次确认遮罩')
  if (
    cover.rect.x !== 0 ||
    cover.rect.y !== 0 ||
    cover.rect.w < cover.viewport.w ||
    cover.rect.h < cover.viewport.h
  ) {
    throw new Error(
      `二次确认遮罩没盖住整个视口（${JSON.stringify(cover.rect)}）⇒ 顶栏/底栏还能点，玩家可能在确认途中导航走`,
    )
  }
  if (!String(cover.hitTop).includes('cleanup-confirm-mask') || !String(cover.hitTabs).includes('cleanup-confirm-mask')) {
    throw new Error(
      `二次确认遮罩没有盖住顶栏 / 底栏（命中：${cover.hitTop} / ${cover.hitTabs}）`,
    )
  }

  await page.screenshot({ path: outPath.replace(/\.png$/, '-confirm.png') })

  // 取消 ⇒ 仓库一件都没少（截图脚本也要守住「取消不动手」）
  const before = await fetch(`${opts.api.replace(/\/$/, '')}/api/relics?page=1&size=1`, {
    headers: { authorization: `Bearer ${session.accessToken}` },
  }).then((r) => r.json() as Promise<{ total: number }>)
  await page.getByTestId('relic-cleanup-confirm-cancel').click()
  await page.waitForTimeout(300)
  const after = await fetch(`${opts.api.replace(/\/$/, '')}/api/relics?page=1&size=1`, {
    headers: { authorization: `Bearer ${session.accessToken}` },
  }).then((r) => r.json() as Promise<{ total: number }>)
  if (after.total !== before.total) {
    throw new Error(`二次确认点「取消」后仓库件数变了（${before.total} → ${after.total}）`)
  }
  console.log(`[清理预览] 取消后仓库仍为 ${after.total} 件`)

  return ''
}

/**
 * 从**圣殿页**打开英灵详情页。
 *
 * ⚠ 圣殿页 v15：点卡片**不再直接跳页**，而是先开**速览抽屉**；
 *   要进详情页得点抽屉底栏的「查看详情 ›」。
 *   ⇒ 脚本里的按钮必须跟着界面一起改（AGENTS.md 铁律 #13）。
 */
async function openHeroDetailFromTemple(page: Page): Promise<void> {
  await page.locator('.hero-cell').first().click()
  await page.getByTestId('temple-peek-sheet').waitFor({ state: 'visible', timeout: 10_000 })
  await page.getByTestId('temple-peek-detail').click()
  await page.waitForTimeout(400)
}

/**
 * **圣殿页「主操作在首屏」场景**（圣殿页交互优化 v15）。
 *
 * ## 为什么圣殿页也要量
 *
 * 旧版圣殿页是「收藏概览 / 每日 / 筛选」三块面板压在英灵网格上方
 * ⇒ 页面叫「圣殿」，**首屏却看不到英灵**。
 *
 * ## 这个场景量什么
 *
 * - 概览行 / 每日入口 / 筛选按钮的**底边**是否落在首屏内；
 * - 首屏**完整可见**的英灵卡片件数（至少 6 件）。
 *
 * ⚠ 底栏是 `nav.tabs`（App.vue）；**圣殿页自己也有 `.tabs` 同名类**的风险，
 *   量首屏底边必须用 `nav.tabs`（v14 在背包页踩过：量到分类 pill 行，虚高 26px）。
 *
 * ⚠ 走**导入前置**（同背包场景）：24 位英灵、稀有度 6/6/6/6、等级错开 —— 不依赖随机掉落。
 */
async function runTempleOneScreenScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const session = await registerSession(opts.api)
  await importTempleFixture(opts.api, session.accessToken, screenFixture(buildTempleFixture(), opts))
  await injectSession(context, opts, session)
  const base = opts.url.replace(/\/$/, '')

  await page.goto(`${base}/#/temple`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)

  // ⚠ 首屏底边 = 视口高 − 底栏高（底栏是 `.body` 的 flex 兄弟节点，不叠内容）
  const tabBar = await page
    .locator('nav.tabs')
    .first()
    .evaluate((el) => el.getBoundingClientRect().height)
  const limit = (await page.evaluate(() => window.innerHeight)) - Math.round(tabBar)
  console.log(`[圣殿一屏] 首屏底边 ${limit}px`)

  const measured = await page.evaluate((ids) => {
    return ids.map((id) => {
      const el = document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null
      if (!el) return { id, bottom: -1, visible: false }
      const r = el.getBoundingClientRect()
      return { id, bottom: Math.round(r.bottom), visible: r.height > 0 }
    })
  }, ['temple-owned-count', 'daily-entry', 'temple-filter-open'])

  for (const m of measured) {
    if (!m.visible) throw new Error(`「${m.id}」在圣殿页里找不到`)
    console.log(`[圣殿一屏] ${m.id} 底边 ${m.bottom}px`)
    if (m.bottom > limit) {
      throw new Error(`「${m.id}」不在首屏内（底边 ${m.bottom}px > 首屏底边 ${limit}px）`)
    }
  }

  // 首屏完整可见的英灵件数（列表可滚，但首屏必须看得到东西）
  const visibleCards = await page.evaluate((bottom) => {
    const cells = Array.from(document.querySelectorAll('.hero-cell')) as HTMLElement[]
    return cells.filter((c) => c.getBoundingClientRect().bottom <= bottom).length
  }, limit)
  console.log(`[圣殿一屏] 首屏完整可见的英灵 ${visibleCards} 件`)
  if (visibleCards < 6) {
    throw new Error(`首屏只露得出 ${visibleCards} 件英灵（至少要 6 件）`)
  }

  await assertResourceBarFullyVisible(page)
  await page.screenshot({ path: outPath })

  // 速览抽屉（点卡片升起，不跳页）
  await page.locator('.hero-cell').first().click()
  await page.getByTestId('temple-peek-sheet').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-peek.png') })
  await page.getByTestId('temple-peek-close').click()
  await page.waitForTimeout(300)

  // 筛选抽屉（定位 / 五行 / 稀有度 / 状态 / 排序全在里面）
  await page.getByTestId('temple-filter-open').click()
  await page.getByTestId('temple-filter-sheet').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-filter.png') })
  await page.getByTestId('temple-filter-close').click()
  await page.waitForTimeout(300)
  if (opts.settled) {
    await page.locator('.hero-cell').first().click()
    await page.getByTestId('temple-peek-detail').click()
    await page.getByTestId('hero-preview').waitFor({ state: 'visible' })
    await page.locator('.head img.portrait').evaluate((img: HTMLImageElement) => img.decode())
    await page.waitForLoadState('networkidle')
    await assertResourceBarFullyVisible(page)
    await page.screenshot({ path: outPath.replace(/[.]png$/, '-profile.png') })
    await page.getByTestId('hero-preview').click()
    await page.locator('.gate-stage .battle-canvas[data-camera]').waitFor({ state: 'visible' })
    await page.waitForTimeout(520)
    await page.screenshot({ path: outPath.replace(/[.]png$/, '-ultimate.png') })
  }

  return ''
}

/**
 * 顶栏资源条：**6 项资源必须全部可见**（一项都不能被裁掉）。
 *
 * ⚠ 为什么把它做成断言：
 *   资源图标让每项宽了 22px，窄机型上原本只露得出 3 项，
 *   而横向滚动条的滚动条被藏着 → 玩家看不出右边还有资源。
 *   这类问题**看截图容易漏**（第一屏刚好露出的那几项都正常），
 *   所以改成「跑一次就量一次，露不全直接报错」。
 */
async function assertResourceBarFullyVisible(page: Page): Promise<void> {
  const bar = page.locator('.res-bar')
  if ((await bar.count()) === 0) return
  const measured = await bar.evaluate((el) => {
    const container = el as HTMLElement
    const box = container.getBoundingClientRect()
    const items = Array.from(container.querySelectorAll('.res-item')) as HTMLElement[]
    const rows = new Set<number>()
    let visible = 0
    for (const item of items) {
      const r = item.getBoundingClientRect()
      rows.add(Math.round(r.top))
      if (r.left >= box.left - 0.5 && r.right <= box.right + 0.5) visible += 1
    }
    return { total: items.length, visible, rows: rows.size, height: Math.round(box.height) }
  })
  console.log(
    `[relic] 顶栏资源条：${measured.visible}/${measured.total} 项可见`
    + `（${measured.rows} 行，高 ${measured.height}px）`,
  )
  if (measured.visible < measured.total) {
    throw new Error(`顶栏资源条有 ${measured.total - measured.visible} 项被裁掉`)
  }
}

/**
 * 遗物场景：导入前置存档（60 件遗物 + 满编队伍）→ 铸造页 + 遗物副本页 + 英灵页。
 *
 * 截图用于验收四件事：
 * 1. **遗物图标**：仓库里每件遗物都该有自己的实物立绘（不是一排同名文字）；
 * 2. **一键推荐装备**：英灵页的「一键推荐装备」按钮与战力增量；
 * 3. **套装效果可见**：2/4/6 件阶梯加成与「还差几件」的提示；
 * 4. **养成规则在玩家眼前**（铁律 #27）：套装进度 / 每日额度 / 保底进度
 *    三块都要在仓库页里看得见 —— 看不见等于这条养成线是隐形的。
 *
 * 外加一件（遗物副本 v12 之后的关键项）：
 * 5. **遗物副本入口点得动**：遗物**只**来自遗物副本，
 *    「去遗物副本获取遗物」必须真的能点、点完落到副本页——
 *    否则玩家一件遗物都拿不到，而动作层的 E2E 是全绿的
 *    （**动作层有 ≠ 玩家点得到**）。
 *
 * ⚠ 为什么用「导入前置」而不是「真去刷遗物副本」：
 *   遗物副本一场要**真实打一场战斗**，60 件要刷上百场，且掉落是**随机稀有度**，
 *   凑不出「12 套各 5 件」这种整齐库存 ⇒ 截图只能造数据。
 *   前置存档的遗物按**遗物副本的产出规则**生成（core 的 `rollRelicDrop`），
 *   一次到位，**60 张图标能在同一张仓库截图里全部验收**。
 *   详见 `tools/capture/relic-fixture.ts`。
 */
async function runRelicScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  // ① 先导入前置存档
  //    ⚠ 导入只对「服务端还没有存档」的账号开放 → 必须早于页面首屏建档，
  //    否则页面先 `save.create` 建了档，导入就被 IMPORT_FORBIDDEN 永久拒绝。
  const session = await registerSession(opts.api)
  await importRelicFixture(opts.api, session.accessToken, buildRelicFixture())
  await injectSession(context, opts, session)
  const base = opts.url.replace(/\/$/, '')

  // 铸造页：遗物仓库（图标 + 套装名）
  await page.goto(`${base}/#/forge`, { waitUntil: 'networkidle' })
  await page.locator('.relic-cell').first().waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(800)
  await assertResourceBarFullyVisible(page)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-forge.png'), fullPage: opts.fullPage })

  // ② 套装进度 + 保底进度（**已下沉到 L2「套装与保底」** —— 背包页一屏化 v14）
  //    ⚠ 断言落在**套装进度行**上（`relic-set-row-<套装 id>`）——
  //    套装 id 走 core 的登记表，不在脚本里另写一份名单。
  await page.goto(`${base}/#/forge/sets`, { waitUntil: 'networkidle' })
  const setRows = page.locator('[data-testid^="relic-set-row-"]')
  await setRows.first().waitFor({ state: 'visible', timeout: 10_000 })
  console.log(`[relic] 套装进度行：${await setRows.count()} 行`)
  await setRows.first().scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-set-progress.png') })

  // ③ 每日额度（挂机通道的防通胀闸门）—— 仍在仓库的吸顶工具条里
  await page.goto(`${base}/#/forge`, { waitUntil: 'networkidle' })
  await page.getByTestId('relic-daily-quota').scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-daily-quota.png') })

  // ④ 保底进度（各遗物副本关卡分别记）—— 与套装进度同在 L2
  const pityRows = page.locator('[data-testid^="relic-pity-row-"]')
  await pityRows.first().waitFor({ state: 'visible', timeout: 10_000 })
  console.log(`[relic] 保底进度行：${await pityRows.count()} 行`)
  await pityRows.first().scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-pity.png') })

  // ⑤ **点一次「去遗物副本获取遗物」** → 落到遗物副本页
  //    ⚠ 这一步是「动作层有 ≠ 玩家点得到」的验收：按钮在、能点、点完真的落到副本页。
  await page.goto(`${base}/#/forge`, { waitUntil: 'networkidle' })
  await page.getByTestId('relic-go-dungeon').click()
  await page.getByTestId('dungeon-kind-relic').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-dungeon-relic.png'), fullPage: opts.fullPage })

  // 顶栏资源说明弹窗（图标 → 名称 + 作用描述）
  await page.goto(`${base}/#/forge`, { waitUntil: 'networkidle' })
  await page.locator('.res-item[data-res="crystals"]').click()
  await page.getByTestId('resource-dialog').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-resource.png') })
  await page.getByTestId('resource-dialog').getByRole('button', { name: '关闭' }).click()
  await page.getByTestId('resource-dialog').waitFor({ state: 'detached', timeout: 5_000 })

  // 铸造页：点一件遗物 → **底部抽屉**里的详情（强化按钮 + 花费 + 下一级预览）
  // ⚠ 背包页一屏化 v14：详情从页内面板改成**底部抽屉**——
  //   旧版详情排在 1760px 的网格下面，手机上要滚 3 屏才摸得到「强化 +1」。
  await page.locator('.relic-cell').first().click()
  await page.getByTestId('relic-detail-sheet').waitFor({ state: 'visible', timeout: 10_000 })
  await page.getByTestId('relic-upgrade').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(400)
  await page.getByTestId('relic-upgrade').scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-upgrade.png') })
  await page.getByTestId('relic-detail-close').click()

  // 英灵页：一键推荐装备 + 套装效果
  // ⚠ 页面是**内部滚动容器**（.body），不是整页滚动 → fullPage 拍不到下半部分，
  //   必须先把「遗物槽」滚进视口再拍。
  await page.goto(`${base}/#/temple`, { waitUntil: 'networkidle' })
  // ⚠ 圣殿页 v15：点卡片先开速览抽屉，再点「查看详情」进详情页
  await openHeroDetailFromTemple(page)
  await page.waitForTimeout(2600)
  await page.getByTestId('relic-recommend').scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await page.screenshot({ path: outPath })

  // 点「一键推荐装备」→ 槽位填满、套装档位亮起
  await page.getByTestId('relic-recommend').click()
  await page.waitForTimeout(900)
  await page.getByTestId('relic-recommend').scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-equipped.png') })

  // 套装效果区（往下滚一点）
  await page.getByText('套装效果', { exact: true }).scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-set.png') })

  // 推征页：**第 4 条挂机通道**（遗物通道）
  //
  // ⚠ 为什么单独拍这一屏：遗物副本既是「手动挑战的副本」，
  //   又是**挂机通道的第 4 条**（铁律 #64）——
  //   只拍副本页验不到「挂机里能不能挂遗物副本」，而这条正是本次改动的核心入口。
  //   前置存档已经把遗物通道挂在第一个遗物副本关卡上（见 `relic-fixture.ts`），
  //   所以这里要看到「遗物 · <变体> · <难度> · <地名>」的目标行。
  await page.goto(`${base}/#/expedition`, { waitUntil: 'networkidle' })
  const relicChannel = page.getByTestId('idle-channel-relic')
  await relicChannel.waitFor({ state: 'visible', timeout: 10_000 })
  await relicChannel.scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-idle-relic.png') })

  return ''
}

/**
 * 背包场景（资源/背包版本 v10）：导入前置存档 → 背包 5 分类 + 五行筛选 + 副本页。
 *
 * 截图用于验收四件事：
 * 1. **5 个分类**都在（遗物 / 技能材料 / 强化材料 / 经验书 / 卡碎片），
 *    分类与筛选条件写在 URL 上（分享链接能还原同一屏）；
 * 2. **道具名称与数量**来自登记表（`ITEM_DEFS`），不是就地写的中文串；
 * 3. **材料 → 副本直达入口**摆在玩家眼前（铁律 #27「养成规则必须在玩家眼前」）；
 * 4. **副本页**的变体 / 难度 / 每胜产量与「设为挂机去向」。
 *
 * ⚠ 走「导入前置」而不是真去刷副本：副本一场要真实等 6 秒，
 *   而截图要的是「5 个分类都有货」的**版面**，不是产出速度。
 */
async function runBackpackScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const session = await registerSession(opts.api)
  await importRelicFixture(opts.api, session.accessToken, buildBackpackFixture())
  await injectSession(context, opts, session)
  const base = opts.url.replace(/\/$/, '')

  // ① 技能材料分类（五行筛选 + 「去副本」直达入口）
  await page.goto(`${base}/#/forge?tab=skillMat`, { waitUntil: 'networkidle' })
  await page.getByTestId('backpack-tab-skillMat').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(600)
  await assertResourceBarFullyVisible(page)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-skillMat.png'), fullPage: opts.fullPage })

  // ② 切到「火」筛选（筛选项在 URL 上）
  await page.getByTestId('backpack-element-火').click()
  await page.waitForTimeout(500)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-skillMat-fire.png'), fullPage: opts.fullPage })

  // ③ 强化材料分类（三档强化石）
  await page.goto(`${base}/#/forge?tab=relicStone`, { waitUntil: 'networkidle' })
  await page.getByTestId('backpack-tab-relicStone').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-relicStone.png'), fullPage: opts.fullPage })

  // ④ 经验书分类（面额 + 投喂入口）
  await page.goto(`${base}/#/forge?tab=expBook`, { waitUntil: 'networkidle' })
  await page.getByTestId('backpack-tab-expBook').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-expBook.png'), fullPage: opts.fullPage })

  // ⑤ 卡碎片分类（点一下跳英灵页）
  await page.goto(`${base}/#/forge?tab=shards`, { waitUntil: 'networkidle' })
  await page.getByTestId('backpack-tab-shards').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-shards.png'), fullPage: opts.fullPage })

  // ⑤b L2「套装与保底」（参考信息下沉后的那一页 —— 背包页一屏化 v14）
  await page.goto(`${base}/#/forge/sets`, { waitUntil: 'networkidle' })
  await page.getByTestId('relic-set-row-set_zhanshen').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-sets.png'), fullPage: opts.fullPage })

  // ⑥ 材料 → 副本直达（点「去副本」应当真的跳到副本页）
  await page.goto(`${base}/#/forge?tab=skillMat`, { waitUntil: 'networkidle' })
  await page.getByTestId('backpack-go-dungeon-skillMatFire').waitFor({ state: 'visible', timeout: 10_000 })
  await page.getByTestId('backpack-go-dungeon-skillMatFire').click()
  await page.getByTestId('dungeon-kind-skill').waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-dungeon.png'), fullPage: opts.fullPage })

  // ⑦ 强化副本页（三档石 + 每胜产量 + 设为挂机通道）
  //    ⚠ 挂机改版 v11：副本页是「独立关卡」（存档 v12 共 42 关）平铺，
  //    **变体不再是独立分组**，
  //    断言落在关卡行上（关卡 id 唯一出处是 core 的 `dungeonStageId`）。
  await page.goto(`${base}/#/dungeon?kind=enhance&tier=relicStoneTier1&difficulty=easy`, {
    waitUntil: 'networkidle',
  })
  await page
    .getByTestId(`dungeon-stage-${dungeonStageId('enhanceTier1', 'easy')}`)
    .waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: outPath.replace(/\.png$/, '-dungeon-enhance.png'), fullPage: opts.fullPage })

  return ''
}

// ─────────────────────────── 浏览器兼容性测量 ───────────────────────────
/**
 * 兼容性测量（roadmap P1-3「按设计基线实测 Safari、微信内置浏览器、低端 Android 及 4G 首屏」）。
 *
 * ## 为什么用「引擎 + 限速」而不是真机
 *
 * 真机（微信 iOS / 微信 Android / 低端安卓机）无法在 CI 里稳定复现，
 * 但**渲染引擎**是可以复现的：
 *
 * - **Safari** → Playwright WebKit 就是 Safari 同源引擎（WKWebView 同内核）；
 * - **微信内置浏览器** → iOS 版是 WKWebView（同 WebKit），Android 版是 X5/Chromium 内核；
 * - **低端 Android + 4G 首屏** → Chromium + 4 倍 CPU 降速 + 4G 网络限速近似。
 *
 * 真机仍需人工补测（见 artifacts/deploy.md 的「真机补测清单」），
 * 但**先在这里排掉引擎级问题**比每次找真机快得多。
 *
 * ## 硬约束
 *
 * 与截图场景共用同一套隔离机制：origin 守卫 + 全新 browser context（空 localStorage），
 * 只允许访问隔离预览端口。
 */

interface CompatProfile {
  name: string
  /** 覆盖的目标机型 */
  label: string
  engine: 'chromium' | 'webkit'
  ua: string
  viewport: { width: number; height: number }
  deviceScaleFactor: number
  /** CPU 降速倍率（1 = 不降速） */
  cpuThrottle: number
  /** 网络限速 */
  network: '4g' | 'none'
}

/** 微信内置浏览器 UA（Android 版：X5/Chromium 内核） */
const WECHAT_UA =
  'Mozilla/5.0 (Linux; Android 13; SM-G991B Build/TP1A.220624.014; wv) AppleWebKit/537.36 '
  + '(KHTML, like Gecko) Version/4.0 Chrome/114.0.5735.196 Mobile Safari/537.36 '
  + 'MicroMessenger/8.0.42.2460(0x28002A35) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64'

/** iOS Safari UA（微信 iOS 版同内核） */
const IOS_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 '
  + '(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'

/** 低端安卓机 UA */
const LOW_END_ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 10; RMX2001) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/114.0.0.0 Mobile Safari/537.36'

const COMPAT_PROFILES: CompatProfile[] = [
  {
    name: 'chromium-4g-lowend',
    label: '低端 Android（Chromium + 4 倍 CPU 降速 + 4G 限速）',
    engine: 'chromium',
    ua: LOW_END_ANDROID_UA,
    viewport: { width: 360, height: 640 },
    deviceScaleFactor: 3,
    cpuThrottle: 4,
    network: '4g',
  },
  {
    name: 'chromium-wechat',
    label: '微信内置浏览器（Android 版，X5/Chromium 内核 + 4G 限速）',
    engine: 'chromium',
    ua: WECHAT_UA,
    viewport: { width: 393, height: 851 },
    deviceScaleFactor: 3,
    cpuThrottle: 2,
    network: '4g',
  },
  {
    name: 'webkit-ios',
    label: 'Safari 引擎（iOS / 微信 iOS 版同内核）',
    engine: 'webkit',
    ua: IOS_SAFARI_UA,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    cpuThrottle: 1,
    network: 'none',
  },
]

interface CompatResult {
  profile: string
  label: string
  phase: 'login' | 'home'
  engine: string
  skipped?: string
  fcpMs?: number
  lcpMs?: number
  domContentLoadedMs?: number
  loadMs?: number
  transferredKB?: number
  jsKB?: number
  requestCount?: number
  rendered?: boolean
  errors: string[]
}

/** 4G 网络参数（CDP）：下行 1.6 Mbps / 上行 750 Kbps / RTT 150 ms */
const FOUR_G = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
}

async function measureProfile(
  profile: CompatProfile,
  phase: 'login' | 'home',
  target: string,
  session: ShotSession | null,
  apiBase: string,
): Promise<CompatResult> {
  const result: CompatResult = {
    profile: profile.name,
    label: profile.label,
    phase,
    engine: profile.engine,
    errors: [],
  }
  const browserType = profile.engine === 'webkit' ? webkit : chromium
  let browser: Browser | null = null
  try {
    browser = await browserType.launch()
  } catch (err) {
    result.skipped = `运行时不可用：${err instanceof Error ? err.message.split('\n')[0] : String(err)}`
    return result
  }

  try {
    const context = await browser.newContext({
      viewport: profile.viewport,
      deviceScaleFactor: profile.deviceScaleFactor,
      isMobile: true,
      hasTouch: true,
      userAgent: profile.ua,
    })
    // 后端地址必须在导航前写入（否则会去打玩家自己的 8787）
    await context.addInitScript(
      ({ base, sess }: { base: string; sess: ShotSession | null }) => {
        if (base) localStorage.setItem('sgw.apiBase', base)
        if (sess && !localStorage.getItem('sgw.session')) {
          localStorage.setItem('sgw.session', JSON.stringify(sess))
        }
      },
      { base: apiBase, sess: phase === 'home' ? session : null },
    )
    // LCP 观察器要在导航前注册，否则会漏掉首屏最大内容绘制
    await context.addInitScript(() => {
      ;(window as unknown as { __lcp?: number }).__lcp = 0
      try {
        new PerformanceObserver((list) => {
          const entries = list.getEntries()
          const last = entries[entries.length - 1]
          if (last) (window as unknown as { __lcp?: number }).__lcp = Math.round(last.startTime)
        }).observe({ type: 'largest-contentful-paint', buffered: true })
      } catch {
        /* 引擎不支持 LCP：报告里留空即可 */
      }
    })
    const page = await context.newPage()
    page.on('pageerror', (e) => result.errors.push(`pageerror: ${e.message}`))
    page.on('console', (m) => {
      if (m.type() === 'error') result.errors.push(`console.error: ${m.text()}`)
    })

    // 限速只在 Chromium 上可用（CDP）
    if (profile.engine === 'chromium') {
      const cdp = await context.newCDPSession(page)
      if (profile.cpuThrottle > 1) {
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuThrottle })
      }
      if (profile.network === '4g') {
        await cdp.send('Network.enable')
        await cdp.send('Network.emulateNetworkConditions', FOUR_G)
      }
    }

    await page.goto(target, { waitUntil: 'load', timeout: 90_000 })
    // 等首屏绘制稳定（限速下图片与字体是异步到的）
    await page.waitForTimeout(1500)

    const metrics = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
      const paints = performance.getEntriesByType('paint')
      const fcp = paints.find((p) => p.name === 'first-contentful-paint')
      const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
      const app = document.querySelector('#app')
      return {
        fcpMs: fcp ? Math.round(fcp.startTime) : null,
        lcpMs: (window as unknown as { __lcp?: number }).__lcp ?? null,
        domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
        loadMs: nav ? Math.round(nav.loadEventEnd) : null,
        transferredBytes: resources.reduce((sum, r) => sum + (r.transferSize || 0), 0),
        jsBytes: resources
          .filter((r) => /javascript|\.js(\?|$)/.test(r.name))
          .reduce((sum, r) => sum + (r.transferSize || 0), 0),
        requestCount: resources.length,
        rendered: !!app && app.childElementCount > 0,
        bodyText: (document.body.innerText || '').trim().length,
      }
    })

    result.fcpMs = metrics.fcpMs ?? undefined
    result.lcpMs = metrics.lcpMs ?? undefined
    result.domContentLoadedMs = metrics.domContentLoadedMs ?? undefined
    result.loadMs = metrics.loadMs ?? undefined
    result.transferredKB = Math.round((metrics.transferredBytes / 1024) * 10) / 10
    result.jsKB = Math.round((metrics.jsBytes / 1024) * 10) / 10
    result.requestCount = metrics.requestCount
    result.rendered = metrics.rendered && metrics.bodyText > 0
    await context.close()
  } catch (err) {
    result.errors.push(`运行失败：${err instanceof Error ? err.message : String(err)}`)
  } finally {
    await browser.close()
  }
  return result
}

/**
 * 造一个「已登录且有进度」的隔离账号。
 *
 * ⚠ 为什么要**每个测量单独造**：
 *   refresh token 是**一次性轮换**的（用一次就作废），
 *   同一个 token 给第二个 context 用必然 401。
 *   所以每个配置都独立注册一次。
 *
 * ⚠ 为什么要先 `save.create` + 十连：
 *   新注册账号**没有存档行**，`GET /api/save` 会返回 404（NO_SAVE）→
 *   测到的首屏是「空壳」。补上存档与英灵才是真实首屏。
 */
async function prepareCompatSession(api: string): Promise<ShotSession> {
  const session = await registerSession(api)
  const base = api.replace(/\/$/, '')
  const act = async (actionId: string, action: unknown) => {
    await fetch(`${base}/api/action`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${session.accessToken}`,
      },
      body: JSON.stringify({ actionId, action }),
    })
  }
  await act('compat-create', { type: 'save.create' })
  await act('compat-pull', { type: 'gacha.openPack', packId: 'pack_standard_ten' })
  return session
}

async function runCompatScenario(opts: Options): Promise<void> {
  if (!opts.api) {
    throw new Error(
      '兼容性测量需要 --api <隔离后端地址>：\n'
      + '  · 登录后首页要真实拉一次云档，否则测的是「空壳首屏」；\n'
      + '  · 不注入后端地址的话，前端会去打玩家自己的 8787 端口。',
    )
  }
  const apiBase = opts.api.replace(/\/$/, '')
  const results: CompatResult[] = []
  for (const profile of COMPAT_PROFILES) {
    for (const phase of ['login', 'home'] as const) {
      const route = phase === 'login' ? '/login' : opts.route
      const target = `${opts.url.replace(/\/$/, '')}/#${route}`
      console.log(`[compat] 测量中：${profile.label} · ${phase === 'login' ? '登录页' : '登录后首页'}`)
      // 每个配置单独造账号（refresh token 一次性轮换，不能复用）
      const session = phase === 'home' ? await prepareCompatSession(opts.api) : null
      const r = await measureProfile(profile, phase, target, session, apiBase)
      results.push(r)
      if (r.skipped) console.log(`[compat]   跳过：${r.skipped}`)
      else {
        console.log(
          `[compat]   FCP ${r.fcpMs}ms · LCP ${r.lcpMs}ms · load ${r.loadMs}ms · `
            + `传输 ${r.transferredKB}KB（JS ${r.jsKB}KB / ${r.requestCount} 请求）· `
            + `渲染 ${r.rendered ? '正常' : '异常'} · 错误 ${r.errors.length}`,
        )
      }
    }
  }

  const outPath = resolve(process.cwd(), opts.compatOut)
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(
    outPath,
    JSON.stringify(
      {
        measuredAt: new Date().toISOString(),
        target: opts.url,
        note:
          'Chromium 走 CDP 限速（4 倍 CPU / 4G）；WebKit 无 CDP，**未限速**，'
          + '其数值仅代表引擎兼容性、不代表弱网表现；真机（微信 iOS/Android、低端安卓机）仍需人工补测',
        profiles: results,
      },
      null,
      2,
    ),
    'utf8',
  )
  console.log(`[compat] 报告已保存：${outPath}`)

  const failed = results.filter((r) => !r.skipped && (!r.rendered || r.errors.length > 0))
  if (failed.length > 0) {
    console.error(`[compat] ${failed.length} 个配置未通过（渲染异常或存在脚本错误）`)
    for (const f of failed) {
      console.error(`[compat]   ${f.profile}/${f.phase}：${f.errors.slice(0, 3).join(' | ')}`)
    }
    process.exitCode = 1
  }
}

/**
 * 每日任务场景：登录 → 十连 → 每日页。
 *
 * 截图用于验收「每日任务 / 周目标看得到、点得动、知道还差多少」：
 * 任务条目、进度、奖励、领取与前往按钮都要在同一屏里。
 */
async function runDailyScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const base = await setupAccount(context, page, opts)
  await page.goto(`${base}/#/daily`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  await page.screenshot({ path: outPath, fullPage: opts.fullPage })
  return ''
}

/**
 * 演武场场景：登录 → 十连 → 演武场页。
 *
 * 截图用于验收「三队天梯看得懂、够得着」：
 * 玩法口径、三队编成、敌方梯队、段位与挑战按钮都要在同一屏里。
 */
async function runLadderScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const base = await setupAccount(context, page, opts)
  await page.goto(`${base}/#/ladder`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  // 内容在内部滚动容器里：先按需求滚到顶 / 底，再截图
  await page.evaluate((toBottom) => {
    const body = document.querySelector('.body') as HTMLElement | null
    if (body) body.scrollTop = toBottom ? body.scrollHeight : 0
    window.scrollTo(0, toBottom ? document.body.scrollHeight : 0)
  }, opts.scrollBottom)
  await page.waitForTimeout(300)
  await page.screenshot({ path: outPath, fullPage: opts.fullPage })
  return ''
}

/**
 * 副本挑战场景（挂机改版 v11 新增）。
 *
 * ⚠ 为什么要有这个场景：副本从「取材主线波次」变成**独立关卡**（存档 v12 共 42 关）之后，
 *   副本页多了一整张关卡列表（按难度段分组）、每关有「挑战」与「设为挂机通道」
 *   两个动作、还有「未通关 / 未解锁」两种状态——
 *   这些**只在副本页上验**得出，单测与 E2E 都看不到布局与文案。
 *
 * ⚠ **不许直连玩家 origin**：本脚本跑在隔离 context + 隔离后端里（见 `setupAccount`）。
 */
async function runDungeonChallengeScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  // ① 先导入前置存档（满编队伍 + 金属性英灵）
  //    ⚠ 手动挑战要**队伍非空**，新号十连只有散落英灵、编队是空的 ⇒ 挑战会被直接拒。
  //    ⚠ 导入只对「服务端还没有存档」的账号开放 → 必须早于页面首屏建档。
  const session = await registerSession(opts.api)
  await importDungeonFixture(opts.api, session.accessToken, buildDungeonFixture())
  await injectSession(context, opts, session)
  const base = opts.url.replace(/\/$/, '')

  // ② 进副本页（默认技能副本；深链 `?kind=` 是保留的入口）
  await page.goto(`${base}/#/dungeon?kind=skill`, { waitUntil: 'networkidle' })
  await page.locator('[data-testid="dungeon-kind-skill"]').waitFor({ state: 'visible' })
  await page.waitForTimeout(opts.waitMs)

  // ③ 列表完整性：副本页按 tab 分成**技能 15 关**（5 变体 × 3 难度）、
  //    **强化 9 关**（3 变体 × 3 难度）与**遗物 18 关**（6 变体 × 3 难度），
  //    合计 42 关（存档 v12）。
  //    ⚠ 断言的数量走 core 的 `dungeonStagesOf`（关卡表的唯一出处），
  //    不在脚本里另写一份「15 / 9 / 18」。
  const skillCount = dungeonStagesOf('skill').length
  const enhanceCount = dungeonStagesOf('enhance').length
  const relicCount = dungeonStagesOf('relic').length
  const rows = page.locator('[data-testid^="dungeon-stage-"]')
  const rowCount = await rows.count()
  if (rowCount !== skillCount) {
    throw new Error(`技能副本页应有 ${skillCount} 行，实际 ${rowCount} 行`)
  }

  // ④ 首关未通关 ⇒ 「挑战」可点、「设为挂机通道」被拒（目标必须已通关）
  const firstStageId = dungeonStageId('skillGold', 'easy')
  const firstRow = page.locator(`[data-testid="dungeon-stage-${firstStageId}"]`)
  await firstRow.waitFor({ state: 'visible' })
  const setChannel = firstRow.locator(`[data-testid="dungeon-set-channel-${firstStageId}"]`)
  const setDisabled = await setChannel.isDisabled()
  if (!setDisabled) {
    throw new Error(`${firstStageId} 尚未通关，「设为挂机通道」应当不可用`)
  }
  await firstRow.scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await page.screenshot({ path: outPath })

  // ⑤ 挑战该关：战斗在服务端执行 → 回放一次性回传 → 页面级回放面板播出来
  await firstRow.locator(`[data-testid="dungeon-challenge-${firstStageId}"]`).click()
  await page.getByTestId('challenge-replay').waitFor({ state: 'visible', timeout: 30_000 })
  // 跳过演出：战斗可能打满 30 回合，逐帧等结算会超时（截图要的是**结算**那一帧）
  await page.getByTestId('battle-skip').click({ timeout: 10_000 })
  await page.locator('.result-panel').waitFor({ state: 'visible', timeout: 30_000 })
  await page.getByTestId('challenge-replay').scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  const resultPath = outPath.replace(/\.png$/, '') + '-result.png'
  await page.screenshot({ path: resultPath })
  console.log(`副本挑战结算截图已保存：${resultPath}`)

  // ⚠ **回放是全屏覆盖层**（推征页一屏化 v13）⇒ 收起它才能继续点页面上的 tab。
  //   （覆盖层是模态的：开着时底下的页面点不动。）
  await page.getByTestId('challenge-replay-close').click()
  await page.waitForTimeout(300)

  // ⑥ 打赢一次即通关 ⇒ 「已通关」+「设为挂机通道」变为可用（这是副本的核心契约）
  await expectEnabled(firstRow.locator(`[data-testid="dungeon-set-channel-${firstStageId}"]`), '设为挂机通道')

  // ⑦ 强化副本 tab：另有 enhanceCount 关
  await page.locator('[data-testid="dungeon-kind-enhance"]').click()
  await page.waitForTimeout(opts.waitMs)
  const enhanceRows = await page.locator('[data-testid^="dungeon-stage-"]').count()
  if (enhanceRows !== enhanceCount) {
    throw new Error(`强化副本页应有 ${enhanceCount} 行，实际 ${enhanceRows} 行`)
  }
  await page.screenshot({ path: outPath.replace(/\.png$/, '') + '-enhance.png' })

  // ⑧ 遗物副本 tab（存档 v12）：遗物的唯一来源 ⇒ 第三个 tab 必须真的有内容
  //    ⚠ 断言的数量同样走 core 的 `dungeonStagesOf('relic')`，不在脚本里写死 18。
  await page.locator('[data-testid="dungeon-kind-relic"]').click()
  await page.waitForTimeout(opts.waitMs)
  const relicRows = await page.locator('[data-testid^="dungeon-stage-"]').count()
  if (relicRows !== relicCount) {
    throw new Error(`遗物副本页应有 ${relicCount} 行，实际 ${relicRows} 行`)
  }
  await page.screenshot({ path: outPath.replace(/\.png$/, '') + '-relic.png' })

  // ⚠ 返回空串：本场景自己拍完三张（列表 / 结算 / 强化 tab / 遗物 tab），
  //   再让 main() 按 resultPath 补拍会**覆盖掉结算那张**（它拍的是切 tab 之后的画面）。
  return ''
}

/** 断言某个按钮**可用**（不可用就直接报错，不静默通过） */
async function expectEnabled(locator: import('@playwright/test').Locator, label: string): Promise<void> {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    if (!(await locator.isDisabled())) return
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(`「${label}」应当变为可用，但仍是禁用态`)
}

// ─────────────────────────── 新手引导场景（P3 截图验收） ───────────────────────────

/** 一组要验收的引导状态 */
interface TutorialShot {
  /** 状态 id（截图文件名与日志用） */
  id: string
  /** 给人看的名字 */
  label: string
  /** 造前置存档 */
  build: (now: number) => SaveData
  /** 落地路由（`'/'` = 走主入口，让门禁自己重定向到当前步骤） */
  entry: string
  /** 期望落在的路由（守卫重定向之后） */
  landed: RegExp
  /** 引导锚点（`data-guide-anchor` 或 `data-testid`，与引导层的解析顺序一致） */
  anchor: string
  /** 量完之后的额外判定（合规触点等） */
  check?: (m: GuideMeasure, tag: string) => void
  /** 页面上的额外断言（受限项置灰 + 解释） */
  extra?: (page: Page) => Promise<void>
}

/** 矩形（`getBoundingClientRect` 的子集） */
interface GuideRect {
  top: number
  bottom: number
  left: number
  right: number
  width: number
  height: number
}

/** 引导层的量测结果（一次 `page.evaluate` 的回包） */
interface GuideMeasure {
  vw: number
  vh: number
  /** 说明卡是否折叠成一行（实在放不下时目标优先，细化稿 §7.6） */
  compact: boolean
  card: GuideRect | null
  highlight: GuideRect | null
  target: GuideRect | null
  /** 说明卡与目标元素的重叠面积（px²） */
  overlap: number
  cardOverflowY: string
  narrative: string
  /** 叙事引子**被裁掉**了（内容高度 > 可见高度 ⇒ compact 折叠时第二行没了） */
  narrativeClipped: boolean
  /** 叙事引子的内容高度 / 可见高度（px） */
  narrativeScrollHeight: number
  narrativeClientHeight: number
  /**
   * **compact 变体下**引子会不会被裁掉（探针：临时把卡片折叠成一行再量）。
   *
   * ⚠ 这是**兜底态**（实在放不下时目标优先）：引子被压成**一行**是 A-2 修复时的既定口径
   *   ⇒ 这里只**记**下来（不报错），但要看得见，不能靠眼睛猜。
   */
  narrativeClippedIfCompact: boolean
  /** 高亮框自己报告的锚点 id（`data-guide-anchor-id`） */
  anchorOnHighlight: string
  /** 说明卡里的「概率与保底公示」入口 */
  hasComplianceEntry: boolean
  /** 页面里有没有「概率公示」面板（合规触点的兜底） */
  pageHasRates: boolean
}

/**
 * 量一次引导层（说明卡 / 高亮框 / 目标元素）。
 *
 * ⚠ 回调里**不能定义具名函数**（`const f = () => {}`）——
 *   esbuild 的 keepNames 会把它改写成 `__name(f, "f")`，而浏览器里没有 `__name`
 *   ⇒ `page.evaluate` 直接抛 `ReferenceError`（本文件开包演出场景踩过）。
 *   所以这里用一次 `.map` 把几个矩形一起取出来。
 */
async function measureGuide(page: Page, anchor: string): Promise<GuideMeasure> {
  return page.evaluate((id) => {
    const rects = [
      '[data-testid="guide-card"]',
      '[data-testid="guide-highlight"]',
      `[data-guide-anchor="${id}"]`,
      `[data-testid="${id}"]`,
    ].map((sel) => {
      const el = document.querySelector(sel)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }
    })
    const card = rects[0]
    const highlight = rects[1]
    // ⚠ 与引导层的解析顺序一致：先 `data-guide-anchor`，再退回 `data-testid`
    const target = rects[2] ?? rects[3]
    const cardEl = document.querySelector('[data-testid="guide-card"]')
    const narrativeEl = document.querySelector('[data-testid="guide-narrative"]')
    // ⚠ **compact 变体探针**：临时把卡片折叠成一行，量引子会不会被吃掉
    //   （A-2 的既定口径：兜底态里引子/说明各压成一行 ⇒ 长引子会被截断）。
    //   ⇒ 这里量出来**记在日志里**，不靠眼睛猜。
    let clippedIfCompact = false
    const hadCompact = cardEl?.classList.contains('compact') ?? false
    if (cardEl && narrativeEl) {
      cardEl.classList.add('compact')
      clippedIfCompact = narrativeEl.scrollHeight > narrativeEl.clientHeight + 1
      if (!hadCompact) cardEl.classList.remove('compact')
    }
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      compact: cardEl?.classList.contains('compact') ?? false,
      card,
      highlight,
      target,
      overlap:
        card && target
          ? Math.max(0, Math.min(card.right, target.right) - Math.max(card.left, target.left)) *
            Math.max(0, Math.min(card.bottom, target.bottom) - Math.max(card.top, target.top))
          : 0,
      cardOverflowY: cardEl ? getComputedStyle(cardEl).overflowY : '',
      narrative: document.querySelector('[data-testid="guide-narrative"]')?.textContent?.trim() ?? '',
      // ⚠ **引子有没有被裁掉**：compact 折叠时引子被压成**一行**（`-webkit-line-clamp: 1`）
      //   ⇒ 引子写长了（A-2 那类「教学信息被删除」）⇒ 这里量出来，不靠眼睛看。
      narrativeClipped: narrativeEl ? narrativeEl.scrollHeight > narrativeEl.clientHeight + 1 : false,
      narrativeScrollHeight: narrativeEl?.scrollHeight ?? 0,
      narrativeClientHeight: narrativeEl?.clientHeight ?? 0,
      narrativeClippedIfCompact: clippedIfCompact,
      anchorOnHighlight:
        document.querySelector('[data-testid="guide-highlight"]')?.getAttribute('data-guide-anchor-id') ?? '',
      hasComplianceEntry: !!document.querySelector('[data-testid="guide-compliance"]'),
      pageHasRates: document.body.innerText.includes('概率公示'),
    }
  }, anchor)
}

/**
 * 引导层的版面不变量（细化稿 §7.5 / §7.6 / §11.3）。
 *
 * 任何一条不成立都**直接报错**（不是警告）：
 * 「说明卡盖住目标」= 玩家点不到被指向的按钮；「说明卡溢出」= 文案被裁掉。
 */
function assertGuideLayout(m: GuideMeasure, shot: TutorialShot, tag: string): void {
  if (!m.card || m.card.width <= 0 || m.card.height <= 0) {
    throw new Error(`${tag} 说明卡没出现（教学应当触发：${shot.label}）`)
  }
  if (!m.highlight) {
    throw new Error(`${tag} 高亮框没出现（锚点「${shot.anchor}」指不到 ⇒ 降级成无高亮说明卡了）`)
  }
  if (!m.target) {
    throw new Error(`${tag} 目标元素找不到：${shot.anchor}`)
  }
  if (m.anchorOnHighlight !== shot.anchor) {
    throw new Error(`${tag} 高亮框指向的锚点是「${m.anchorOnHighlight}」，期望「${shot.anchor}」`)
  }

  // ① 高亮框中心压在目标上
  const cx = m.highlight.left + m.highlight.width / 2
  const cy = m.highlight.top + m.highlight.height / 2
  if (cx < m.target.left - 1 || cx > m.target.right + 1 || cy < m.target.top - 1 || cy > m.target.bottom + 1) {
    throw new Error(`${tag} 高亮框没压在目标上（中心 ${Math.round(cx)},${Math.round(cy)}）`)
  }

  // ② 目标完整可见（不在可视区 ⇒ 玩家看不到指针指向的东西）
  if (m.target.top < -1 || m.target.bottom > m.vh + 1 || m.target.left < -1 || m.target.right > m.vw + 1) {
    throw new Error(
      `${tag} 目标元素不在可视区内（top ${Math.round(m.target.top)} / bottom ${Math.round(m.target.bottom)} / 视口 ${m.vw}x${m.vh}）`,
    )
  }

  // ③ 说明卡不溢出视口
  if (m.card.left < -1 || m.card.right > m.vw + 1 || m.card.top < -1 || m.card.bottom > m.vh + 1) {
    throw new Error(
      `${tag} 说明卡溢出视口（top ${Math.round(m.card.top)} / bottom ${Math.round(m.card.bottom)} / 视口 ${m.vw}x${m.vh}）`,
    )
  }

  // ④ 说明卡高度上限 min(38vh, 210px)，超出内部滚动（折叠成一行时除外）
  const cap = Math.min(m.vh * 0.38, 210)
  if (!m.compact) {
    if (m.card.height > cap + 1) {
      throw new Error(`${tag} 说明卡高 ${Math.round(m.card.height)}px，超过上限 ${Math.round(cap)}px`)
    }
    if (m.cardOverflowY !== 'auto') {
      throw new Error(`${tag} 说明卡应当内部可滚动（overflow-y: auto），实际「${m.cardOverflowY}」`)
    }
  }

  // ⑤ 说明卡不许盖住目标（细化稿 §7.6：目标优先）
  if (m.overlap > 1) {
    throw new Error(`${tag} 说明卡盖住了目标元素「${shot.anchor}」（重叠 ${Math.round(m.overlap)}px²）`)
  }

  // ⑥ 叙事引子必须来自 core 的模块表（表现层不许自己写文案）
  if (!m.narrative) {
    throw new Error(`${tag} 说明卡没有叙事引子`)
  }

  // ⑦ 叙事引子**不许被裁掉**（评审 §14 · B7：引子补了机制收益锚 ⇒ 更长 ⇒
  //   compact 折叠成一行时可能把后半句吃掉 ⇒ 教学信息被删除，A-2 那类问题）
  if (m.narrativeClipped) {
    throw new Error(
      `${tag} 叙事引子被裁掉了（内容 ${m.narrativeScrollHeight}px / 可见 ${m.narrativeClientHeight}px）`,
    )
  }
}

/**
 * **量一次「跳过」按钮**（评审 §14 · B8）。
 *
 * ⚠ **必须量，不能靠眼睛看**：说明卡里多了一个按钮 ⇒
 *   它可能被卡片裁掉、被挤出视口、或被别的浮层盖住（点不到）。
 *   窄机型 360×640 才是真考场。
 *
 * @param expectPresent 这条教学**是否应当**出现「跳过」按钮
 *   （纯查看型教学为 true；其余教学为 false —— 「跳过」不能变成绕限制的后门）
 */
async function assertSkipButton(page: Page, expectPresent: boolean, tag: string): Promise<void> {
  const btn = page.getByTestId('guide-skip')
  const count = await btn.count()
  if (!expectPresent) {
    if (count > 0) throw new Error(`${tag} 不该出现「跳过」按钮（这条教学不可跳过）`)
    return
  }
  if (count === 0) throw new Error(`${tag} 「跳过」按钮没出现（纯查看型教学应当可跳过）`)
  const box = await btn.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return {
      top: r.top,
      bottom: r.bottom,
      left: r.left,
      right: r.right,
      width: r.width,
      height: r.height,
      vw: window.innerWidth,
      vh: window.innerHeight,
    }
  })
  if (box.width < 24 || box.height < 16) {
    throw new Error(`${tag} 「跳过」按钮太小（${Math.round(box.width)}×${Math.round(box.height)}）`)
  }
  if (box.left < -1 || box.right > box.vw + 1 || box.top < -1 || box.bottom > box.vh + 1) {
    throw new Error(
      `${tag} 「跳过」按钮被裁掉了（left ${Math.round(box.left)} / right ${Math.round(box.right)} / 视口 ${box.vw}x${box.vh}）`,
    )
  }
  // ⚠ **点得到**：说明卡自身不吃点击（只有里面的按钮吃）⇒ 按钮必须是最上面那个
  const hittable = await btn.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return hit === el || (!!hit && el.contains(hit))
  })
  if (!hittable) throw new Error(`${tag} 「跳过」按钮被别的东西盖住了（点不到）`)
}

const TUTORIAL_SHOTS: readonly TutorialShot[] = [
  {
    id: 'opening-1',
    label: '开场第 1 步 · 招募远征队',
    build: buildOpeningStep1Fixture,
    entry: '/',
    landed: /#\/gacha/,
    anchor: 'gacha-buy-pack_newbie_ten',
    check: (m, tag) => {
      // 合规触点：说明卡带「概率与保底公示」入口（细化稿 §8.7）
      if (m.hasComplianceEntry) return
      // 折叠成一行时入口被收掉 ⇒ 必须由招募页自己的「概率公示」面板兜底
      if (!m.pageHasRates) {
        throw new Error(`${tag} 说明卡折叠成一行，且招募页没有「概率公示」面板 ⇒ 合规触点不可达`)
      }
      console.log(`${tag} 说明卡折叠成一行：合规触点由招募页的「概率公示」面板承担（卡片内的入口被折叠掉）`)
    },
  },
  {
    id: 'opening-2',
    label: '开场第 2 步 · 编队出发',
    build: buildOpeningStep2Fixture,
    entry: '/',
    landed: /#\/formation/,
    anchor: 'formation-autofill',
  },
  {
    id: 'opening-3',
    label: '开场第 3 步 · 打通营地外沿',
    build: buildOpeningStep3Fixture,
    entry: '/',
    landed: /#\/expedition/,
    anchor: 'campaign-challenge',
  },
  {
    id: 'module-temple',
    label: '模块教学 · 卡牌收藏',
    build: buildModuleFixture,
    entry: '/temple',
    landed: /#\/temple/,
    anchor: 'temple-hero',
    extra: async (page) => {
      // ⚠ 评审 §14 · B4：教学未完成时，**信息获取型**功能（搜索 / 筛选）**不再置灰**
      //   —— 教学锁的应该是「会消耗资源 / 改变状态」的动作，不该挡住玩家查资料。
      for (const id of ['temple-search', 'temple-filter-open']) {
        const aria = await page.getByTestId(id).getAttribute('aria-disabled')
        if (aria === 'true') {
          throw new Error(
            `[引导 · 卡牌收藏] 「${id}」不该被教学锁住（信息获取型功能不锁，B4），实际 aria-disabled="true"`,
          )
        }
      }
      // ⚠ 而且**真的能用**：搜索框早先被锁时是 readonly ⇒ 只看 aria 不够
      const readonly = await page.getByTestId('temple-search').getAttribute('readonly')
      if (readonly !== null) {
        throw new Error('[引导 · 卡牌收藏] 搜索框不该是 readonly（B4：信息获取型功能不锁）')
      }
      // ⚠ 评审 §14 · B8：「卡牌收藏」是**纯查看型**教学 ⇒ 说明卡里应当有「跳过」
      await assertSkipButton(page, true, '[引导 · 卡牌收藏]')
    },
  },
  {
    id: 'module-idle',
    label: '模块教学 · 主线补给',
    build: buildModuleFixture,
    entry: '/expedition',
    landed: /#\/expedition/,
    anchor: 'idle-claim-all',
    extra: async (page) => {
      // ⚠ 「主线补给」**教的是操作** ⇒ 不可跳过（跳过会变成绕开限制的后门）
      await assertSkipButton(page, false, '[引导 · 主线补给]')
    },
  },
  {
    id: 'module-dungeon',
    label: '模块教学 · 补给线（副本三通道合并成一条）',
    build: buildModuleFixture,
    entry: '/dungeon?kind=relic',
    landed: /#\/dungeon/,
    // ⚠ 评审 §14 · B6：三条副本教学合并成一条「补给线」，
    //   但**锚点仍按通道分列** ⇒ 玩家在遗物通道，指针就该落在遗物通道的关卡上。
    anchor: 'dungeon-challenge-relic',
    extra: async (page) => {
      // ⚠ 文案必须取 **core 模块表**里「补给线」那一条（表现层不另写一遍）。
      const def = TUTORIAL_MODULE_INDEX.get('dungeon_supply')
      if (!def) throw new Error('[引导 · 补给线] core 模块表里没有 dungeon_supply')
      const narrative = (await page.getByTestId('guide-narrative').textContent()) ?? ''
      if (!narrative.includes(def.narrative)) {
        throw new Error(`[引导 · 补给线] 引子不是 core 模块表里的那句：${narrative}`)
      }
      // ⚠ **指针不串页**：在遗物通道就不许落在技能 / 强化通道的锚点上。
      const anchorId = await page.getByTestId('guide-highlight').getAttribute('data-guide-anchor-id')
      if (anchorId !== 'dungeon-challenge-relic') {
        throw new Error(`[引导 · 补给线] 指针落在了别的通道上：${anchorId}`)
      }
      // ⚠ 「补给线」教的是**操作**（打副本拿材料）⇒ 不可跳过
      await assertSkipButton(page, false, '[引导 · 补给线]')
    },
  },
  {
    id: 'module-arena',
    label: '模块教学 · 竞技场 · 镜像试炼',
    build: buildModuleFixture,
    entry: '/arena',
    landed: /#\/arena/,
    // ⚠ 评审 §14 · B7：这一条的引子**正好 30 字**（上限）⇒ 必进截图（不然它从没被画过）
    anchor: 'arena-challenge',
    extra: async (page) => {
      const def = TUTORIAL_MODULE_INDEX.get('arena_mirror')
      if (!def) throw new Error('[引导 · 镜像试炼] core 模块表里没有 arena_mirror')
      const narrative = (await page.getByTestId('guide-narrative').textContent()) ?? ''
      if (!narrative.includes(def.narrative)) {
        throw new Error(`[引导 · 镜像试炼] 引子不是 core 模块表里的那句：${narrative}`)
      }
    },
  },
  {
    id: 'module-legacy',
    label: '模块教学 · 队伍重整',
    build: buildRebirthFixture,
    entry: '/legacy',
    landed: /#\/legacy/,
    // ⚠ 评审 §14 · B7：这一条的引子**正好 30 字**（上限）⇒ 必进截图
    anchor: 'legacy-rebirth',
    extra: async (page) => {
      const def = TUTORIAL_MODULE_INDEX.get('rebirth')
      if (!def) throw new Error('[引导 · 队伍重整] core 模块表里没有 rebirth')
      const narrative = (await page.getByTestId('guide-narrative').textContent()) ?? ''
      if (!narrative.includes(def.narrative)) {
        throw new Error(`[引导 · 队伍重整] 引子不是 core 模块表里的那句：${narrative}`)
      }
      // ⚠ 「队伍重整」也是**纯查看型**（可跳过）⇒ 说明卡里应当有「跳过」
      await assertSkipButton(page, true, '[引导 · 队伍重整]')
    },
  },
]

/**
 * **新手引导场景**（细化稿 §11.3 · P3 截图验收）。
 *
 * ## 验什么
 *
 * 七个状态 × 两档视口：开场三步 + 四条模块教学
 * （卡牌收藏 / 主线补给 / 补给线 / 镜像试炼 / 队伍重整），
 * 每个状态都**量**一次引导层（`assertGuideLayout`）：
 * 高亮框压在目标上、目标完整可见、说明卡不溢出视口、说明卡不盖住目标、
 * **叙事引子没有被裁掉**（评审 §14 · B7）。
 *
 * ## 三条纪律
 *
 * 1. **先导入、再打开页面**：`save.import` 只对「服务端还没有存档」的账号开放
 *    ⇒ 每个状态各注册一个新账号（`tools/capture/tutorial-fixture.ts`）。
 * 2. **每个状态一个全新 context**：`injectSession` 只在上下文里还没有会话时注入
 *    （refresh token 是一次性轮换的），而且 localStorage 按 origin 隔离。
 * 3. **不传 `--viewport` 就两档都跑**：360×640（最窄机型）与 430×932（默认）。
 */
async function runTutorialScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const browser = context.browser()
  if (!browser) throw new Error('拿不到 browser 实例')
  const base = opts.url.replace(/\/$/, '')
  const stem = outPath.replace(/\.png$/, '')
  const viewports = opts.viewport
    ? [parseViewport(opts.viewport)]
    : [
        { width: 360, height: 640 },
        { width: 430, height: 932 },
      ]

  for (const vp of viewports) {
    for (const shot of TUTORIAL_SHOTS) {
      const tag = `[引导 · ${shot.id} · ${vp.width}x${vp.height}]`
      const ctx = await browser.newContext({
        viewport: vp,
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      })
      try {
        const p = await ctx.newPage()
        const session = await registerSession(opts.api)
        await importTutorialFixture(opts.api, session.accessToken, shot.build(Date.now()))
        await injectSession(ctx, opts, session)

        await p.goto(`${base}/#${shot.entry}`, { waitUntil: 'networkidle' })
        await p.getByTestId('guide-card').waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {
          throw new Error(`${tag} 15 秒内没等到说明卡（教学没触发？${shot.label}）`)
        })
        // 等避让与让位的重排轮（最多 3 轮 rAF）落定
        await p.waitForTimeout(800)

        if (!shot.landed.test(p.url())) {
          throw new Error(`${tag} 期望落在 ${shot.landed}，实际 ${p.url()}`)
        }
        const measured = await measureGuide(p, shot.anchor)
        assertGuideLayout(measured, shot, tag)
        shot.check?.(measured, tag)
        await shot.extra?.(p)

        console.log(
          `${tag} ${shot.label}：说明卡 ${Math.round(measured.card!.width)}x${Math.round(measured.card!.height)}`
            + `${measured.compact ? '（折叠成一行）' : ''}`
            + ` · 目标底边 ${Math.round(measured.target!.bottom)}px`
            + ` · 重叠 ${Math.round(measured.overlap)}px²`
            // ⚠ 兜底态（compact）里引子压成一行 ⇒ 长的引子会被截断 ⇒ **记下来，别靠眼睛猜**
            + ` · 兜底态引子${measured.narrativeClippedIfCompact ? '会被截断（既定口径：目标优先）' : '仍完整'}`,
        )
        await p.screenshot({ path: `${stem}-${shot.id}-${vp.width}x${vp.height}.png` })
      } finally {
        await ctx.close()
      }
    }
  }

  // ⚠ 主流程收尾会读一次 `page` 的 localStorage（隔离自检）——
  //   这个 `page` 从没导航过，about:blank 的 opaque origin 读 localStorage 会抛 SecurityError
  //   ⇒ 把它放到隔离预览的公开页上，自检才读得到。
  await page.goto(`${base}/#/login`, { waitUntil: 'networkidle' })
  return ''
}

/**
 * **「未完成的教学」场景**（R6 · 细化稿 §6.6）。
 *
 * ## 验什么
 *
 * 营地页概览行里多了一个入口 ⇒ 它**不能**把这一行撑破（撑破了「前往招募」就被推出屏幕外，
 * 核心循环入口消失，铁律 #10），抽屉本身**不能溢出视口**，清单**必须能滚**
 * （待完成的教学可能十几条 ⇒ 列表下半截被裁掉就点不到了）。
 *
 * ⚠ 前置存档用 `buildModuleFixture`（已过开场 + 有队员 + 20 条教学全部未完成）
 *   ⇒ 清单是「最长」的那种情形。
 */
async function runGuidePendingScenario(
  context: BrowserContext,
  page: Page,
  opts: Options,
  outPath: string,
): Promise<string> {
  const browser = context.browser()
  if (!browser) throw new Error('拿不到 browser 实例')
  const base = opts.url.replace(/\/$/, '')
  const stem = outPath.replace(/\.png$/, '')
  const viewports = opts.viewport
    ? [parseViewport(opts.viewport)]
    : [
        { width: 360, height: 640 },
        { width: 430, height: 932 },
      ]

  for (const vp of viewports) {
    const tag = `[未完成的教学 · ${vp.width}x${vp.height}]`
    const ctx = await browser.newContext({
      viewport: vp,
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    })
    try {
      const p = await ctx.newPage()
      const session = await registerSession(opts.api)
      await importTutorialFixture(opts.api, session.accessToken, buildModuleFixture(Date.now()))
      await injectSession(ctx, opts, session)

      await p.goto(`${base}/#/temple`, { waitUntil: 'networkidle' })
      // ⚠ hash 导航是**同文档导航** ⇒ 必须等目标元素真的出现（AGENTS.md 铁律 #13）
      await p.getByTestId('guide-pending-entry').waitFor({ state: 'visible', timeout: 15_000 })

      const overview = await p.evaluate(() => {
        const row = document.querySelector('.temple-overview') as HTMLElement | null
        const gacha = Array.from(document.querySelectorAll('button')).find(
          (el) => el.textContent?.trim() === '前往招募',
        ) as HTMLElement | null
        const entry = document.querySelector('[data-testid="guide-pending-entry"]') as HTMLElement | null
        const rect = gacha?.getBoundingClientRect()
        // ⚠ 评审 §14 · B5：可见角标是**圆点** ⇒ 量它真的渲染出来了、且没贴着文字
        const dot = document.querySelector('[data-testid="guide-pending-dot"]') as HTMLElement | null
        const dotRect = dot?.getBoundingClientRect()
        let textRight = -1
        if (entry) {
          const walker = document.createTreeWalker(entry, NodeFilter.SHOW_TEXT)
          const first = walker.nextNode()
          if (first) {
            const range = document.createRange()
            range.selectNodeContents(first)
            textRight = range.getBoundingClientRect().right
          }
        }
        return {
          overflow: row ? row.scrollWidth - row.clientWidth : -1,
          gachaBottom: rect ? rect.bottom : -1,
          // ⚠ flex 行里按钮默认可压缩 ⇒ 文字可能被**折行**（不是裁掉 ⇒ 量高度才量得出来）
          gachaHeight: rect ? rect.height : -1,
          // ⚠ 入口 chip 同理：被压扁 ⇒ 文字被裁
          entryClip: entry ? entry.scrollWidth - entry.clientWidth : -1,
          dotSize: dotRect ? Math.min(dotRect.width, dotRect.height) : -1,
          dotGap: dotRect && textRight >= 0 ? dotRect.left - textRight : -1,
        }
      })
      if (overview.overflow > 0) {
        throw new Error(
          `${tag} 概览行横向溢出 ${overview.overflow}px（加了入口把「前往招募」推出屏幕外了）`,
        )
      }
      if (overview.gachaHeight > 36) {
        throw new Error(
          `${tag} 「前往招募」被压成 ${Math.round(overview.gachaHeight)}px 高（文字折行了 ⇒ CTA 破相）`,
        )
      }
      if (overview.entryClip > 0) {
        throw new Error(`${tag} 「未完成的教学」入口被挤掉了 ${overview.entryClip}px（文字被裁）`)
      }
      // ⚠ **圆点口径**（B5）：角标不是数字 ⇒ 必须真的有一颗可见的圆点，
      //   而且它和「教学」文字之间得留出间距（贴在一起会看成「教学•」的一坨）。
      if (overview.dotSize < 6) {
        throw new Error(`${tag} 入口上的圆点没渲染出来（尺寸 ${overview.dotSize.toFixed(1)}px）`)
      }
      if (overview.dotGap >= 0 && overview.dotGap < 2) {
        throw new Error(
          `${tag} 圆点贴着「教学」文字（间距 ${overview.dotGap.toFixed(1)}px）⇒ 看着像一坨`,
        )
      }
      if (overview.gachaBottom > vp.height) {
        throw new Error(`${tag} 「前往招募」落在首屏之外（底边 ${Math.round(overview.gachaBottom)}px）`)
      }
      await p.screenshot({ path: `${stem}-entry-${vp.width}x${vp.height}.png` })

      // 点开抽屉
      await p.getByTestId('guide-pending-entry').click()
      await p.getByTestId('guide-pending-sheet').waitFor({ state: 'visible', timeout: 15_000 })
      await p.waitForTimeout(400)

      const sheet = await p.evaluate(() => {
        const col = document.querySelector('[data-testid="guide-pending-sheet"]') as HTMLElement | null
        const body = col?.querySelector('.sheet-body') as HTMLElement | null
        const rect = col?.getBoundingClientRect()
        return {
          top: rect ? rect.top : -1,
          bottom: rect ? rect.bottom : -1,
          rows: document.querySelectorAll('.pending-row').length,
          scrollable: body ? body.scrollHeight > body.clientHeight : false,
          overflowY: body ? getComputedStyle(body).overflowY : '',
        }
      })
      if (sheet.rows <= 0) {
        throw new Error(`${tag} 抽屉里一条待完成的教学都没有（入口不该出现）`)
      }
      if (sheet.top < -1 || sheet.bottom > vp.height + 1) {
        throw new Error(
          `${tag} 抽屉溢出视口（顶 ${Math.round(sheet.top)}px · 底 ${Math.round(sheet.bottom)}px）`,
        )
      }
      if (sheet.scrollable && sheet.overflowY !== 'auto' && sheet.overflowY !== 'scroll') {
        throw new Error(`${tag} 清单超出一屏，但主体没有滚动（overflow-y = ${sheet.overflowY}）⇒ 下半截点不到`)
      }

      console.log(
        `${tag} 概览行溢出 ${overview.overflow}px · 「前往招募」底边 ${Math.round(overview.gachaBottom)}px`
          + ` · 清单 ${sheet.rows} 条 · 抽屉 ${Math.round(sheet.bottom - sheet.top)}px`
          + ` · 主体可滚 ${sheet.scrollable ? '是' : '否'}`
          + ` · 圆点 ${overview.dotSize.toFixed(1)}px（与文字间距 ${overview.dotGap.toFixed(1)}px）`,
      )
      await p.screenshot({ path: `${stem}-sheet-${vp.width}x${vp.height}.png` })
    } finally {
      await ctx.close()
    }
  }

  // ⚠ 主流程收尾会读一次 `page` 的 localStorage（隔离自检）——
  //   这个 `page` 从没导航过，about:blank 的 opaque origin 读 localStorage 会抛 SecurityError
  await page.goto(`${base}/#/login`, { waitUntil: 'networkidle' })
  return ''
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2))
  assertSafeOrigin(opts.url)
  // 兼容性测量是独立模式：自己开 context、自己量指标，不走截图流程
  if (opts.compat) {
    await runCompatScenario(opts)
    return
  }
  if ((opts.battle || opts.battleCharge || opts.hero || opts.gachaTicket || opts.gachaShelf || opts.gachaReveal || opts.relic || opts.backpack || opts.daily || opts.ladder || opts.dungeonChallenge || opts.expeditionOneScreen || opts.tutorial || opts.stagesOneScreen || opts.chapterRoute || opts.guidePending) && !opts.api) {
    throw new Error('观战 / 蓄力点 / 英灵详情 / 抽卡券 / 卡包货架 / 开包演出 / 遗物 / 背包 / 每日任务 / 演武场 / 副本挑战 / 新手引导 / 关卡一览余量 / 路线图 / 未完成的教学场景需要 --api <隔离后端地址>（用于注册临时账号）')
  }

  const target = `${opts.url.replace(/\/$/, '')}/#${opts.route}`
  const outPath = resolve(process.cwd(), opts.out)
  mkdirSync(dirname(outPath), { recursive: true })

  let browser: Browser | null = null
  try {
    browser = await chromium.launch()
    // 全新 context：localStorage 为空，与玩家存档完全隔离
    const recordFilm = process.argv.includes('--opening-film') && process.argv.includes('--record')
    const context = await browser.newContext({
      recordVideo: opts.recordGate || recordFilm ? { dir: tmpdir(), size: parseViewport(opts.viewport) } : undefined,
      viewport: parseViewport(opts.viewport),
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    })
    const page = await context.newPage()

    // 真正走新号建档，按视频时间码留存镜头及影片结束后的真实教学。
    if (process.argv.includes('--opening-film')) {
      if (!opts.api) throw new Error('--opening-film 需要 --api 隔离后端地址')
      assertSafeOrigin(opts.api)
      const { PREVIEW_SHOTS, OPENING_DURATION_SECONDS } = await import('../../src/presentation/utils/opening-preview.ts')
      await injectSession(context, opts)
      await page.goto(opts.url + '/#/')
      for (const [index, [start, shot]] of PREVIEW_SHOTS.entries()) {
        const end = PREVIEW_SHOTS[index + 1]?.[0] ?? OPENING_DURATION_SECONDS
        // 绞盘等短镜头不足一秒，在镜头中段取帧，避免等到下一剪才截图。
        const at = start + Math.min((end - start) / 2, shot === 'hero' ? 1.4 : 0.9)
        const frame = page.locator(`[data-testid="opening-film"][data-shot="${shot}"]`)
        await frame.waitFor({ state: 'visible', timeout: 12000 })
        await page.waitForFunction(time => {
          const video = document.querySelector<HTMLVideoElement>('[data-testid="opening-film"] video')
          return video && video.currentTime >= time
        }, at, { timeout: 8000 })
        if (!(await frame.isVisible())) throw new Error(`错过开场镜头 ${shot}`)
        await page.screenshot({ path: outPath.replace(/\.png$/, '-' + shot + '.png') })
      }
      await page.getByTestId('opening-film').waitFor({ state: 'detached' })
      await page.getByTestId('guide-highlight').waitFor({ state: 'visible' })
      await page.getByTestId('gacha-buy-pack_newbie_ten').waitFor({ state: 'visible' })
      await page.screenshot({ path: outPath })
      if (recordFilm) {
        await page.waitForTimeout(2300)
        const recording = page.video()!
        await context.close()
        await recording.saveAs(outPath.replace(/\.png$/, '.webm'))
        await recording.delete()
      }
      return
    }
    let resultPath = ''
    if (process.argv.includes('--mail') || process.argv.includes('--mail-admin')) {
      const { prepareMailCapture } = await import('./mail-fixture.ts')
      const admin = process.argv.includes('--mail-admin')
      await prepareMailCapture(page, opts.url, admin)
      if (!admin) await assertResourceBarFullyVisible(page)
    } else if (opts.hero) {
      resultPath = await runHeroScenario(context, page, opts, outPath)
    } else if (opts.battle) {
      resultPath = await runBattleScenario(context, page, opts, outPath)
    } else if (opts.battleCharge) {
      resultPath = await runBattleChargeScenario(context, page, opts, outPath)
    } else if (opts.relic) {
      await runRelicScenario(context, page, opts, outPath)
    } else if (opts.backpack) {
      await runBackpackScenario(context, page, opts, outPath)
    } else if (opts.daily) {
      await runDailyScenario(context, page, opts, outPath)
    } else if (opts.ladder) {
      await runLadderScenario(context, page, opts, outPath)
    } else if (opts.dungeonChallenge) {
      resultPath = await runDungeonChallengeScenario(context, page, opts, outPath)
    } else if (opts.expeditionOneScreen) {
      await runExpeditionOneScreenScenario(context, page, opts, outPath)
    } else if (opts.backpackOneScreen) {
      await runBackpackOneScreenScenario(context, page, opts, outPath)
    } else if (opts.templeOneScreen) {
      await runTempleOneScreenScenario(context, page, opts, outPath)
    } else if (opts.formationOneScreen) {
      await runFormationOneScreenScenario(context, page, opts, outPath)
    } else if (opts.relicCleanup) {
      await runRelicCleanupScenario(context, page, opts, outPath)
    } else if (opts.tutorial) {
      await runTutorialScenario(context, page, opts, outPath)
    } else if (opts.stagesOneScreen) {
      await runStagesOneScreenScenario(context, page, opts, outPath)
    } else if (opts.chapterRoute) {
      await runChapterRouteScenario(context, page, opts, outPath)
    } else if (opts.guidePending) {
      await runGuidePendingScenario(context, page, opts, outPath)
    } else if (opts.gachaTicket) {
      await runGachaTicketScenario(context, page, opts, outPath)
    } else if (opts.gachaShelf) {
      await runGachaShelfScenario(context, page, opts, outPath)
    } else if (opts.gachaReveal) {
      await runGachaRevealScenario(context, page, opts, outPath)
    } else {
      await page.goto(target, { waitUntil: 'networkidle' })
      await page.waitForTimeout(opts.waitMs)

      if (opts.pull) {
        await prepareIsolatedSave(page, true)
      }
    }

    // 长页面：内容在**内部滚动容器**（.body）里，整页滚动拍不到下半部分
    if (opts.scrollBottom) {
      await page.evaluate(() => {
        const body = document.querySelector('.body') as HTMLElement | null
        if (body) body.scrollTop = body.scrollHeight
        window.scrollTo(0, document.body.scrollHeight)
      })
      await page.waitForTimeout(400)
    }

    if (!opts.battle && !opts.battleCharge && !opts.hero && !opts.gachaTicket && !opts.gachaShelf && !opts.gachaReveal && !opts.relic && !opts.backpack && !opts.daily && !opts.ladder && !opts.dungeonChallenge && !opts.expeditionOneScreen && !opts.backpackOneScreen && !opts.templeOneScreen && !opts.formationOneScreen && !opts.relicCleanup && !opts.tutorial && !opts.stagesOneScreen && !opts.chapterRoute && !opts.guidePending) {
      await page.screenshot({ path: outPath, fullPage: opts.fullPage })
    }
    if (resultPath) {
      await page.screenshot({ path: resolve(process.cwd(), resultPath), fullPage: opts.fullPage })
    }

    // 自检：隔离上下文里只应存在本次运行造出来的存档
    const keys = await page.evaluate(() => Object.keys(localStorage))
    console.log(`截图已保存：${outPath}`)
    if (resultPath) console.log(`结算截图已保存：${resolve(process.cwd(), resultPath)}`)
    console.log(`隔离上下文内的存储键：${keys.length ? keys.join(', ') : '（空）'}`)
    const unexpected = keys.filter((k) => !/^sgw\.(save\.|session$|apiBase$|legacyMigrated$)/.test(k))
    if (unexpected.length > 0) {
      console.warn(`警告：隔离上下文内出现了预期之外的存储键：${unexpected.join(', ')}`)
    }
    const video = page.video()
    if (video) {
      const videoPath = outPath.replace(/\.(png|jpe?g)$/i, '') + '.webm'
      await context.close()
      await video.saveAs(videoPath)
      await video.delete()
      console.log(`试映录像已保存：${videoPath}`)
    }
  } finally {
    await browser?.close()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
