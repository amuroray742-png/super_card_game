<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { MAIL_BANNER } from '../../core/config/art.ts'
import { MAIL } from '../../core/config/economy.ts'
import { canCleanMail, mailState, type Letter, type MailReceipt } from '../../core/systems/mail.ts'
import { mailIcons, mailNumber, mailDate, attachmentInfo } from '../utils/mail-display.ts'
import { useMailStore } from '../stores/mail.ts'
import { useGameStore } from '../stores/game.ts'
import { useAccountStore } from '../stores/account.ts'

const mail = useMailStore(),
  game = useGameStore(),
  account = useAccountStore()
const disabled = computed(() => mail.busy || game.offline || account.offline)
const filters = { all: '全部邮件', pending: '待领取', claimed: '已领取' }
const filter = ref<keyof typeof filters>('all'),
  scroll = ref<HTMLElement>()
const rows = computed(() =>
  mail.visible
    .filter((l) => filter.value === 'all' || mailState(l, mail.now) === filter.value)
    .map((l) => ({ ...l, state: mailState(l, mail.now), items: mailIcons(l.rewards) })),
)
const cleanCount = computed(() => mail.visible.filter((l) => canCleanMail(l, mail.now)).length)
watch(filter, () => scroll.value?.scrollTo(0, 0))
const modal = ref<HTMLDialogElement>(),
  info = ref<HTMLDialogElement>()
const selected = ref<number>(),
  receipt = ref<MailReceipt>(),
  dialog = ref<'letter' | 'receipt' | 'clean' | 'delete'>('letter')
const letter = computed(() => mail.visible.find((l) => l.id === selected.value))
const item = ref<ReturnType<typeof attachmentInfo>>()
function inspect(key: string) {
  item.value = attachmentInfo(key)
  info.value?.showModal()
}
function remaining(l: Letter) {
  if (l.claimedAt !== null) return '已领取'
  if (l.expiresAt === null) return '永久有效'
  const left = l.expiresAt - mail.now
  if (left <= 0) return '已过期'
  if (left > MAIL.DAY_MS) return '剩余 ' + Math.ceil(left / MAIL.DAY_MS) + ' 天'
  if (left >= 3600000) return '剩余 ' + Math.ceil(left / 3600000) + ' 小时'
  return left >= 60000 ? '剩余 ' + Math.ceil(left / 60000) + ' 分钟' : '即将过期'
}
function urgent(l: Letter) {
  return (
    l.claimedAt === null &&
    l.expiresAt !== null &&
    l.expiresAt > mail.now &&
    l.expiresAt - mail.now <= MAIL.DAY_MS
  )
}
async function show(kind: typeof dialog.value) {
  dialog.value = kind
  await nextTick()
  if (!modal.value?.open) modal.value?.showModal()
  modal.value?.scrollTo(0, 0)
}
function read(l: Letter) {
  selected.value = l.id
  void show('letter')
  if (l.readAt === null && !disabled.value) void mail.modify({ type: 'read', id: l.id })
}
async function claim(id?: number) {
  if (disabled.value) return
  const result = await mail.claim(id)
  if (result) {
    receipt.value = result
    await show('receipt')
  }
}
async function remove() {
  if (disabled.value) return
  const clean = dialog.value === 'clean'
  if (!clean && !letter.value) return
  if (await mail.modify(clean ? { type: 'clean' } : { type: 'delete', id: letter.value!.id })) {
    modal.value?.close()
    game.notify(clean ? '邮件已清理' : '邮件已删除', 'ok')
  }
}
let timer: ReturnType<typeof setInterval>
onMounted(() => {
  timer = setInterval(mail.tick, 1000)
})
onUnmounted(() => clearInterval(timer))
</script>
<template>
  <div class="mailbox" data-testid="mailbox">
    <header
      :style="{
        backgroundImage: 'linear-gradient(90deg,#081622aa,transparent 74%),url(' + MAIL_BANNER + ')',
      }"
    >
      <h1>邮件中心</h1>
      <p>{{ mail.pending ? '有 ' + mail.pending + ' 封邮件待领取' : '暂无待领附件' }}</p>
      <button aria-label="刷新邮件" :disabled="disabled || mail.loading" @click="mail.refresh()">
        <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.8" fill="none">
          <path d="M20 10A8 8 0 1 0 19 16M20 4v6h-6" />
        </svg>
      </button>
    </header>
    <nav>
      <button v-for="(name, key) in filters" :key="key" :aria-pressed="key === filter" @click="filter = key">
        {{ name }}
      </button>
    </nav>
    <div class="letters" ref="scroll">
      <p v-if="mail.error" role="alert">{{ mail.error }} <button @click="mail.refresh()">重新加载</button></p>
      <div v-if="!rows.length && !mail.error" class="empty-mail">
        <svg width="58" height="54" viewBox="0 0 58 54" fill="none" stroke="currentColor" stroke-width="1.3">
          <path d="M6 20L29 4l23 16v29H6z M6 20l23 17 23-17M6 49l17-16m12 0 17 16M19 21h20M22 26h14" />
        </svg>
        {{
          mail.loading
            ? '正在收取来信…'
            : filter === 'pending'
              ? '没有待领取的邮件'
              : filter === 'claimed'
                ? '还没有领取记录'
                : '暂无来信'
        }}
      </div>
      <article v-for="l in rows" :key="l.id" :data-state="l.state" :class="{ fresh: l.readAt === null }">
        <button class="summary" @click="read(l)" :disabled="mail.busy">
          <span class="line"
            ><b><i v-if="l.readAt === null" aria-label="未读" />{{ l.title }}</b
            ><small :class="{ urgent: urgent(l) }">{{ remaining(l) }}</small></span
          >
          <span class="excerpt">{{ l.body }}</span>
        </button>
        <div class="foot">
          <div class="icons">
            <button
              v-for="i in l.items.slice(0, 3)"
              :key="i.key"
              :aria-label="i.name + ' ×' + i.amount"
              @click="inspect(i.key)"
            >
              <img :src="i.src" alt="" /><span>×{{ mailNumber(i.amount) }}</span>
            </button>
            <button v-if="l.items.length > 3" @click="read(l)">+{{ l.items.length - 3 }}</button>
          </div>
          <button v-if="l.state === 'pending'" class="gold" @click="claim(l.id)" :disabled="disabled">
            领取
          </button>
          <button v-else class="plain" @click="read(l)">
            {{ l.items.length ? '查看详情' : '查看公告' }}
          </button>
        </div>
      </article>
    </div>
    <footer>
      <button class="outline" :disabled="disabled || !cleanCount" @click="show('clean')">
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M2 5h16M4 5l1 13h10l1-13M7 5V2h6v3M8 8v7m4-7v7" /></svg
        >清理邮件
      </button>
      <button class="gold" :disabled="disabled || !mail.pending" @click="claim()">
        全部领取（{{ mail.pending }}）
      </button>
    </footer>
    <dialog ref="modal" @cancel="mail.busy && $event.preventDefault()">
      <template v-if="dialog === 'receipt' && receipt">
        <h2>奖励已到账</h2>
        <p>已领取 {{ receipt.ids.length }} 封邮件</p>
        <div class="rewards">
          <button v-for="i in mailIcons(receipt.rewards)" :key="i.key" @click="inspect(i.key)">
            <img :src="i.src" alt="" /><span
              >{{ i.name }} <b>+{{ mailNumber(i.amount) }}</b
              ><small
                >余额　{{ mailNumber(receipt.balances[i.key] - i.amount) }} →
                {{ mailNumber(receipt.balances[i.key]) }}</small
              ></span
            >
          </button>
        </div>
        <button class="gold full" @click="modal?.close()">收下</button>
      </template>
      <template v-else-if="dialog === 'clean' || dialog === 'delete'">
        <h2>{{ dialog === 'clean' ? '清理邮件' : '删除邮件' }}</h2>
        <p>
          {{
            dialog === 'clean'
              ? '将清理 ' + cleanCount + ' 封已领取、已过期或已读公告。待领取附件和未读公告会保留。'
              : '确认删除「' + (letter?.title || '此邮件') + '」？'
          }}
        </p>
        <div class="actions">
          <button class="outline" @click="modal?.close()">取消</button
          ><button class="gold" :disabled="disabled" @click="remove">
            {{ dialog === 'clean' ? '确认清理' : '确认删除' }}
          </button>
        </div>
      </template>
      <template v-else-if="letter">
        <h2>{{ letter.title }}</h2>
        <small>{{ mailDate(letter.deliveredAt) }} 收到</small>
        <p class="body-text">{{ letter.body }}</p>
        <div class="rewards">
          <button v-for="i in mailIcons(letter.rewards)" :key="i.key" @click="inspect(i.key)">
            <img :src="i.src" alt="" />{{ i.name }} <b>×{{ mailNumber(i.amount) }}</b>
          </button>
        </div>
        <p :class="{ urgent: urgent(letter) }">
          {{
            letter.claimedAt
              ? '已领取 · ' + mailDate(letter.claimedAt)
              : letter.expiresAt
                ? remaining(letter) + ' · 截止 ' + mailDate(letter.expiresAt)
                : '永久有效'
          }}
        </p>
        <div class="actions">
          <button class="outline" @click="modal?.close()">返回列表</button
          ><button
            v-if="mailState(letter, mail.now) === 'pending'"
            class="gold"
            :disabled="disabled"
            @click="claim(letter.id)"
          >
            领取附件</button
          ><button v-else class="outline" :disabled="disabled" @click="show('delete')">删除邮件</button>
        </div>
      </template>
      <template v-else
        ><p>邮件已移除</p>
        <button class="outline full" @click="modal?.close()">返回列表</button></template
      >
    </dialog>
    <dialog ref="info">
      <template v-if="item"
        ><h2><img :src="item.src" alt="" /> {{ item.name }}</h2>
        <p>{{ item.desc }}</p>
        <button class="gold full" @click="info?.close()">知道了</button></template
      >
    </dialog>
  </div>
</template>
<style scoped>
.mailbox {
  --light: #ffe3a8;
  --muted: #c1cdd0;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: linear-gradient(#142430, #151d25 60%, #101921);
  color: #eee8da;
  isolation: isolate;
}
header {
  position: relative;
  display: flex;
  justify-content: center;
  flex-direction: column;
  flex: 0 0 clamp(82px, 14vh, 128px);
  background-size: cover;
  background-position: 65% 12%;
  padding-left: 18px;
  box-shadow: inset 0 -10px 22px #09121c55;
  border-bottom: 1px solid #a2825255;
}
h1,
h2 {
  margin: 0;
  color: #ffe9b4;
  font-family: STSong, SimSun, serif;
  letter-spacing: 0.1em;
  text-shadow: 0 2px 5px #000;
}
h1 {
  font-size: 23px;
}
header p {
  margin: 4px 0 0;
  font-size: 12px;
  color: #ffdf99;
}
header button {
  position: absolute;
  right: 10px;
  bottom: 9px;
  border-radius: 50%;
  background: #0d1828ba;
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  color: var(--light);
}
nav,
.line,
.foot,
footer,
.icons,
.actions,
.outline,
.rewards button,
.icons button {
  display: flex;
  align-items: center;
}
nav {
  flex: none;
  border-bottom: 1px solid #9c845759;
  background: #17222b;
}
nav button {
  position: relative;
  flex: 1;
  height: 39px;
  color: var(--muted);
  font-size: 13px;
}
nav button[aria-pressed='true'] {
  font-weight: 700;
  color: var(--light);
  background: linear-gradient(transparent, #ffde7a0e);
}
nav button[aria-pressed='true']::after {
  content: '';
  position: absolute;
  bottom: -1px;
  left: 22%;
  right: 22%;
  height: 2px;
  background: #edbc66;
  box-shadow: 0 -2px 7px #ecbe6888;
}
.letters {
  min-height: 0;
  flex: 1;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 10px 12px;
  scrollbar-width: thin;
  scrollbar-color: #88734f transparent;
}
article {
  border-radius: 6px;
  border: 1px solid #84745077;
  background: linear-gradient(125deg, #23313a, #1b2831);
  padding: 11px 12px;
  margin-bottom: 10px;
}
article.fresh {
  border-color: #a1814d;
  background: linear-gradient(120deg, #283640, #202c35);
}
article[data-state='claimed'],
article[data-state='expired'] {
  background: #18232b;
}
.summary {
  display: block;
  width: 100%;
  text-align: left;
}
.line,
.foot {
  justify-content: space-between;
  gap: 8px;
}
.line b,
.excerpt {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: block;
}
.line b {
  font-size: 14px;
  color: var(--light);
}
.line i {
  display: inline-block;
  background: #fa583c;
  border-radius: 50%;
  width: 8px;
  height: 8px;
  border: 1px solid #ffc891;
  box-shadow: 0 0 5px #ed614aaa;
  margin: 0 7px 1px 0;
}
.excerpt {
  font-size: 13px;
  color: var(--muted);
  margin: 6px 0 9px;
}
.mailbox small {
  font-size: 11px;
  color: #b8c5cb;
  flex-shrink: 0;
}
.mailbox .urgent,
[role='alert'] {
  color: #ffab73;
}
.foot {
  min-height: 33px;
}
.icons {
  gap: 4px;
  min-width: 0;
  flex-wrap: wrap;
}
.icons button {
  gap: 3px;
  max-width: 100%;
  padding: 3px 5px;
  border: 1px solid #797052;
  border-radius: 4px;
  color: #ffe6af;
  background: #131c22;
  font-size: 12px;
}
.icons span {
  overflow-wrap: anywhere;
  min-width: 0;
}
img {
  object-fit: cover;
  object-position: 50% 20%;
  width: 22px;
  height: 22px;
  background: #111821;
  border-radius: 3px;
  vertical-align: middle;
}
.gold,
.outline,
.plain {
  padding: 0 13px;
  min-height: 36px;
  flex-shrink: 0;
  border-radius: 5px;
  font-size: 13px;
  font-weight: 600;
}
.gold {
  background: linear-gradient(104deg, #d5a155, #ffe3a0 48%, #e1b363);
  color: #352310;
  border: 1px solid #ffe5ab;
  box-shadow:
    inset 0 0 0 2px #ab733344,
    0 2px 5px #0005;
}
.foot .gold {
  min-height: 32px;
  min-width: 64px;
}
.outline {
  color: #ffe1a7;
  border: 1px solid #8d764b;
  justify-content: center;
  gap: 5px;
}
.plain {
  color: #ecc57b;
  padding: 0 2px;
  font-weight: 400;
}
button:disabled {
  opacity: 0.53;
  cursor: default;
}
button:enabled:active {
  transform: scale(0.98);
}
footer,
.actions {
  flex: none;
  padding: 9px 12px;
  gap: 8px;
  background: #101921;
  border-top: 1px solid #6f654a;
}
footer button,
.actions button {
  min-height: 40px;
}
footer .gold,
.actions button {
  flex: 1;
}
.empty-mail {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 14px;
  color: #b2aba0;
}
.empty-mail svg {
  color: #967c52;
}
dialog {
  position: fixed;
  inset: 0;
  margin: auto;
  padding: 18px;
  width: min(92vw, 410px);
  max-height: 80dvh;
  border: 1px solid #b99960;
  border-radius: 9px;
  background: linear-gradient(145deg, #263741, #12212a);
  color: #e4e9ea;
  overflow-wrap: anywhere;
  overscroll-behavior: contain;
}
dialog::backdrop {
  background: #050c16c4;
}
h2 {
  font-size: 18px;
  margin-bottom: 6px;
}
dialog p {
  font-size: 13px;
  line-height: 1.9;
  margin: 14px 0;
  color: #d7e2e8;
}
.body-text {
  white-space: pre-wrap;
}
.rewards {
  display: grid;
  gap: 6px;
}
.rewards button {
  gap: 9px;
  border: 1px solid #6f654a;
  border-radius: 6px;
  text-align: left;
  padding: 8px;
  background: #101a21;
}
.rewards img,
h2 img {
  width: 36px;
  height: 36px;
  flex: none;
}
.rewards b {
  color: var(--light);
}
.rewards small {
  display: block;
  margin-top: 3px;
}
.actions {
  position: sticky;
  bottom: -18px;
  padding: 10px 0;
  background: #15252f;
}
.full {
  margin-top: 14px;
  width: 100%;
}
@media (max-height: 550px) {
  header {
    flex-basis: 62px;
  }
}
</style>
