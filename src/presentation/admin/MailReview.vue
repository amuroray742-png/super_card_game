<script setup lang="ts">
import { computed } from 'vue'
import { MAIL_SCOPES, type MailDraft } from '../../core/systems/mail.ts'
import { mailIcons, mailNumber } from '../utils/mail-display.ts'
const props = defineProps<{ draft: MailDraft; count: number; targetName?: string | null }>()
const items = computed(() => mailIcons(props.draft.rewards))
const total = (amount: number) =>
  Number.isSafeInteger(amount) ? (BigInt(amount) * BigInt(props.count)).toLocaleString('zh-CN') : '—'
</script>
<template>
  <section>
    <h3>玩家视角</h3>
    <div class="proof">
      <small>{{ draft.days === null ? '永久有效' : draft.days + ' 天内有效' }}</small>
      <b>{{ draft.title || '邮件标题' }}</b>
      <p>{{ draft.body || '填写内容后将在此预览' }}</p>
      <div class="icons">
        <span v-for="i in items" :key="i.key" :title="i.name"
          ><img :src="i.src" :alt="i.name" />×{{ mailNumber(i.amount) }}</span
        >
      </div>
    </div>
  </section>
  <section>
    <h3>发放核对</h3>
    <div class="row">
      {{ MAIL_SCOPES[draft.scope] }} <strong>{{ mailNumber(count) }} 人</strong>
    </div>
    <p v-if="draft.scope === 'player'">
      ID {{ draft.targetId || '—' }} · {{ targetName || '请先核对收件人' }}
    </p>
    <table v-if="items.length">
      <thead>
        <tr>
          <th>奖励</th>
          <th>每人</th>
          <th>{{ draft.scope === 'future' ? '当前合计' : '合计' }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="i in items" :key="i.key">
          <td>{{ i.name }}</td>
          <td>{{ mailNumber(i.amount) }}</td>
          <td>{{ total(i.amount) }}</td>
        </tr>
      </tbody>
    </table>
    <p v-else>纯文字公告，无附件</p>
    <p v-if="draft.scope === 'future'" class="warn">
      新建档将继续增加人数及发放总量。{{
        draft.days === null ? '永久有效，无截止时间。' : '新玩家沿用本批次截止时间。'
      }}
    </p>
    <slot />
  </section>
</template>
