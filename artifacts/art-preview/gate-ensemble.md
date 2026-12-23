# 《待旦》全员出招、入场与羁绊

[有声实录](gate-ensemble-sound.webm) · [前后排入场](gate-entrance.png) · [六人待机与出手](gate-ensemble.png) · [火牛阵](gate-ember.png) · [合围](gate-ambush.png) · [传令](gate-command.png) · [战斗设计](../hd2d-battle-design.md)

以本项目原有卡面为造型参考，使用内置 ImageGen 为 22 名 R、11 名 N 英灵补齐大招，并为全员制作站姿。33 幅透明立绘为 576 × 768。33 条施法和 72 条入场待机动作均为 512 × 128 的无损 WebP，每条四帧，按人物轮廓拆分后等比例缩放并对齐脚底。入场依次使用起势、落地与起身，平时在后两帧之间切换。服装和飘带都在原画帧中。

[美术配置](../../src/core/config/art.ts) 管理路径与裁框，[出招效果](../../src/presentation/utils/gate-signatures.ts) 和 [羁绊效果](../../src/presentation/utils/gate-partner-effects.ts) 按本场战报绘制。双人演出复用两名参与者各自的独立立绘。按参战者加载站姿，现有六人阵容最多新增 396,544 字节站姿图集。终结技动作只在有对应施法的战斗中加载。

## 素材清单

点击姓名可查看造型参考。下表中的组号用于还原制图顺序，游戏内的试映队伍另见[战斗设计](../hd2d-battle-design.md)。已有 39 名英灵保留此前的立绘和施法动作，详见[上一批素材](gate-signatures.md)与美术配置。

| 序号 | 卡面 | 终结技 | 立绘和施法组 | 入场待机组 |
| --- | --- | --- | --- | --- |
| 1 | R · [卫青](../../public/portraits/weiqing.webp) | 长驱漠北 | 1 · [立绘](../../public/battle/skills/dune.webp) / [施法](../../public/battle/skills/dune-cast.webp) | 1 · [dune](../../public/battle/skills/dune-stance.webp) |
| 2 | R · [马援](../../public/portraits/mayuan.webp) | 马革裹尸 | 1 · [立绘](../../public/battle/skills/spur.webp) / [施法](../../public/battle/skills/spur-cast.webp) | 1 · [spur](../../public/battle/skills/spur-stance.webp) |
| 3 | R · [班超](../../public/portraits/banchao.webp) | 投笔从戎 | 1 · [立绘](../../public/battle/skills/quill.webp) / [施法](../../public/battle/skills/quill-cast.webp) | 1 · [quill](../../public/battle/skills/quill-stance.webp) |
| 4 | R · [曹操](../../public/portraits/caocao.webp) | 挟天子以令 | 1 · [立绘](../../public/battle/skills/edict.webp) / [施法](../../public/battle/skills/edict-cast.webp) | 1 · [edict](../../public/battle/skills/edict-stance.webp) |
| 5 | R · [韩非](../../public/portraits/hanfei.webp) | 法术势 | 2 · [立绘](../../public/battle/skills/statute.webp) / [施法](../../public/battle/skills/statute-cast.webp) | 2 · [statute](../../public/battle/skills/statute-stance.webp) |
| 6 | R · [商鞅](../../public/portraits/shangyang.webp) | 变法图强 | 2 · [立绘](../../public/battle/skills/reform.webp) / [施法](../../public/battle/skills/reform-cast.webp) | 2 · [reform](../../public/battle/skills/reform-stance.webp) |
| 7 | R · [田单](../../public/portraits/tiandan.webp) | 火牛阵 | 2 · [立绘](../../public/battle/skills/ox.webp) / [施法](../../public/battle/skills/ox-cast.webp) | 2 · [ox](../../public/battle/skills/ox-stance.webp) |
| 8 | R · [黄忠](../../public/portraits/huangzhong.webp) | 百步穿杨 | 2 · [立绘](../../public/battle/skills/hawkeye.webp) / [施法](../../public/battle/skills/hawkeye-cast.webp) | 2 · [hawkeye](../../public/battle/skills/hawkeye-stance.webp) |
| 9 | R · [蒙恬](../../public/portraits/mengtian.webp) | 北筑长城 | 3 · [立绘](../../public/battle/skills/wall.webp) / [施法](../../public/battle/skills/wall-cast.webp) | 3 · [wall](../../public/battle/skills/wall-stance.webp) |
| 10 | R · [樊哙](../../public/portraits/fankuai.webp) | 鸿门宴上 | 3 · [立绘](../../public/battle/skills/banquet.webp) / [施法](../../public/battle/skills/banquet-cast.webp) | 3 · [banquet](../../public/battle/skills/banquet-stance.webp) |
| 11 | R · [李靖](../../public/portraits/lijing.webp) | 奇袭阴山 | 3 · [立绘](../../public/battle/skills/night.webp) / [施法](../../public/battle/skills/night-cast.webp) | 3 · [night](../../public/battle/skills/night-stance.webp) |
| 12 | R · [尉迟恭](../../public/portraits/yuchigong.webp) | 单鞭夺槊 | 3 · [立绘](../../public/battle/skills/mace.webp) / [施法](../../public/battle/skills/mace-cast.webp) | 3 · [mace](../../public/battle/skills/mace-stance.webp) |
| 13 | R · [苏秦](../../public/portraits/suqin.webp) | 合纵连横 | 4 · [立绘](../../public/battle/skills/pact.webp) / [施法](../../public/battle/skills/pact-cast.webp) | 4 · [pact](../../public/battle/skills/pact-stance.webp) |
| 14 | R · [范蠡](../../public/portraits/fanli.webp) | 三聚三散 | 4 · [立绘](../../public/battle/skills/wealth.webp) / [施法](../../public/battle/skills/wealth-cast.webp) | 4 · [wealth](../../public/battle/skills/wealth-stance.webp) |
| 15 | R · [狄仁杰](../../public/portraits/direnjie.webp) | 明镜高悬 | 4 · [立绘](../../public/battle/skills/mirror.webp) / [施法](../../public/battle/skills/mirror-cast.webp) | 4 · [mirror](../../public/battle/skills/mirror-stance.webp) |
| 16 | R · [郭子仪](../../public/portraits/guoziyi.webp) | 单骑退回纥 | 4 · [立绘](../../public/battle/skills/truce.webp) / [施法](../../public/battle/skills/truce-cast.webp) | 4 · [truce](../../public/battle/skills/truce-stance.webp) |
| 17 | R · [李悝](../../public/portraits/likui.webp) | 法经变法 | 5 · [立绘](../../public/battle/skills/codex.webp) / [施法](../../public/battle/skills/codex-cast.webp) | 5 · [codex](../../public/battle/skills/codex-stance.webp) |
| 18 | R · [沈括](../../public/portraits/shenkuo.webp) | 梦溪笔谈 | 5 · [立绘](../../public/battle/skills/lodestone.webp) / [施法](../../public/battle/skills/lodestone-cast.webp) | 5 · [lodestone](../../public/battle/skills/lodestone-stance.webp) |
| 19 | R · [毕昇](../../public/portraits/bisheng.webp) | 活字印刷 | 5 · [立绘](../../public/battle/skills/type.webp) / [施法](../../public/battle/skills/type-cast.webp) | 5 · [type](../../public/battle/skills/type-stance.webp) |
| 20 | R · [蔡伦](../../public/portraits/cailun.webp) | 造纸之法 | 5 · [立绘](../../public/battle/skills/paper.webp) / [施法](../../public/battle/skills/paper-cast.webp) | 5 · [paper](../../public/battle/skills/paper-stance.webp) |
| 21 | R · [张衡](../../public/portraits/zhangheng.webp) | 浑天仪 | 6 · [立绘](../../public/battle/skills/cosmos.webp) / [施法](../../public/battle/skills/cosmos-cast.webp) | 6 · [cosmos](../../public/battle/skills/cosmos-stance.webp) |
| 22 | R · [玄奘](../../public/portraits/xuanzang.webp) | 西行求法 | 6 · [立绘](../../public/battle/skills/pilgrimage.webp) / [施法](../../public/battle/skills/pilgrimage-cast.webp) | 6 · [pilgrimage](../../public/battle/skills/pilgrimage-stance.webp) |
| 23 | N · [妇好](../../public/portraits/fuhao.webp) | 妇好将军 | 6 · [立绘](../../public/battle/skills/bronze.webp) / [施法](../../public/battle/skills/bronze-cast.webp) | 6 · [bronze](../../public/battle/skills/bronze-stance.webp) |
| 24 | N · [蔡文姬](../../public/portraits/caiwenji.webp) | 悲愤成辞 | 6 · [立绘](../../public/battle/skills/elegy.webp) / [施法](../../public/battle/skills/elegy-cast.webp) | 6 · [elegy](../../public/battle/skills/elegy-stance.webp) |
| 25 | N · [班昭](../../public/portraits/banzhao.webp) | 续修汉书 | 7 · [立绘](../../public/battle/skills/annals.webp) / [施法](../../public/battle/skills/annals-cast.webp) | 7 · [annals](../../public/battle/skills/annals-stance.webp) |
| 26 | N · [宣文君](../../public/portraits/xuanwenjun.webp) | 隔幔授经 | 7 · [立绘](../../public/battle/skills/academy.webp) / [施法](../../public/battle/skills/academy-cast.webp) | 7 · [academy](../../public/battle/skills/academy-stance.webp) |
| 27 | N · [冼夫人](../../public/portraits/xianfuren.webp) | 抚蛮安民 | 7 · [立绘](../../public/battle/skills/jade.webp) / [施法](../../public/battle/skills/jade-cast.webp) | 7 · [jade](../../public/battle/skills/jade-stance.webp) |
| 28 | N · [陶渊明](../../public/portraits/taoyuanming.webp) | 归园田居 | 8 · [立绘](../../public/battle/skills/harvest.webp) / [施法](../../public/battle/skills/harvest-cast.webp) | 7 · [harvest](../../public/battle/skills/harvest-stance.webp) |
| 29 | N · [郑和](../../public/portraits/zhenghe.webp) | 下西洋 | 8 · [立绘](../../public/battle/skills/sails.webp) / [施法](../../public/battle/skills/sails-cast.webp) | 8 · [sails](../../public/battle/skills/sails-stance.webp) |
| 30 | N · [文天祥](../../public/portraits/wentianxiang.webp) | 留取丹心 | 8 · [立绘](../../public/battle/skills/heart.webp) / [施法](../../public/battle/skills/heart-cast.webp) | 8 · [heart](../../public/battle/skills/heart-stance.webp) |
| 31 | N · [袁崇焕](../../public/portraits/yuanchonghuan.webp) | 宁远城守 | 9 · [立绘](../../public/battle/skills/fortress.webp) / [施法](../../public/battle/skills/fortress-cast.webp) | 8 · [fortress](../../public/battle/skills/fortress-stance.webp) |
| 32 | N · [李时珍](../../public/portraits/lishizhen.webp) | 本草纲目 | 9 · [立绘](../../public/battle/skills/herbal.webp) / [施法](../../public/battle/skills/herbal-cast.webp) | 8 · [herbal](../../public/battle/skills/herbal-stance.webp) |
| 33 | N · [徐霞客](../../public/portraits/xuxiake.webp) | 游历山河 | 9 · [立绘](../../public/battle/skills/peaks.webp) / [施法](../../public/battle/skills/peaks-cast.webp) | 9 · [peaks](../../public/battle/skills/peaks-stance.webp) |
| 34 | SSR · [项羽](../../public/portraits/xiangyu.webp) | 力拔千钧 | 沿用 | 9 · [quake](../../public/battle/skills/quake-stance.webp) |
| 35 | SSR · [韩信](../../public/portraits/hanxin.webp) | 多路奇袭 | 沿用 | 9 · [standard](../../public/battle/skills/standard-stance.webp) |
| 36 | SSR · [诸葛亮](../../public/portraits/zhugeliang.webp) | 八阵图 | 沿用 | 9 · [trigram](../../public/battle/skills/trigram-stance.webp) |
| 37 | SSR · [李白](../../public/portraits/libai.webp) | 诗剑 | 沿用 | 10 · [ink](../../public/battle/skills/ink-stance.webp) |
| 38 | SSR · [祖冲之](../../public/portraits/zuchongzhi.webp) | 圆之率 | 沿用 | 10 · [orbit](../../public/battle/skills/orbit-stance.webp) |
| 39 | SSR · [孙武](../../public/portraits/sunwu.webp) | 兵法十三篇 | 沿用 | 10 · [manual](../../public/battle/skills/manual-stance.webp) |
| 40 | SSR · [亚历山大大帝](../../public/portraits/alexander.webp) | 冲阵 | 沿用 | 10 · [solar](../../public/battle/skills/solar-stance.webp) |
| 41 | SSR · [拿破仑](../../public/portraits/napoleon.webp) | 炮阵 | 沿用 | 11 · [salvo](../../public/battle/skills/salvo-stance.webp) |
| 42 | SSR · [凯撒](../../public/portraits/caesar.webp) | 凯旋 | 沿用 | 11 · [laurel](../../public/battle/skills/laurel-stance.webp) |
| 43 | SSR · [汉尼拔](../../public/portraits/hannibal.webp) | 坎尼会战 | 沿用 | 11 · [pincer](../../public/battle/skills/pincer-stance.webp) |
| 44 | SSR · [阿基米德](../../public/portraits/archimedes.webp) | 死亡杠杆 | 沿用 | 11 · [fulcrum](../../public/battle/skills/fulcrum-stance.webp) |
| 45 | SSR · [圣女贞德](../../public/portraits/jeannedarc.webp) | 圣旗 | 沿用 | 12 · [banner](../../public/battle/skills/banner-stance.webp) |
| 46 | SR · [南丁格尔](../../public/portraits/nangdengel.webp) | 提灯夜巡 | 沿用 | 12 · [lamp](../../public/battle/skills/lamp-stance.webp) |
| 47 | SR · [特斯拉](../../public/portraits/tesla.webp) | 感应之轮 | 沿用 | 12 · [coil](../../public/battle/skills/coil-stance.webp) |
| 48 | SR · [图灵](../../public/portraits/turing.webp) | 停机问题 | 沿用 | 12 · [cipher](../../public/battle/skills/cipher-stance.webp) |
| 49 | SR · [鲁班](../../public/portraits/luban.webp) | 机关之巧 | 沿用 | 13 · [woodbird](../../public/battle/skills/woodbird-stance.webp) |
| 50 | SR · [成吉思汗](../../public/portraits/chengjisihan.webp) | 怯薛连阵 | 沿用 | 13 · [volley](../../public/battle/skills/volley-stance.webp) |
| 51 | SR · [李冰](../../public/portraits/libing.webp) | 都江堰 | 沿用 | 13 · [flood](../../public/battle/skills/flood-stance.webp) |
| 52 | SR · [张骞](../../public/portraits/zhangqian.webp) | 凿空西域 | 沿用 | 13 · [route](../../public/battle/skills/route-stance.webp) |
| 53 | SR · [伊丽莎白一世](../../public/portraits/elizabeth.webp) | 海权之眼 | 沿用 | 14 · [fleet](../../public/battle/skills/fleet-stance.webp) |
| 54 | SR · [伽利略](../../public/portraits/galileo.webp) | 望远镜 | 沿用 | 14 · [scope](../../public/battle/skills/scope-stance.webp) |
| 55 | SR · [达·芬奇](../../public/portraits/davinci.webp) | 飞行之翼 | 沿用 | 14 · [glider](../../public/battle/skills/glider-stance.webp) |
| 56 | SR · [戚继光](../../public/portraits/qijiguang.webp) | 鸳鸯阵 | 沿用 | 14 · [guard](../../public/battle/skills/guard-stance.webp) |
| 57 | SR · [周瑜](../../public/portraits/zhouyu.webp) | 赤壁借火 | 沿用 | 15 · [fire](../../public/battle/skills/fire-stance.webp) |
| 58 | SR · [牛顿](../../public/portraits/newton.webp) | 万有引力 | 沿用 | 15 · [gravity](../../public/battle/skills/gravity-stance.webp) |
| 59 | SR · [居里夫人](../../public/portraits/curie.webp) | 镭 | 沿用 | 15 · [radium](../../public/battle/skills/radium-stance.webp) |
| 60 | SR · [李广](../../public/portraits/liguang.webp) | 飞将军 | 沿用 | 15 · [falcon](../../public/battle/skills/falcon-stance.webp) |
| 61 | SR · [孙膑](../../public/portraits/sunbin.webp) | 减灶诱敌 | 沿用 | 16 · [decoy](../../public/battle/skills/decoy-stance.webp) |
| 62 | SR · [张良](../../public/portraits/zhangliang.webp) | 运筹帷幄 | 沿用 | 16 · [scroll](../../public/battle/skills/scroll-stance.webp) |
| 63 | SR · [霍去病](../../public/portraits/huoqingbing.webp) | 封狼居胥 | 沿用 | 16 · [rush](../../public/battle/skills/rush-stance.webp) |
| 64 | SR · [屋大维](../../public/portraits/octave.webp) | 元老院之治 | 沿用 | 16 · [senate](../../public/battle/skills/senate-stance.webp) |
| 65 | SR · [亚里士多德](../../public/portraits/aristotle.webp) | 格物致知 | 沿用 | 17 · [logic](../../public/battle/skills/logic-stance.webp) |
| 66 | SR · [华佗](../../public/portraits/huatuo.webp) | 青囊之术 | 沿用 | 17 · [leaf](../../public/battle/skills/leaf-stance.webp) |
| 67 | SR · [扁鹊](../../public/portraits/bianque.webp) | 望诊知病 | 沿用 | 17 · [pulse](../../public/battle/skills/pulse-stance.webp) |
| 68 | SR · [岳飞](../../public/portraits/yuefei.webp) | 还我河山 | 沿用 | 17 · [rampart](../../public/battle/skills/rampart-stance.webp) |
| 69 | SR · [苏格拉底](../../public/portraits/sugeliadi.webp) | 诘问之辩 | 沿用 | 18 · [dialogue](../../public/battle/skills/dialogue-stance.webp) |
| 70 | R · [赵云](../../public/portraits/zhaoyun.webp) | 一身是胆 | 沿用 | 18 · [dragon](../../public/battle/skills/dragon-stance.webp) |
| 71 | R · [张飞](../../public/portraits/zhangfei.webp) | 当阳桥头 | 沿用 | 18 · [roar](../../public/battle/skills/roar-stance.webp) |
| 72 | N · [王昭君](../../public/portraits/wangzhaojun.webp) | 出塞和亲 | 沿用 | 18 · [lute](../../public/battle/skills/lute-stance.webp) |

## 生成提示词

以下五段是各组使用的原始前缀。每个组按上表从上到下输入对应卡面，施法与站姿组均在末尾附上[像素画风参考](../../public/battle/techniques.webp)。每段前缀后接本组角色描述，以单个空格分隔。立绘用 `Character 1: `、`Character 2: ` 依次标注，动作改为 `ROW 1: `、`ROW 2: `，每组重新编号。

### 四人立绘，组 1 至 6

```text
Adapt these four supplied original game card illustrations into four NEW dynamic ultimate cut-in illustrations for the same fantasy RPG. Portrait aspect 4:5, strictly 2x2 grid of four separate waist-up character cutouts on TRUE TRANSPARENT alpha, no text, graphic frames or backgrounds. Input order: top left, top right, bottom left, bottom right. Give every hero a NEW dramatic casting action, heroic intense expression, highly dynamic diagonal gesture and strong foreshortening. Match each corresponding input character design and wardrobe. Premium painterly anime fantasy game illustration with polished sharp ink edges, finely detailed armor, windblown cloth and hair, dramatic golden rim light. Portraits should be large, with entire head fully visible, faces around the upper third of their own cell, cropping at waist. Keep all props and hair inside their own area. Each one is an independent silhouette with a clear margin of transparent space between the rows AND between columns to allow automatic cropping. NO scenery, no panel dividers, lettering or floating shapes. Keep the central horizontal and vertical seams fully transparent. EXACTLY four different adult characters.
```

### 四人施法，组 1 至 6

```text
Adapt the provided four original game character assets into a new hand-pixelled ultimate casting animation atlas. The last reference image is ONLY the example pixel style and rear view. Make a SQUARE transparent PNG. Precisely FOUR COLUMNS and FOUR ROWS of equal square cells with one full body pixel sprite in each cell, total sixteen. No text, captions, grid, outlines around cells, shadows, or background. ONE character per row, same outfit identity as the respective supplied portrait. All figures shown primarily from the BACK, facing upper right toward the enemy, strong silhouette at tiny scale. Heroic proportions, four heads tall, chunky crisp stepped pixel shading like reference. Four DISTINCT keyframes for every character arranged left to right: coiled anticipation low with knees bent, rising windup arms drawn back higher and cloth trailing, dramatic extended airborne full release high and forward toward upper right, lowered deep landing follow-through and arms dropped with cloth whipping around. Noticeable changes in body posture and gesture in every frame. Costume consistent. No floating particles or detached elements, individual bodies fully visible with head and feet never clipped. Leave a clear gap on every side of EVERY pose. Keep strict equal 4x4 grid. Top to bottom rows correspond to input heroes 1 through 4.
```

### 三人立绘，组 7 至 9

```text
Adapt the THREE supplied original fantasy RPG game card assets into three polished separate waist-up cut-in character illustrations, in one HORIZONTAL ROW, transparent PNG aspect ratio 5:2. One portrait per equal third of the width. NO writing, no borders or background, clear transparent margin separating characters. Preserve each outfit, face, hair, costume in order from left to right. Whole heads clearly visible. Dramatic NEW ultimate action, foreshortened gestures, blowing cloth, warm backlit rim, detailed painterly premium anime fantasy rendering, poses cropped at waist, front view from slightly below.
```

### 三人施法，组 7 至 9

```text
Adapt the provided three original game character assets into a new hand-pixelled ultimate casting animation atlas. The last reference image is ONLY the example pixel style and rear view. Make a landscape 4:3 transparent PNG. Precisely FOUR COLUMNS and THREE ROWS of equal square cells with one full body pixel sprite in each cell, total twelve. No text, captions, grid, outlines around cells, shadows, or background. ONE character per row, same outfit identity as the respective supplied portrait. All figures shown primarily from the BACK, facing upper right toward the enemy, strong silhouette at tiny scale. Heroic proportions, four heads tall, chunky crisp stepped pixel shading like reference. Four DISTINCT keyframes for every character arranged left to right: coiled anticipation low with knees bent, rising windup arms drawn back higher and cloth trailing, dramatic extended airborne full release high and forward toward upper right, lowered deep landing follow-through and arms dropped with cloth whipping around. Noticeable changes in body posture and gesture in every frame. Costume consistent. No floating particles or detached elements, individual bodies fully visible with head and feet never clipped. Leave a clear gap on every side of EVERY pose. Keep strict equal 4x3 grid. Top to bottom rows correspond to input heroes 1 through 3.
```

### 全员入场与待机，组 1 至 18

```text
Adapt the first FOUR supplied original game card illustrations into a hand-pixelled character sprite atlas. Last reference only demonstrates pixel art style and rear view. Square 1:1 PNG on true transparent alpha. EXACT LAYOUT: FOUR COLUMNS and FOUR ROWS of equal square cells. Exactly SIXTEEN separate full body figures each with generous clear margins on all sides. NO gridlines, text, effects, background, shadows or extra props. One hero per row, same outfit and hair as the corresponding reference. Rear three quarter view from BEHIND, facing up and a little right, back towards camera. Chunky pixel clusters, high contrast readable silhouettes, heroic 4 heads tall. Each row is an entrance and two-frame idle sequence. Left to right poses per row: 1. low dynamic crouched landing, bent knees robes blowing back. 2. rising into a dramatic salute with raised arm, cloak flying. 3. standing upright relaxed at rest, arms lowered. 4. alternate idle, same foot positions as third, shoulders higher, lifted prop and noticeably DIFFERENT windblown cape or hair. Consistent height scale. All FOUR rows MUST be present in reference order from top to bottom, four poses each. No clipping or touching between figures.
```

### 角色描述

| 序号 | 英灵 | 原始描述 |
| --- | --- | --- |
| 1 | 卫青 | white gold armor, black topknot, teal scarf whipping overhead, curved silver sword sweeps. |
| 2 | 马援 | bronze armor and red plume, broad mantle billows as he drives his blade downward. |
| 3 | 班超 | brown leather scout, beard and topknot, flings a gold calligraphy brush. |
| 4 | 曹操 | regal black gold robes, tall gold crown and burgundy cape, commands with golden seal. |
| 5 | 韩非 | black scholar hat and black-blue robes, raises scroll with icy magic. |
| 6 | 商鞅 | black and maroon robes, high topknot, sweeps green bamboo law tablet outward. |
| 7 | 田单 | crimson cape in flames and black bronze armor, long dark hair, ember slash. |
| 8 | 黄忠 | white bearded old archer in gold armor, dark cloak, looses a glowing golden arrow. |
| 9 | 蒙恬 | dark metal armor red crest, raises long spear and protects flank. |
| 10 | 樊哙 | stocky warrior in grey plate helmet, lunges with bronze hammer. |
| 11 | 李靖 | white silver lamellar armor and red cape, straight sword raised high. |
| 12 | 尉迟恭 | huge bearded dark green armored warrior, red sash, sweeping a heavy iron staff. |
| 13 | 苏秦 | male robed scholar with wide round hat, slate blue cape, unfurls scroll with silk ribbons. |
| 14 | 范蠡 | white headwrap, white sleeves and charcoal robe, holds gold abacus and coins. |
| 15 | 狄仁杰 | older man with tall black magistrate cap and scarlet robes, gestures with radiant mirror. |
| 16 | 郭子仪 | old general with gray beard, fur collar on purple armor, raises golden standard. |
| 17 | 李悝 | earth brown scholar, blue sash, black topknot holding open book. |
| 18 | 沈括 | older sage in pale blue patterned robes and dark cap, lifts gold compass. |
| 19 | 毕昇 | inventor in brown tunic, black hair, raises engraved printing block of gold. |
| 20 | 蔡伦 | artisan in dark green robes and tall hat, loose white paper sheets swirling from hands. |
| 21 | 张衡 | navy scholar cap, deep blue robes, holds gold astronomical sphere aloft. |
| 22 | 玄奘 | shaven head monk wearing red and ochre robes, spinning a ring of wooden prayer beads. |
| 23 | 妇好 | female warrior in bronze gold armor and black cape with high bun, sweeping bronze battle axe. |
| 24 | 蔡文姬 | woman with long flowing black hair and white robes playing a brown huqin, pale blue silk. |
| 25 | 班昭 | woman with high bun in royal blue robes and white sleeves, opens long scroll. |
| 26 | 宣文君 | woman with emerald gold flowing robes and elaborate bun, jade books. |
| 27 | 冼夫人 | woman general in green armor and emerald hood, red plume, raises short sword to rally. |
| 28 | 陶渊明 | man with black head scarf, white robes carrying a cup and golden chrysanthemums. |
| 29 | 郑和 | admiral in dark blue robe and tall black cap, raises folded nautical map in spray. |
| 30 | 文天祥 | white robes black cape and crimson lining, palm forward with crimson heart flame. |
| 31 | 袁崇焕 | red tunic gold armored officer, tall black cap raising red banner. |
| 32 | 李时珍 | physician in sage green robe lifts white herb scroll in a ring of green leaves. |
| 33 | 徐霞客 | traveler in broad straw hat, tan tunic, reed backpack, holds a folding landscape scroll. |
| 34 | 项羽 | red black warrior gold trim crimson long cape and large sword. |
| 35 | 韩信 | tall golden crown, black and gold armor, long dark cape, golden spear. |
| 36 | 诸葛亮 | white blue streamers, feather fan, dark headdress. |
| 37 | 李白 | long dark hair, flowing white robes with touches red, sword. |
| 38 | 祖冲之 | turquoise robes, white sleeves, topknot, golden armillary. |
| 39 | 孙武 | tall hat black gold armor, folding bamboo slips. |
| 40 | 亚历山大大帝 | bronze gold headband, purple cape, spear. |
| 41 | 拿破仑 | navy bicorne with gold trim, dark blue coat white sash. |
| 42 | 凯撒 | red toga white robes, golden eagle staff. |
| 43 | 汉尼拔 | bronze leather armor, dark red cape, round shield. |
| 44 | 阿基米德 | bearded man cream blue toga, bronze geometric calipers. |
| 45 | 圣女贞德 | woman knight in white gold plate bearing white banner with gold embroidery. |
| 46 | 南丁格尔 | teal dress, brown bun, holds lantern. |
| 47 | 特斯拉 | inventor in red vest brown leather pack white sleeves copper coil. |
| 48 | 图灵 | slim navy blue suit black short hair holding brass gear. |
| 49 | 鲁班 | brown craftsman robes and high bun holding model wooden bird. |
| 50 | 成吉思汗 | dark fur cap, charcoal fur coat and bow. |
| 51 | 李冰 | wide straw hat, teal and white robes, blue silk. |
| 52 | 张骞 | emerald high cap, green robes, red tasseled banner. |
| 53 | 伊丽莎白一世 | woman in dark scarlet Tudor dress and white high collar, compass. |
| 54 | 伽利略 | white-haired scientist in navy robes with telescope. |
| 55 | 达·芬奇 | curly brown hair terracotta sleeves with wood glider. |
| 56 | 戚继光 | red black gold armor waving red flags. |
| 57 | 周瑜 | turquoise headband teal cape and peacock fan. |
| 58 | 牛顿 | white curly wig dark coat and prism. |
| 59 | 居里夫人 | woman, teal sleeves white apron and cyan vial. |
| 60 | 李广 | red hooded archer with brown armor and bow. |
| 61 | 孙膑 | brown bronze strategist robes and folded map. |
| 62 | 张良 | sky blue scholar robes dark crown raising gold scroll. |
| 63 | 霍去病 | silver spiked helmet red cape and silver spear. |
| 64 | 屋大维 | white and purple robes, golden staff. |
| 65 | 亚里士多德 | bearded man with cream and ochre toga and book. |
| 66 | 华佗 | forest green physician with herbal satchel. |
| 67 | 扁鹊 | white robes and long hair turquoise scarf wooden medicine chest. |
| 68 | 岳飞 | red plume black gold armor spear and dark cape. |
| 69 | 苏格拉底 | old curly bearded philosopher in white robes holding parchment. |
| 70 | 赵云 | silver helmet white bright armor with long royal blue cape and silver spear. |
| 71 | 张飞 | muscular bearded warrior in black and russet armor, red mantle and long polearm. |
| 72 | 王昭君 | woman in red and aqua flowing silk, high bun with gold hair pins and pipa lute. |
