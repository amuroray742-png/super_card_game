/**
 * 界面音效。点击、切页和打开面板由一个全局监听统一判断，各页面不用逐个接。
 * 养成和领取的声音在操作成功后由 store 播放。
 */
import type { Router } from 'vue-router'
import { actionSound, type UiSound } from '../../core/config/audio.ts'
import type { ActionResultMap, GameActionType } from '../../core/systems/actions.ts'
import { playUiClip, unlockUiSound } from './battle-sound.ts'

interface SoundSettings { sfx: boolean; music: boolean }
/** 登录并载入存档后才有值 */
let settings: SoundSettings | undefined
export function setUiSoundSettings(value?: SoundSettings) {
  settings = value
}

/** 被拒绝的提示要紧跟在点击之后才出声，后台断线之类的提示不响。 */
const DENY_WINDOW = 3000
let clickedAt = -Infinity
let playedAt = -Infinity

export function playUi(name: UiSound) {
  if (!settings?.sfx) return
  if (playUiClip(name)) playedAt = performance.now()
}

export function playActionSound<T extends GameActionType>(type: T, result: ActionResultMap[T] | undefined) {
  const name = actionSound(type, result)
  if (name) playUi(name)
}

export function playDenied() {
  if (performance.now() - clickedAt < DENY_WINDOW) playUi('deny')
}

export interface ClickEffect {
  /** 点中的是按钮或链接 */
  button: boolean
  /** 点中的是页内标签 */
  tab: boolean
  /** 点击后开始跳转到另一页 */
  navigated: boolean
  /** 点击后多出了弹窗或抽屉 */
  opened: boolean
}
/** 一次点击只出一个声音，切页优先于打开面板，再次是普通点击。 */
export function clickSound(e: ClickEffect): UiSound | undefined {
  if (e.navigated || e.tab) return 'tab'
  if (e.opened) return 'open'
  return e.button ? 'tap' : undefined
}

const PANELS = '.mask, .sheet-mask, .cleanup-confirm-mask'
const TABS = '.tab, .tab-btn, .hero-nav button, .camp-switch button'
/** 战斗和召唤演出有自己的声音 */
const QUIET = '.battle-box, .reveal'

/** 在应用启动时调用一次。 */
export function installUiSound(router: Router) {
  let navigations = 0
  router.beforeEach((to, from) => {
    if (to.path !== from.path) navigations++
  })
  // 用捕获阶段，组件拦下冒泡也能听到，且先于组件改动界面
  document.addEventListener('click', event => {
    if (!settings) return
    unlockUiSound(settings)
    const target = event.target
    if (!(target instanceof Element) || target.closest(QUIET)) return
    const now = performance.now()
    clickedAt = now
    const panels = document.querySelectorAll(PANELS).length
    const navigated = navigations
    const button = !!target.closest('button, a, [role="button"]')
    const tab = !!target.closest(TABS)
    // 等界面更新后再判断这一下做了什么
    requestAnimationFrame(() => {
      if (playedAt >= now) return
      const name = clickSound({
        button,
        tab,
        navigated: navigations !== navigated,
        opened: document.querySelectorAll(PANELS).length > panels,
      })
      if (name) playUi(name)
    })
  }, true)
}
