/**
 * 离线导出《井里有一条江》。不启动浏览器，不接触玩家存档。
 * Node 24，另装 @napi-rs/canvas 1.2.1 和 FFmpeg。默认使用系统楷体。
 * node tools/capture/render-opening.mjs [FFmpeg 路径] [输出文件]
 */
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { FILM_LENGTH, OPENING_STILLS, paintFilm } from '../../src/presentation/utils/opening-film.ts'

const { createCanvas, loadImage, GlobalFonts } = createRequire(import.meta.url)('@napi-rs/canvas')
const font = process.env.OPENING_FONT ?? 'C:/Windows/Fonts/simkai.ttf'
if (existsSync(font)) GlobalFonts.registerFromPath(font, 'KaiTi')
const publicFile = name => fileURLToPath(new URL('../../public' + name, import.meta.url))
const originalStem = name => fileURLToPath(new URL(`../../artifacts/opening-cg-v1-audio/opening-${name}.mp3`, import.meta.url))
const art = {}
for (const [key, src] of Object.entries(OPENING_STILLS)) {
  art[key] = await loadImage(readFileSync(publicFile(src)))
}
const fps = 24
const canvas = createCanvas(720, 1280)
const ctx = canvas.getContext('2d')
const output = process.argv[3] ?? fileURLToPath(new URL('../../artifacts/opening-cg.mp4', import.meta.url))
const encoder = spawn(process.argv[2] ?? 'ffmpeg', [
  '-hide_banner', '-loglevel', 'error', '-y',
  '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '720x1280', '-r', String(fps), '-i', 'pipe:0',
  '-i', originalStem('music'), '-i', originalStem('sfx'),
  '-filter_complex', '[1:a][2:a]amix=inputs=2:normalize=0[a]',
  '-map', '0:v', '-map', '[a]', '-t', String(FILM_LENGTH),
  '-c:v', 'libx264', '-threads', '6', '-crf', '18', '-preset', 'fast', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', output,
], { stdio: ['pipe', 'inherit', 'inherit'] })
await once(encoder, 'spawn')
const done = once(encoder, 'close')
for (let i = 0; i < FILM_LENGTH * fps; i++) {
  paintFilm(ctx, art, i / fps)
  if (!encoder.stdin.write(Buffer.from(canvas.data()))) await once(encoder.stdin, 'drain')
}
encoder.stdin.end()
const [code] = await done
if (code !== 0) throw new Error('导出开场失败，FFmpeg 退出码 ' + code)
console.log(output)
