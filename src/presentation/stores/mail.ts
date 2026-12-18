import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { mailState, mailVisible, type Letter, type MailOperation } from '../../core/systems/mail.ts'
import { useAccountStore, describeAccountError } from './account.ts'
import { useGameStore } from './game.ts'

// 邮件不写存档缓存。切换账号后，前一个账号的在途响应不能写入新邮箱。
export const useMailStore = defineStore('mail', () => {
  const account = useAccountStore(),
    game = useGameStore()
  const letters = ref<Letter[]>([]),
    now = ref(0),
    pending = ref(0),
    error = ref(''),
    loading = ref(false),
    busy = ref(false)
  const visible = computed(() => letters.value.filter((l) => mailVisible(l, now.value)))
  let claimVersion: number | undefined
  let epoch = 0,
    request = 0,
    baseline = 0,
    at = 0
  function reset() {
    epoch++
    claimVersion = undefined
    request++
    baseline = now.value = pending.value = 0
    letters.value = []
    busy.value = loading.value = false
    error.value = ''
  }
  function tick() {
    if (!baseline) return
    now.value = baseline + Math.max(0, performance.now() - at)
    pending.value = visible.value.filter((l) => mailState(l, now.value) === 'pending').length
  }
  async function update(full: boolean, op?: MailOperation) {
    const owner = account.user?.id
    if (!owner || game.offline || account.offline) return false
    const seq = ++request
    const current = () => seq === request && owner === account.user?.id
    loading.value = true
    try {
      let version: number
      if (full) {
        const box = await account.inbox(op)
        if (!current()) return false
        version = box.claimVersion
        letters.value = box.letters
        baseline = box.now
        at = performance.now()
        tick()
      } else {
        const badge = await account.mailBadge()
        if (!current()) return false
        pending.value = badge.pending
        version = badge.claimVersion
      }
      if (claimVersion !== undefined && version !== claimVersion) {
        if (!(await game.refreshSave()) || !current()) return false
      }
      claimVersion = version
      error.value = ''
      return true
    } catch (e) {
      if (current()) error.value = describeAccountError(e)
      return false
    } finally {
      if (current()) loading.value = false
    }
  }
  async function refresh(full = true) {
    if (!busy.value) await update(full)
  }
  async function modify(op: MailOperation) {
    if (busy.value) return false
    const generation = epoch
    busy.value = true
    try {
      const ok = await update(true, op)
      if (!ok && generation === epoch) {
        if (error.value) game.notify(error.value, 'warn')
        await update(true)
      }
      return ok
    } finally {
      if (epoch === generation) busy.value = false
    }
  }
  async function claim(id?: number) {
    if (busy.value) return null
    const generation = epoch
    busy.value = true
    request++
    loading.value = false
    try {
      const receipt = await game.claimMail(id)
      if (generation !== epoch) return null
      if (receipt) {
        if (claimVersion !== undefined) claimVersion++
        // 领取回执来自已提交事务。即使之后的刷新断线，也不再显示已到账的附件为待领。
        const ids = new Set(receipt.ids)
        for (const letter of letters.value)
          if (ids.has(letter.id)) {
            letter.claimedAt = now.value
            letter.readAt ??= now.value
          }
        tick()
      }
      await update(true)
      return epoch === generation ? receipt : null
    } finally {
      if (epoch === generation) busy.value = false
    }
  }
  return { visible, now, pending, error, loading, busy, modify, refresh, claim, reset, tick }
})
