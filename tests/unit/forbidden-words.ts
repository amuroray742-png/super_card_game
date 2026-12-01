/**
 * **禁用词表读取**（单测共用）。
 *
 * ⚠ 词表来自 `src/content/compliance/forbidden-words.md`（**唯一数据源**），
 *   解析口径与 `tools/scan-forbidden-words.ts` 一致 ⇒ 单测守的与扫描器守的是同一份。
 *
 * ⚠ 本文件**不许**出现禁用词字面量（扫描器会扫 `tests/`）——
 *   词条一律在运行时从 md 里读出来。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const TABLE_PATH = fileURLToPath(
  new URL('../../src/content/compliance/forbidden-words.md', import.meta.url),
)

/** 全部禁用词（扁平列表）。 */
export function forbiddenWords(): string[] {
  const md = readFileSync(TABLE_PATH, 'utf8')
  const out: string[] = []
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line.startsWith('- ')) continue
    for (const w of line.slice(2).split('|')) {
      const word = w.trim()
      if (word.length > 0) out.push(word)
    }
  }
  return out
}

/** 文案里命中的禁用词（空数组 = 干净）。 */
export function forbiddenHits(text: string): string[] {
  return forbiddenWords().filter((w) => text.includes(w))
}
