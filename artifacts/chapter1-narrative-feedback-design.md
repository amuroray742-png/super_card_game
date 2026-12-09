# 《待旦》首章叙事反馈设计稿（节点「断水 / 已通水」）

> 版本：v0.4（实施稿）｜日期：2026-12-07｜状态：**P0–P2 已落地**（呈现位置 = 候选 4）
> 适用范围：第一章「荒原之息」的叙事反馈（节点状态呈现）
> 关联文档：[新手引导细化设计 §5.5](tutorial-design.md#55-开场完成后的首章状态)、[世界观与叙事设计](plan.md#世界观与叙事设计)、[分模块强制引导](plan.md#分模块强制引导)、[工程铁律](../AGENTS.md)、[主线章节配置](../src/core/config/stages.ts)

---

## 0. 文档信息

| 项 | 内容 |
|---|---|
| **文档性质** | **设计稿**。来源是新手引导细化稿 §5.5 留下的那句「地图状态当前尚未实现；本文把它落成确定性表，实施时作为首章叙事反馈的验收口径」。 |
| **本次交付** | **v0.4 已实施（2026-12-07）**：P0 / P1 / P2 全部落地（文件清单与验收结果见 §8.1）。**未改存档版本、未改数值**（状态由 `campaign.clearedStage` 纯派生）。 |
| **效力** | 本文只覆盖「首章叙事反馈」这一件事。世界观、数值、战斗、抽卡概率、引导状态模型仍以 `plan.md` 与 `tutorial-design.md` 为准，本文只引用、不另立一份。 |
| **前置** | §3 的节点↔关卡映射与 §4 的呈现位置**已于 2026-12-04 拍板**（§3.4 / §4.3 / §8.2）。P0 前置「量出 `/stages` 在 360×640 的余量」**已实测完成**（§8.3 口径二）⇒ 结论是**退回候选 4**。 |
| **v0.1 → v0.2** | 见 §0.1。v0.1 的现状核对整体可靠（15 条事实里 13 条复核成立），但有 5 处会直接影响施工的硬问题，本版已全部修订。 |
| **v0.2 → v0.3** | 见 §0.2。P0 前置实测完成：候选 2 在 360×640 的最不利状态下破契约（浏览模式溢出 5px、选关模式溢出 49px）⇒ 呈现位置改为**候选 4**；另登记一条与本稿无关的既有缺口（§8.4）。 |
| **v0.3 → v0.4** | **实施稿**：P0–P2 落地并回填文档；三处实施偏差登记在 §8.5。 |

### 0.1 v0.1 → v0.2 修订记录

| # | v0.1 的问题 | v0.2 的修订 |
|---|---|---|
| **B1** | §4 候选 2 写「该页**没有**一屏契约」 | **事实错误**。`/stages` 同样受零滚动契约约束（§2 事实 16）⇒ 候选 2 与候选 1 是同一类风险，风险分级重写（§4.1 / §4.2），并新增「先量余量」的前置（§8.3 口径二） |
| **B2** | 方案 A / B 都没有章末节点，`plan.md:37`「章末首胜后村子由断水变已通水」会落空 | 新增方案 **E = A + 一个独立章末节点**并拍板（§3.2 / §3.4）；11 个节点的确定性表见 §3.4 |
| **B3** | §5「不要直接复用 `stageWords` 当节点」与候选 A / B 自相矛盾 | §5 改为：路线节点名**取自** `stageWords`（不另写一份词表，铁律 #8），映射由 core 的唯一函数给出并**显式处理轮次**；只有章末节点需要单独登记 |
| **B4** | §7「真实首胜章末首领关后全章状态」不可执行 | 改为「`save.import` 造 `clearedStage = 30` 的前置存档 → 真实挑战第 31 关 → 断言章末节点转态」，并写明胜率定档纪律（铁律 #13） |
| **B5** | 拍板点 6 的回填清单漏了 `plan.md` | 回填清单扩为两处：`tutorial-design.md` §5.5 与 `plan.md:2645-2649`（R1 消歧块） |
| 引用 | 6 处行号 / 出处过期或不精确 | 见 §2.1 与附录 |
| 陷阱 | 未提「第 2 章 `stageWords` 也含『枯井』」 | §2 事实 17 + §5.3：节点表按章隔离，节点 id 带章号 |
| 口径 | 未写「开场完成即反馈」在候选 2 下不成立 | §8.3 口径一：开场期间 `/stages` 被门禁拦 ⇒ 补一条**章末首胜轻提示**（复用 `store.notify`，零新交互） |
| 口径 | 未写「先量余量再定位置」 | §8.3 口径二：P0 出口条件含「量出 `/stages` 在 360×640 的余量」；不足则退候选 4（core 层与呈现位置解耦，P0 不返工） |

### 0.2 v0.2 → v0.3 修订记录

| # | 触发 | 修订 |
|---|---|---|
| **M1** | §8.3 口径二的 P0 前置**实测完成**（`tools/capture/screenshot.ts --stages-one-screen`，360×640 与 430×932 各一组） | 候选 2 **不满足判据**：羁绊行在场时，浏览模式加 28px 节点条溢出 5px、选关模式溢出 49px（阈值 4px）⇒ §4.3 与 §8.2 拍板 2 由「候选 2（前提是余量够）」改为**候选 4** |
| **M2** | 同一次量测 | §8.3 口径二追加**实测数据块**（基线 / ＋羁绊行 / ＋三种厚度节点条 / 最不利组合 × 两个模式） |
| **M3** | 同一次量测发现**既有缺口** | `/stages?pick=main` + 羁绊行在 360×640 下**现状就溢出约 21px**（与本稿无关）⇒ **另立一条**（§8.4）：E2E 量测扩到选关模式 + 修版面 |
| **M4** | 呈现位置改为候选 4 | §7 截图验收不再要求复跑 `--expedition-one-screen` / `--stages-one-screen`（本稿不改这两页）；新增事实 19（实测余量） |

---

## 1. 定位与边界

### 1.1 是什么

把第一章的叙事进展**落到玩家能看见的地方**：首章的若干节点各有「断水 / 已通水」两种状态，状态由主线进度推导，随首胜推进而变化。

它服务于 `plan.md` 的这条口径：手动挑战的首胜打通路线节点，已通关主线的挂机收益对应沿安全路线运回的物资。节点状态就是「路线被打通」这件事的**画面反馈**。

### 1.2 不是什么

| 非目标 | 理由 |
|---|---|
| 不改数值、不改战斗、不改难度锚点 | 叙事反馈不加任何数值；`npm run balance` 的曲线必须不动 |
| 不出美术资产 | 本稿只定呈现位置与状态语义；拍板为**不出美术、用 CSS 画**（§8.2 拍板 3） |
| 不改存档结构、不升存档版本 | 状态由 `campaign.clearedStage` 派生（§5），不需要新字段 |
| **不改关卡名** | 章末首领关名维持「荒原之息·营地外沿 4」；章末**节点**名与关卡名解耦（§3.3 / §8.2 拍板 9）。改关卡名属文案改动，会动既有 E2E 与截图基线 |
| 不做首章之外的 9 章 | 本期只做首章；配置结构按「每章一张」留口（§8.2 拍板 7） |
| 不替代引导层 | 开场三步与 18 条模块教学已完成并提交；本稿不碰 `save.tutorial` |
| 不做运营配置后台 | 节点表是代码里的配置，不做热更 |
| **不做主动推送** | 节点状态只作为**状态**呈现；唯一的例外是章末首胜那一条轻提示（§8.3 口径一） |

---

## 2. 现状核对（v0.3 复核）

| # | 事实 | 证据 | 对设计的影响 |
|---|---|---|---|
| 1 | 地图 UI **不存在**：全仓库搜不到「断水 / 通水」，也没有地图视图 | 全文检索 `断水\|通水` 在 `src/` 下无命中（v0.2 复核：仍无命中） | 呈现层要从零做 |
| 2 | 章末首胜后「地图上的村子由『断水』变为『已通水』」 | `artifacts/plan.md:37` | 状态语义已有出处：二值，断水 → 已通水；**必须有章末节点承载它**（§3.2 方案 E） |
| 3 | 首版呈现 = 章首与关卡短文 + 依据章末首胜更新的地图状态 | `artifacts/plan.md:39` | 地图状态是「首版呈现」的组成部分，不是可选项 |
| 4 | R1 消歧已回填：开场 = 前 3 步；夺回闸口是首章中段；村里通水是章末 | `artifacts/plan.md:2645-2649` | 开场结束（第 1 关首胜）**不等于**章末；中间态必须能表达 |
| 5 | §5.5 的确定性表：第 1 关首胜 ⇒ 营地外沿 / 枯井 / 干渠 转「已通水」；其余 7 个节点属首章中段；全章 10 节点转「已通水」是章末 | `artifacts/tutorial-design.md` §5.5 | 这是本稿的**输入**，也是 §3 矛盾的来源；拍板后要改（§8.2 拍板 6） |
| 6 | 首章 `stageWords` 恰好 10 个词：营地外沿、枯井、干渠、倒伏车辙、荒垒、沙痕、窄堤、侧渠、闸前滩地、渠首外道 | `src/core/config/stages.ts:35` | 10 个路线节点的名字来源（§5） |
| 7 | 每章 **31** 关（30 普通 + 1 章末首领关）；关卡名按 `stageWords[(index - 1) % 10]` 取词，并按 `cycle + 1` 加后缀 | `src/core/config/stages.ts:120-121`（`STAGES_PER_CHAPTER = STAGE.STAGES_PER_CHAPTER + 1`）、`345-379`；`src/core/config/economy.ts:596-599` 是 **30（普通关）**；`src/core/systems/rebirth.ts:37` 的注释同口径 | **词会循环三次** ⇒ 「节点 = 词」与「关卡」不是一对一 |
| 8 | 实测首章关卡名：1 营地外沿／2 枯井／3 干渠／10 渠首外道／11 营地外沿 2／20 渠首外道 2／21 营地外沿 3／30 渠首外道 3／**31 营地外沿 4（章末首领关）** | 打印 `STAGES` 核对（`src/core/config/stages.ts:390`）；v0.2 复核一致，`STAGES.length = 310`，章末首领关 `enemyIds = boss_wasteland` | 第 1 关只对应「营地外沿」一个词；章末首领关的名字落在「营地外沿」这个词的第 4 轮 |
| 9 | `CHAPTERS` 只导出 `id / name / theme / intro / stageCount / bossEnemyId`，**没有节点或地图数据**；`stageWords` 也**没有导出**（只在模块内的 `CHAPTER_SPECS` 里） | `src/core/config/stages.ts:381-388`（v0.2 复核导出字段一致） | 节点定义需要新增配置；复用词表需要一个**只读访问器**（§5.1） |
| 10 | 章首短文**已有呈现**：关卡详情弹窗里显示 `chapter.intro`；`theme` 未被表现层使用 | `src/presentation/components/StageDetailModal.vue:161`；`src/presentation` 下无 `.theme` 引用 | 「章首短文」这一半已经落地，缺的只是节点状态 |
| 11 | `campaign.clearedStage` 是**单调高水位**的全局关卡 id；首胜才推进（`firstClear = win && stageId > cleared`）；队伍重整不碰它 | `src/core/model/types.ts:1146-1161`；`src/core/systems/first-clear.ts:9-16`；`src/core/systems/actions.ts:903-946`（`:945` 推进）；`performRebirth`（`src/core/systems/rebirth.ts:73` 起）内**没有任何 `campaign` 引用** | 节点状态可**纯派生**，不需要存档字段 |
| 12 | `campaign.chapterProgress` 字段已存在（默认 1、导入校验要求整数 ≥ 1），但**没有任何逻辑读写它** | `src/core/model/types.ts:1149`；`src/core/save/schema.ts:483`；`src/core/save/import-validation.ts:236`；v0.2 补查 `server/` 同样零引用 | 语义未定义 ⇒ **不要**当成「已有章节进度」复用（§8.2 拍板 8） |
| 13 | 远征页有**一屏契约**：内容区纵向溢出 > 4px 直接报错，且 `campaign-challenge` / `idle-claim-all` / `stage-stage-list` 三个入口的底边必须在视口内 | `tools/capture/screenshot.ts:716-779`（量测与断言在 `748-773`）；`tests/e2e/expedition-one-screen.spec.ts:58-66` | 候选 1 的硬约束（§4） |
| 14 | 远征页现状：主卡显示「第 N 章 · 第 M 关」+「关卡 ›」入口（跳 `/stages`）+ 挑战按钮；下方是挂机补给卡 | `src/presentation/views/ExpeditionView.vue:44`、`52-54`、`217-226`；`src/presentation/router.ts:59` | 候选 1 / 候选 2 的落点 |
| 15 | 引导层 z-index 145（高于抽屉 140、低于战斗回放 150），说明卡贴底；让位规则见细化稿 §7.4 | `src/presentation/components/GuideOverlay.vue:489-494`（145）；`src/presentation/styles/global.css:602`（140）、`:436`（150）；`artifacts/tutorial-design.md` §7.3 / §7.4 | 地图块若落在页面底部，会被说明卡盖住（§6） |
| **16** | **`/stages` 同样受零滚动契约约束**（v0.1 误写「该页没有一屏契约」） | `tests/e2e/expedition-one-screen.spec.ts:104-106`（`// ⚠ 二级页**同样一屏**` + `expect(overflow).toBeLessThanOrEqual(4)`）；AGENTS.md 铁律 #68 的守护条目明写「二级页 `/stages` 同样无滚动」；`src/presentation/styles/global.css:755-758`（7 列是**为了一屏专门选的**：6 列 336px 会撑出 360×640，7 列压到 238px） | **候选 2 与候选 1 是同一类风险**（§4）；施工前必须量余量（§8.3 口径二） |
| **17** | **第 2 章 `stageWords` 里也有「枯井」** | `src/core/config/stages.ts:44` | 节点表必须**按章隔离**，节点 id 带章号（§5.3） |
| **18** | `clearedStage` 的合法范围是 `0..310` | `src/core/save/import-validation.ts:197`（`integer(save.campaign.clearedStage, 0, STAGES.length)`） | 单测边界的上界有据（§7） |
| **19** | **实测 `/stages` 版面余量**（360×640，内容区 534px）：浏览模式基线余量 56px、选关模式基线余量 12px；**羁绊行在场时选关模式已溢出约 21px** | `tools/capture/screenshot.ts --stages-one-screen`（本轮新增场景）；截图 `artifacts/art-preview/stages-one-screen-360x640-{browse,pick}.png` | 候选 2 的判据不成立（§4.3 / §8.3）；既有缺口另立一条（§8.4） |

### 2.1 引用修订（v0.1 → v0.2）

| v0.1 写的 | 应为 | 原因 |
|---|---|---|
| `tools/capture/screenshot.ts:708-757` | `716-779`（量测与断言在 `748-773`） | P3 插入 `--tutorial` 场景后整体下移 |
| `src/core/config/economy.ts:598-599`（每章 31 关） | 补 `src/core/config/stages.ts:120-121` | `economy.ts:598-599` 是 30（普通关），31 来自 `+ 1` |
| `src/presentation/styles/global.css`（引导层 z-index 145） | `GuideOverlay.vue:489-494` | 145 在组件样式里；140 / 150 才在 `global.css` |
| `src/core/systems/rebirth.ts:36-38`（重整不碰 campaign） | `performRebirth`（`rebirth.ts:73` 起）内无 `campaign` 引用 | `36-38` 是 `previewRebirth` 的只读，不是「不写」的证据 |
| `src/core/save/import-validation.ts:310-311` | campaign 相关在 `:197` 与 `:309` | `310-311` 是引导状态推导那段 |
| §7 单测边界 `…/310` | 补一句上界来源 | 由 `import-validation.ts:197` 保证（事实 18） |

---

## 3. 核心矛盾：10 个节点 vs 每章 31 关

### 3.1 矛盾陈述

§5.5 的确定性表把首章的 10 个 `stageWords` 当成「10 个节点」，并写「第 1 关首胜 ⇒ 营地外沿 / 枯井 / 干渠 三个节点转『已通水』」。

但真实的关卡结构是：

- 每章 31 关，10 个词**循环三次**（第 11 关又是「营地外沿 2」）；
- 第 1 关只对应「营地外沿」**一个**词，「枯井」是第 2 关、「干渠」是第 3 关；
- 章末首领关是第 31 关，名字落在「营地外沿」这个词的第 4 轮（`营地外沿 4`）。

⇒ 「第 1 关首胜 ⇒ 前 3 个节点转已通水」在现有配置下**无法由关卡进度推出**：首胜第 1 关只能证明「营地外沿」这一格被打通。

**还有第二条约束**（v0.2 补）：`plan.md:37` 要求「章末首胜后，地图上的村子由『断水』变为『已通水』」⇒ 节点集里必须有一个**只在章末首胜才转态**的节点。方案 A / B 的节点集里没有它（章末首领关是「营地外沿」的第 4 轮，按 A / B 的口径不改变任何节点）⇒ 那句原文会落空。

### 3.2 候选映射（历史记录；**已拍板选 E**）

| 方案 | 口径 | 优点 | 代价 / 风险 | 与 `plan.md:37`（章末村子通水）的关系 | 结论 |
|---|---|---|---|---|---|
| **A · 词首次出现** | 节点 = 10 个词；节点「已通水」⇔ 该词**首次**出现的关卡已首胜（第 1..10 关各亮一个） | 与「第 1 关首胜 = 开场结束」天然对齐；实现最简单（一次取模） | 第 11–30 关与章末**不再改变任何节点** ⇒ 中段 20 关零反馈 | **冲突**：第 10 关首胜后 10 个全亮，章末首胜不改变任何节点 | 不单独采用（作为 E 的基础） |
| **B · 词全部轮次** | 节点「已通水」⇔ 该词**全部**轮次的关卡都已首胜 | 节点状态与「这个词的路段全通」一致 | 前 10 关打完后**一个节点都不亮** ⇒ 开场结束时地图没有任何反馈，与 §5.0「开场完成 ⇒ 给出叙事反馈」冲突 | 冲突（且比 A 更晚） | 不采用 |
| **C · 与词解耦的区间节点** | 节点按关卡序号区间划分（例如前 30 关每 3 关一个，共 10 个 + 章末） | 映射自由；自带章末节点 | 需要**新增一整套节点名与边界**；31 = 10 × 3 + 1 才能整除；改动面最大 | 可满足 | 备选（仅当「复用词表」被否决时） |
| **D · 只做章末反馈** | 不做中间态；章末首领关（第 31 关）首胜 ⇒ 全章转「已通水」 | 与 `plan.md:37` 原文一致；实现最省 | 开场结束到章末之间（30 关）**没有任何叙事反馈**；与 R1 的三层结构冲突 | 满足 | 不采用 |
| **E · A + 独立章末节点** | 10 个路线节点（名字取自 `stageWords`，首次出现即转态）+ **1 个章末节点**（第 31 关首胜转态） | 同时满足 `plan.md:37` 与 R1 三层；节点名不另写一份；前 10 关每关都有反馈 | 中段 20 关仍无反馈（反馈集中在开场后的 10 关与章末高潮，可接受） | **满足**：章末节点承载「村子由断水变已通水」 | ✅ **采用（§3.4）** |

### 3.3 附带问题：章末首领关的名字

章末首领关的关卡名是「荒原之息·营地外沿 4」（§2 事实 8），而 `plan.md:36-37` 的章末叙事是「夺回闸口 / 闸口通水」。两者对不上：名字落在「营地外沿」这个词上，而不是闸口。

**拍板（§8.2 拍板 9）：不改关卡名**。章末**节点**名与关卡名**解耦** —— 节点是路线节点，不是关卡名；节点条上把关卡序号标出来即可。改关卡名属文案改动，会动既有 E2E 与截图基线，超出本稿范围。

### 3.4 拍板结论（2026-12-04）：11 个节点的确定性表

| # | 节点 | 打开时 | 转「已通水」的条件 |
|---|---|---|---|
| 1 | 营地外沿 | 断水 | 第 1 关首胜（**开场结束的标志**） |
| 2 | 枯井 | 断水 | 第 2 关首胜 |
| 3 | 干渠 | 断水 | 第 3 关首胜 |
| 4 | 倒伏车辙 | 断水 | 第 4 关首胜 |
| 5 | 荒垒 | 断水 | 第 5 关首胜 |
| 6 | 沙痕 | 断水 | 第 6 关首胜 |
| 7 | 窄堤 | 断水 | 第 7 关首胜 |
| 8 | 侧渠 | 断水 | 第 8 关首胜 |
| 9 | 闸前滩地 | 断水 | 第 9 关首胜 |
| 10 | 渠首外道 | 断水 | 第 10 关首胜 |
| 11 | **上游闸口**（章末） | 断水 | **第 31 关（章末首领关）首胜** |

要点：

- **第 1 关首胜只转 1 个节点**（不是 v0.1 / §5.5 写的 3 个）⇒ `tutorial-design.md` §5.5 与 `plan.md:2645-2649` 都要改（§8.2 拍板 6）。
- 第 10 关首胜 ⇒ 10 个路线节点全亮；**第 11–30 关不再变化**；第 31 关首胜 ⇒ 章末节点转态。
- 章末节点名「上游闸口」是**节点名**；状态语义沿用 `plan.md:37` 的「村子由断水变已通水」，说明句在 core 配置里写一次（§5）。
- 状态**二值**（断水 / 已通水），不加「未探明」第三档（§8.2 拍板 5）。

---

## 4. 呈现位置候选与取舍

### 4.1 候选表

| 候选 | 落点 | 入口可达性（铁律 #10） | 版面契约（360×640） | 是否需要新美术 | 与引导层的关系 |
|---|---|---|---|---|---|
| **1 · 远征页主卡内** | `src/presentation/views/ExpeditionView.vue` 主卡（「第 N 章 · 第 M 关」附近） | 已可达（底栏「远征」） | **零滚动**（铁律 #68；截图场景 `716-779` + E2E `58-66`）：加一块很可能把 `idle-claim-all` 或 `stage-stage-list` 挤出首屏 | 否（CSS 画） | `main_idle` 教学卡由本页承载且贴底（z 145）⇒ 地图块若靠近底部会被盖住，需按 §7.4 让位 |
| **2 · 关卡列表页** | `src/presentation/views/StagesView.vue`（`/stages`） | 已可达（远征页「关卡 ›」按钮，`stage-stage-list`） | **零滚动**（§2 事实 16；v0.1 误写「没有契约」）：31 格网格已压到 238px，格子约 43.7px（贴近 34px 点按下限）。**实测余量见 §2 事实 19：羁绊行在场时加 28px 节点条即溢出 5px（浏览）/ 49px（选关）** | 否（CSS 画） | 引导层不承载该页 ⇒ 无让位问题；但开场期间 `/stages` **被门禁拦**（§6）⇒ 开场完成前看不到 |
| **3 · 关卡详情弹窗** | `src/presentation/components/StageDetailModal.vue`（已有章首短文） | 已可达（点关卡名就地开弹窗） | 弹窗内可滚 | 否 | **语义错位**：弹窗是**关卡级**信息，节点状态是**章节级** |
| **4 · 新增独立地图视图** | 新路由 + 新视图 | **需要新增入口**（铁律 #10：只写路由而没有入口 = 不可达） | 可控（新页自己定版面） | **可能要**（地图底图 / 节点图标） | 需把新路由加进开场门禁的放行名单或白名单，否则开场期间会被守卫拦掉 |

### 4.2 取舍要点（v0.2 重写）

- **候选 1 与候选 2 现在是同一类风险**：都要在零滚动页面上加内容。差别在语义与方向 —— 候选 2 已有章节切换与「本章」语境，语义更对；候选 1 离玩家最近，但与铁律 #68「低频信息下沉到二级页」的方向相反，且要与 `main_idle` 教学卡同屏让位。
- **候选 2 的版面预算不能靠缩格子**：格子在 360px 宽下约 43.7px，已贴近 34px 的点按下限（`global.css:756`）。可行手段是「节点条压到一行」+「把挂机目标 / 羁绊两块合并或下沉」。
- 候选 3 语义错位，不采用。
- 候选 4 表达力最完整、不碰任何契约，成本 = 入口 + 门禁名单 + 可能的美术。
- **实测把候选 2 否掉了**（§8.3 口径二）：360×640 下羁绊行在场时，28px 的节点条在浏览模式溢出 5px、选关模式溢出 49px；而选关模式**基线余量只有 12px**，本身就不够放任何东西。

### 4.3 拍板结论（2026-12-04）

- **候选 4（新增独立地图视图）** —— §8.3 口径二实测**不满足候选 2 的判据**（360×640 下羁绊行在场时，28px 节点条在浏览模式溢出 5px、选关模式溢出 49px，阈值 4px）；
- 候选 1 / 候选 2 / 候选 3 均否决：候选 1 方向与铁律 #68 相反且要与教学卡同屏；候选 2 被实测否掉；候选 3 语义错位；
- **不出美术**，CSS 画（§8.2 拍板 3）；
- core 层与呈现位置解耦 ⇒ P0（节点表 + 推导函数 + 单测）**不返工**。

---

## 5. 数据来源与单一数据源口径

| 项 | 口径 |
|---|---|
| **节点定义** | 路线节点名**取自** `stages.ts` 的 `stageWords`（**不另写一份词表**，铁律 #8）；**章末节点单独登记**（它不属于任何词）。按章一张表，本期只填首章。 |
| **状态推导** | 放 `src/core/systems/`，**纯函数、零 DOM、不读时钟**（铁律 #1）：输入 `clearedStage` + `chapterId`，输出节点状态数组。 |
| **映射唯一性** | 「节点状态 ← 关卡进度」**只有一个函数**（铁律 #4）：路线节点 i（0 起）转态 ⇔ `clearedStage ≥ (chapterId - 1) * 31 + i + 1`；章末节点 ⇔ `clearedStage ≥ chapterId * 31`。**第 2 / 3 / 4 轮不参与**。 |
| **表现层** | 只读 core 的推导结果，**不得自行推导**（铁律 #3 / #8）：不自己算「哪些关卡首胜了」、不自己拼节点名。 |
| **文案** | 节点名、章末节点名、状态名（「断水 / 已通水」）、说明句、章末提示句**只有一份**，都在 core 配置；表现层不写中文名（铁律 #8 的同类要求）。 |
| **存档** | **不升存档版本、不加字段**：状态由 `campaign.clearedStage` 派生（§2 事实 11）。 |
| **`campaign.chapterProgress`** | 现状无人读写、语义未定义（§2 事实 12）⇒ 本稿**不复用**（§8.2 拍板 8）。 |
| **数值常数** | 节点表里的章内序号是**结构常数**，放 `src/core/config/`；`core/systems/` 里不得就地写数字（铁律 #5）。 |

### 5.1 节点表结构（建议）

`stageWords` 目前只在 `stages.ts` 的模块内 `CHAPTER_SPECS` 里，**没有导出**（§2 事实 9）⇒ 复用词表需要加一个**只读访问器**，或把章末节点登记进 `ChapterSpec`：

```ts
// src/core/config/stages.ts（扩 ChapterSpec / ChapterDef）
interface ChapterSpec {
  // …现有字段
  /** 章末节点（路线节点由 stageWords 派生，不另登记） */
  chapterEndNode?: { id: string; name: string; note: string; toast: string }
}

/** 只读访问器：路线节点名取自这里，表现层与 systems 都不许自己拼 */
export function chapterStageWords(chapterId: number): readonly string[]
```

⚠ **不要从 `STAGES[].name` 反解词**（`荒原之息·营地外沿 2` 是展示串，不是数据源）。

### 5.2 推导函数的输入输出（建议）

```ts
// src/core/systems/chapter-nodes.ts
export interface ChapterNodeState {
  /** 稳定 id（带章号） */
  id: string
  name: string
  kind: 'route' | 'chapterEnd'
  /** 'dry' = 断水；'flowing' = 已通水 */
  state: 'dry' | 'flowing'
  note: string
}

export function deriveChapterNodes(clearedStage: number, chapterId: number): ChapterNodeState[]
```

- 纯函数：不读时钟、不含随机、**不写存档**（§7 回归护栏）。
- 「只前进不后退」由 `clearedStage` 的单调性保证（§2 事实 11），函数本身不做任何写入。

### 5.3 实现陷阱

- **节点 id 必须带章号**：第 2 章 `stageWords` 里也有「枯井」（§2 事实 17），按词建全局索引会跨章撞名。
- **路线节点的转态条件是「首次出现」**，不是「该词全部轮次」：第 2 / 3 / 4 轮（`营地外沿 2/3/4`）不参与。映射函数里要显式写清，避免后人按词名去匹配关卡名。
- 章节维度的常数（31 关 / 词表长度）一律从 `stages.ts` 取，不在 `systems/` 里写死。

---

## 6. 与既有系统的交互

| 系统 | 交互 | 依据 |
|---|---|---|
| **开场完成（第 1 关首胜）** | 叙事反馈在开场结束的那一刻出现；同一时刻远征页会触发 `main_idle` 教学卡 ⇒ 两者同屏，必须让位：说明卡贴底、z-index 145，地图块不得被它盖住，也不得把教学卡指向的 `idle-claim-all` 挤出首屏 | `src/presentation/views/ExpeditionView.vue:44`；`artifacts/tutorial-design.md` §7.3 / §7.4 |
| **开场门禁** | 开场期间 `openingAllowedRoutes(step)` 只放行 `expedition` / `temple`（`OPENING_SAFE_ROUTES`）+ **已完成步骤**的路由；白名单（`login` / `compliance` / `settings` / `guide`）另由守卫放行 ⇒ `/stages` 在开场期间**被拦**（`openingBlocksRoute`） | `src/core/config/tutorial.ts:568`、`:576`；`src/core/systems/tutorial.ts:94-100`、`:108-112` |
| **章末首胜轻提示** | `campaign.challenge` 的结果已带 `stageId` 与 `firstClear` ⇒ 表现层在「`firstClear && stageId` 为章末关」时调用 `store.notify(章末提示句, 'ok')` 提示一次；文案取 core 节点表，**不新增存档字段、不新增动作** | `src/core/systems/actions.ts:294-311`、`:932`；`src/presentation/stores/game.ts:205`；§8.3 口径一 |
| **队伍重整** | `performRebirth` 不碰 `campaign` ⇒ 节点状态**不回退**（与教学状态同款：账号级记录） | `src/core/systems/first-clear.ts:9-16`；`src/core/systems/rebirth.ts:73` 起无 `campaign` 引用 |
| **每日 / 每周 / 赛季** | 不碰 `campaign` ⇒ 节点状态不变 | 同上 |
| **导入档 / 旧档** | 一律从 `campaign.clearedStage` **推导**（与 `deriveTutorialState` 同款「从存档现状推导」），不补发任何奖励、不需要迁移函数；导入校验把 `clearedStage` 限定在 `0..310` | `src/core/save/import-validation.ts:197`、`:309`；`src/core/systems/tutorial.ts` 的 `deriveOpeningStep` |
| **离线只读** | 节点状态是只读派生，不产生任何动作 ⇒ 离线时照常显示 | 铁律 #11（只有服务端能改存档） |
| **挂机目标选择** | `/stages?pick=main` 是选关模式；地图块不得挤走选关入口，也不得改变「只能挂已通关关卡」的口径 | `src/presentation/router.ts:56-59`；`src/core/systems/actions.ts:834-838` |

---

## 7. 验收口径

| 层 | 断言 |
|---|---|
| **确定性** | 同一个存档 ⇒ 同一张图。推导是纯函数，不含随机、不读时钟。 |
| **单测** | `deriveChapterNodes` 覆盖边界：`clearedStage` = 0 / 1 / 2 / 10 / 11 / 30 / 31 / 32 / 310（上界由 `import-validation.ts:197` 保证）；并断言「节点状态只前进不后退」（同一章内 `clearedStage` 增大时「已通水」集合单调不减）；章末节点只在 `clearedStage ≥ 31` 时转态。 |
| **回归护栏** | 推导**不写**存档（不产生任何字段变化）；`campaign` 的任何字段都不被改动；不新增存档字段、不升存档版本。 |
| **E2E** | ① 真实首胜第 1 关（走开场第 3 步的既有链路）⇒ 「营地外沿」转已通水，且**只有 1 个**节点转态；② **章末**：用 `save.import` 造 `clearedStage = 30` 的前置存档（**先导入、再打开页面**，铁律 #13）→ 真实挑战第 31 关 ⇒ 章末节点转态。⚠ 首领关胜率随存档 RNG 波动 ⇒ 按铁律 #13「**多组种子实测胜率 = 100%**」定档后再固定参数，否则这条用例会 flaky；③ 刷新后状态一致。 |
| **截图** | 360×640 与 430×932 各一组（新地图视图自己定版面）；**本稿不改远征页与 `/stages`**，因此不需要复跑 `--expedition-one-screen` / `--stages-one-screen`（那两页的契约由 §8.4 的另一条负责）。截图脚本走既有 origin 守卫与隔离端口（铁律 #13）。 |
| **不变量** | `npm run balance` 曲线不动；`npm run validate:config` 通过（新增节点配置表）；`npm run scan:forbidden` 通过（文案落进 `src/` 之后必跑）；全量 E2E 不回归。 |

---

## 8. 分期建议与拍板记录

### 8.1 分期建议

| 期 | 内容 | 出口条件 | 状态 |
|---|---|---|---|
| **P0** | core：节点表（`stages.ts` 扩 `chapterEndNode` + 词表只读访问器）+ `deriveChapterNodes` 纯函数 + 单测 | 单测覆盖 §7 的边界；无界面改动。**（前置「量 `/stages` 余量」已完成 ⇒ 呈现位置定为候选 4，见 §8.3）** | ✅ **已落地（2026-12-07）**：节点表落在 `src/core/config/chapter-map.ts`（**每章一张**，本期只填首章；路线节点名取自 `stageWords`，章末节点单独登记）；`src/core/config/stages.ts` 增只读访问器 `chapterStageWords(chapterId)`；`src/core/systems/chapter-nodes.ts` 的 `deriveChapterNodes(clearedStage, chapterId)` 为**纯派生**（**不升存档版本、不写存档**）；新增 `tests/unit/chapter-nodes.test.ts` **15 例**（边界 0/1/2/10/11/30/31/32/310、单调性、第 2/3/4 轮不参与、章末只在 ≥31 转态、纯函数不写存档、节点 id 带章号）。⚠ 与原稿的两处偏差见 §9 |
| **P1** | 按**候选 4** 做呈现：新路由 + 视图 + **入口**（铁律 #10）+ 开场门禁名单（或接受开场期间不可达）+ 章末首胜轻提示 | 两档分辨率截图通过；入口从游戏内可达 | ✅ **已落地（2026-12-07）**：新页 `src/presentation/views/ChapterRouteView.vue` + 路由 `/chapter-route`（L2 二级页，不加 `meta.tab` ⇒ 自动带返回按钮）；入口在远征页主卡顶行「**路线图 ›**」（`data-testid="chapter-route-entry"`），**开场期间不出现**（守卫不放行这一页 ⇒ 不做死按钮）；章末首胜轻提示按口径一实现（`store.challengeStage` 统一发战斗结果提示，章末句取自 core 节点表）。⚠ 战斗结果提示**收归 store**：原先表现层各页面各发一遍，单条 toast 会互相顶掉 ⇒ 章末句会被「首次通关 X」盖掉 |
| **P2** | E2E + 文档回填（`tutorial-design.md` §5.5、`plan.md:2645-2649`、本文 §2 的引用） | 全量 E2E 不回归；`scan:forbidden` / `validate:config` / `balance` 全绿 | ✅ **已落地（2026-12-07）**：`tests/e2e/chapter-route.spec.ts` **3 例**（首胜第 1 关 ⇒ 只转 1 个节点 + 刷新后一致 + 开场期间无入口；开场期间深链被守卫重定向；章末首胜 ⇒ 章末节点转态 + 章末提示句，全部走 UI）；截图场景 `tools/capture/screenshot.ts --chapter-route`（两档视口，量节点数 / 状态数 / 摘要 / 纵向溢出，超 4px 直接报错）+ 前置存档夹具 `tools/capture/chapter-route-fixture.ts`；文档已回填（`tutorial-design.md` §5.5、`plan.md` 的 R1 消歧块与当前实现表、`roadmap.md`、`artifacts/README.md`）。**验收（2026-12-07 实测）**：`npm run check` EXIT=0（`validate:config` / `scan:forbidden` / 单测 **1292 passed** / `build` 全绿）；`npm run balance` EXIT=0（曲线未动）；**全量 E2E 229 passed / 1 skipped / 0 failed**（9.3m，1 条 skipped 是既有 `/stages` 选关 `test.fixme`，属另一条线）；路线图 spec **3 passed** |

### 8.2 拍板记录（2026-12-04）

| # | 拍板点 | 结论 | 理由 |
|---|---|---|---|
| 1 | 节点↔关卡映射 | **方案 E**：10 个路线节点（取自 `stageWords`，首次出现即转态）+ **1 个独立章末节点**（第 31 关首胜转态），共 11 个 | 只有它同时满足 `plan.md:37`（章末村子通水）与 R1 的开场 / 中段 / 章末三层 |
| 2 | 呈现位置 | **候选 4（新增独立地图视图）** —— v0.2 原拍「候选 2，前提是余量够」被 §8.3 口径二的实测否掉（360×640 羁绊行在场时溢出 5px / 49px） | 候选 4 不碰任何一屏契约；core 层与呈现位置解耦，P0 不返工。代价 = 入口（铁律 #10）+ 门禁名单 + 版面自定 |
| 3 | 是否需要新美术 | **不出美术**，CSS 画（节点条 = 徽标 + 状态色） | 零资产、零出图流程；表达力够用 |
| 4 | 是否只做章末反馈 | **否**（不选 D） | D 抹掉首章中段的中间态，与 R1 冲突 |
| 5 | 状态是二值还是多档 | **二值**（断水 / 已通水） | 与 `plan.md:37` 原文一致；「未探明」第三档需要另定语义，本期不做 |
| 6 | §5.5 的确定性表是否随之修订 | **改**，且要改**两处**：`tutorial-design.md` §5.5 与 `plan.md:2645-2649`（R1 消歧块） | 选 E 后「第 1 关首胜 ⇒ 前 3 个节点」不再成立（只转 1 个）；两处都写了同一句 |
| 7 | 首章之外的 9 章 | **配置按「每章一张」留口**（节点 id 带章号），本期只填首章 | 避免日后为第 2 章改结构；也避开「第 2 章也有枯井」的撞名（§5.3） |
| 8 | 是否复用 `campaign.chapterProgress` | **不复用**，保持它继续闲置 | 语义未定义、无人读写（§2 事实 12） |
| 9 | 章末首领关的名字 | **不改关卡名**；章末**节点**名（「上游闸口」）与关卡名解耦 | 改关卡名属文案改动，会动既有 E2E 与截图基线，超出本稿范围 |

### 8.3 两条补充口径（已拍板）

**口径一 · 「开场完成即反馈」在候选 2 下不成立 ⇒ 补一条章末首胜轻提示**

- 事实：开场期间 `/stages` 被门禁拦（§6）；开场完成那一刻玩家在远征页，且同屏会触发 `main_idle` 教学卡。
- 拍板：节点状态**只作为状态**呈现（不主动推送），但**章末首胜**是首章的叙事高潮 ⇒ 加一条轻提示 —— 表现层在 `campaign.challenge` 的结果满足 `firstClear && stageId === 章末关` 时调用 `store.notify(章末提示句, 'ok')`（`src/presentation/stores/game.ts:205`；判定依据 `src/core/systems/actions.ts:294-311`、`:932`）。
- 约束：**零新交互、零新动作、零新存档字段**；提示文案放 core 节点表（铁律 #8），表现层不写中文。

**口径二 · 候选 2 必须先量余量（已实测，2026-12-04）**

- 事实：`/stages` 受零滚动契约约束，且版面是为了一屏专门调过的（§2 事实 16）。
- 拍板：**P0 出口条件包含「量出 `/stages` 在 360×640 的余量」** —— 已给 `tools/capture/screenshot.ts` 加 `--stages-one-screen` 场景：量 `.body` 溢出 + **余量**（= `.body` 底边 − 末块底边 − `.page` 下内边距；⚠ 溢出量在内容比容器矮时恒为 0，**量不出余量**）。
- 判据：节点条目标高度 = **一行**（约 ≤ 28px）；若加进去后溢出 > 4px ⇒ 退候选 4（core 层与呈现位置解耦，P0 不返工）。

**实测结果（360×640，内容区 534px）**：

| 状态 | 浏览模式 `/stages` | 选关模式 `/stages?pick=main` |
|---|---|---|
| 基线（本轮十连未凑出羁绊） | 溢出 0 · 余量 56px | 溢出 0 · 余量 12px |
| ＋羁绊行（占位，1 个 tag） | 溢出 0 · 余量 23px | **溢出 21px（现状已破契约）** |
| ＋节点条 紧凑 28px | 溢出 0 · 余量 28px | 溢出 28px |
| ＋节点条 常规 36px | 溢出 0 · 余量 24px | 溢出 32px |
| ＋节点条 带说明句 50px | **溢出 6px** | 溢出 50px |
| ＋羁绊行 ＋节点条 28px（最不利） | **溢出 5px** | **溢出 49px** |
| ＋羁绊行 ＋节点条 36px | **溢出 9px** | 溢出 53px |
| ＋羁绊行 ＋节点条 50px | **溢出 27px** | 溢出 71px |

- 430×932 对照：**全部未破契约**（余量 211–338px）⇒ 正是铁律 #68 说的「宽机型通过 ≠ 窄机型通过」。
- **结论**：最不利但真实可达的状态（羁绊行在场 —— 羁绊条件是 `partners.ts` 的 pair 条件，队伍凑齐一对即生效）下，候选 2 在 360×640 破契约（浏览 5px / 选关 49px，阈值 4px）⇒ **退候选 4**（§4.3）。
- ⚠ 羁绊行占位只用了 1 个 tag（约 25px）；多个羁绊同时生效会换行更高 ⇒ 真实最不利情况比实测更差。
- 截图：`artifacts/art-preview/stages-one-screen-{360x640,430x932}-{browse,pick}.png`。

### 8.4 另立一条：`/stages` 选关模式 + 羁绊行的既有缺口（与本稿无关）

同一次量测发现：**`/stages?pick=main` + 羁绊行在 360×640 下现状就溢出约 21px**（未加任何东西）。E2E 只量浏览模式（`tests/e2e/expedition-one-screen.spec.ts:104-106` 走 `stage-stage-list`），`global.css` 的 7 列注释也只按浏览模式算过 ⇒ 一直没暴露。

**拍板（2026-12-04）：单独开一条修**，两件事一起做：

1. **先让缺口可见**：把 E2E 的量测扩到选关模式（`/stages?pick=main` + 羁绊生效的队伍），否则修完还会再漏；
2. **再修版面**：360×640 下可选的腾空间手段（按性价比排序）——
   - 章节 chip 行现在换行成两行、占 **74px**（430px 下只要 34px）⇒ 改成单行横滚或压成一行，是最划算的一块；
   - 「挂机目标」面板（50px）与羁绊行（约 25–33px）可合并成一行；
   - 31 格网格**不能**再压（格子约 43.7px，已贴近 34px 点按下限）。

> 这一条**不属于**首章叙事反馈的施工范围；本稿不改 `/stages`。

---

### 8.5 实施偏差（2026-12-07）

> 本稿 §5.1 / §5.2 给的是**建议**结构，实施时有三处偏差（都不是设计变更，是落地口径）。

| # | 原稿 | 落地 | 理由 |
|---|---|---|---|
| **I1** | 节点表扩 `ChapterSpec.chapterEndNode`（§5.1） | 节点表独立成 `src/core/config/chapter-map.ts`（**每章一张**：章末节点 + 状态名 + 说明句），`stages.ts` 只增只读访问器 `chapterStageWords(chapterId)` | 「每章一张表」要有**登记处**：挂在 `ChapterSpec` 上时，「本章有没有路线图」要靠「有没有登记章末节点」来推断（语义拐弯）。独立成表后，「有没有表」就是显式登记；`stages.ts` 也只多一个函数，不动战斗 / 关卡那条链 |
| **I2** | 每个节点都带 `note`（状态说明句，§5.2） | **路线节点不带专属说明句**（10 个节点是同一句「补给车还走不了」⇒ 逐行重复没有信息量）；状态说明改成面板顶部**两行图例**（第一行：断水 / 已通水各一句；第二行：「每个节点首胜才通水。」）；**只有章末节点**保留专属说明句（随状态变化） | 11 个节点要**一屏**放得下（360×640 的内容区只有 534px）。初版逐行两行 ⇒ **溢出 288px**（量测实测）；压成一行后仍溢出 8px ⇒ 图例边距与节点行高再收 ⇒ **溢出 0px**（两档视口均通过，剩余余量约 52px） |
| **I3** | 战斗结果提示由各表现层页面自己发 | **收归 `store.challengeStage`**（唯一一份），表现层不再各发一遍 | toast 是**单条**（后一条顶掉前一条）⇒ 章末提示句会被页面自己后发的「首次通关 X」盖掉 ⇒ 章末句等于没有。收归 store 后三条调用路径（远征页 / 关卡详情弹窗 / 战斗回放）口径一致，且 `ChallengeReplay` 的「挑战下一关」也终于有反馈了 |

> ⚠ **I3 的连带影响**：原先表现层两处 `store.notify(...)`（`ExpeditionView` / `StageDetailModal`）被删掉，
> 战斗结果提示改由 store 统一发 ⇒ **失败提示文案不变**（仍是「X 挑战失败」，`tests/e2e/battle.spec.ts` 继续守着）。

---

## 9. 术语与合规

- **术语**：一律使用 `plan.md` §玩家用语（裂隙结晶 / 队员 / 招募 / 远征 / 主线补给 / 训练手册 / 训练进阶 / 遗物 / 首领 / 远征营地）。该节的「旧称」列里的名称**不得**出现在界面文案里；本稿正文一律使用新用语，仅在引用配置字段名（如 `bossEnemyId`）时出现原字段名。
- **节点名不属于旧称**：路线节点名取自 `stageWords`（营地外沿 / 枯井 / 干渠 …），是关卡名词，不在 §玩家用语 的旧称列里。
- **合规扫描范围**：`src/content/compliance/forbidden-words.md:6` 写明扫描范围是 `src/`、`tools/`、`tests/`、`server/` ⇒ **`artifacts/` 不在 `npm run scan:forbidden` 范围内**（细化稿 §12 的 R5）。
- **人工自检结论**：v0.2 正文已按词表的 5 个分类逐类复核，**未使用**任何禁用词条；本稿不涉及概率公示、抽卡数值与消费引导。
- **施工时**：新增的界面文案（章末节点名、状态名、说明句、章末提示句）一旦落进 `src/`，必须跑 `npm run scan:forbidden` 并通过。

---

## 附：证据索引

| 主题 | 位置 |
|---|---|
| 首章设定与章末口径 | `artifacts/plan.md:29-39` |
| R1 消歧（开场 / 中段 / 章末） | `artifacts/plan.md:2645-2649` |
| §5.5 确定性表 | `artifacts/tutorial-design.md` §5.5 |
| 首章 `stageWords` 与章节定义 | `src/core/config/stages.ts:27-36`、`381-388`（第 2 章含「枯井」在 `:44`） |
| 每章总关卡数（31 = 30 + 1） | `src/core/config/stages.ts:120-121`；`src/core/config/economy.ts:596-599`（30 普通关）；`src/core/systems/rebirth.ts:37` |
| 关卡名生成（循环 + 后缀）与首领关 | `src/core/config/stages.ts:345-379`；实测打印 `STAGES`（`:390`） |
| `campaign.clearedStage` 语义 | `src/core/model/types.ts:1146-1161`；`src/core/systems/first-clear.ts:9-16`；`src/core/systems/actions.ts:903-946`（`:932` `firstClear` 判定、`:945` 推进） |
| 挑战结果结构（`stageId` / `firstClear`） | `src/core/systems/actions.ts:294-311` |
| 队伍重整不碰 `campaign` | `src/core/systems/rebirth.ts:73` 起（`performRebirth` 内无 `campaign` 引用） |
| `campaign.chapterProgress` 现状 | `src/core/model/types.ts:1149`；`src/core/save/schema.ts:483`；`src/core/save/import-validation.ts:236`；`server/` 零引用 |
| `clearedStage` 合法范围 `0..310` | `src/core/save/import-validation.ts:197`（`creditedStages` 对齐在 `:309`） |
| 章首短文的现有呈现 | `src/presentation/components/StageDetailModal.vue:161` |
| 远征页现状与教学承载 | `src/presentation/views/ExpeditionView.vue:44`、`52-54`、`217-226` |
| 远征页一屏契约 | `tools/capture/screenshot.ts:716-779`（量测 `748-773`）；`tests/e2e/expedition-one-screen.spec.ts:58-66` |
| **`/stages` 同样零滚动** | `tests/e2e/expedition-one-screen.spec.ts:104-106`；AGENTS.md 铁律 #68（守护条目）；`src/presentation/styles/global.css:755-758`（7 列为一屏而选） |
| `/stages` 路由与选关模式 | `src/presentation/router.ts:56-59`；`src/core/systems/actions.ts:834-838` |
| 开场门禁放行名单 | `src/core/config/tutorial.ts:568`（白名单）、`:576`（底栏放行）；`src/core/systems/tutorial.ts:94-100`（`openingAllowedRoutes`）、`:108-112`（`openingBlocksRoute`） |
| 引导层层级与让位 | `src/presentation/components/GuideOverlay.vue:489-494`（z 145）；`src/presentation/styles/global.css:602`（140）、`:436`（150）；`artifacts/tutorial-design.md` §7.3 / §7.4 |
| 轻提示接口 | `src/presentation/stores/game.ts:205`（`notify(text, kind)`） |
| 禁用词表与扫描范围 | `src/content/compliance/forbidden-words.md:6` |
| `/stages` 实测余量与既有缺口（§8.3 / §8.4） | `tools/capture/screenshot.ts` 的 `--stages-one-screen` 场景；`artifacts/art-preview/stages-one-screen-{360x640,430x932}-{browse,pick}.png`；`src/core/config/partners.ts`（羁绊 pair 条件） |
| **节点表（每章一张）** | `src/core/config/chapter-map.ts`（状态名 / 说明句 / 章末节点与提示句） |
| **节点状态推导** | `src/core/systems/chapter-nodes.ts`（`deriveChapterNodes` / `chapterEndToast`） |
| **路线节点名来源** | `src/core/config/stages.ts` 的 `chapterStageWords(chapterId)`（只读访问器） |
| **路线图页与入口** | `src/presentation/views/ChapterRouteView.vue`；路由 `src/presentation/router.ts`（`/chapter-route`）；入口 `src/presentation/views/ExpeditionView.vue`（`chapter-route-entry`） |
| **战斗结果提示（唯一一份）** | `src/presentation/stores/game.ts` 的 `notifyChallengeOutcome` |
| **单测 / E2E / 截图** | `tests/unit/chapter-nodes.test.ts`；`tests/e2e/chapter-route.spec.ts`；`tools/capture/screenshot.ts --chapter-route` + `tools/capture/chapter-route-fixture.ts`；截图 `artifacts/art-preview/chapter-route-{360x640,430x932}.png` 与 `chapter-route-expedition-*.png` |
