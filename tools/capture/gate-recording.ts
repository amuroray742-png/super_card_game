import type { Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'

type RecordingWindow = Window & { stopBattleRecording?: () => Promise<string> }

/** 仅供 screenshot.ts 的隔离 Chromium 页面使用。录制战斗画布和合成总线，不访问麦克风或系统音频。 */
export async function captureGateSound(page: Page, outPath: string) {
  await page.addInitScript(() => {
    // 在二维分层模式下地形和人物共用一张画布，视频与音轨共用浏览器媒体时钟。
    Object.defineProperty(navigator, 'deviceMemory', { value: 2 })
    const connect = AudioNode.prototype.connect
    // 总线在解锁时就接到输出，那时画布还没出现。先记下，等画布出现后的第一次发声再开录。
    let out: AudioNode | undefined
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      const destination = args[0]
      const canvas = document.querySelector<HTMLCanvasElement>('.gate-stage canvas.battle-canvas')
      if (destination === this.context.destination && this.context instanceof AudioContext) out = this
      if (canvas && out && out.context === this.context) {
        AudioNode.prototype.connect = connect
        const track = (out.context as AudioContext).createMediaStreamDestination()
        out.connect(track)
        const stream = canvas.captureStream(30)
        stream.addTrack(track.stream.getAudioTracks()[0])
        const recorder = new MediaRecorder(stream, {
          mimeType: 'video/webm;codecs=vp8,opus',
          videoBitsPerSecond: 2600000,
        })
        const chunks: Blob[] = []
        recorder.ondataavailable = (e) => chunks.push(e.data)
        recorder.start()
        ;(window as RecordingWindow).stopBattleRecording = () =>
          new Promise((resolve, reject) => {
            recorder.onstop = () => {
              const reader = new FileReader()
              reader.onload = () => resolve(String(reader.result).split(',')[1])
              reader.onerror = () => reject(reader.error)
              reader.readAsDataURL(new Blob(chunks))
              stream.getTracks().forEach((t) => t.stop())
            }
            recorder.stop()
          })
      }
      return Reflect.apply(connect, this, args)
    } as typeof connect
  })
  return async () => {
    const data = await page.evaluate(() => (window as RecordingWindow).stopBattleRecording?.())
    if (!data) throw new Error('未收到战斗音轨')
    const file = outPath.replace(/\.(png|jpe?g)$/i, '') + '-sound.webm'
    writeFileSync(file, Buffer.from(data, 'base64'))
    console.log('有声战斗画布', file)
  }
}
