# 《待旦》资源清点与公网试玩评估

> **后续执行记录**　此文保留清理前的审查基线。旧结晶图、72 张占位卡面、4 张重复截图和 28 份过期日志已经清理。邀请注册、新档隔离、HTTPS 配置和备份调度已经实现。当前操作步骤以[试玩部署手册](deploy.md)为准，尚未部署到公网。

2026-12-21 · 基于本地工作区（HEAD `96df388` 加未提交改动）· 假设首轮为小规模、免费、定向邀请，使用全新独立测试服。

**建议先部署到有访问控制的预发布环境，验收后分批发邀请。** 玩家端和后端能构建并通过抽测。当前默认部署只提供 HTTP，公开注册和后台入口还需要访问控制。清理素材可以单独进行，无需等清理结束再准备测试服。

## 1. 清理顺序

|范围|实测|建议|
|---|---:|---|
|旧结晶图标（已清理）|7,564 字节|可移除。资源键 `crystals` 现在由 [resourceIconPath](../src/core/config/art.ts) 解析为 [rift-crystal.webp](../public/resources/rift-crystal.webp)，[单测](../tests/unit/art.test.ts)和[招募页测试](../tests/e2e/smoke.spec.ts)都指定新图。|
|[英灵头像目录](../public/portraits/) 中现有的 72 张 SVG|161,890 字节|可从当前发布包排除。72 名英灵均经 `portraitPath` 返回 WebP，全部通过图像校验。保留 SVG 生成能力和未登记英灵的回退路径。要从仓库删除，先让[生成脚本](../tools/placeholder/generate.ts)只给缺卡面的英灵写 SVG，否则下次运行会全量生成。不可按扩展名全局删。|
|[美术预览](art-preview/) 内 4 对相同截图|每对保留 1 张可省 818,345 字节|逐对核对验收目的，见下表。需要展示不同状态的应重拍。|
|其余预览、[邮件原型](ops-preview/README.md)|两目录合计约 232.11 MiB，含上述截图|优先排除出 Docker 构建上下文。预览中 22 段 WebM 约 105.04 MiB，多数被[战斗设计稿](hd2d-battle-design.md)引用。邮件原型仍由[决策记录](../docs/adr/0002-reward-mail.md)引用。按版本归档并维护链接。|
|根目录及 `artifacts/` 的 28 份日志|约 0.61 MiB|保留最近一次失败记录和有复盘价值的原始依据，其他历史日志可移除。|
|`dist/`、`node_modules/`|约 45.95 / 239.99 MiB|均已被 Git 忽略，停用本地预览或开发进程后可按需重建。常规开发无需移除依赖。|
|`tools/artgen/out/`、`tools/artgen/local-out/`|约 1.51 / 3.84 MiB|含批次回执、对照图、任务信息和截图用 SQLite。先确认未运行、无续跑或溯源需要再归档。数据库和伴生文件整组保护。|

### 重复截图

以下文件都在 `artifacts/art-preview/`，同一行的两个文件 SHA-256 与文件大小相同。截图工具按场景生成文件名，合并前应检查 [screenshot.ts](../tools/capture/screenshot.ts) 对应流程。

|截图 A|截图 B|单份字节数|
|---|---|---:|
|[relic-360-equipped.png](art-preview/relic-360-equipped.png)|relic-360-set.png（已清理）|223,680|
|[relic-daily-quota.png](art-preview/relic-daily-quota.png)|relic-pity.png（已清理）|192,533|
|[relic-equipped.png](art-preview/relic-equipped.png)|relic-set.png（已清理）|212,702|
|[relic-forge.png](art-preview/relic-forge.png)|relic-set-progress.png（已清理）|189,430|

其中每日额度在仓库，保底进度在 [套装与保底页](../src/presentation/views/RelicSetsView.vue)。当前脚本在回到 `/#/forge` 拍完额度后直接等待保底行，建议重拍前补回 `/#/forge/sets` 导航并等待目标行可见。以上为静态检查，未复跑遗物截图场景。

### 清理边界

- [public](../public/) 共 590 个文件，44.52 MiB。按 [art.ts](../src/core/config/art.ts) 和角色、敌人、遗物、副本配置枚举得到 517 条不同的素材路径，缺失 0，文件内容完全重复 0。其余 73 个文件合计 169,454 字节，约 165.5 KiB。原构建把 590 个文件原样复制到输出目录。排除 73 个后，构建目录从 673 个文件降到 600 个，约 45.95 → 45.79 MiB。未被请求的文件通常不影响首屏流量。
- 保留 338 个战斗资源（39.57 MiB）、30 张敌人 SVG、60 张遗物图和 15 张当前资源图。[战斗场景](../src/presentation/utils/gate-scene.ts)按关卡、名册、实际出招与胜利状态加载，单次游玩无法覆盖全套。首战提速应优先实测弱网请求、贴图解码和内存峰值。
- [旧存档冲突逻辑](../src/core/save/conflict.ts)未进入前端构建图，源码检索仅见[旧单测](../tests/unit/save-conflict.test.ts)引用。可与对应测试另案复核退役，保留服务端串行化、幂等与旧档迁移。支付、广告、分享适配器属于项目预留接口，暂留。
- 保留 `server/data/`、备份、密钥、未提交改动和数值基线。不要用全仓清理命令。预览清理只减少当前工作树内容，Git 历史体积不会随之消失。

## 2. 公网试玩前必须处理的事项

建议先用一台 Linux 主机、Docker Compose、独立测试域名和持久化 SSD。可从 2 vCPU、4 GB 内存、40 GB SSD 做小规模验证，实际容量以目标机器压测为准。域名由可信入口终止 TLS，再转发到 Web 容器。Nginx 托管静态资源并把同源 `/api/` 交给单个 Node 24 + Fastify 实例，SQLite 写到独立命名卷。按账号的锁保存在进程内，先保持一个 API 副本。

|顺序|审查发现|实施与验收|
|---|---|---|
|1 · 选定发布版本|审查开始时有 25 处已跟踪修改和 12 个未跟踪文件。当前视图与数值工具已引用未跟踪的新源码。|把 `expedition-guide.ts`、`ExpeditionTip.vue`、`relic-stat.ts`、`tutorial-done.ts` 和相应测试随本次改动纳入候选版本。不要只传 Git diff。用干净检出跑 [CI](../.github/workflows/ci.yml)，记录提交号和两个镜像的版本，保留上一版。|
|2 · 构建隔离|[.dockerignore](../.dockerignore) 已排除主库和 `tools/artgen/out/`，未排除 `artifacts/` 和 `tools/artgen/local-out/`。开发机后一个目录实有 `capture.db` 及 WAL、SHM。|补齐这两条排除规则，再防御性排除 `**/*.db*` 和备份目录。开发机这两目录去掉日志后约 237 MiB 可不送入构建。核实构建上下文不含数据库、备份、私钥。本次干净前端构建已验证不依赖这两个目录。最终 Web 镜像只复制 dist 和站点配置。|
|3 · HTTPS 与端口|[Compose](../docker-compose.yml) 默认将宿主机 80 发布至所有接口，[Nginx](../deploy/nginx.conf) 的 TLS 段为注释。|域名解析、证书自动续期、HTTP 跳转 HTTPS。若 TLS 在宿主机终止，Web 仅绑定 `127.0.0.1:8080:80`。只给玩家开放 HTTPS 和必要的跳转端口，运维入口限来源。禁止直通 5173、4173、8787、数据库或备份。|
|4 · 账号和管理权限|[注册接口](../server/src/routes/auth.ts)可直接注册，没有邀请名单校验。[管理页](../src/presentation/entry.ts)和[管理 API](../server/src/routes/admin.ts)已有独立鉴权，默认反代仍可公开到达。|首轮用接入网关限制整站访问，覆盖玩家 API，或在服务端校验邀请资格。封闭 `/admin`、`/admin/` 和 `/api/admin/`，运营经 VPN 或单独白名单访问。不用后台时直接拒绝。使用时按[邮件手册](../docs/reward-mail.md)在 API 容器交互初始化，禁止给普通玩家运营权限。|
|5 · 密钥和请求来源|生产会拒绝示例密钥。[配置](../server/src/config.ts)将空的 `SGW_CORS_ORIGINS` 回退到本地开发地址。[Fastify](../server/src/app.ts) 未配置可信代理，限流读取 `req.ip`。|为测试服单独生成高熵 `SGW_JWT_SECRET`，妥善保存，重启保持不变。保留 `VITE_API_BASE` 为空，显式配置 HTTPS 测试站 origin。入口层限制注册、登录和接口总量。如后端要按源 IP 限流，仅信任明确的反代地址，并由入口覆盖客户端转发头。用两个不同来源核对限流不会互相干扰。|
|6 · 新号公平性|无云档账号默认可导入一次旧档。[导入限制](../src/core/config/save-import.ts)校验结构和范围，无法证明资产来源。|若统一从新号开始，在测试服 Compose 的 `api.environment` 显式传 `SGW_NO_LEGACY_IMPORT: "1"`。仅写到宿主机 .env 不生效。当前开关会将导入转成建新档，须同步隐藏导入入口、说明新档规则并避免误标旧档已迁移。需要继承进度时另行审批迁移。勿开 `SGW_START_CRYSTALS`。|
|7 · 客服与告知|[合规文案](../src/content/compliance/index.ts)通过构建变量取邮箱。[Dockerfile](../Dockerfile) 和 Compose 的 Web 构建只传了 `VITE_API_BASE`，.env 已排除。|把 `VITE_CONTACT_EMAIL` 传入 `web.build.args`，在 web-build 阶段用 ARG / ENV 交给 Vite，重新构建并在合规页验证真实邮箱能收信。核对概率公示 v1、生效日 2026-11-18 与现行卡包规则，核实隐私披露、日志和备份保留期限、投诉找回流程。|
|8 · 玩家数据与恢复|[备份脚本](../tools/db-backup.mjs)用 `VACUUM INTO` 生成一致快照，默认保留 7 份，和主库共卷。Compose 未编排定时和异地任务。|测试服使用单独域名、密钥和空卷，避免共享开发数据库。按可接受的丢档时间安排定时快照和发版前快照，加密转存异地并监控备份年龄。从异地副本在隔离环境跑一次[停服恢复](../tools/db-restore.mjs)。保留卷，不直接复制运行中的 DB，不使用 `down -v`。|

**测试范围及合规**　发邀请前明确测试地区、人数、是否删档、关服日期、反馈渠道和补偿规则。若面向中国大陆玩家，先让运营及法务按实际开放方式核实网络游戏出版审批与测试适用条件、接入地 ICP 手续、实名防沉迷、未成年人和个人信息保护、美术素材授权。当前游戏使用自设账号口令，展示 16+ 提示，未见实名防沉迷接入。免费、限量或删档本身不能作为合规结论。本报告只评估工程准备情况。

## 3. 候选版本验收

按 [部署手册](deploy.md) 操作，并先处理上表缺口。建议在受控环境按顺序验证。

- [ ] 在干净检出上跑 `npm ci`、`npm run check` 和全量 `npm run test:e2e -- --workers=1`。E2E 使用独立空库、隔离端口，保留依赖旧档造数据的测试环境，另用实际试玩配置验收新号。
- [ ] 在目标 Linux 机器执行 `docker compose config --quiet` 和 `docker compose up -d --build`，检查 `docker compose ps`。CI 当前只构建镜像，不能替代容器联调。使用 HTTPS 实际访问首页和 `/api/health`，检查未获邀请者无法注册、玩家无法访问管理接口。
- [ ] 在没有本地后端覆盖值的新浏览器里注册、建档、抽首包、编队、通关、挂机领取、跨设备登录、断网重连和注销。重启服务后复查云档、邮件与奖励，断网重试只扣一次费。健康接口只返回存活状态，另测真实写入。
- [ ] 按[真机清单](device-launch-checklist.md)复测微信 iOS、Android 和低端机弱网。重点看冷启动、首次战斗、切后台恢复、返回键、音频与安全区。LAN 二维码仅适用于原局域网，发给玩家前换成 HTTPS 入口。
- [ ] 在独立环境按预计峰值压测注册、登录、心跳、战斗、邮箱和备份并行。每个活跃前台页面约 5 秒一次心跳，100 个页面平均约 20 次心跳/秒，另有业务请求。记录接口 p95、错误率、SQLite 写入耗时、内存、磁盘和备份结果。先小批放量，有持续写入失败或重复扣费即暂停新增并排查。
- [ ] 演练前后端一起回滚到指定旧镜像，先核对数据库版本兼容。重新构建同一份代码不会自动回到旧版。数据恢复独立决策，明确恢复点后的玩家进度损失并告知玩家。

## 4. 本次实测记录

审查在 Windows、Node 24.13.0 的临时副本完成，未访问玩家使用的开发站，未连接现有玩家库。测试结束前比对了源码、测试、工具和素材，和工作区对应文件内容一致。未删除项目文件、修改服务配置或发布公网服务。

|项目|结果及边界|
|---|---|
|完整素材和排除 73 项的两个副本|两轮 `npm run check` 均通过，每轮含配置校验、禁用词检查、105 个单测文件共 1,469 项测试、类型检查、生产构建。另跑卡面校验，72/72 通过。|
|移除候选项后的浏览器抽测|移动端 Chromium 模拟，隔离临时库，禁用复用已有服务。98/98 通过。覆盖权威存档 7、战斗回放 37、登录 9、邮件 3、基础流程 26、新手教学 16。全部可发现用例 315 项，本次未全跑。|
|构建及邮箱对照|另在无预览目录和生图输出的目录按锁文件离线安装并构建成功。无邮箱构建产物回退到缺省提示，显式注入的测试邮箱在另一份构建中可查。没有验证实际客服邮箱收发。|
|SQLite 恢复演练|按 API 文件范围只安装生产依赖，使用全新临时库。注册 A、建档并读档 → 运行时备份 → 注册 B → 关闭应用和数据库 → 恢复并重新打开 → A 登录、钱包和关卡一致，B 登录返回 401，SQLite 完整性检查通过。未使用真实玩家数据。|
|仍待目标环境验证|本机未找到 Docker，未实测 Linux 容器、反向代理、TLS、异地恢复和公网承载量。未做本轮真机测试、核对线上配置或审定发行资质。|

## 附录　可复核的预览归档清单

审查时在项目说明、源代码、测试和工具等 469 个文本文件中按完整文件名检索，未直接命中的已跟踪预览共 113 个，约 39.17 MiB。包含上方 4 对相同截图，不能重复计入节省量。拼接文件名的截图脚本、外部评审记录和风格参考图可能仍需这些素材。以下只供归档核对，不建议批量删除。未跟踪的 3 张阵位卡牌预览没有列入。

<details>
<summary>按文件名前缀展开 113 个候选，均位于 artifacts/art-preview/</summary>

**backpack**　15 个，3.29 MiB

[backpack-dungeon-enhance.png](art-preview/backpack-dungeon-enhance.png) · [backpack-dungeon.png](art-preview/backpack-dungeon.png) · [backpack-expBook.png](art-preview/backpack-expBook.png) · [backpack-one-screen-360x640-expBook.png](art-preview/backpack-one-screen-360x640-expBook.png) · [backpack-one-screen-360x640-relic-detail.png](art-preview/backpack-one-screen-360x640-relic-detail.png) · [backpack-one-screen-360x640-relicStone.png](art-preview/backpack-one-screen-360x640-relicStone.png) · [backpack-one-screen-360x640-relics.png](art-preview/backpack-one-screen-360x640-relics.png) · [backpack-one-screen-360x640-sets.png](art-preview/backpack-one-screen-360x640-sets.png) · [backpack-one-screen-360x640-shards.png](art-preview/backpack-one-screen-360x640-shards.png) · [backpack-one-screen-360x640-skillMat.png](art-preview/backpack-one-screen-360x640-skillMat.png) · [backpack-one-screen.png](art-preview/backpack-one-screen.png) · [backpack-relicStone.png](art-preview/backpack-relicStone.png) · [backpack-shards.png](art-preview/backpack-shards.png) · [backpack-skillMat-fire.png](art-preview/backpack-skillMat-fire.png) · [backpack-skillMat.png](art-preview/backpack-skillMat.png)

**battle**　9 个，2.35 MiB

[battle-boss-result.png](art-preview/battle-boss-result.png) · [battle-boss.png](art-preview/battle-boss.png) · [battle-charge-360x800-full.png](art-preview/battle-charge-360x800-full.png) · [battle-charge-360x800.png](art-preview/battle-charge-360x800.png) · [battle-final-result.png](art-preview/battle-final-result.png) · [battle-final.png](art-preview/battle-final.png) · [battle-result.png](art-preview/battle-result.png) · [battle-stage-result.png](art-preview/battle-stage-result.png) · [battle-stage.png](art-preview/battle-stage.png)

**chapter**　4 个，0.75 MiB

[chapter-route-360x640.png](art-preview/chapter-route-360x640.png) · [chapter-route-430x932.png](art-preview/chapter-route-430x932.png) · [chapter-route-expedition-360x640.png](art-preview/chapter-route-expedition-360x640.png) · [chapter-route-expedition-430x932.png](art-preview/chapter-route-expedition-430x932.png)

**codex**　1 个，0.61 MiB

[codex-all-72.png](art-preview/codex-all-72.png)

**compliance**　2 个，0.55 MiB

[compliance-bottom.png](art-preview/compliance-bottom.png) · [compliance.png](art-preview/compliance.png)

**dungeon**　1 个，0.27 MiB

[dungeon-result.png](art-preview/dungeon-result.png)

**element**　3 个，6.39 MiB

[element-compare.webp](art-preview/element-compare.webp) · [element-water-sound.webm](art-preview/element-water-sound.webm) · [element-water.png](art-preview/element-water.png)

**expedition**　2 个，0.30 MiB

[expedition-one-screen-360x640.png](art-preview/expedition-one-screen-360x640.png) · [expedition-one-screen.png](art-preview/expedition-one-screen.png)

**formation**　3 个，0.69 MiB

[formation-one-screen-360x640-bond.png](art-preview/formation-one-screen-360x640-bond.png) · [formation-one-screen-360x640-picker.png](art-preview/formation-one-screen-360x640-picker.png) · [formation-one-screen-360x640-preset.png](art-preview/formation-one-screen-360x640-preset.png)

**gacha**　6 个，4.02 MiB

[gacha-result-3x4.png](art-preview/gacha-result-3x4.png) · [gacha-reveal-cards.png](art-preview/gacha-reveal-cards.png) · [gacha-reveal-flash.png](art-preview/gacha-reveal-flash.png) · [gacha-reveal-foil.png](art-preview/gacha-reveal-foil.png) · [gacha-reveal-pack.png](art-preview/gacha-reveal-pack.png) · [gacha-reveal-tear.png](art-preview/gacha-reveal-tear.png)

**guide**　4 个，0.93 MiB

[guide-pending-entry-360x640.png](art-preview/guide-pending-entry-360x640.png) · [guide-pending-entry-430x932.png](art-preview/guide-pending-entry-430x932.png) · [guide-pending-sheet-360x640.png](art-preview/guide-pending-sheet-360x640.png) · [guide-pending-sheet-430x932.png](art-preview/guide-pending-sheet-430x932.png)

**hero**　3 个，0.65 MiB

[hero-detail-360x800-full.png](art-preview/hero-detail-360x800-full.png) · [hero-detail-360x800-stats.png](art-preview/hero-detail-360x800-stats.png) · [hero-detail-360x800.png](art-preview/hero-detail-360x800.png)

**ladder**　1 个，0.18 MiB

[ladder-tiers.png](art-preview/ladder-tiers.png)

**mail**　2 个，0.83 MiB

[mail-admin-live.png](art-preview/mail-admin-live.png) · [mail-live.png](art-preview/mail-live.png)

**p20**　2 个，1.65 MiB

[p20-road.png](art-preview/p20-road.png) · [p20-stars.png](art-preview/p20-stars.png)

**p21**　7 个，5.03 MiB

[p21-bag-fit.png](art-preview/p21-bag-fit.png) · [p21-bag-relics.png](art-preview/p21-bag-relics.png) · [p21-camp-profile.png](art-preview/p21-camp-profile.png) · [p21-camp-ultimate.png](art-preview/p21-camp-ultimate.png) · [p21-camp.png](art-preview/p21-camp.png) · [p21-formation-card.png](art-preview/p21-formation-card.png) · [p21-formation.png](art-preview/p21-formation.png)

**relic**　19 个，3.32 MiB

[relic-360-equipped.png](art-preview/relic-360-equipped.png) · [relic-360-forge.png](art-preview/relic-360-forge.png) · [relic-360-resource.png](art-preview/relic-360-resource.png) · relic-360-set.png（已清理） · [relic-360-upgrade.png](art-preview/relic-360-upgrade.png) · [relic-360.png](art-preview/relic-360.png) · [relic-cleanup-360x640-confirm.png](art-preview/relic-cleanup-360x640-confirm.png) · [relic-cleanup-360x640-filter.png](art-preview/relic-cleanup-360x640-filter.png) · [relic-cleanup-360x640-preview.png](art-preview/relic-cleanup-360x640-preview.png) · [relic-cleanup-360x640-rarity.png](art-preview/relic-cleanup-360x640-rarity.png) · [relic-daily-quota.png](art-preview/relic-daily-quota.png) · [relic-dungeon-relic.png](art-preview/relic-dungeon-relic.png) · [relic-equipped.png](art-preview/relic-equipped.png) · [relic-forge.png](art-preview/relic-forge.png) · [relic-idle-relic.png](art-preview/relic-idle-relic.png) · relic-pity.png（已清理） · [relic-resource.png](art-preview/relic-resource.png) · relic-set-progress.png（已清理） · relic-set.png（已清理）

**stages**　4 个，0.66 MiB

[stages-one-screen-360x640-browse.png](art-preview/stages-one-screen-360x640-browse.png) · [stages-one-screen-360x640-pick.png](art-preview/stages-one-screen-360x640-pick.png) · [stages-one-screen-430x932-browse.png](art-preview/stages-one-screen-430x932-browse.png) · [stages-one-screen-430x932-pick.png](art-preview/stages-one-screen-430x932-pick.png)

**styleref**　4 个，1.61 MiB

[styleref-xiangyu-cel-card.jpg](art-preview/styleref-xiangyu-cel-card.jpg) · [styleref-xiangyu-cg-avatar.jpg](art-preview/styleref-xiangyu-cg-avatar.jpg) · [styleref-xiangyu-cg-card.jpg](art-preview/styleref-xiangyu-cg-card.jpg) · [styleref-xiangyu-ink-card.jpg](art-preview/styleref-xiangyu-ink-card.jpg)

**temple**　5 个，1.49 MiB

[temple-one-screen-360x640-filter.png](art-preview/temple-one-screen-360x640-filter.png) · [temple-one-screen-360x640-peek.png](art-preview/temple-one-screen-360x640-peek.png) · [temple-one-screen-filter.png](art-preview/temple-one-screen-filter.png) · [temple-one-screen-peek.png](art-preview/temple-one-screen-peek.png) · [temple-one-screen.png](art-preview/temple-one-screen.png)

**tutorial**　16 个，3.60 MiB

[tutorial-module-arena-360x640.png](art-preview/tutorial-module-arena-360x640.png) · [tutorial-module-arena-430x932.png](art-preview/tutorial-module-arena-430x932.png) · [tutorial-module-dungeon-360x640.png](art-preview/tutorial-module-dungeon-360x640.png) · [tutorial-module-dungeon-430x932.png](art-preview/tutorial-module-dungeon-430x932.png) · [tutorial-module-idle-360x640.png](art-preview/tutorial-module-idle-360x640.png) · [tutorial-module-idle-430x932.png](art-preview/tutorial-module-idle-430x932.png) · [tutorial-module-legacy-360x640.png](art-preview/tutorial-module-legacy-360x640.png) · [tutorial-module-legacy-430x932.png](art-preview/tutorial-module-legacy-430x932.png) · [tutorial-module-temple-360x640.png](art-preview/tutorial-module-temple-360x640.png) · [tutorial-module-temple-430x932.png](art-preview/tutorial-module-temple-430x932.png) · [tutorial-opening-1-360x640.png](art-preview/tutorial-opening-1-360x640.png) · [tutorial-opening-1-430x932.png](art-preview/tutorial-opening-1-430x932.png) · [tutorial-opening-2-360x640.png](art-preview/tutorial-opening-2-360x640.png) · [tutorial-opening-2-430x932.png](art-preview/tutorial-opening-2-430x932.png) · [tutorial-opening-3-360x640.png](art-preview/tutorial-opening-3-360x640.png) · [tutorial-opening-3-430x932.png](art-preview/tutorial-opening-3-430x932.png)

</details>
