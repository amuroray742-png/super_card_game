<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ACCOUNT, ACCOUNT_ERROR_MESSAGES } from '../../core/config/account.ts'
import { GAME_TITLE } from '../../core/config/game-terms.ts'
import { MAIL } from '../../core/config/economy.ts'
import {
  MAIL_KEYS,
  MAIL_SCOPES,
  attachments,
  mailRewards,
  positiveId,
  parseDraft,
  type AdminSnapshot,
  type AdminPlayer,
  type MailAttachment,
  type MailBatch,
  type MailEdit,
  type MailPreview,
} from '../../core/systems/mail.ts'
import { adminClient as api, AccountError } from '../../platform/account.ts'
import { attachmentInfo, mailDate, mailNumber } from '../utils/mail-display.ts'
import MailReview from './MailReview.vue'

const tabs = {
  overview: '数据概览',
  player: '玩家管理',
  compose: '邮件管理',
  drafts: '草稿箱',
  history: '发放记录',
  audit: '操作日志',
}
const tab = ref<keyof typeof tabs>('overview')
const username = ref(''),
  password = ref(''),
  busy = ref(false),
  message = ref(''),
  error = ref('')
const snapshot = ref<AdminSnapshot>(),
  player = ref<AdminPlayer>(),
  target = ref<AdminPlayer>(),
  query = ref(''),
  byId = ref(true)
const sent = computed(() => snapshot.value?.batches.filter((b) => b.sentAt !== null) ?? [])
const drafts = computed(() => snapshot.value?.batches.filter((b) => b.sentAt === null) ?? [])
const totals = computed(() => {
  const s = snapshot.value
  return {
    注册账号: s?.registered ?? 0,
    已建档: s?.saves ?? 0,
    ['近 ' + ACCOUNT.ADMIN_ACTIVE_DAYS + ' 日登录']: s?.active ?? 0,
    发放批次: sent.value.length,
    已投递: sent.value.reduce((n, b) => n + b.stats.delivered, 0),
    已领取: sent.value.reduce((n, b) => n + b.stats.claimed, 0),
    待领取: sent.value.reduce((n, b) => n + b.stats.pending, 0),
    已失效: sent.value.reduce((n, b) => n + b.stats.expired, 0),
  }
})
let token = ''
const blank = (): MailEdit => ({
  id: null,
  revision: 0,
  draft: { title: '', body: '', days: MAIL.DEFAULT_DAYS, targetId: null, scope: 'existing', rewards: {} },
})
const edit = ref(blank()),
  parts = ref<MailAttachment[]>([])
const draft = computed(() => ({ ...edit.value.draft, rewards: mailRewards(parts.value) }))
const options = MAIL_KEYS.map(attachmentInfo)
const search = ref('')
const choices = computed(() =>
  options.filter((o) => !parts.value.some((p) => p.key === o.key) && o.name.includes(search.value.trim())),
)
const plan = ref<MailPreview>(),
  detail = ref<MailBatch>()
const dialog = ref<HTMLDialogElement>(),
  panel = ref<'pick' | 'send' | 'detail'>('pick')
const count = computed(() =>
  draft.value.scope === 'player' ? (target.value ? 1 : 0) : (snapshot.value?.saves ?? 0),
)
watch(
  () => edit.value.draft.targetId,
  () => {
    if (target.value?.id !== edit.value.draft.targetId) target.value = undefined
  },
)
function show(kind: typeof panel.value) {
  error.value = ''
  search.value = ''
  panel.value = kind
  dialog.value?.showModal()
}
function navigate(key: keyof typeof tabs) {
  tab.value = key
  message.value = error.value = ''
  window.scrollTo(0, 0)
}
function open(b?: MailBatch, p?: AdminPlayer) {
  edit.value = b ? { id: b.id, revision: b.revision, draft: { ...b.draft } } : blank()
  parts.value = attachments(edit.value.draft.rewards)
  target.value = p
  if (p) {
    edit.value.draft.scope = 'player'
    edit.value.draft.targetId = p.id
  }
  navigate('compose')
}
function reset() {
  token = ''
  snapshot.value = player.value = plan.value = detail.value = undefined
  query.value = ''
  dialog.value?.close()
  open()
  tab.value = 'overview'
}
async function run(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  message.value = error.value = ''
  try {
    await fn()
  } catch (e) {
    if (e instanceof AccountError && e.code === 'UNAUTHORIZED') reset()
    error.value =
      e instanceof AccountError
        ? e.code === 'NOT_FOUND'
          ? '未找到符合条件的玩家，请核对账号和建档状态'
          : ACCOUNT_ERROR_MESSAGES[e.code]
        : e instanceof Error
          ? e.message
          : '操作失败，请重试'
  } finally {
    busy.value = false
  }
}
async function refresh() {
  snapshot.value = await api.admin('overview', token)
}
async function login() {
  try {
    const auth = await api.admin('login', '', { username: username.value.trim(), password: password.value })
    token = auth.token
    await refresh()
  } finally {
    password.value = ''
  }
}
async function logout() {
  try {
    await api.admin('logout', token)
  } finally {
    reset()
  }
}
async function find() {
  player.value = undefined
  if (byId.value && !/^[1-9][0-9]*$/.test(query.value.trim())) throw Error('请输入有效玩家 ID')
  player.value = await api.admin(
    'player',
    token,
    byId.value ? { id: Number(query.value) } : { username: query.value.trim() },
  )
}
function setRecipient(event: Event) {
  const raw = (event.target as HTMLInputElement).value.trim()
  edit.value.draft.targetId = /^[1-9][0-9]*$/.test(raw) ? Number(raw) : null
}
async function verify() {
  target.value = undefined
  const id = edit.value.draft.targetId
  if (!positiveId(id)) throw Error('请输入有效玩家 ID')
  const p = await api.admin('player', token, { id })
  if (p.stage === null) throw Error('该玩家尚未建档')
  target.value = p
}
async function save(preview: boolean) {
  if (!parseDraft(draft.value) || parts.value.some((p) => !positiveId(p.amount)))
    throw Error('请填写标题、正文和收件范围，附件数量须为正整数')
  if (draft.value.scope === 'player' && !target.value) await verify()
  const b = await api.admin('draft', token, { ...edit.value, draft: draft.value })
  edit.value.id = b.id
  edit.value.revision = b.revision
  snapshot.value!.batches = [b, ...snapshot.value!.batches.filter((item) => item.id !== b.id)]
  message.value = '已保存草稿 #' + b.id
  if (preview) {
    plan.value = await api.admin('preview', token, { id: b.id, revision: b.revision })
    show('send')
  }
}
async function send() {
  const pending = plan.value!
  try {
    const b = await api.admin('send', token, { id: pending.batch.id, confirmation: pending.confirmation })
    dialog.value?.close()
    open()
    navigate('history')
    message.value = '批次 #' + b.id + ' 已投递 ' + b.stats.delivered + ' 人'
    snapshot.value!.batches = [b, ...snapshot.value!.batches.filter((item) => item.id !== b.id)]
    await refresh()
  } catch (e) {
    if (e instanceof AccountError && e.code !== 'NETWORK' && e.code !== 'INTERNAL') dialog.value?.close()
    throw e
  }
}
function switchTab(k: keyof typeof tabs) {
  navigate(k)
  void run(refresh)
}
function selectScope(scope: keyof typeof MAIL_SCOPES) {
  if (edit.value.draft.scope === scope) return
  edit.value.draft.scope = scope
  edit.value.draft.targetId = null
  target.value = undefined
}
function addPart(key: string) {
  parts.value.push({ key, amount: 1 })
  dialog.value?.close()
}
function inspect(b: MailBatch) {
  detail.value = b
  show('detail')
}
</script>
<template>
  <div v-if="!snapshot" class="login">
    <form @submit.prevent="run(login)">
      <h1><i>旦</i> {{ GAME_TITLE }} · 运营后台</h1>
      <label>管理员账号<input v-model="username" autocomplete="username" required /></label>
      <label
        >管理口令<input v-model="password" type="password" autocomplete="current-password" required
      /></label>
      <p v-if="error" role="alert">{{ error }}</p>
      <button class="primary wide" :disabled="busy">{{ busy ? '登录中…' : '登录后台' }}</button>
      <p>仅限已配置的运营管理员</p>
    </form>
  </div>
  <div v-else class="dashboard">
    <aside>
      <h2><i>旦</i> {{ GAME_TITLE }} <small>运营后台</small></h2>
      <nav>
        <button
          v-for="(name, k) in tabs"
          :key="k"
          :disabled="busy"
          :class="{ active: tab === k }"
          @click="switchTab(k)"
        >
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            aria-hidden="true"
          >
            <path
              :d="
                {
                  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
                  player: 'M3 21a9 9 0 0 1 18 0M12 12a5 5 0 1 1 0-10 5 5 0 0 1 0 10',
                  compose: 'M2 5h20v14H2z M2 6l10 8 10-8',
                  drafts: 'M4 3h11l5 5v13H4z M14 3v6h6M8 13h8M8 17h6',
                  history: 'M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18M12 6v7l4 2',
                  audit: 'M5 3h14v18H5z M8 8h8M8 12h8M8 16h6',
                }[k]
              "
            /></svg
          >{{ name }}
        </button>
      </nav>
    </aside>
    <main>
      <header>
        <span>{{ tabs[tab] }}</span
        ><button @click="run(refresh)" :disabled="busy">刷新</button><span>{{ username }}</span
        ><button @click="run(logout)" :disabled="busy">退出</button>
      </header>
      <fieldset :disabled="busy">
        <div class="row">
          <h1>{{ tab === 'compose' ? (edit.id ? '编辑草稿 #' + edit.id : '新建邮件') : tabs[tab] }}</h1>
          <div class="buttons">
            <button v-if="tab !== 'compose' || edit.id" @click="open()">新建邮件</button
            ><button v-if="tab === 'compose'" @click="run(() => save(false))">保存草稿</button>
          </div>
        </div>
        <p v-if="error" role="alert">{{ error }}</p>
        <p v-if="message" role="status">{{ message }}</p>
        <template v-if="tab === 'overview'"
          ><div class="metrics">
            <section v-for="(n, k) in totals" :key="k">
              {{ k }}<strong>{{ mailNumber(n) }}</strong>
            </section>
          </div>
          <h3>最近发放</h3></template
        >
        <template v-if="tab === 'player'"
          ><section>
            <h3>查找玩家</h3>
            <form class="buttons" @submit.prevent="run(find)">
              <select v-model="byId" aria-label="查询方式">
                <option :value="true">玩家 ID</option>
                <option :value="false">账号</option></select
              ><input v-model="query" required placeholder="精确查询" /><button class="primary">查询</button>
            </form>
          </section>
          <section v-if="player">
            <h3>{{ player.username }} · ID {{ player.id }}</h3>
            <p>
              注册于 {{ mailDate(player.createdAt) }} ·
              {{ player.lastLogin ? '上次登录 ' + mailDate(player.lastLogin) : '暂无登录记录' }}
            </p>
            <p>{{ player.stage === null ? '尚未建档' : '主线已通关 ' + player.stage + ' 关' }}</p>
            <button :disabled="player.stage === null" @click="open(undefined, player)">给该玩家写信</button>
          </section></template
        >
        <div v-if="tab === 'compose'" class="columns">
          <div>
            <section>
              <h3>收件范围</h3>
              <div class="seg">
                <button
                  v-for="(label, scope) in MAIL_SCOPES"
                  :key="scope"
                  :aria-pressed="draft.scope === scope"
                  @click="selectScope(scope)"
                >
                  {{ label }}
                </button>
              </div>
              <template v-if="draft.scope === 'player'"
                ><div class="buttons">
                  <input
                    :value="edit.draft.targetId ?? ''"
                    @input="setRecipient"
                    aria-label="收件玩家 ID"
                    placeholder="输入玩家 ID"
                    inputmode="numeric"
                  /><button @click="run(verify)">核对账号</button>
                </div>
                <p v-if="target">
                  {{ target.username }} · ID {{ target.id }} · 主线 {{ target.stage }} 关
                </p></template
              >
              <p v-else>
                {{
                  draft.scope === 'existing'
                    ? '仅发送给确认时已经建档的玩家。'
                    : '有效期内新建档的玩家也会收到本信。'
                }}
              </p>
            </section>
            <section>
              <h3>邮件内容</h3>
              <label
                >标题<input
                  v-model="edit.draft.title"
                  :maxlength="MAIL.TITLE_MAX"
                  placeholder="输入邮件标题" /></label
              ><label
                >正文<textarea
                  v-model="edit.draft.body"
                  :maxlength="MAIL.BODY_MAX"
                  rows="4"
                  placeholder="输入发给玩家的正文"
                />
              </label>
              <label
                >有效期<select v-model="edit.draft.days">
                  <option v-for="d in MAIL.DAYS" :key="String(d)" :value="d">
                    {{ d === null ? '永久有效' : d + ' 天' }}
                  </option>
                </select></label
              >
            </section>
            <section>
              <div class="row">
                <h3>奖励附件</h3>
                <button class="link" @click="show('pick')">＋ 添加奖励</button>
              </div>
              <p v-if="!parts.length">不添加附件时将作为公告发送。</p>
              <div class="part" v-for="(p, index) in parts" :key="p.key">
                <img :src="attachmentInfo(p.key).src" alt="" /><span>{{ attachmentInfo(p.key).name }}</span
                ><input
                  v-model.number="p.amount"
                  type="number"
                  min="1"
                  :aria-label="attachmentInfo(p.key).name + '数量'"
                /><button @click="parts.splice(index, 1)">移除</button>
              </div>
            </section>
          </div>
          <div>
            <MailReview :draft="draft" :count="count" :target-name="target?.username"
              ><p class="warn">发送后无法撤回或修改。</p>
              <button class="primary wide" @click="run(() => save(true))">预览并确认</button></MailReview
            >
          </div>
        </div>
        <template v-if="tab === 'history' || tab === 'overview' || tab === 'drafts'">
          <section v-if="!(tab === 'drafts' ? drafts : sent).length">暂无记录</section>
          <section
            v-for="b in tab === 'drafts' ? drafts : tab === 'overview' ? sent.slice(0, 5) : sent"
            :key="b.id"
          >
            <div class="row">
              <b>#{{ b.id }}　{{ b.draft.title }}</b
              ><button v-if="tab === 'drafts'" @click="open(b)">继续编辑</button
              ><button v-else @click="inspect(b)">查看批次</button>
            </div>
            <p>
              {{ mailDate(b.updatedAt) }} · {{ b.operator }} · {{ MAIL_SCOPES[b.draft.scope] }}
              {{ b.targetName }} {{ b.draft.targetId }}
            </p>
            <div v-if="b.sentAt" class="stats">
              投递 {{ b.stats.delivered }}　阅读 {{ b.stats.read
              }}<span v-if="attachments(b.draft.rewards).length"
                >　领取 {{ b.stats.claimed }}　待领 {{ b.stats.pending }}　失效 {{ b.stats.expired }}</span
              >
            </div>
          </section></template
        >
        <template v-if="tab === 'audit'"
          ><section v-for="a in snapshot.audit" :key="a.id">
            <div class="row">
              <b>{{ a.event }} · {{ a.operator }}</b
              ><button
                v-if="a.batchId && sent.some((b) => b.id === a.batchId)"
                @click="inspect(sent.find((b) => b.id === a.batchId)!)"
              >
                批次 #{{ a.batchId }}
              </button>
            </div>
            <p>{{ mailDate(a.at) }} · {{ a.detail }}</p>
          </section></template
        >
      </fieldset>
    </main>
    <dialog ref="dialog" @cancel="busy && $event.preventDefault()">
      <div class="row">
        <h2>{{ panel === 'pick' ? '添加奖励' : panel === 'send' ? '确认立即发送' : '发放详情' }}</h2>
        <button :disabled="busy" @click="dialog?.close()">关闭</button>
      </div>
      <template v-if="panel === 'pick'"
        ><input v-model="search" placeholder="搜索资源或队员名" aria-label="搜索附件" />
        <div class="picker">
          <button
            v-for="o in choices"
            :key="o.key"
            @click="addPart(o.key)"
          >
            <img :src="o.src" alt="" loading="lazy" />{{ o.name }}
          </button>
        </div>
        <p v-if="!choices.length">没有更多匹配的附件</p></template
      >
      <template v-else-if="panel === 'send' && plan"
        ><MailReview :draft="plan.batch.draft" :count="plan.count" :target-name="plan.target?.username"
          ><p class="warn">确认后立即投递，无法撤回。请核对收件人和总量。</p>
          <p v-if="error" role="alert">{{ error }}</p>
          <button class="primary wide" :disabled="busy" @click="run(send)">
            {{ busy ? '发送中…' : '确认发送' }}
          </button></MailReview
        ></template
      >
      <template v-else-if="detail"
        ><p>
          #{{ detail.id }} · {{ detail.operator }} · {{ mailDate(detail.sentAt) }} ·
          {{ detail.expiresAt ? '截止 ' + mailDate(detail.expiresAt) : '永久有效' }}
        </p>
        <MailReview :draft="detail.draft" :count="detail.stats.delivered" :target-name="detail.targetName"
      /></template>
    </dialog>
  </div>
</template>
