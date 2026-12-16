# 《待旦》高稀有度终结技素材

[有声连放](gate-thunder-sound.webm) · [炮阵队二连击](gate-thunder.png) · [海权之眼三连击](gate-combo.png) · [战斗设计](../hd2d-battle-design.md)

项目原有卡面与像素图集提供造型参考，使用内置 ImageGen 生成透明分组图。按人物轮廓拆出 27 幅 576 × 768 立绘和 33 条无损 WebP 动作条。每条 512 × 128，同一行的四个姿势按统一比例缩放、对齐脚底，四边留出透明像素。角色映射与图集裁框由 [art.ts](../../src/core/config/art.ts) 管理，连放阵容在 [economy.ts](../../src/core/config/economy.ts)，施法与落点见 [gate-signatures.ts](../../src/presentation/utils/gate-signatures.ts)。

## 本次新增素材

| 英灵 | 终结技 | 立绘 | 四帧动作 | 分组 |
| --- | --- | --- | --- | --- |
| SSR · 祖冲之 | 圆之率 | [独立立绘](../../public/battle/skills/orbit.webp) | [orbit](../../public/battle/skills/orbit-cast.webp) | 1 |
| SSR · 孙武 | 兵法十三篇 | [独立立绘](../../public/battle/skills/manual.webp) | [manual](../../public/battle/skills/manual-cast.webp) | 1 |
| SSR · 亚历山大大帝 | 冲阵 | [独立立绘](../../public/battle/skills/solar.webp) | [solar](../../public/battle/skills/solar-cast.webp) | 1 |
| SSR · 拿破仑 | 炮阵 | [独立立绘](../../public/battle/skills/salvo.webp) | [salvo](../../public/battle/skills/salvo-cast.webp) | 1 |
| SSR · 凯撒 | 凯旋 | [独立立绘](../../public/battle/skills/laurel.webp) | [laurel](../../public/battle/skills/laurel-cast.webp) | 2 |
| SSR · 汉尼拔 | 坎尼会战 | [独立立绘](../../public/battle/skills/pincer.webp) | [pincer](../../public/battle/skills/pincer-cast.webp) | 2 |
| SSR · 阿基米德 | 死亡杠杆 | [独立立绘](../../public/battle/skills/fulcrum.webp) | [fulcrum](../../public/battle/skills/fulcrum-cast.webp) | 2 |
| SSR · 圣女贞德 | 圣旗 | [独立立绘](../../public/battle/skills/banner.webp) | [banner](../../public/battle/skills/banner-cast.webp) | 2 |
| SR · 南丁格尔 | 提灯夜巡 | [独立立绘](../../public/battle/skills/lamp.webp) | [lamp](../../public/battle/skills/lamp-cast.webp) | 3 |
| SR · 图灵 | 停机问题 | [独立立绘](../../public/battle/skills/cipher.webp) | [cipher](../../public/battle/skills/cipher-cast.webp) | 3 |
| SR · 成吉思汗 | 怯薛连阵 | [独立立绘](../../public/battle/skills/volley.webp) | [volley](../../public/battle/skills/volley-cast.webp) | 3 |
| SR · 李冰 | 都江堰 | [独立立绘](../../public/battle/skills/flood.webp) | [flood](../../public/battle/skills/flood-cast.webp) | 3 |
| SR · 张骞 | 凿空西域 | [独立立绘](../../public/battle/skills/route.webp) | [route](../../public/battle/skills/route-cast.webp) | 4 |
| SR · 伊丽莎白一世 | 海权之眼 | [独立立绘](../../public/battle/skills/fleet.webp) | [fleet](../../public/battle/skills/fleet-cast.webp) | 4 |
| SR · 伽利略 | 望远镜 | [独立立绘](../../public/battle/skills/scope.webp) | [scope](../../public/battle/skills/scope-cast.webp) | 4 |
| SR · 达·芬奇 | 飞行之翼 | [独立立绘](../../public/battle/skills/glider.webp) | [glider](../../public/battle/skills/glider-cast.webp) | 4 |
| SR · 戚继光 | 鸳鸯阵 | [独立立绘](../../public/battle/skills/guard.webp) | [guard](../../public/battle/skills/guard-cast.webp) | 5 |
| SR · 周瑜 | 赤壁借火 | [独立立绘](../../public/battle/skills/fire.webp) | [fire](../../public/battle/skills/fire-cast.webp) | 5 |
| SR · 牛顿 | 万有引力 | [独立立绘](../../public/battle/skills/gravity.webp) | [gravity](../../public/battle/skills/gravity-cast.webp) | 5 |
| SR · 居里夫人 | 镭 | [独立立绘](../../public/battle/skills/radium.webp) | [radium](../../public/battle/skills/radium-cast.webp) | 5 |
| SR · 孙膑 | 减灶诱敌 | [独立立绘](../../public/battle/skills/decoy.webp) | [decoy](../../public/battle/skills/decoy-cast.webp) | 6 |
| SR · 霍去病 | 封狼居胥 | [独立立绘](../../public/battle/skills/rush.webp) | [rush](../../public/battle/skills/rush-cast.webp) | 6 |
| SR · 屋大维 | 元老院之治 | [独立立绘](../../public/battle/skills/senate.webp) | [senate](../../public/battle/skills/senate-cast.webp) | 6 |
| SR · 亚里士多德 | 格物致知 | [独立立绘](../../public/battle/skills/logic.webp) | [logic](../../public/battle/skills/logic-cast.webp) | 6 |
| SR · 扁鹊 | 望诊知病 | [独立立绘](../../public/battle/skills/pulse.webp) | [pulse](../../public/battle/skills/pulse-cast.webp) | 7 |
| SR · 岳飞 | 还我河山 | [独立立绘](../../public/battle/skills/rampart.webp) | [rampart](../../public/battle/skills/rampart-cast.webp) | 7 |
| SR · 苏格拉底 | 诘问之辩 | [独立立绘](../../public/battle/skills/dialogue.webp) | [dialogue](../../public/battle/skills/dialogue-cast.webp) | 7 |
| SR · 特斯拉 | 感应之轮 | [沿用原立绘](../../public/battle/tempest.webp) | [coil](../../public/battle/skills/coil-cast.webp) | 7 |
| SSR · 项羽 | 力拔千钧 | [沿用原立绘](../../public/battle/vanguard.webp) | [quake](../../public/battle/skills/quake-cast.webp) | 8 |
| SSR · 韩信 | 多路奇袭 | [沿用原立绘](../../public/battle/vanguard.webp) | [standard](../../public/battle/skills/standard-cast.webp) | 8 |
| SSR · 李白 | 诗剑 | [沿用原立绘](../../public/battle/tempest.webp) | [ink](../../public/battle/skills/ink-cast.webp) | 8 |
| SR · 张良 | 运筹帷幄 | [沿用原立绘](../../public/battle/wisdom.webp) | [scroll](../../public/battle/skills/scroll-cast.webp) | 8 |
| SR · 华佗 | 青囊之术 | [沿用原立绘](../../public/battle/wisdom.webp) | [leaf](../../public/battle/skills/leaf-cast.webp) | 8 |

## 制作提示词

第 1 至 6 组立绘按「立绘通用段 + 空格 + 人物段」生成。第 1 至 7 组动作按「动作通用段 + 空格 + 人物段」生成，把人物段的 Character 改为 ROW。每组画面和参考图按表中顺序排列，动作额外使用 [第二队图集](../../public/battle/techniques.webp) 作风格参考。第 7 组立绘和第 8 组动作使用单独的完整提示词。

### 立绘通用段

Adapt these four supplied original game card illustrations into four NEW dynamic ultimate cut-in illustrations for the same fantasy RPG. Portrait aspect 4:5, strictly 2x2 grid of four separate waist-up character cutouts on TRUE TRANSPARENT alpha, no text, graphic frames or backgrounds. Input order: top left, top right, bottom left, bottom right. Give every hero a NEW dramatic casting action, heroic intense expression, highly dynamic diagonal gesture and strong foreshortening. Match each corresponding input character design and wardrobe. Premium painterly anime fantasy game illustration with polished sharp ink edges, finely detailed armor, windblown cloth and hair, dramatic golden rim light. Portraits should be large, with entire head fully visible, faces around the upper third of their own cell, cropping at waist. Keep all props and hair inside their own area. Each one is an independent silhouette with a clear margin of transparent space between the rows AND between columns to allow automatic cropping. NO scenery, no panel dividers, lettering or floating shapes. Keep the central horizontal and vertical seams fully transparent. EXACTLY four different adult characters.

### 动作通用段

Adapt the provided four original game character assets into a new hand-pixelled ultimate casting animation atlas. The last reference image is ONLY the example pixel style and rear view. Make a SQUARE transparent PNG. Precisely FOUR COLUMNS and FOUR ROWS of equal square cells with one full body pixel sprite in each cell, total sixteen. No text, captions, grid, outlines around cells, shadows, or background. ONE character per row, same outfit identity as the respective supplied portrait. All figures shown primarily from the BACK, facing upper right toward the enemy, strong silhouette at tiny scale. Heroic proportions, four heads tall, chunky crisp stepped pixel shading like reference. Four DISTINCT keyframes for every character arranged left to right: coiled anticipation low with knees bent, rising windup arms drawn back higher and cloth trailing, dramatic extended airborne full release high and forward toward upper right, lowered deep landing follow-through and arms dropped with cloth whipping around. Noticeable changes in body posture and gesture in every frame. Costume consistent. No floating particles or detached elements, individual bodies fully visible with head and feet never clipped. Leave a clear gap on every side of EVERY pose. Keep strict equal 4x4 grid. Top to bottom rows correspond to input heroes 1 through 4.

### 第 1 组

[祖冲之](../../public/portraits/zuchongzhi.webp) · [孙武](../../public/portraits/sunwu.webp) · [亚历山大大帝](../../public/portraits/alexander.webp) · [拿破仑](../../public/portraits/napoleon.webp)

Character 1: turquoise-robed scholar with topknot, flaring white cuffs, unfolding a gold armillary model, sending nested golden circles from his palm. Character 2: black lamellar commander with square blue crest, gilded trim, casting a fan of radiant bamboo slips of strategy with one sweeping arm. Character 3: brunette gold headband and bronze cuirass, purple scarf sweeping behind him, strong forward vault with a long spear, sunburst emblem. Character 4: navy dress-coat commander with distinctive black bicorne and white sash, gold epaulets, commanding arm sweeping ahead, fire embers.

### 第 2 组

[凯撒](../../public/portraits/caesar.webp) · [汉尼拔](../../public/portraits/hannibal.webp) · [阿基米德](../../public/portraits/archimedes.webp) · [圣女贞德](../../public/portraits/jeannedarc.webp)

Character 1: short black hair and white toga over mail, deep scarlet cloak, sweeping golden eagle standard aloft, laurel leaves. Character 2: carthaginian grim bronze scale-armored captain with cropped hair, maroon cape, round bronze shield and curved blade, pivoting into a flanking slash. Character 3: curly brown beard and white teal toga, bringing a large brass compass lever down in a sweeping arc, waterlike spirals. Character 4: ivory headscarf and chainmail, adult standard bearer dramatically unfurling a white and gold banner with red embroidery, golden feathers.

### 第 3 组

[南丁格尔](../../public/portraits/nangdengel.webp) · [图灵](../../public/portraits/turing.webp) · [成吉思汗](../../public/portraits/chengjisihan.webp) · [李冰](../../public/portraits/libing.webp)

Character 1: healer in deep teal and navy Victorian cloak, raising a brilliant golden lantern high to dispel darkness. Character 2: sharp angular black glasses, navy waistcoat and long coat, unleashing a brass clockwork cipher wheel. Character 3: dark fur and gray wolf pelt headdress, rugged rider drawing a sweeping golden bow. Character 4: dark teal Chinese scholar in a broad reed rain hat splitting a sweeping crest of turquoise water with raised arms.

### 第 4 组

[张骞](../../public/portraits/zhangqian.webp) · [伊丽莎白一世](../../public/portraits/elizabeth.webp) · [伽利略](../../public/portraits/galileo.webp) · [达·芬奇](../../public/portraits/davinci.webp)

Character 1: ancient court traveler in long emerald robe and tall black court hat raising a red tasseled envoy staff. Character 2: dignified queen in crimson embroidered dress with silver ruff, hoisting a brass nautical compass and looping pearls. Character 3: elderly sage with white beard and long navy robe, sweeping an elegant gold spyglass up into the sky. Character 4: curly dark brown hair and beard, inventor in an ochre cloak extending a mechanical golden wing glider.

### 第 5 组

[戚继光](../../public/portraits/qijiguang.webp) · [周瑜](../../public/portraits/zhouyu.webp) · [牛顿](../../public/portraits/newton.webp) · [居里夫人](../../public/portraits/curie.webp)

Character 1: black armor with red cape and high hairbun, commander swinging paired gold and crimson formation pennants. Character 2: silver armor and teal cape, young general fanning the flames outward with a large peacock feather fan. Character 3: silver wavy hair, white collar and dark academic coat, arms casting a golden orrery and rainbow prism. Character 4: adult woman in deep teal sleeves white apron, brown hair pinned up, extending a luminous turquoise vial.

### 第 6 组

[孙膑](../../public/portraits/sunbin.webp) · [霍去病](../../public/portraits/huoqingbing.webp) · [屋大维](../../public/portraits/octave.webp) · [亚里士多德](../../public/portraits/aristotle.webp)

Character 1: young Chinese strategist with topknot in dark brown armor, sweeping a folded map and slamming a glowing palm seal down. Character 2: silver wolf crest helm and steel armor, streaming red cape, energetic lunging double thrust. Character 3: Roman court sovereign in purple and white embroidered toga with gilded scepter held high. Character 4: Greek philosopher, curly hair, trimmed beard, moss green toga and scroll, gesturing outward with ornate geometric disc.

### 第 7 组

[扁鹊](../../public/portraits/bianque.webp) · [岳飞](../../public/portraits/yuefei.webp) · [苏格拉底](../../public/portraits/sugeliadi.webp) · [特斯拉](../../public/portraits/tesla.webp)

前三名队员补绘立绘，第四名仅补动作。

Turn these three supplied original fantasy game card illustrations into three new separate ultimate cut-in portraits. Wide horizontal transparent PNG. EXACTLY THREE evenly sized portrait cells in one single row, no frames or dividers. Input order left to right. Dramatic heroic waist-up action with foreshortened gestures, rim lighting, ornate painterly fantasy anime gacha detail, keep outfits consistent with references. Fill most of each cell. Full heads visible, no clipping, a space of pure transparency between each hero silhouette for automatic cutting. No background, symbols, text, typography or detached objects. Left to right: long black haired young physician in loose white hanfu and teal sash, opening a brown herbal kit, sending a pale green lotus from his palm. black armored sentry with black cloak and gold trim, helm with red plume, vaulting forward with a long silver lance. gray-bearded philosopher in a white toga and gold brooch, throwing his palm up high with a scroll in the other hand.

Character 1: long black haired young physician in loose white hanfu and teal sash, opening a brown herbal kit, sending a pale green lotus from his palm. Character 2: black armored sentry with black cloak and gold trim, helm with red plume, vaulting forward with a long silver lance. Character 3: gray-bearded philosopher in a white toga and gold brooch, throwing his palm up high with a scroll in the other hand. Character 4: young brown inventor wearing red cloak and tan leather backpack, charging a glowing coil and shooting his hand out with light-blue sparks.

### 第 8 组

[项羽](../../public/portraits/xiangyu.webp) · [韩信](../../public/portraits/hanxin.webp) · [李白](../../public/portraits/libai.webp) · [张良](../../public/portraits/zhangliang.webp) · [华佗](../../public/portraits/huatuo.webp)

这组使用 [第一队像素图](../../public/battle/party.webp) 和 [第二队图集](../../public/battle/techniques.webp) 为参考。

Adapt the first provided original game pixel character atlas into a NEW sheet of ULTIMATE CASTING ACTIONS for FIVE of the same game sprites. The second image is only a reference for the spacing and dynamism of movement. Portrait 4:5 PNG with true transparent alpha. EXACTLY FOUR COLUMNS by FIVE ROWS. 20 separate sprites in equal square cells with generous transparent gaps, no grid lines or shadows. Full body, rear 3/4 view facing upper right, gesturing towards the sky. Each row one of the supplied heroes in four completely different poses: lowered ready stance, crouched windup drawing arm or weapon back, extended dramatic leap or cast, followed by deep landing and swirling cloak. Preserve consistent identity and rich high contrast pixel art shading, crisp stepped pixel clusters, readable chunky silhouettes at small sizes. No VFX, keep every hero separate with no touching or cropping. Top row to bottom: 1. red cape, golden armor general leaping high and slamming down. 2. black and gold general with tall crown thrusting out a gold spear. 3. white and gold scholarly swordsman with long black hair and red sash making a spinning slash. 4. blue scholar with tall dark headpiece opening and raising scroll toward the sky. 5. green-robed Chinese herbalist, brown herb chest, reaching up with green leaves. IMPORTANT: omit the brown leather backpack inventor, include the blue scholar in the FOURTH row and the green herbalist in the FIFTH row. No typography.
