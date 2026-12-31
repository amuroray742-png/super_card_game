# 《待旦》公开测试服部署与运维

本手册供发版和运营使用。测试服默认允许直接注册，已有账号和存档继续保留。默认编排只发布本机端口，公网入口需显式叠加 HTTPS 配置。

## 1. 交付形态

| 服务 | 用途 | 可访问范围 |
|---|---|---|
| web | Nginx 托管带版本号的前端资源，代理同源 `/api/` | 回环 8080 为玩家预检，回环 8081 供运维。可选公网 80 跳转至 443 |
| api | 单个 Node 24、Fastify 实例，SQLite 使用 WAL | 仅在容器网络内监听 8787，无宿主机端口映射 |
| backup | 复用 API 镜像，独立执行一致性快照 | 禁用网络，和 api 共享测试数据卷 |

玩家访问路径为浏览器 → Nginx → API。账号锁与限频状态在进程内，保持一个 API 副本。Compose 项目名为 `daidan-playtest`，卷名默认 `daidan-playtest_sgw-data`。与旧项目 `super-holy-grail-war` 的卷分开。更改项目名前核对卷名，避免把空卷当作数据丢失。测试请使用独立域名、独立密钥和独立数据库。

## 2. 文件清单

- [Dockerfile](../Dockerfile)、[默认编排](../docker-compose.yml) 和 [HTTPS 叠加配置](../docker-compose.https.yml) 定义交付件。
- [Nginx 入口](../deploy/nginx.conf)、[玩家路由限制](../deploy/player.inc)、[共享站点配置](../deploy/site.inc)和 [HTTPS 模板](../deploy/https.conf.template) 分隔玩家与管理请求。
- [数据库调度](../tools/db-schedule.mjs)、[快照](../tools/db-backup.mjs) 和 [恢复](../tools/db-restore.mjs) 负责备份。发码入口见 [invite-cli.ts](../server/src/invite-cli.ts)。
- [工作流](../.github/workflows/ci.yml) 在独立执行机上检查源码、运行浏览器测试，并使用临时证书验证容器联调。构建分支需要包含新增源码及测试，不要仅复制已跟踪文件的差异。

## 3. 本机预检与注册管理

目标环境建议使用 Docker Engine 25+ 和 Compose v2.24+。下列 shell 命令用于日后预检。首次创建环境文件后先填写独立的 `SGW_JWT_SECRET` 和可收信的 `VITE_CONTACT_EMAIL`。不要把密钥、证书、邀请码或数据库提交到 Git。

```bash
test -e .env || cp .env.example .env
chmod 600 .env
# 在可信终端生成密钥，复制到 .env
openssl rand -hex 48
# 填写环境变量后执行
docker compose config --quiet
docker compose build api web
docker compose up -d --no-build --wait --wait-timeout 150
docker compose ps
curl -fsS http://127.0.0.1:8080/api/health
curl -fsS http://127.0.0.1:8080/api/auth/policy
```

健康检查需返回 `ok=true`。公开测试的注册策略应为 `registration=open` 和 `allowLegacyImport=false`。在隔离测试环境用用户名和口令走完注册、建档、首包、编队、首战、换设备登录和注销。旧账号直接登录，核对原存档仍可读取。

### 切换注册方式与运营

从邀请制升级时，请在部署新版 API 的同时将 `.env` 中的 `SGW_REGISTRATION` 显式改为 `open`。保留原密钥、项目名和数据卷。公开注册期间不校验或消耗邀请码，既有未使用码按原有效期过期。

如需暂停新注册，设置 `SGW_REGISTRATION=closed`。恢复公开注册用 `open`，恢复邀请制用 `invite`。每次修改后运行 `docker compose up -d --no-build --wait api` 并重新检查 `/api/auth/policy`。已注册玩家在三种模式下均可登录。以下发码命令仅供邀请制使用。

```bash
# 发出 5 个名额。仅在交互终端显示一次，不要重定向到日志
docker compose exec api npm run invites -- issue 5
# 查询有效余量
docker compose exec api npm run invites -- count
```

- 数量按发码批次控制。每批 1 到 500 个，默认有效期 7 天。每码可成功注册一次，失败回滚，注销不返还。存储中仅保存摘要。每次发码前先核对余量。
- 需要永久撤销全部剩余码时才执行 `docker compose exec api npm run invites -- revoke-all`。
- 查看首胜、首件遗物、次日回访和近 30 天前端错误用 `docker compose exec api npm run metrics`，加 `-- --stack` 显示堆栈。指标只含升级到本版本后新建的存档，次日按北京时间计，心跳不算回访。
- 管理 API 默认未注册。需要发奖时才设置 `SGW_ENABLE_ADMIN=1` 并重新创建 API 容器，执行 `docker compose exec api npm run admin:setup -- operator` 交互初始化。通过 SSH 隧道转发宿主机回环 8081，访问 `http://127.0.0.1:8081/admin`。禁止将这个端口映射到公网。操作说明见[运营邮件](../docs/reward-mail.md)。
- 分发前说明开放日期、是否删档、数据保留、反馈渠道和关服规则。测试服拒绝旧档和灰盒起始资源覆盖。测试服存档与其他环境不互通。实名、防沉迷、个人信息与发行要求由运营按实际测试范围核实。

## 4. 环境变量

| 变量 | 含义与默认值 |
|---|---|
| `SGW_JWT_SECRET` | 至少 32 位独立随机密钥，重启保留。只给 API 服务 |
| `VITE_CONTACT_EMAIL` | 必填，进入可公开读取的前端包。调整后重建 web 并验证客服页 |
| `SGW_RELEASE` | 本机默认 local。发版使用唯一版本号，如提交号，保留上一版两种镜像 |
| `SGW_REGISTRATION` | 默认 `open` 直接注册。`closed` 暂停注册，`invite` 仅限凭码注册 |
| `SGW_ENABLE_ADMIN` | 默认 0。容器设为 1 时允许启用管理 API，玩家入口仍拦截管理路径 |
| `SGW_HTTP_PORT`、`SGW_ADMIN_PORT` | 默认 8080 和 8081，只绑定 127.0.0.1 |
| `SGW_PUBLIC_HOST`、`SGW_CERT_DIR` | 仅 HTTPS 叠加配置需要，见第 8 节 |
| `SGW_ACCESS_TOKEN_TTL`、`SGW_REFRESH_TOKEN_TTL` | 秒，默认 900 和 2592000 |

Compose 固定 `NODE_ENV=production`，服务端保留生产环境的同源限制和限流。单独启动 API 时也可用 `SGW_PUBLIC_TEST=1`，需显式指定独立的 `SGW_DB_PATH`。生产拒绝旧档，开发灰盒的 `SGW_NO_LEGACY_IMPORT` 仍保留其建新档语义。测试端每个来源每分钟最多 30 次注册与登录尝试，另有账号失败限制。仅当 API 只可经受控 Nginx 访问且入口会重写转发头时使用 `SGW_BEHIND_PROXY=1`。默认按直连 Nginx 设计，上游另有负载均衡时须配置可信来源并重新验证限流。

Docker 前端使用 `VITE_PUBLIC_TEST=1`，忽略本地服务地址覆盖，`VITE_API_BASE` 留空。测试服使用同源策略。开发版可在登录页和设置页选择后端 origin，地址不含 `/api`。

## 5. 数据持久化

- 库文件：命名卷 `sgw-data` → 容器内 `/data/app.db`（WAL 模式，伴生 `-wal` / `-shm`）。
- **备份也落在同一卷内**：`/data/backups/app-<时间戳>.db`
  （`SGW_BACKUP_DIR` 可改；未设置时默认 `<库所在目录>/backups`）。
- 迁移时先做一致性快照，用异地副本在新卷停服恢复。
- ⚠ 卷丢失 = 全部玩家进度丢失 → **必须做异地备份**（见 §6）。

---

## 6. 备份与恢复（已实测）

### 6.1 备份

Compose 的 backup 进程在没有快照时立即执行，随后每 6 小时对数据库执行一次 VACUUM INTO。临时快照通过 quick_check 后才发布。重启时沿用最近快照时间，过期超过 5 分钟后健康检查失败。独立设置主机磁盘、备份超期、HTTP 5xx、证书到期监控，并把完整快照加密复制到异地。本机调度不包含异地复制和外部告警。

发版前仍需手动执行一次快照。

```bash
docker compose exec api node tools/db-backup.mjs
# 或本地：npm run db:backup
```

用 SQLite 的 `VACUUM INTO` 而不是直接复制文件：
库开着 WAL，直接复制会**漏掉还在 WAL 里没落盘的事务**，复制过程中有写入还会得到撕裂的文件；
`VACUUM INTO` 走 SQLite 自己的备份流程，产出**一致性单文件快照**（无 WAL 伴随文件）。

输出会打印各表行数，便于肉眼核对：

```
[backup] 已备份到：/data/backups/app-20261118-183412.db
[backup] 体积：60.0 KB
[backup]   users: 1 行
[backup]   sessions: 1 行
[backup]   saves: 1 行
[backup]   action_log: 9 行
[backup]   user_flags: 0 行
[backup]   relic_instances: 3 行
```

默认保留最近 7 份（`--keep N` 可调），旧的按时间序清理。

### 6.2 恢复

```bash
docker compose exec api node tools/db-restore.mjs --list       # 先看有哪些备份
docker compose stop web backup api                            # 先停止流量、调度和写入
docker compose run --rm --no-deps api node tools/db-restore.mjs \
  --from /data/backups/app-20261118-183412.db
docker compose start api
# 回滚前已用的邀请码可能恢复为有效。核实后撤销剩余旧码并重新按需发放
docker compose exec api npm run invites -- revoke-all
docker compose start backup web
```

恢复脚本按顺序做四件事：

1. **校验备份**：必须含 `users` / `saves` 表且能打开 → 坏文件不会被盖上去；
2. **旧库另存**为 `<库>.before-restore` → 恢复步骤本身出错也能回退；
3. **覆盖 + 删除 `-wal` / `-shm`** → WAL 里可能还留着恢复前的事务帧，
   只覆盖 `.db` 而留着旧 WAL，SQLite 启动时会把旧 WAL 重放回新库；
4. **自检**：重新打开库，打印行数。

> ⚠ 恢复必须在**停服**状态下做。运行中的进程持有 WAL 与文件句柄，
> 覆盖库文件会让它继续往旧 WAL 里写，恢复出来的数据与运行态不一致。

### 6.3 演练记录（2026-11-18，本机实测）

演练脚本：注册账号 A → 建档 → 十连 → 编队 6 人 → 等待挂机账本积累 → 推征（产出遗物）
→ 备份 → **备份之后**再注册账号 B → 停服 → 恢复 → 重启 → 校验。

| 步骤 | 结果 |
|---|---|
| 备份时库里有什么 | `users 1` · `sessions 1` · `saves 1` · `action_log 9` · `relic_instances 3` |
| 恢复 | 成功；`-wal` / `-shm` 已清理；旧库留成 `.before-restore` |
| 恢复后登录 A | `200` —— 恢复点之前的数据完好 |
| 恢复后登录 B | `401` —— 恢复点之后的账号被回滚 |
| 恢复后仓库遗物数 | `3`（与备份时一致） |

结论：**恢复点之后的数据被回滚，恢复点之前的数据完好**。

**2026-12-21 本地复验**　[自动化恢复演练](../tests/unit/server/db-schedule.test.ts)覆盖 v5 旧库升级、在线快照、重复调度、快照过期、停服恢复、账号与存档复查、SQLite 完整性检查和清空未使用邀请码。演练使用临时库，异地副本和目标容器仍需另验。

### 6.4 备份策略建议

| 频率 | 做法 |
|---|---|
| 每 6 小时 | Compose backup 自动调度，发版前另行备份 |
| 每天 | 把 `/data/backups` 里的最新一份**同步到异地**（对象存储 / 另一台机器） |
| 保留 | 卷内 7 份 + 异地 30 天 |

---

## 7. 回滚

每版将 `SGW_RELEASE` 设为独立标签，保留前一版镜像和对应 Compose 文件。先核实旧版兼容当前数据库版本与注册策略。回滚到不支持公开注册的旧版时，将 `SGW_REGISTRATION` 一并恢复为原来的 `invite` 或 `closed`，再用旧版编排和镜像标签执行 `docker compose up -d --no-build --wait`。切回旧代码不自动回退数据。恢复数据库将丢失选定时间点之后的账号和进度，需要单独决定。恢复会回退邀请码、会话与运营记录，恢复后先闭服核对再开放入口。

## 8. HTTPS

默认没有任何公网端口。获准开放前，先做好域名解析并备妥有效证书。用宿主机 ACME 客户端或证书服务管理续期，建议 DNS 验证。设置 `SGW_PUBLIC_HOST` 为小写域名，不带协议和端口。将 `SGW_CERT_DIR` 指向只包含 `fullchain.pem` 和 `privkey.pem` 的独立绝对路径，不能依赖目录外的符号链接。该目录只读挂载到 Web 容器，禁止放入构建目录。

```bash
# 后续运维统一带上相同的两份配置，避免重建时丢失 HTTPS
export COMPOSE_FILE=docker-compose.yml:docker-compose.https.yml
docker compose config --quiet
docker compose up -d --no-build --wait
docker compose exec web nginx -t
# 证书更新后先校验配置，再平滑重载
docker compose exec web nginx -t && docker compose exec web nginx -s reload
```

只对玩家开放 80 和 443，80 返回 308。核实 HTTPS 的首页、登录和读写链路，玩家侧 `/admin` 与 `/api/admin/overview` 均应为 404。8080、8081、8787 以及开发端口均不可从外网访问。验证注册、登录、邮件和存档后再扩大测试范围。

发版后执行 `bash deploy/check-entry.sh https://你的测试域名` 验证已有浏览器的刷新路径。离线打包可能保留相同的文件时间，两版首页也可能恰好一样长。首页应始终返回 `200` 和 `no-store`，带内容哈希的脚本仍应长期缓存。再对照新构建的 `dist/index.html` 核实脚本文件名。

## 9. 扩容边界

当前形态（单实例 + SQLite）的硬边界：

| 指标 | 现状 | 说明 |
|---|---|---|
| 并发连接 | 容量尚待目标机压测 | 每个可见的在线页面每 5 秒发一次心跳，另有业务请求 |
| 写吞吐 | 单进程串行处理写入 | 发版前测注册、首战、领奖和备份并行时的 p95 耗时与错误率 |
| 多实例 | 当前架构不支持 | 扩容前需处理共享锁、限频与持久化一致性 |

公开测试期间重点关注注册量、登录失败、动作重复结算、存档错误、异常掉线、磁盘和备份年龄。出现连续写入失败时暂停注册并排查。

---

## 10. 浏览器兼容实测

### 10.1 工具

```bash
npm run build
npm run preview -- --port 4188 --host 127.0.0.1     # 隔离预览服务
node --no-warnings server/src/index.ts --host 127.0.0.1 --port 8791 --db <临时库>
npx tsx tools/capture/screenshot.ts --compat --api http://127.0.0.1:8791 \
  --url http://127.0.0.1:4188 --route /temple
```

- 工具复用截图工具的 **origin 守卫 + 隔离 context**，只访问 `127.0.0.1:4188`；
- 每个配置**单独注册一个账号**（refresh token 一次性轮换，不能复用），
  并先 `save.create` + 十连 → 测到的是**有进度的真实首屏**，不是空壳；
- 报告落 `artifacts/baselines/browser-compat.json`。

### 10.2 实测结果（2026-11-18，本机实测）

| 配置 | 阶段 | FCP | LCP | 传输 | 渲染 | 脚本错误 |
|---|---|---|---|---|---|---|
| 低端 Android（4× CPU 降速 + 4G 限速） | 登录页 | 1,140 ms | 1,140 ms | 95.2 KB | 正常 | 0 |
| 低端 Android（4× CPU 降速 + 4G 限速） | 登录后首页 | 1,632 ms | 1,632 ms | 95.4 KB | 正常 | 0 |
| 微信内置浏览器（Android X5/Chromium + 4G） | 登录页 | 1,092 ms | 1,092 ms | 95.2 KB | 正常 | 0 |
| 微信内置浏览器（Android X5/Chromium + 4G） | 登录后首页 | 1,500 ms | 1,500 ms | 95.4 KB | 正常 | 0 |
| Safari 引擎（WebKit） | 登录页 | 112 ms | 112 ms | 95.2 KB | 正常 | 0 |
| Safari 引擎（WebKit） | 登录后首页 | 162 ms | 216 ms | 535.2 KB | 正常 | 0 |

**读法**：

- **传输体积是未压缩值**（vite preview 不开 gzip）。nginx 上线后 JS 部分
  从 91.8 KB 压到约 **55 KB**（`index.js` gzip 55.09 kB）。
- **WebKit 未限速**（Playwright 只对 Chromium 提供 CDP 限速），
  所以它那一列只证明**引擎兼容性**，不代表弱网表现。
- Safari 首页传输 535 KB 是因为加载了英灵立绘（`public/heroes/*.svg`），
  这些图走 nginx 的 30 天缓存。

### 10.3 真机补测清单（工具覆盖不到的部分）

| 项 | 怎么看 |
|---|---|
| 微信 iOS（WKWebView） | 用微信打开链接 → 确认能登录、能抽卡、分享不崩 |
| 微信 Android（X5） | 同上 |
| 低端安卓真机（2 GB 内存） | 首屏是否卡顿、滚动是否掉帧 |
| 4G / 弱网 | 弱网下登录是否给得出明确提示（不是白屏） |
| iOS Safari 地址栏折叠 | 布局是否被视口高度变化裁掉 |

---

## 11. 上线前人工验证清单

- [ ] 容器联调通过，HTTPS 证书和续期正常，公网访问管理页面和管理 API 均返回 404
- [ ] 新玩家无需邀请码可注册，老玩家能继续原存档，暂停注册不影响登录
- [ ] 备份超期告警可达，独立环境恢复异地副本后能登录、读档
- [ ] 压测覆盖实际峰值并发和冷启动，记录目标机上接口延迟和失败率

已有 E2E 覆盖（`npm run test:e2e` 会跑）：

| 验证项 | 用例 |
|---|---|
| 注册 | `tests/e2e/login.spec.ts` 「注册后自动进入游戏并出现首启引导」 |
| 跨设备同步 | `tests/e2e/login.spec.ts` 「另一台设备用同一账号登录能看到同样的云端进度」 |
| 断网重连 | `tests/e2e/authority.spec.ts` 「服务端不可达 → 能看进度，不能操作」（含重连后重新拉权威档） |
| 注销 | `tests/e2e/login.spec.ts` 「设置页可以注销账号，注销后回到登录页」 |

**仍需人工确认**（无法自动化）：

- [ ] `SGW_JWT_SECRET` 已是 32+ 位随机串，且不在版本库里
- [ ] `VITE_CONTACT_EMAIL` 已填真实客服邮箱（合规页页脚展示它）
- [ ] 概率公示的**生效日期**与实际发版一致（`src/content/compliance/index.ts` 的 `RATES_PUBLICATION`）
- [ ] 用户协议与隐私披露已由法务/运营过目
- [ ] HTTPS 证书已签发并配置自动续期
- [ ] 备份定时任务已配置，且**异地**副本已验证过一次恢复
- [ ] 客服邮箱能收到玩家来信（运营流程）

---

## 12. 已知限制

1. **容器尚待验证**。本机没有 Docker，已配置 CI 临时证书联调，发布前须确认该任务成功。
2. **WebKit 未限速**：Playwright 不给 WebKit 提供 CDP 限速，Safari 那列只反映引擎兼容性。
3. **真机未实测**：微信内置浏览器与低端安卓真机需要人工补测（清单见 §10.3）。
4. **单实例**：不支持多副本，扩容路径见 §9。
5. **账号找回未实现自助流程**：当前版本只能通过客服邮箱人工核实处理
   （合规页已如实说明，不要在对外材料里写成「自助找回」）。
