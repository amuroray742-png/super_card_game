/**
 * SQLite 数据访问层。
 *
 * 用 Node 24 内置的 `node:sqlite`（DatabaseSync）——零原生依赖、免编译，
 * 与 better-sqlite3 读写同一份 SQLite 文件格式。
 *
 * 迁移用 `PRAGMA user_version`，与前端的 `SAVE_VERSION` 迁移链相互独立：
 * 服务端只管自己的表结构，不参与游戏存档的版本升级。
 */
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export type Db = DatabaseSync

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE IF NOT EXISTS sessions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_hash TEXT NOT NULL UNIQUE,
  expires_at   INTEGER NOT NULL,
  created_at   INTEGER NOT NULL,
  revoked_at   INTEGER
);

CREATE TABLE IF NOT EXISTS saves (
  user_id   INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  payload   TEXT NOT NULL,
  saved_at  INTEGER NOT NULL,
  updated_at INTEGER NOT NULL);
`

/** 当前表结构版本 */
const SCHEMA_VERSION = 8

export function openDb(path: string): Db {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true })
  }
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON')
  if (path !== ':memory:') {
    db.prepare('PRAGMA journal_mode = WAL').get()
  }
  migrate(db)
  return db
}

function migrate(db: Db): void {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
  if (row.user_version < 1) {
    db.exec(SCHEMA)
    db.exec('PRAGMA user_version = 1')
  }
  if (row.user_version < 2) {
    // v2：动作幂等日志 + 账号标记（服务端权威化）
    db.exec(`
      CREATE TABLE IF NOT EXISTS action_log (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        action_id  TEXT NOT NULL,
        result     TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        UNIQUE(user_id, action_id));
      CREATE TABLE IF NOT EXISTS user_flags (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        key     TEXT NOT NULL,
        value   INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, key));
    `)
    db.exec('PRAGMA user_version = 2')
  }
  if (row.user_version < 3) {
    db.exec(`
      CREATE INDEX IF NOT EXISTS action_log_replayable
        ON action_log (user_id, created_at) WHERE result <> '';
      PRAGMA user_version = 3;
    `)
  }
  if (row.user_version < 4) {
    // v4：遗物实例独立成表（存档分包）
    //
    // 遗物是唯一随挂机时长线性增长的存档字段：12 小时离线能积出数千件，
    // 整份存档会涨到 MB 级，而心跳每 5 秒就会整份重写并整份回包。
    // 拆表后「存档主体」的体积与遗物数量无关，仓库改走分页查询。
    db.exec(`
      CREATE TABLE IF NOT EXISTS relic_instances (
        user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        uid       TEXT    NOT NULL,
        def_id    TEXT    NOT NULL,
        level     INTEGER NOT NULL,
        sub_stats TEXT    NOT NULL,
        locked    INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, uid)
      );
      CREATE INDEX IF NOT EXISTS relic_instances_sort
        ON relic_instances (user_id, level DESC, uid);
      PRAGMA user_version = 4;
    `)
  }
  if (row.user_version < 5) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE administrators (
        id INTEGER PRIMARY KEY CHECK(id = 1), username TEXT NOT NULL,
        password_hash TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
        role TEXT NOT NULL DEFAULT 'operator'
      );
      CREATE TABLE mail_batches (
        id INTEGER PRIMARY KEY, draft TEXT NOT NULL, revision INTEGER NOT NULL,
        operator TEXT NOT NULL, updated_at INTEGER NOT NULL, sent_at INTEGER,
        expires_at INTEGER, include_new INTEGER NOT NULL DEFAULT 0,
        confirmation TEXT, target_name TEXT
      );
      CREATE INDEX mail_open ON mail_batches(expires_at) WHERE include_new = 1;
      CREATE TABLE mail_deliveries (
        batch_id INTEGER NOT NULL REFERENCES mail_batches(id),
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        delivered_at INTEGER NOT NULL, read_at INTEGER, claimed_at INTEGER, deleted_at INTEGER,
        UNIQUE(batch_id,user_id)
      );
      CREATE INDEX mail_inbox ON mail_deliveries(user_id, batch_id) WHERE deleted_at IS NULL;
      CREATE TABLE admin_audit (
        id INTEGER PRIMARY KEY, operator TEXT NOT NULL, at INTEGER NOT NULL,
        event TEXT NOT NULL, batch_id INTEGER, detail TEXT NOT NULL
      );
      -- 建档与导档都走 INSERT。重置已有档走 UPDATE，资格不变。
      CREATE TRIGGER enroll_new_mail AFTER INSERT ON saves BEGIN
        INSERT OR IGNORE INTO mail_deliveries(batch_id,user_id,delivered_at)
        SELECT id, NEW.user_id, NEW.updated_at FROM mail_batches
        WHERE include_new = 1 AND sent_at <= NEW.updated_at
          AND (expires_at IS NULL OR expires_at > NEW.updated_at);
      END;
      PRAGMA user_version = 5;
      COMMIT;
    `)
  }
  if (row.user_version < 6) {
    // 单次邀请码只保留摘要。独立于账号，注销不会恢复名额。
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE registration_invites (
        digest TEXT PRIMARY KEY, expires_at INTEGER NOT NULL
      );
      PRAGMA user_version = 6;
      COMMIT;
    `)
  }
  if (row.user_version < 7) {
    // v7：试玩指标与前端错误。指标随账号注销删除，错误不关联账号。
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS player_progress (
        user_id        INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        started_at     INTEGER NOT NULL,
        first_win_at   INTEGER,
        first_relic_at INTEGER,
        goal_stage_at  INTEGER,
        next_day_at    INTEGER
      );
      CREATE TABLE IF NOT EXISTS client_errors (
        fingerprint TEXT PRIMARY KEY, kind TEXT NOT NULL, message TEXT NOT NULL,
        stack TEXT NOT NULL, route TEXT NOT NULL, browser TEXT NOT NULL,
        count INTEGER NOT NULL, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS client_errors_last ON client_errors(last_at);
      PRAGMA user_version = 7;
      COMMIT;
    `)
  }
  if (row.user_version < 8) {
    // v8：营地经营指标，随账号注销删除
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS camp_progress (
        user_id   INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        opened_at INTEGER NOT NULL,
        goal_at   INTEGER
      );
      PRAGMA user_version = ${SCHEMA_VERSION};
      COMMIT;
    `)
  }
}

export interface UserRow {
  id: number
  username: string
  password_hash: string
  created_at: number
  last_login_at: number | null
}

export interface SessionRow {
  id: number
  user_id: number
  refresh_hash: string
  expires_at: number
  created_at: number
  revoked_at: number | null
}

export interface SaveRow {
  user_id: number
  payload: string
  saved_at: number
  updated_at: number
}

/**
 * 查询单行并收口成业务行类型。
 *
 * `node:sqlite` 的 `get()` 返回 `Record<string, SQLOutputValue> | undefined`，
 * 直接 `as UserRow` 会触发 TS2352（两者没有足够重叠）。这里统一走这个助手，
 * 避免每个路由各写一遍双重断言。
 */
export function getRow<T>(db: Db, sql: string, ...params: (string | number)[]): T | undefined {
  return db.prepare(sql).get(...params) as unknown as T | undefined
}

/** 事务中只允许同步读写，耗时的异步操作在 BEGIN 前完成。 */
export function transaction<T>(db: Db, run: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = run()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
