<script setup lang="ts">
/**
 * 设置：账号、战斗速度、音效、演出、存档导出导入、重置进度与关于。
 * 存档读写一律经 src/platform/storage.ts，表现层不直接访问 localStorage；
 * 后端通信一律经 src/platform/account.ts。
 */
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { useAccountStore } from '../stores/account'
import { useGuideStore } from '../stores/guide'
import { storage } from '../../platform/storage.ts'
import { GAME_TITLE } from '../../core/config/game-terms.ts'
import { BATTLE } from '../../core/config/economy.ts'
import { GATE_BOSS_DEMOS, GATE_DEMO_STAGES, GATE_SHOWCASE_STAGE, TRIO_DEMOS, WEAPON_DEMOS } from '../../core/config/art.ts'
import { getChapter, getStage } from '../../core/config/stages.ts'
import { getEnemy } from '../../core/config/enemies.ts'
import { getHero } from '../../core/config/heroes/index.ts'
import { CLOSEUP_MODES, type CloseupMode, type BattleResult } from '../../core/model/types.ts'
import { DUNGEON_DEMOS, previewDuel, previewDungeonGate, previewGate, type GateDemoTeam } from '../../core/systems/gate-preview.ts'
import { teamTrios } from '../../core/systems/trio.ts'
import { LADDER_TIERS } from '../../core/config/ladder.ts'
import { unlockBattleSound, unlockUiSound } from '../utils/battle-sound'
import BattleCanvas from '../components/BattleCanvas.vue'
import BattleResultPanel from '../components/BattleResultPanel.vue'
import GuidePendingSheet from '../components/GuidePendingSheet.vue'
import pkg from '../../../package.json'

const store = useGameStore()
const account = useAccountStore()
const guide = useGuideStore()
/** 还没做的引导，做完一条少一条 */
const guideListOpen = ref(false)
onMounted(() => {
  // 遗物相关的引导要看仓库，本机缓存里只有已装备的几件
  if (!store.relicStatsLoaded) void store.loadRelicStats()
})
const router = useRouter()

const VERSION = pkg.version

const settings = computed(() => store.save.settings)
const modeNames: Record<CloseupMode,string> = { first: '每人首次', all: '每次', off: '关闭' }
const bossTrials = GATE_BOSS_DEMOS.map(({ stage, chapter }) => ({
  stage, chapter, name: getEnemy(getStage(stage).enemyIds[0]).name,
}))
const showcases = [
  { key: 'original', test: 'ultimates', ids: BATTLE.GATE_DEMO.map(hero => hero.id), featured: 0 },
  { key: 'second', test: 'techniques', ids: BATTLE.GATE_TECHNIQUE_DEMO.ids, featured: 4 },
  ...BATTLE.GATE_ENSEMBLES.map(team => ({ ...team, test: team.key, featured: 0 })),
] as const
function teamNumber(n: number) {
  const digits = '一二三四五六七八九'
  if (n < 10) return digits[n - 1]
  if (n >= 100) return String(n)
  const tens = Math.floor(n / 10)
  return (tens === 1 ? '' : digits[tens - 1]) + '十' + (digits[n % 10 - 1] ?? '')
}
const showcaseTeams = showcases.map(({ key, test, ids, featured }, i) => ({
  key, test,
  title: '第' + teamNumber(i + 1) + '队 · ' +
    getHero(ids[featured]).skills.find(skill => skill.kind === 'ultimate')!.name,
  members: ids.map(id => getHero(id).name),
}))
const sample = ref<{ stage: number | string; battle: BattleResult; showcase?: GateDemoTeam | 'dungeon' | 'duel' }>()
const trialTier = ref(0)
function playDuel(field: 'arena' | 'ladder') {
  unlockBattleSound(settings.value)
  sampleDone.value = false
  showcaseSpeed.value = 1
  sample.value = { stage: field, battle: previewDuel(field, store.nextBattleSeed(), trialTier.value), showcase: 'duel' }
}
const showcaseSpeed = ref(1)
const fromOpening = ref(false)
const sampleDone = ref(false)
function playSample(stage: number, team?: GateDemoTeam) {
  unlockBattleSound(settings.value)
  sampleDone.value = false
  showcaseSpeed.value = 1
  sample.value = { stage, battle: previewGate(stage, store.nextBattleSeed(), team), showcase: team }
}

function playDungeon(stage: string) {
  unlockBattleSound(settings.value)
  sampleDone.value = false
  showcaseSpeed.value = 1
  sample.value = { stage, battle: previewDungeonGate(stage, store.nextBattleSeed()), showcase: 'dungeon' }
}

const startAt = computed(() => {
  const key = sample.value?.showcase
  if (TRIO_DEMOS.some((team) => team.key === key)) return 'trio'
  return !fromOpening.value && showcases.some((team) => team.key === key) ? 'ultimate' : undefined
})

function setSampleSpeed(value: number) {
  if (sample.value?.showcase) showcaseSpeed.value = value
  else setSpeed(value)
}

/** 战斗速度：写入存档并同步回放倍速 */
function setSpeed(v: number) {
  void store.updateSettings({ speed: v })
}

function toggleSfx() {
  // 两项都关着时还没有启用声音，要在点击当下解锁
  unlockUiSound({ sfx: !settings.value.sfx })
  void store.updateSettings({ sfx: !store.save.settings.sfx })
}

function toggleMusic() {
  unlockUiSound({ music: !settings.value.music })
  void store.updateSettings({ music: !store.save.settings.music })
}

function toggleSkipAnim() {
  void store.updateSettings({ skipAnim: !store.save.settings.skipAnim })
}

// ─────────────────────────── 账号 ───────────────────────────

/** 当前后端地址（唯一来源：账号 store；改完立刻生效并刷新显示） */
const apiBase = computed(() => account.apiBase)
/** 可编辑的服务地址（静态托管时指向自建后端） */
const apiBaseInput = ref(account.apiBaseOverride || account.apiBase)
function saveApiBase() {
  account.saveApiBase(apiBaseInput.value)
  store.notify('服务地址已保存', 'ok')
}

/** 退出登录：吊销服务端会话（进度已在服务端落库） */
async function doLogout() {
  await account.logout()
  await router.replace('/login')
}

const deleteOpen = ref(false)

/** 注销账号：服务端级联删除账号 / 会话 / 云存档 */
async function doDeleteAccount() {
  const ok = await account.deleteAccount()
  if (!ok) return
  deleteOpen.value = false
  const warning = account.error
  await router.replace('/login')
  store.notify(warning || '账号已注销，云端数据已删除', warning ? 'warn' : 'ok')
}

// ─────────────────────────── 存档导出 / 导入 ───────────────────────────

const exportText = ref('')
const importText = ref('')
const busy = ref(false)

async function doExport() {
  busy.value = true
  try {
    const text = await store.exportSaveText()
    if (!text) {
      store.notify('导出失败，请检查网络连接', 'warn')
      return
    }
    exportText.value = text
    store.notify('存档已生成，可复制保存', 'ok')
  } catch {
    store.notify('导出失败', 'warn')
  } finally {
    busy.value = false
  }
}

async function copyPlayerId() {
  if (!account.user) return
  try {
    await navigator.clipboard.writeText(String(account.user.id))
    store.notify('已复制玩家 ID', 'ok')
  } catch {
    store.notify('请长按玩家 ID 复制', 'warn')
  }
}

async function copyExport() {
  if (!exportText.value) return
  try {
    await navigator.clipboard.writeText(exportText.value)
    store.notify('已复制到剪贴板', 'ok')
  } catch {
    store.notify('复制失败，请手动选择文本', 'warn')
  }
}

async function doImport() {
  const text = importText.value.trim()
  if (!text) {
    store.notify('请先粘贴存档内容', 'warn')
    return
  }
  busy.value = true
  try {
    const ok = await store.importSaveText(text)
    if (ok) importText.value = ''
  } finally {
    busy.value = false
  }
}

// ─────────────────────────── 重置 ───────────────────────────

const resetOpen = ref(false)

async function doReset() {
  await store.reset()
  resetOpen.value = false
}
</script>

<template>
  <div class="page">
    <div class="page-title">设置</div>

    <!-- 账号 -->
    <section class="panel">
      <div class="panel-title"><span>账号</span></div>
      <div class="row-between tiny" style="margin-bottom: 6px">
        <span class="muted">当前账号</span>
        <b>{{ account.user?.username ?? '未登录' }}</b>
      </div>
      <div v-if="account.user" class="row-between tiny" style="margin-bottom: 6px">
        <span class="muted">玩家 ID</span>
        <b style="user-select: text" data-testid="player-id">{{ account.user.id }}</b>
        <button class="btn btn-sm btn-ghost" @click="copyPlayerId">复制 ID</button>
      </div>
      <div class="row-between tiny" style="margin-bottom: 6px">
        <span class="muted">服务地址</span>
        <b class="addr">{{ account.apiBaseLabel }}</b>
      </div>
      <input v-if="!account.sameOriginOnly" v-model="apiBaseInput" class="addr-input" placeholder="留空 = 同源；或填后端地址（不带 /api）" />
      <button v-if="!account.sameOriginOnly" class="btn btn-sm btn-block" style="margin-top: 6px" @click="saveApiBase">
        保存服务地址
      </button>
      <p class="tiny muted" style="margin: 8px 0 0; line-height: 1.7">
        进度随账号保存在云端，登录后可在其他设备继续；本机也会保留一份副本。
      </p>
      <button class="btn btn-sm btn-block" style="margin-top: 10px" @click="doLogout">退出登录</button>
      <button class="btn btn-sm btn-danger btn-block" style="margin-top: 6px" :disabled="account.busy" @click="account.error = null; deleteOpen = true">
        注销账号
      </button>
    </section>

    <!-- 引导 -->
    <section class="panel">
      <div class="panel-title"><span>引导</span></div>
      <button
        v-if="guide.modules.length > 0" class="btn btn-block guide-pending"
        data-testid="guide-pending-entry" @click="guideListOpen = true"
      >
        未完成的引导 · {{ guide.modules.length }} 条
      </button>
      <button class="btn btn-ghost btn-block" data-testid="settings-guide" @click="router.push('/guide')">
        回看新手引导与开场
      </button>
      <GuidePendingSheet v-if="guideListOpen" @close="guideListOpen = false" />
    </section>

    <!-- 战斗 -->
    <section class="panel">
      <div class="panel-title"><span>战斗</span></div>
      <div class="row-between tiny" style="margin-bottom: 6px">
        <span class="muted">战斗速度</span>
        <b>×{{ settings.speed }}</b>
      </div>
      <div class="chips">
        <button
          v-for="v in BATTLE.SPEED_OPTIONS"
          :key="v"
          class="chip"
          :class="{ on: settings.speed === v }"
          @click="setSpeed(v)"
        >
          ×{{ v }}
        </button>
      </div>

      <div class="row-between setting-row">
        <span>音乐</span>
        <button class="switch" :class="{ on: settings.music }" data-testid="settings-music" @click="toggleMusic">
          {{ settings.music ? '开' : '关' }}
        </button>
      </div>
      <div class="row-between setting-row">
        <span>音效</span>
        <button class="switch" :class="{ on: settings.sfx }" data-testid="settings-sfx" @click="toggleSfx">
          {{ settings.sfx ? '开' : '关' }}
        </button>
      </div>
      <div class="tiny muted" style="margin-top: -4px">
        音乐包括页面、召唤和战斗。音效包括界面操作、召唤和战斗。战斗画面右上角的喇叭只静音这台设备上的战斗。
      </div>
      <div class="row-between setting-row">
        <span>跳过演出</span>
        <button class="switch" :class="{ on: settings.skipAnim }" @click="toggleSkipAnim">
          {{ settings.skipAnim ? '开' : '关' }}
        </button>
      </div>
      <div class="tiny muted" style="margin-top: -4px">
        开启后观战与战斗预览直接出战后结算，不播放战斗演出。
      </div>
      <div class="row-between setting-row">
        <span>终结技特写</span>
        <div class="chips">
          <button v-for="mode in CLOSEUP_MODES" :key="mode" class="chip"
            :class="{ on: (settings.closeup ?? 'first') === mode }"
            @click="store.updateSettings({ closeup: mode })">{{ modeNames[mode] }}</button>
        </div>
      </div>
      <div class="panel-title"><span>战斗试映</span></div>
      <p class="tiny muted">试映使用独立队伍，不消耗资源、不发放奖励、不推进关卡。</p>
      <b class="tiny">竞技场与天梯</b>
      <div class="trial-grid">
        <button class="btn btn-primary" data-testid="gate-duel-arena" @click="playDuel('arena')">竞技场 · 镜像对决</button>
        <button class="btn btn-primary" data-testid="gate-duel-ladder" @click="playDuel('ladder')">天梯 · 灵体投影</button>
      </div>
      <label class="tiny row-between">天梯试映层数
        <select v-model.number="trialTier" data-testid="duel-tier" class="btn btn-sm">
          <option v-for="tier in LADDER_TIERS" :key="tier.index" :value="tier.index">{{ tier.index + 1 }} · {{ tier.name }}</option>
        </select>
      </label>
      <p class="tiny muted">天梯试映使用所选层的首支梯队，不占每周机会。点「看收尾」可直达胜负演出与我方 MVP。</p>
      <b class="tiny">首领演出</b>
      <div class="trial-grid">
        <button v-for="trial in bossTrials" :key="trial.stage" class="btn btn-primary"
          :data-testid="'gate-boss-'+trial.stage" @click="playSample(trial.stage, 'boss')">
          第{{ trial.chapter }}章 · {{ trial.name }}
        </button>
      </div>
      <p class="tiny muted">从首领登场开始，临时使用 1 倍速并收起队员特写。可点进度条上的回合刻度跳转。</p>
      <details class="dungeon-trials">
        <summary class="tiny" data-testid="gate-dungeon-list">副本战场 · {{ DUNGEON_DEMOS.length }} 个主题</summary>
        <p class="tiny muted">使用简易难度的独立六人队伍，从入场开始播放。1 倍速可看近战跟拍、终结技慢动作和胜利庆祝。</p>
        <div class="trial-grid">
          <button v-for="stage in DUNGEON_DEMOS" :key="stage.id" class="btn"
            :data-testid="'gate-dungeon-' + stage.variantId" @click="playDungeon(stage.id)">
            {{ stage.name }}
          </button>
        </div>
      </details>
      <b class="tiny">武器动作 · 从入场开始</b>
      <div class="trial-grid">
        <button v-for="team in WEAPON_DEMOS" :key="team.key" class="btn showcase-team"
          :data-testid="'gate-demo-' + team.key" @click="playSample(GATE_SHOWCASE_STAGE, team.key)">
          <b>{{ team.name }}</b>
          <span><span v-for="id in team.ids" :key="id">{{ getHero(id).name }}</span></span>
        </button>
      </div>
      <b class="tiny">群英合击 · 从合击前开始</b>
      <div class="trial-grid">
        <button v-for="team in TRIO_DEMOS" :key="team.key" class="btn showcase-team"
          :data-testid="'gate-demo-' + team.key" @click="playSample(GATE_SHOWCASE_STAGE, team.key)">
          <b>{{ teamTrios(team.ids).map((trio) => trio.name).join('、') }}</b>
          <span><span v-for="id in team.ids" :key="id">{{ getHero(id).name }}</span></span>
        </button>
      </div>
      <p class="tiny muted">每队连放两组，间隔一回合。临时使用 1 倍速和每次特写。</p>
      <b class="tiny">六人终结技 · 连放试映</b>
      <label class="tiny showcase-opening">
        <input v-model="fromOpening" type="checkbox" data-testid="gate-from-opening" />
        从队伍入场开始
      </label>
      <div class="trial-grid">
        <button v-for="team in showcaseTeams" :key="team.key"
          class="btn showcase-team" :data-testid="'gate-demo-' + team.test"
          @click="playSample(GATE_SHOWCASE_STAGE, team.key)">
          <b>{{ team.title }}</b>
          <span><span v-for="name in team.members" :key="name">{{ name }}</span></span>
        </button>
      </div>
      <p class="tiny muted">{{ fromOpening ? '从队伍入场开始' : '从首轮大招前开始' }}，临时使用 1 倍速和每次特写。第八队可看合围，第九队可看乘隙，第十队可看传令。4 倍速及以上保留战场动作和落点。</p>
      <b class="tiny">完整战斗 · 使用当前播放设置</b>
      <div class="trial-grid">
        <button v-for="stage in GATE_DEMO_STAGES" :key="stage" class="btn"
          :data-testid="'gate-demo-'+stage" @click="playSample(stage)">
          {{ stage }} · {{ stage === GATE_SHOWCASE_STAGE ? getEnemy(getStage(stage).enemyIds[0]).name : getChapter(getStage(stage).chapter).name }}
        </button>
      </div>
      <template v-if="sample">
        <BattleResultPanel v-if="sampleDone" :battle="sample.battle" :duel="sample.showcase === 'duel' ? 'arena' : undefined" />
        <BattleCanvas :battle="sample.battle" :stage-id="sample.stage"
          :start-at="startAt" :speed="sample.showcase ? showcaseSpeed : store.battleSpeed"
          :closeup="sample.showcase === 'boss' ? 'off' : sample.showcase ? 'all' : settings.closeup"
          :sfx="settings.sfx" :music="settings.music" @close="sample = undefined"
          @finished="sampleDone = true" @restarted="sampleDone = false" @speed-change="setSampleSpeed" />
      </template>
    </section>

    <!-- 存档 -->
    <section class="panel">
      <div class="panel-title"><span>存档</span></div>
      <p class="tiny muted" style="margin: 0 0 8px">
        进度随账号在服务端同步，跨设备请登录同一账号。
        <template v-if="account.allowLegacyImport">导出仅用于备份，旧档只允许无云档账号首次迁移，不能覆盖已有云端进度。</template>
        <template v-else>本轮测试仅支持新档，导出供个人留存，无法迁入旧档。</template>
      </p>
      <p v-if="account.allowLegacyImport" class="tiny muted" style="margin: 0 0 8px">
        导出串含完整仓库（含全部遗物）。仓库很大时导出会超出导入上限——
        这种情况请以<b>服务端备份</b>为准，导出串只作小档备份与早期迁移用。
      </p>
      <div class="row" style="gap: 6px">
        <button class="btn btn-sm" style="flex: 1" :disabled="busy" @click="doExport">导出存档</button>
        <button class="btn btn-sm" style="flex: 1" :disabled="busy || !exportText" @click="copyExport">
          复制存档串
        </button>
      </div>
      <textarea
        v-if="exportText"
        v-model="exportText"
        class="save-area"
        readonly
        rows="3"
      ></textarea>

      <template v-if="account.allowLegacyImport">
        <div class="row-between" style="margin: 12px 0 6px">
          <span class="tiny muted">首次旧档迁移（仅尚无云档时可用）</span>
        </div>
        <textarea v-model="importText" class="save-area" rows="3" placeholder="粘贴存档串"></textarea>
        <button class="btn btn-sm btn-block" style="margin-top: 6px" :disabled="busy || store.loaded" @click="doImport">
          {{ store.loaded ? '已有云档，不可覆盖' : '迁移旧档（仅一次）' }}
        </button>
      </template>
    </section>

    <!-- 重置 -->
    <section class="panel">
      <div class="panel-title"><span>重置进度</span></div>
      <p class="tiny muted" style="margin: 0 0 8px">
        清空本机与云端的进度并回到初始状态，该操作不可撤销。
      </p>
      <button class="btn btn-sm btn-danger btn-block" @click="resetOpen = true">重置全部进度</button>
    </section>

    <!-- 关于 -->
    <section class="panel">
      <div class="panel-title"><span>关于</span></div>
      <div class="row-between tiny">
        <span class="muted">游戏名称</span>
        <b>{{ GAME_TITLE }}</b>
      </div>
      <div class="row-between tiny">
        <span class="muted">版本</span>
        <b>v{{ VERSION }}</b>
      </div>
      <div class="row-between tiny">
        <span class="muted">已招募</span>
        <b>{{ store.save.stats.totalPulls }} 次</b>
      </div>
      <div class="row-between tiny">
        <span class="muted">累计挂机</span>
        <b>{{ Math.floor(store.save.idle.totalIdleSeconds / 60) }} 分钟</b>
      </div>
      <button class="btn btn-sm btn-ghost btn-block" style="margin-top: 10px" @click="router.push('/compliance')">
        查看合规与概率公示
      </button>
    </section>

    <!-- 重置二次确认 -->
    <div v-if="resetOpen" class="mask" @click.self="resetOpen = false">
      <div class="dialog">
        <div class="panel-title">重置确认</div>
        <p class="tiny muted" style="margin: 0 0 10px; line-height: 1.8">
          重置后会清空队员、遗物、关卡进度与招募记录，并回到初始资源。
          若需要保留进度，请先导出存档。
        </p>
        <div class="row" style="gap: 8px">
          <button class="btn btn-sm" style="flex: 1" @click="resetOpen = false">取消</button>
          <button class="btn btn-sm btn-danger" style="flex: 1" @click="doReset">确认重置</button>
        </div>
      </div>
    </div>
    <!-- 注销账号二次确认 -->
    <div v-if="deleteOpen" class="mask" @click.self="deleteOpen = false">
      <div class="dialog">
        <div class="panel-title">注销账号</div>
        <p class="tiny muted" style="margin: 0 0 10px; line-height: 1.8">
          注销后会删除账号 {{ account.user?.username }} 的云端存档与登录状态，本机副本也会被清除。
          该操作不可撤销，如需保留进度请先导出存档。
        </p>
        <p v-if="account.error" role="alert" class="tiny">{{ account.error }}</p>
        <div class="row" style="gap: 8px">
          <button class="btn btn-sm" style="flex: 1" :disabled="account.busy" @click="deleteOpen = false">取消</button>
          <button class="btn btn-sm btn-danger" style="flex: 1" :disabled="account.busy" @click="doDeleteAccount">确认注销</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.guide-pending { margin-bottom: 8px; }
.chips {
  display: flex;
  gap: 6px;
}

.chip {
  flex: 1;
  min-height: 40px;
  border-radius: 8px;
  border: 1px solid var(--c-line);
  background: var(--c-bg-2);
  font-size: 13px;
  color: var(--c-text-dim);
}

.chip.on {
  border-color: var(--c-gold);
  color: var(--c-gold-2);
  background: #2a2419;
}

.setting-row {
  padding: 10px 0;
  border-bottom: 1px solid var(--c-line);
}

.setting-row:last-child {
  border-bottom: none;
}

.switch {
  min-width: 52px;
  min-height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--c-line-2);
  background: var(--c-bg-2);
  font-size: 12px;
  color: var(--c-text-dim);
}

.switch.on {
  border-color: var(--c-gold);
  color: var(--c-gold-2);
  background: #2a2419;
}

.save-area {
  width: 100%;
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--c-line);
  background: var(--c-bg-2);
  color: var(--c-text-dim);
  font-size: 11px;
  font-family: inherit;
  resize: vertical;
  outline: none;
}

.save-area:focus {
  border-color: var(--c-line-2);
}

.addr {
  font-family: ui-monospace, Menlo, Consolas, monospace;
  font-size: 11px;
  max-width: 60%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.addr-input {
  width: 100%;
  min-height: 32px;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid var(--c-line);
  background: var(--c-bg-2);
  color: var(--c-text-dim);
  font-family: ui-monospace, Menlo, Consolas, monospace;
  font-size: 11px;
  outline: none;
}

.addr-input:focus {
  border-color: var(--c-line-2);
}
.trial-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.trial-grid > :last-child:nth-child(odd) {
  grid-column: 1 / -1;
}
.trial-grid .btn { padding-inline: 4px; font-size: 13px; }
.dungeon-trials summary { color: var(--gold); cursor: pointer; padding: 9px 0; font-weight: 700; }
.dungeon-trials .btn { font-size: 12px; white-space: normal; min-height: 38px; height: auto; }
.showcase-opening { display: flex; align-items: center; gap: 6px; min-height: 36px; cursor: pointer; }
.showcase-opening input { width: 16px; height: 16px; accent-color: var(--gold); }
.showcase-team { flex-direction: column; height: auto; white-space: normal; gap: 4px; }
.showcase-team > span {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 1px 8px;
  color: var(--c-text-dim);
  font-size: 11px;
  font-weight: normal;
}
</style>
