# 第十六阶段武器动作

从设置页的「武器动作」选择「跳斩与追射」或「机关与术法」。两队使用临时阵容，从第一个回合开始，均不消耗挑战次数。可查看[动作总览](weapon-frames.png)、[跳斩实战](weapon-demo.png)和[带音效的战斗录像](weapon-demo-sound.webm)。

首批 12 条[动作图集](../../public/battle/attacks/)逐人按需载入，每条 512 × 128 像素，四个透明姿势，与原有起势、待机和落地帧衔接。其余英灵复用各自姿势与对应武器轨迹。镜像队伍沿用相同配置。战技包含支援动作时，以每条战报的目标和时刻为准。破盾碎片、实际扣血后的击退、死亡消散分别由独立战斗事实触发。

## ImageGen 制作记录

使用内置 ImageGen，透明背景。参考图按下列次序从本项目角色待机和大招图集中各取一个姿势，排成四行，每行三名英灵。按人物透明轮廓裁剪、统一脚底锚点后打包为无损 WebP。鲁班手外的木鸟由飞行轨迹绘制。

| 行 | 左 | 中 | 右 |
| --- | --- | --- | --- |
| 1 | quake 项羽 | standard 韩信 | ink 李白 |
| 2 | dragon 赵云 | roar 张飞 | falcon 李广 |
| 3 | coil 特斯拉 | leaf 华佗 | trigram 诸葛亮 |
| 4 | woodbird 鲁班 | lute 王昭君 | salvo 拿破仑 |

### 第一张原图的提示词

```text
Create an original polished HD pixel art game sprite sheet on true transparent background. Adapt the provided game's character designs. EXACTLY 4 columns x 4 rows, 16 isolated sprites in a square, regular equal square cells, no borders. Use only the FIRST THREE warriors across the TOP of the reference and the silver lancer from SECOND ROW LEFT. Each hero appears in ONE horizontal row of FOUR animation frames. Match the left standing sprite of each pair in the reference, same outfits, hair and colors. Full bodies shown from behind in three quarter view facing upper RIGHT; detailed stepped pixels, flowing robes, four-head-high proportions, big silhouettes, consistent scale, no glow or magic, no ground, shadow, grid, text. Each drawing centered with transparent margins on every side, no clipping or touching. Columns show a dynamic basic attack sequence: 1 crouch winding up weapon behind, 2 leaping into a strike raising weapon, 3 powerful extended attacking pose (weapon out to right), 4 low landing pose after impact. Row 1: black topknot warlord in gold armor long black cape red trim, heavy two-handed broad sword overhead cleave. Row 2: small gold crown general in dark navy cloak with embroidered gold hem red scarf, black hair, golden polearm straight thrust. Row 3: white robed black haired swordsman with long red scarf and red cloak, silver straight sword fast horizontal slash. Row 4: silver armored lancer, tall silver crested helmet, royal blue cape with gold trim, silver spear upward thrust. Strict 4 x 4 separate drawings.
```

### 第二张原图的提示词

```text
Generate an original HD pixel-art fantasy mobile RPG sprite sheet on true transparent background adapting four heroes from the reference. EXACTLY 4 columns x 4 rows, 16 isolated sprites in a square, regular equally sized cells with gaps. Each hero appears in ONE horizontal row of FOUR animation frames. Use outfit and color of the left standing sprite of each pair in the reference, three quarter view from behind, facing upper RIGHT. Keep each full body entirely inside cell, NO overlaps, no clipping, no grid or frames, no particle effects, labels or shadow. Richly shaded stepped pixel art chibi proportions. Every pose fits, every weapon and limb is complete. Row 1: reference row 2 middle pair, burly warrior in rust cape with black topknot, dark bronze armor, long serpent spear; squat, twirl high, thrust right, recover low. Row 2: reference row 2 right pair, red plume archer with dark navy black cloak trimmed gold; prepare bow, nock arrow, draw bowstring aiming right, loose arrow with hand recoiling. Row 3: reference row 3 left pair, brown short hair scientist in white shirt and flowing burgundy cape with brass coil; prepare device, lift device, extend hand to point right, recoil. Row 4: reference row 3 middle pair, black topknot herbalist in long moss green robe with brown satchel; reach for pouch, raise green vial, throw vial to upper right, follow through. Keep grounded for last three rows. Exactly 4 rows and 4 columns.
```

### 第三张原图的提示词

```text
Generate an original HD pixel-art fantasy mobile RPG sprite sheet on true transparent background adapting four heroes from the reference. EXACTLY 4 columns x 4 rows, 16 isolated sprites in a square, regular equally sized cells with gaps. Each hero appears in ONE horizontal row of FOUR animation frames. Use outfit and color of the left standing sprite of each pair in the reference, three quarter view from behind, facing upper RIGHT. Keep each full body entirely inside cell, no overlaps, no clipping, no grid or frames, no particle effects, labels or shadow. Richly shaded stepped pixel art chibi proportions. Every pose fits, every weapon and limb is complete. Feet on ground. Row 1: reference row 3 right pair, strategist with white headdress ribbons, blue and white robes and white feather fan; fan held at chest, raised above head, sweep outward to right, finish low. Row 2: reference bottom left, artisan black bun brown robes tan sash with small mechanical brass bird; wind up, lift bird, launch bird to right, reach forward. Row 3: reference bottom middle, musician long red gown with flowing teal ribbon ornate gold flower hairstyle holding pipa; tilt instrument, raise hand, pluck strings, follow through. Row 4: reference bottom right, officer in navy coat red lining gold epaulettes white cross belt and black bicorne with yellow plume; draw pistol, lift it, fire towards upper right, recoil. Exactly 4 rows and 4 columns.
```
