/** 只在服务端终端执行。口令不出现在命令行参数、环境变量或日志中。 */
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { ACCOUNT, validateUsername } from '../../src/core/config/account.ts'
import { loadConfig } from './config.ts'
import { openDb } from './db.ts'
import { hashPassword } from './password.ts'

async function setup() {
  if (!process.stdin.isTTY) throw Error('请在交互终端执行')
  const db = openDb(loadConfig().dbPath)
  const terminal = createInterface({
    input: process.stdin,
    output: new Writable({
      write(_chunk, _encoding, done) {
        done()
      },
    }),
    terminal: true,
  })
  async function ask(prompt: string) {
    process.stdout.write(prompt)
    const line = await terminal.question('')
    console.log()
    return line
  }
  try {
    const exists = db.prepare('SELECT id FROM administrators').get()
    if (exists && (await ask('将替换现有管理员并注销旧会话。输入 RESET 确认 > ')) !== 'RESET') return
    const name = process.argv[2] ?? ''
    if (validateUsername(name)) throw Error('请用 npm run admin:setup -- 管理员英文账号')
    const password = await ask(
      '设置 ' + name + ' 的管理口令（至少 ' + ACCOUNT.ADMIN_PASSWORD_MIN + ' 位，输入隐藏）> ',
    )
    if (
      password.trim().length < ACCOUNT.ADMIN_PASSWORD_MIN ||
      password.length > ACCOUNT.PASSWORD_MAX ||
      password !== (await ask('重复输入口令 > '))
    )
      throw Error('长度不合要求或两次输入不一致')
    db.prepare(
      `INSERT INTO administrators(id,username,password_hash) VALUES (1,?,?)
      ON CONFLICT(id) DO UPDATE SET username=excluded.username,password_hash=excluded.password_hash,revision=revision+1`,
    ).run(name, await hashPassword(password))
    console.log('已设置管理员 ' + name + '，请打开 /admin 登录。')
  } finally {
    terminal.close()
    db.close()
  }
}
setup().catch((e: Error) => {
  console.error(e.message)
  process.exitCode = 1
})
