# 《待旦》项目文档与验收记录

从 [世界观与叙事设计](plan.md#世界观与叙事设计) 查看名称由来、裂隙设定和第一章，从 [当前实现](plan.md#当前实现2026-12-03) 查看玩法和代码入口，从 [路线图](roadmap.md#执行状态2026-12-07) 查看交付状态与待验证事项。新手引导的细化设计见 [新手引导细化设计](tutorial-design.md)，其骨架在 [分模块强制引导](plan.md#分模块强制引导)。

| 文件 | 说明 |
|---|---|
| [plan.md](plan.md) | 世界观与叙事设计、当前实现、原始设计方案和各阶段实施修正。工程约束见 [AGENTS.md](../AGENTS.md)。 |
| [新手引导细化设计](tutorial-design.md) | 细化稿，**P0–P3 与 R6 兜底入口已落地（2026-12-07）**。开场任务「荒原之息」三步、20 条分模块强制引导的状态模型、视觉与交互规范、文案草稿、落地清单与验收口径；「未完成的教学」入口的实施口径见 §6.6.1。骨架见 plan.md §分模块强制引导。 |
| [首章叙事反馈设计稿](chapter1-narrative-feedback-design.md) | **v0.4 已实施（2026-12-07）**。第一章「荒原之息」节点「断水 / 已通水」：现状核对（19 条）、10 个节点 vs 每章 31 关的口径矛盾与五个候选映射（拍板方案 E = 词首次出现 + 独立章末节点，共 11 个节点）、呈现位置取舍（拍板**候选 4 = 独立路线图页**）、数据来源与验收口径；实施偏差见 §8.5。来源是[新手引导细化设计](tutorial-design.md) §5.5。 |
| [自动战斗与英灵卡牌重设计 v0.3](battle-card-redesign.md) | 原型与设计沿革，包含六维成长、五行相生相克与自动施法。当前战斗与名册见 plan.md §5.5、§6。 |
| [指定搭档羁绊修正](bond-mechanics-fix.md) | 已实施。记录相济、合围、传令的机制和回归验证。 |
| [资源、背包与材料副本设计](resource-backpack-design.md) | v10 设计记录，包含钱包收敛、经验书、五行技能材料和三档强化石。 |
| [资源、背包与材料副本实现计划](resource-backpack-implementation.md) | v10 迁移、开发顺序和验收记录。 |
| [挂机系统改版](idle-redesign-plan.md) | v11 的独立副本、已通关内容直接掷奖及三通道挂机设计。 |
| [遗物副本](relic-dungeon-plan.md) | v12 的遗物来源、第四条挂机通道与每日额度。 |
| [技能材料阀门](skill-material-valve-design.md) | 已实施。记录 Lv50 技能曲线的设计、取舍与标定入口。 |
| [art-style.md](art-style.md) | 英灵卡面的画风、生产和校验规范。 |
| [roadmap.md](roadmap.md) | P1、P2 的执行顺序、交付物与验收条件。 |
| [deploy.md](deploy.md) | 试玩部署手册：托管形态、持久化、备份恢复演练、回滚、HTTPS、兼容性实测、扩容边界。 |
| [phase11-gate.md](phase11-gate.md) | Phase 11 决策闸门（roadmap P2-3）：判据、实测证据、缺口清单与复审触发条件。 |
| [竞技场先手偏差整改](arena-first-move-fairness.md) | 回合末结算死亡的设计与实施记录，当前样本数据见决策闸门。 |
| [pvp-sampling.md](pvp-sampling.md) | 合成采样口径，以及真实玩家样本的待实施采集方案。 |
| [baselines/](baselines/) | [新号数值](baselines/newplayer.json)、[主线重标](baselines/recalibrate.json)、[三队天梯](baselines/ladder.json)、[竞技合成样本](baselines/pvp-sample.json)和 [浏览器引擎兼容记录](baselines/browser-compat.json)。 |
| [2026-11-18 合并验收记录](acceptance-2026-11-18-886b7c8.md) | `main` 提交 `886b7c8` 的权威链路整改、测试修复与验证结果。 |

实现变更时，在 `plan.md` 对应章节追加实施修正，并同步当前实现、路线图和受影响的工程约定。阶段性设计稿中的数据与取舍保留为当时的记录。
