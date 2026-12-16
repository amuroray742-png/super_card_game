# 闸口战场素材制作记录

使用内置 ImageGen。前三张以[已确认的概念稿](hd2d-gate-concept.png)为参考，第四张单独生成并修订透明背景。以下为实际提示词。发布文件位于 `public/battle/`，采用 Sharp 转码为 WebP。角色图集按行分造型，按列依次为待机、蓄势、出手、受击。首领为两行两列，按行优先读取四个姿势。

## gate.webp

场景按地平线投射到远景和地面两个网格。队员每格以 64 × 64 为基准，发布图集使用两倍采样，每帧 128 × 128。普通敌人每帧 160 × 160，首领每帧 288 × 192。裁切与路径统一由[美术配置](../../src/core/config/art.ts)维护。

```text
Output only the EMPTY BACKGROUND of this original HD-2D game screen. Retain the exact beautiful palette, detailed crunchy pixel art and 9:16 tall portrait framing. Remove EVERY human, boss, shield, spark, text, glyph, plaque, meter, UI element and shadow of any character. Reveal the empty distant ancient Chinese sluice gate in the valley in their place. Golden sunrise over distant mountains, an aqueduct on left, architectural gate on right, waterfall trickling into the dry cracked canal at right. Behind the distant boss area some soft faded cool blue-grey haze, a few turquoise atmospheric glimmers at far right. Upper 40 percent detailed landscape, lower 60 percent flat open sunlit and softly shadowed warm grey golden flagstone ground, open clear generous negative space with subtle pixelated stones in perspective to stand on. Keep clouds, side foreground tufts of golden reed grass only at far edges. No items, figures, monsters, UI, banners with writing, borders or lettering whatsoever. Full bleed, portrait scene.
```

## party.webp

```text
Make a production sprite atlas of SIX original fictional fantasy RPG CLASSES from the supplied art. Transparent background. EXACTLY FOUR columns and SIX rows of sprites in a regular grid. Portrait sheet with aspect ratio 2:3, 4 equal columns x 6 equal rows = 24 separate full body pixel sprites. NO ENEMIES, NO BACKGROUND OF ANY KIND. Each individual sprite fits fully inside its square cell with a clear transparent gap all around and between adjacent cells. Each row is a single generic class in FOUR animation poses, facing UP, seen from BEHIND, seen from slightly above. They are anonymous fictional sprites, no visible human faces. Crisp hand crafted 64x64-style crunchy pixels with dark outlines, strong stepped silhouettes, thick detail, about four heads tall, powerful clothes folds. Rich gold dawn rim lights. No particle effects, shadows, scenery, ground lines, dividers, markers, words, badges, UI, glow auras, or text.
Columns in EVERY row left to right: 1 resting stance looking away from viewer; 2 wind-up crouch or twisted torso preparing to cast; 3 dynamic lunging forward reach toward upper center, cloth flowing, one foot forward; 4 recoil leaning back staggered. Visible difference in limb and cloth pose from frame to frame. Match headwear and outfit colors exactly within each row. Keep figures equally scaled and centered.
ROW 1 all four sprites = the red long cape dark-armored warrior with black top knot in the reference.
ROW 2 all four sprites = the black and gold armored captain with tall gold crested helmet, fluttering short red plume, very dark cape.
ROW 3 all four sprites = the white robed wandering poet long loose black hair with red ribbon, ivory fan.
ROW 4 all four sprites = short brown hair slim inventor brown vest white rolled-up shirt, small orange induction coil.
ROW 5 all four sprites = sage jade green doctor with basket of herbs on their back.
ROW 6 all four sprites = pale blue Chinese scholar with blue robe, tall square dark hat and bamboo scrolls.
All 24 figures fully within their own cells, not touching. Consistent spacing. Absolutely clear transparent background.
```

## colossus.webp

```text
Extract and redraw the enormous fictional stone and bronze colossus from the reference as a real game sprite sheet. Four different complete pixel art poses, in a perfectly regular 2 by 2 grid of equal sized cells. Wide image, 3:2. Each giant floats, only head, torso, and two huge expressive fists. Tapering broken rubble at bottom of torso. No legs. Face down toward viewer, same amber glowing mask, curled horns and weathered dark stone and turquoise bronze plates with gold edges, warm daylight rim-lit. Pose upper left: identical resting pose, both arms extended to either side, big open hands reaching down. Upper right: both fists raised high preparing to strike. Lower left: huge sweeping attack, twisting left reaching forward with outstretched right arm, visible fingers, action. Lower right: recoiling in pain, arms pulled in, head down, a few small stones separating. Each full body must fit within its quarter of the sheet, with transparent margins around each sprite and between sprites, NO clipping. Crisp beautiful detailed chunky pixel clusters like a premium 160x128 adventure game boss sprite with dark outlines. Transparent background. No scenery, no humans, no shield effects, no lights detached from the body, no dust, no background shadow, no text, no cells or grid lines, no ground.
```

## foes.webp

```text
Draw an original fantasy game monster sprite sheet on TRANSPARENT background. Wide horizontal 2:1 grid of 4 columns and 2 rows. Every cell is square. Each of the eight full body monsters fits entirely inside one cell with clear alpha space around it, margin between each and all others. Handcrafted crisp 64x64 pixel sprites with visible stepped edges, strong dark keyline, chunky rich clusters of highlights, warm golden edge from the upper left and deep indigo shadows. High detail, mythic ancient Chinese wilderness setting. They face forward down toward the camera, seen from a slightly elevated angle.
Top row is FOUR poses of the identical creature: a large feral low four-legged slate blue crystal-plated wolf beast, jagged luminous turquoise quartz mane, two bright cyan eyes and copper collar. First stands at ready; second crouches low; third pounces toward us with front paws raised; fourth recoils in pain, head turned.
Bottom row is FOUR poses of a different identical character: a hovering sand apparition, no legs, hooded, ghostly sand-worn desert amber and brown robes with a floating bronze demon mask and glowing yellow eyes, cloth frays into a golden sand tornado. First resting; second charging hands raised; third reaching forward, casting with arms spread; fourth recoils. No humans, scenery, ground shadows, UI, labels, borders, lines, signatures or lettering. Exactly 4 poses in each row, 8 figures total.

Remove the background completely. True transparent alpha PNG, alpha = 0 everywhere between and around all eight characters. Retain the same 4x2 sprite grid, eight poses, silhouettes, their original positions and their crisp dark outlines exactly as in the provided pixel art sprites. Absolutely no backdrop, no white, no grey, no ground shadows, no other changes. Don't cut off outside edges. The entire background must be completely transparent.
```

## leap.webp

使用内置 ImageGen，参考项目中的 [party.webp](../../public/battle/party.webp) 前三行生成透明近战补帧，采用 Sharp 转码为 512 × 384 WebP。每格 128 × 128，按列依次为压身、腾空、出招、落地。回跳复用腾空和压身帧。

```text
Create a compact extension sprite sheet for the FIRST THREE ROWS of the supplied reference game texture party.webp. This is a reference for the art, palettes, and costumes of three original anonymous fantasy classes only. Transparent background. Exactly 4 columns by 3 rows = 12 full-body sprites arranged in twelve equally sized SQUARE grid cells, landscape 4:3 sheet. Use the FIRST THREE costumes only. Each row is the same fictional class in four consecutive animation cels for a dramatic LEAP ATTACK. Match the reference detailed HD pixel sprites: vivid clean pixel clusters, stepped black outlines, about 4 heads high, bright gold rim light. All sprites seen from BEHIND facing diagonally AWAY towards the upper RIGHT, as in the reference. No visible faces. Keep the same scale and the same centered body anchor in each cell. Fit each whole sprite within its cell, clear transparent gap around each and between neighboring cells including ALL cloth and item tips. No gridlines, numbers, text, markers, background, ground, shadows, particles, trails, magic or other effects.
Row 1: the anonymous red-caped warrior (black top knot, dark armor with gold trim, long crimson cape edged in gold) holding the silver fantasy blade from the reference.
Row 2: the anonymous black cape and gold armored captain (gold crested helmet with streaming red plume) with the gilded polearm from the reference.
Row 3: the anonymous ivory-robed fantasy dancer, voluminous long loose black hair with red ribbon and white folding fan.
Columns in EVERY row, LEFT to RIGHT: 1 deep anticipation crouch with bent legs, fabric coiled. 2 unmistakably airborne leap, bent legs tucked up, cloak billowing down and backwards toward bottom left, arm raised overhead. 3 EXPLOSIVE dynamic attack pose in air, torso twists, one arm fully extended toward UPPER RIGHT, feet trailing toward bottom left, item clearly visible. 4 deeply crouched follow-through landing low, knees bent, torso leaned forward, arm swept down to the right, cape or hair flares out high behind to left. Emphasize strongly different arm and leg positions. Preserve the reference's pixel size and original character silhouettes. ONLY THESE THREE ROWS.
```

## 六人终结技立绘

使用内置 ImageGen，按左右顺序传入项目卡面。三组立绘各用一条完整提示词，由下方通用段和对应组的分组段用一个空格衔接。透明 PNG 原图为 1536 × 1024，转为 WebP 时颜色质量为 90，透明度质量为 94。裁切范围集中在 [GATE_ULTIMATE_ART](../../src/core/config/art.ts)。

### 通用段

```text
Create ONE wide 3:2 transparent PNG game art atlas, TWO separate waist-up character illustrations placed side by side in TWO equal portrait cells of 3:4 aspect, on a fully transparent canvas. Use the two provided project illustrations as the EXACT respective costume, face, and hair references of the original fantasy game characters. First reference goes in the LEFT half, second in the RIGHT half. This is an ultimate ability splash art upgrade. Capture two dramatically different, explosive action poses. Strong 3/4 faces TURNED TOWARD SCREEN RIGHT with sharp expressive eyes, the center of each face is at ABOUT 32 PERCENT from the TOP. Both characters at equal scale, dynamic low camera angle, foreshortened arms, realistic athletic anatomy. Frame each from head to lower waist, full top of head and hair with breathing room above. Bright faces with exquisite eye detail, expressive brows. High-end illustrated Chinese fantasy RPG splash art, elegant hand-painted volumetric details in hair, silk and aged gold metal, graphic clean cel-shadow edges, bold wind-swept silhouettes, dazzling thin warm gold rim lights and jewel colors, dramatic motion. Against truly TRANSPARENT EMPTY BACKGROUND ONLY. No backdrops, particles, smoke, abstract shapes outside the character, borders, shadows, writing, text, title, emblem, logo, or divider lines. Keep a CLEAR band of transparent space at the middle seam, no overlap between the subjects at all. Character shapes fit fully within their half, including their garments. Each waist can be cropped off at the bottom edge.
```

### 项羽与韩信

[左侧参考](../../public/portraits/xiangyu.webp) · [右侧参考](../../public/portraits/hanxin.webp) · [出招立绘](../../public/battle/vanguard.webp)

```text
LEFT red and dark bronze warrior with high black topknot from the first reference is mid powerful downward swing, aggressive open-mouthed battle cry, leaning forward facing right, a huge crimson cape billows to his left, red sleeves with dark bracers, gold and charcoal armor, a streak of polished fantasy blade across the lower foreground. RIGHT noble commander with ornate gold helmet and gold and midnight-blue armor from the second reference, vivid red plume swept to his left, projected forward in a charging pose with a resolute commanding frown, streaming dark blue mantle and a bright gold shaft slanting across his lower torso. Their eyes, faces, headdresses and garments are individually distinct.
```

### 李白与特斯拉

[左侧参考](../../public/portraits/libai.webp) · [右侧参考](../../public/portraits/tesla.webp) · [出招立绘](../../public/battle/tempest.webp)

```text
LEFT white-robed long-haired character from the first reference, gold layered shoulders, red scarf, long red ribbons, narrow determined gaze, long loose black hair twirling to his left. Mid whirling dance, an ivory folding fan unfurled diagonally in front of his chest, fluid broad white sleeves. RIGHT the clean shaven brown-haired inventor from the second reference, maroon jacket flying open to his left, brown vest and rolled-up white shirt sleeves. He is leaning forward holding a compact intricate bronze circular induction coil close to camera, white electric arcs INSIDE the coil and cool light reflected in his resolute eyes.
```

### 华佗与张良

[左侧参考](../../public/portraits/huatuo.webp) · [右侧参考](../../public/portraits/zhangliang.webp) · [出招立绘](../../public/battle/wisdom.webp)

```text
LEFT youthful sage physician with topknot from first reference, flowing jade robes with cream inner collar, calm compassionate but focused gaze as he casts with hand outstretched over a tiny bronze lamp with a glowing emerald bloom in his palm, small green leaves, elegant rippling fabric. RIGHT serene calculating strategist with tall pleated blue crown on black hair from second reference, rich indigo and ivory robes, one sleeve sweeping upward in a commanding gesture. In his hands an unfurling golden bamboo scroll of bound slips, curving across the lower foreground. Both wear their own distinct layered period costumes in different color palettes.
```
