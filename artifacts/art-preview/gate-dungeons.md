# 副本战场与全队庆祝

[战斗设计](../hd2d-battle-design.md) · [齿轮窖有声录像](gate-clockwork-sound.webm) · [近战跟拍](gate-undertow.png) · [终结技命中](gate-glacier.png) · [举手庆祝](gate-victory.png) · [全队致意](gate-clockwork.png)

## 14 张竖屏战场

用内置 ImageGen 参考现有像素战场，分别生成独立场景。每张打包为 810 × 1440 WebP。三档难度共用主题底图，运行时按难度叠加光色和粒子。关卡与资源对应关系见[美术配置](../../src/core/config/art.ts)，场景中文名以[副本关卡表](../../src/core/config/dungeons.ts)为准。

每张图的完整提示词由以下通用段落接表中对应的主题段落组成。

> Create a new original HD pixel art vertical fantasy RPG battleground. Use the supplied scenery ONLY as a visual reference for composition, proportions, pixel scale and lighting. Single full-bleed vertical 9:16 image. High-end 16-bit pixel painting with crisp clusters of square stepped pixels and richly atmospheric cinematic lighting, ancient Chinese fantasy. Entire landscape and all architecture restricted to the TOP 42% of canvas with a level horizon at y=42%. The bottom 58% must be one uninterrupted broad, FLAT, empty, low-contrast, moderately dark stone fighting floor viewed obliquely, its perspective receding toward the center at y=42%. Very subtle paving texture. No raised obstacles or steps anywhere on the ground plane. Ornamentation only in the extreme bottom corners. No characters, people, creatures, letters, text, glyphs, logos, interface, frames, grids or UI. Theme:

| 主题原图 | 试映参数 `--dungeon-field` | 参考图 | 主题段落 |
| --- | --- | --- | --- |
| [残响回廊](../../public/battle/dungeons/aurum.webp) | `skillGold` | [starfall](../../public/battle/starfall.webp) | An opulent floating gold sun mirror in the upper center of a ruined resonant bronze colonnade. Repeating tall Chinese lacquered columns and immense bronze gongs at the sides. Sharp honey sunshafts in dark indigo mist. Tarnished blue-black metal flagstones, faint brass inlays. |
| [青苔阶](../../public/battle/dungeons/canopy.webp) | `skillWood` | [grove](../../public/battle/grove.webp) | An ancient, colossal sacred camphor tree at the upper left, a tiny ruined forest shrine and a cascade of overlapping living terraces far beyond an arch of roots, jade-green high summer morning with luminous motes. Tufts of moss between slate paving slabs and ferns in corners. |
| [沉沙井](../../public/battle/dungeons/undertow.webp) | `skillWater` | [grove](../../public/battle/grove.webp) | A flooded ancient tidal well open to the sky. Monumental circular carved water gates and suspended silk-thin turquoise waterfalls overhead, a little moon far beyond. Quiet deep teal dusk with silver moonbeams and underwater caustic reflections on wet, flat slate-blue cobblestones. |
| [灰烬台](../../public/battle/dungeons/caldera.webp) | `skillFire` | [foundry](../../public/battle/foundry.webp) | The broken lip of an immense volcanic caldera dominated by a distant sacred red temple spire and glowing crimson lava fans, charcoal cliffs frame the spire, smouldering jasper-orange sunset. Broad charcoal basalt ground with sparse glowing embers only at the corners. |
| [断根坪](../../public/battle/dungeons/mesa.webp) | `skillEarth` | [foundry](../../public/battle/foundry.webp) | An ancient weathered stone stele with a giant circular hole in ochre badlands and wind-carved hanging mesas; petrified roots descend along cliff edges. Gold and copper dust in late afternoon. Massive weathered sienna paving, worn sandstone at the edges. |
| [初火台](../../public/battle/dungeons/kiln.webp) | `enhanceTier1` | [foundry](../../public/battle/foundry.webp) | Underground Chinese firebrick furnace hall, a vast squat domed bronze smelting kiln upper right, broad molten amber stream in background, hanging iron chains along far edges and coal carts. The warm forge glow falls on dark violet clinker tiles. |
| [霜前哨](../../public/battle/dungeons/glacier.webp) | `enhanceTier2` | [grove](../../public/battle/grove.webp) | A frozen mountain garrison high above a sea of clouds. Blue ice crystals and fantastical frost-covered Chinese watchtowers and lanterns on opposite cliffs connected by a narrow suspended bridge. Snow swirls in blue-white dawn. Empty cold blue-gray stone tiles with frost along the edges. |
| [星陨边](../../public/battle/dungeons/meteor.webp) | `enhanceTier3` | [starfall](../../public/battle/starfall.webp) | A split meteorite suspended above a fantastical high temple terrace, fragments rise upward toward a brilliant white core. Narrow violet aurora above an immense mauve nebula and tiny distant spires. Dusky meteor iron tiles with violet ore in the cracks along the edges. |
| [断兵坑](../../public/battle/dungeons/shards.webp) | `relicZhanTan` | [foundry](../../public/battle/foundry.webp) | A broken crimson monument of huge angular obsidian shards, fallen bronze standards, frayed dark scarlet banners framing a blazing orange setting sun and jagged granite chasm. Tragic atmosphere of an abandoned battlefield. Weathered dark iron-red slabs with bronze edges. |
| [掠影径](../../public/battle/dungeons/wind.webp) | `relicJiYing` | [grove](../../public/battle/grove.webp) | An ancient courtyard high on a knife-edge mountain pass. A distant running path of sky bridges vanishes into dazzling turquoise mist behind layered teal rooflines. Long pale silk streamers whipping horizontally in the wind from dark shrine pillars. Cool slate paving and scattered red maple leaves on the edges. |
| [残垣垒](../../public/battle/dungeons/bastion.webp) | `relicJianBi` | [foundry](../../public/battle/foundry.webp) | An imposing circular fortified gatehouse with a massive black iron lattice portcullis, carved basalt guardian turtle relief above the arch, tiers of fortified crenellated walls rising into stormclouds. Two warm golden beacons cut through blue-black sheets of rain. Worn slate blocks with silver rivets. |
| [苗圃窟](../../public/battle/dungeons/spring.webp) | `relicShengXi` | [grove](../../public/battle/grove.webp) | A secret luminous healing grotto with an immense open pink lotus blooming on a pastel jade spring at the upper left. Light falls through cavern roof onto ferns and giant translucent flowers and a mossy ornate bridge far behind. Deep aquamarine-green mossy stone ground with pink petals at corners. |
| [齿轮窖](../../public/battle/dungeons/clockwork.webp) | `relicLingDong` | [foundry](../../public/battle/foundry.webp) | A vast subterranean ancient Chinese clockwork workshop with interlocking enormous golden gears jutting from side walls, a glowing jade escapement hanging over distant bridges in the upper center. Teal blue and amber lamplight. Broad tarnished bronze floor plates, cog teeth at very edges. |
| [观测台](../../public/battle/dungeons/equinox.webp) | `relicJunHeng` | [starfall](../../public/battle/starfall.webp) | An ornate bronze balance hangs in the sky in front of a grand elliptical astrolabe at the edge of the heavens, twin moons, warm peach on the left and deep periwinkle blue on the right. Ancient Chinese celestial ceremonial terraces emerge from clouds. Dim lapis stone paving with fine concentric brass inlay. |

## 72 名英灵的 216 帧庆祝动作

每组按表中顺序取项目内四张立绘，第五张取[出招图集](../../public/battle/techniques.webp)作为画风参考。内置 ImageGen 生成透明背景的四行三列图集。按角色分行提取连通区域，校准脚底和留白，打包为每人一张 384 × 128 的透明 WebP。列顺序依次为转身、举手、致意。战斗只读取本场存活队员对应的图集。

通用提示词如下，每次接同一组的四段 Row 描述。

> Adapt the four supplied original fantasy game illustration assets into a portrait 3:4 transparent pixel art victory animation atlas. The fifth image is ONLY a sprite style and scale reference. Strictly THREE COLUMNS by FOUR ROWS, a total of 12 full-body drawings with a transparent gap around EVERY drawing. One different hero per horizontal row, top to bottom in input order. On each row show THREE DISTINCT victory poses of the SAME hero. Column 1: profile turning toward viewer, knees slightly bent, arms low and preparing to cheer. Column 2: joyful celebratory salute facing front, one fist or prop held triumphantly high overhead, dynamic flowing cape and hair, straight legs. Column 3: standing proud FACING THE VIEWER smiling, with hand over heart or holding personal accessory across the chest, confident stance. All three frames show a visible face. Consistent scale, adorable heroic four-head-tall proportions, richly shaded pixel clusters, hard stepped edges, identical costume in each frame, dignified readable silhouette. No text, no labels, no background, no cell borders, no floor, no shadows, no particle effects. Keep hands, heads, cape, accessories and feet fully INSIDE their cells with margin. Exactly 3 x 4. Character costume references only, use the celebration poses described above.

| 组别 | 立绘 | 动作条 | 补充描述 |
| --- | --- | --- | --- |
| 1 | [卫青](../../public/portraits/weiqing.webp) | [dune](../../public/battle/victory/dune.webp) | Row 1: white gold armor, black topknot, teal scarf whipping overhead, curved silver sword sweeps. |
| 1 | [马援](../../public/portraits/mayuan.webp) | [spur](../../public/battle/victory/spur.webp) | Row 2: bronze armor and red plume, broad mantle billows as he drives his blade downward. |
| 1 | [班超](../../public/portraits/banchao.webp) | [quill](../../public/battle/victory/quill.webp) | Row 3: brown leather scout, beard and topknot, flings a gold calligraphy brush. |
| 1 | [曹操](../../public/portraits/caocao.webp) | [edict](../../public/battle/victory/edict.webp) | Row 4: regal black gold robes, tall gold crown and burgundy cape, commands with golden seal. |
| 2 | [韩非](../../public/portraits/hanfei.webp) | [statute](../../public/battle/victory/statute.webp) | Row 1: black scholar hat and black-blue robes, raises scroll with icy magic. |
| 2 | [商鞅](../../public/portraits/shangyang.webp) | [reform](../../public/battle/victory/reform.webp) | Row 2: black and maroon robes, high topknot, sweeps green bamboo law tablet outward. |
| 2 | [田单](../../public/portraits/tiandan.webp) | [ox](../../public/battle/victory/ox.webp) | Row 3: crimson cape in flames and black bronze armor, long dark hair, ember slash. |
| 2 | [黄忠](../../public/portraits/huangzhong.webp) | [hawkeye](../../public/battle/victory/hawkeye.webp) | Row 4: white bearded old archer in gold armor, dark cloak, looses a glowing golden arrow. |
| 3 | [蒙恬](../../public/portraits/mengtian.webp) | [wall](../../public/battle/victory/wall.webp) | Row 1: dark metal armor red crest, raises long spear and protects flank. |
| 3 | [樊哙](../../public/portraits/fankuai.webp) | [banquet](../../public/battle/victory/banquet.webp) | Row 2: stocky warrior in grey plate helmet, lunges with bronze hammer. |
| 3 | [李靖](../../public/portraits/lijing.webp) | [night](../../public/battle/victory/night.webp) | Row 3: white silver lamellar armor and red cape, straight sword raised high. |
| 3 | [尉迟恭](../../public/portraits/yuchigong.webp) | [mace](../../public/battle/victory/mace.webp) | Row 4: huge bearded dark green armored warrior, red sash, sweeping a heavy iron staff. |
| 4 | [苏秦](../../public/portraits/suqin.webp) | [pact](../../public/battle/victory/pact.webp) | Row 1: male robed scholar with wide round hat, slate blue cape, unfurls scroll with silk ribbons. |
| 4 | [范蠡](../../public/portraits/fanli.webp) | [wealth](../../public/battle/victory/wealth.webp) | Row 2: white headwrap, white sleeves and charcoal robe, holds gold abacus and coins. |
| 4 | [狄仁杰](../../public/portraits/direnjie.webp) | [mirror](../../public/battle/victory/mirror.webp) | Row 3: older man with tall black magistrate cap and scarlet robes, gestures with radiant mirror. |
| 4 | [郭子仪](../../public/portraits/guoziyi.webp) | [truce](../../public/battle/victory/truce.webp) | Row 4: old general with gray beard, fur collar on purple armor, raises golden standard. |
| 5 | [李悝](../../public/portraits/likui.webp) | [codex](../../public/battle/victory/codex.webp) | Row 1: earth brown scholar, blue sash, black topknot holding open book. |
| 5 | [沈括](../../public/portraits/shenkuo.webp) | [lodestone](../../public/battle/victory/lodestone.webp) | Row 2: older sage in pale blue patterned robes and dark cap, lifts gold compass. |
| 5 | [毕昇](../../public/portraits/bisheng.webp) | [type](../../public/battle/victory/type.webp) | Row 3: inventor in brown tunic, black hair, raises engraved printing block of gold. |
| 5 | [蔡伦](../../public/portraits/cailun.webp) | [paper](../../public/battle/victory/paper.webp) | Row 4: artisan in dark green robes and tall hat, loose white paper sheets swirling from hands. |
| 6 | [张衡](../../public/portraits/zhangheng.webp) | [cosmos](../../public/battle/victory/cosmos.webp) | Row 1: navy scholar cap, deep blue robes, holds gold astronomical sphere aloft. |
| 6 | [玄奘](../../public/portraits/xuanzang.webp) | [pilgrimage](../../public/battle/victory/pilgrimage.webp) | Row 2: shaven head monk wearing red and ochre robes, spinning a ring of wooden prayer beads. |
| 6 | [妇好](../../public/portraits/fuhao.webp) | [bronze](../../public/battle/victory/bronze.webp) | Row 3: female warrior in bronze gold armor and black cape with high bun, sweeping bronze battle axe. |
| 6 | [蔡文姬](../../public/portraits/caiwenji.webp) | [elegy](../../public/battle/victory/elegy.webp) | Row 4: woman with long flowing black hair and white robes playing a brown huqin, pale blue silk. |
| 7 | [班昭](../../public/portraits/banzhao.webp) | [annals](../../public/battle/victory/annals.webp) | Row 1: woman with high bun in royal blue robes and white sleeves, opens long scroll. |
| 7 | [宣文君](../../public/portraits/xuanwenjun.webp) | [academy](../../public/battle/victory/academy.webp) | Row 2: woman with emerald gold flowing robes and elaborate bun, jade books. |
| 7 | [冼夫人](../../public/portraits/xianfuren.webp) | [jade](../../public/battle/victory/jade.webp) | Row 3: woman general in green armor and emerald hood, red plume, raises short sword to rally. |
| 7 | [陶渊明](../../public/portraits/taoyuanming.webp) | [harvest](../../public/battle/victory/harvest.webp) | Row 4: man with black head scarf, white robes carrying a cup and golden chrysanthemums. |
| 8 | [郑和](../../public/portraits/zhenghe.webp) | [sails](../../public/battle/victory/sails.webp) | Row 1: admiral in dark blue robe and tall black cap, raises folded nautical map in spray. |
| 8 | [文天祥](../../public/portraits/wentianxiang.webp) | [heart](../../public/battle/victory/heart.webp) | Row 2: white robes black cape and crimson lining, palm forward with crimson heart flame. |
| 8 | [袁崇焕](../../public/portraits/yuanchonghuan.webp) | [fortress](../../public/battle/victory/fortress.webp) | Row 3: red tunic gold armored officer, tall black cap raising red banner. |
| 8 | [李时珍](../../public/portraits/lishizhen.webp) | [herbal](../../public/battle/victory/herbal.webp) | Row 4: physician in sage green robe lifts white herb scroll in a ring of green leaves. |
| 9 | [徐霞客](../../public/portraits/xuxiake.webp) | [peaks](../../public/battle/victory/peaks.webp) | Row 1: traveler in broad straw hat, tan tunic, reed backpack, holds a folding landscape scroll. |
| 9 | [项羽](../../public/portraits/xiangyu.webp) | [quake](../../public/battle/victory/quake.webp) | Row 2: red black warrior gold trim crimson long cape and large sword. |
| 9 | [韩信](../../public/portraits/hanxin.webp) | [standard](../../public/battle/victory/standard.webp) | Row 3: tall golden crown, black and gold armor, long dark cape, golden spear. |
| 9 | [诸葛亮](../../public/portraits/zhugeliang.webp) | [trigram](../../public/battle/victory/trigram.webp) | Row 4: white blue streamers, feather fan, dark headdress. |
| 10 | [李白](../../public/portraits/libai.webp) | [ink](../../public/battle/victory/ink.webp) | Row 1: long dark hair, flowing white robes with touches red, sword. |
| 10 | [祖冲之](../../public/portraits/zuchongzhi.webp) | [orbit](../../public/battle/victory/orbit.webp) | Row 2: turquoise robes, white sleeves, topknot, golden armillary. |
| 10 | [孙武](../../public/portraits/sunwu.webp) | [manual](../../public/battle/victory/manual.webp) | Row 3: tall hat black gold armor, folding bamboo slips. |
| 10 | [亚历山大大帝](../../public/portraits/alexander.webp) | [solar](../../public/battle/victory/solar.webp) | Row 4: bronze gold headband, purple cape, spear. |
| 11 | [拿破仑](../../public/portraits/napoleon.webp) | [salvo](../../public/battle/victory/salvo.webp) | Row 1: navy bicorne with gold trim, dark blue coat white sash. |
| 11 | [凯撒](../../public/portraits/caesar.webp) | [laurel](../../public/battle/victory/laurel.webp) | Row 2: red toga white robes, golden eagle staff. |
| 11 | [汉尼拔](../../public/portraits/hannibal.webp) | [pincer](../../public/battle/victory/pincer.webp) | Row 3: bronze leather armor, dark red cape, round shield. |
| 11 | [阿基米德](../../public/portraits/archimedes.webp) | [fulcrum](../../public/battle/victory/fulcrum.webp) | Row 4: bearded man cream blue toga, bronze geometric calipers. |
| 12 | [圣女贞德](../../public/portraits/jeannedarc.webp) | [banner](../../public/battle/victory/banner.webp) | Row 1: woman knight in white gold plate bearing white banner with gold embroidery. |
| 12 | [南丁格尔](../../public/portraits/nangdengel.webp) | [lamp](../../public/battle/victory/lamp.webp) | Row 2: teal dress, brown bun, holds lantern. |
| 12 | [特斯拉](../../public/portraits/tesla.webp) | [coil](../../public/battle/victory/coil.webp) | Row 3: inventor in red vest brown leather pack white sleeves copper coil. |
| 12 | [图灵](../../public/portraits/turing.webp) | [cipher](../../public/battle/victory/cipher.webp) | Row 4: slim navy blue suit black short hair holding brass gear. |
| 13 | [鲁班](../../public/portraits/luban.webp) | [woodbird](../../public/battle/victory/woodbird.webp) | Row 1: brown craftsman robes and high bun holding model wooden bird. |
| 13 | [成吉思汗](../../public/portraits/chengjisihan.webp) | [volley](../../public/battle/victory/volley.webp) | Row 2: dark fur cap, charcoal fur coat and bow. |
| 13 | [李冰](../../public/portraits/libing.webp) | [flood](../../public/battle/victory/flood.webp) | Row 3: wide straw hat, teal and white robes, blue silk. |
| 13 | [张骞](../../public/portraits/zhangqian.webp) | [route](../../public/battle/victory/route.webp) | Row 4: emerald high cap, green robes, red tasseled banner. |
| 14 | [伊丽莎白一世](../../public/portraits/elizabeth.webp) | [fleet](../../public/battle/victory/fleet.webp) | Row 1: woman in dark scarlet Tudor dress and white high collar, compass. |
| 14 | [伽利略](../../public/portraits/galileo.webp) | [scope](../../public/battle/victory/scope.webp) | Row 2: white-haired scientist in navy robes with telescope. |
| 14 | [达·芬奇](../../public/portraits/davinci.webp) | [glider](../../public/battle/victory/glider.webp) | Row 3: curly brown hair terracotta sleeves with wood glider. |
| 14 | [戚继光](../../public/portraits/qijiguang.webp) | [guard](../../public/battle/victory/guard.webp) | Row 4: red black gold armor waving red flags. |
| 15 | [周瑜](../../public/portraits/zhouyu.webp) | [fire](../../public/battle/victory/fire.webp) | Row 1: turquoise headband teal cape and peacock fan. |
| 15 | [牛顿](../../public/portraits/newton.webp) | [gravity](../../public/battle/victory/gravity.webp) | Row 2: white curly wig dark coat and prism. |
| 15 | [居里夫人](../../public/portraits/curie.webp) | [radium](../../public/battle/victory/radium.webp) | Row 3: woman, teal sleeves white apron and cyan vial. |
| 15 | [李广](../../public/portraits/liguang.webp) | [falcon](../../public/battle/victory/falcon.webp) | Row 4: red hooded archer with brown armor and bow. |
| 16 | [孙膑](../../public/portraits/sunbin.webp) | [decoy](../../public/battle/victory/decoy.webp) | Row 1: brown bronze strategist robes and folded map. |
| 16 | [张良](../../public/portraits/zhangliang.webp) | [scroll](../../public/battle/victory/scroll.webp) | Row 2: sky blue scholar robes dark crown raising gold scroll. |
| 16 | [霍去病](../../public/portraits/huoqingbing.webp) | [rush](../../public/battle/victory/rush.webp) | Row 3: silver spiked helmet red cape and silver spear. |
| 16 | [屋大维](../../public/portraits/octave.webp) | [senate](../../public/battle/victory/senate.webp) | Row 4: white and purple robes, golden staff. |
| 17 | [亚里士多德](../../public/portraits/aristotle.webp) | [logic](../../public/battle/victory/logic.webp) | Row 1: bearded man with cream and ochre toga and book. |
| 17 | [华佗](../../public/portraits/huatuo.webp) | [leaf](../../public/battle/victory/leaf.webp) | Row 2: forest green physician with herbal satchel. |
| 17 | [扁鹊](../../public/portraits/bianque.webp) | [pulse](../../public/battle/victory/pulse.webp) | Row 3: white robes and long hair turquoise scarf wooden medicine chest. |
| 17 | [岳飞](../../public/portraits/yuefei.webp) | [rampart](../../public/battle/victory/rampart.webp) | Row 4: red plume black gold armor spear and dark cape. |
| 18 | [苏格拉底](../../public/portraits/sugeliadi.webp) | [dialogue](../../public/battle/victory/dialogue.webp) | Row 1: old curly bearded philosopher in white robes holding parchment. |
| 18 | [赵云](../../public/portraits/zhaoyun.webp) | [dragon](../../public/battle/victory/dragon.webp) | Row 2: silver helmet white bright armor with long royal blue cape and silver spear. |
| 18 | [张飞](../../public/portraits/zhangfei.webp) | [roar](../../public/battle/victory/roar.webp) | Row 3: muscular bearded warrior in black and russet armor, red mantle and long polearm. |
| 18 | [王昭君](../../public/portraits/wangzhaojun.webp) | [lute](../../public/battle/victory/lute.webp) | Row 4: woman in red and aqua flowing silk, high bun with gold hair pins and pipa lute. |

## 复拍

使用隔离服务和新建账号。试映按独立种子生成，实际回合数、出手角色和命中数值可能不同。以下命令等到收势，保存截图及同名带声音的 WebM 录像。

```powershell
npm run art:capture -- --gate --dungeon-field relicLingDong --moment salute --soundtrack --viewport 390x844 --url http://127.0.0.1:4188 --api http://127.0.0.1:8791 --out artifacts/art-preview/gate-clockwork.png
```

把 `--moment` 换成 `follow`、`slow`、`victory` 分别复拍跳斩、终结技重击和举手庆祝。去掉 `--soundtrack` 可单独截图。
