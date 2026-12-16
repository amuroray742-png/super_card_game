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

## 第一章混编队员

四组动作以[第一版队员动作图集](../../public/battle/party.webp)为参考，用内置 ImageGen 生成。通用提示词和各组分段用换行连接。每张透明 PNG 为 1024 × 1536，每行一种造型。由左至右为待机、蓄势、出手、受击。共 24 套造型，96 个动作帧。

发布时按透明通道识别每个角色的外接矩形，留 1 像素外边距，四周不透明的独立区域按行列排序。每帧等比缩放到原画的 46%，底边对齐到 128 像素格的第 123 像素。Sharp 输出 512 × 768 WebP，颜色质量 93，透明度质量 98。运行时根据[美术配置](../../src/core/config/art.ts)选取造型、配色、出手方式和特写图。

### 通用段

```text
Use reference image ONLY as exact sprite sheet template, pixel scale, anatomy, style, and grid. Replace ALL characters. Original fantasy HD-2D RPG game assets on transparent background. A portrait 2:3 rectangular sheet of EXACTLY FOUR COLUMNS AND SIX ROWS. 24 separate FULL-BODY dynamic 64x64 style pixel sprites. Every cell is a perfect square with transparent margin all around. Match bold hand-pixeled details, blocky stair steps, dark outlines, gold rim light, four-head-high figures from the example. Every person is an ANONYMOUS ADULT fictional adventurer, SEEN FROM BEHIND, full back view facing top of screen, looking away, slightly overhead, NO faces visible. Each row is one repeated costume in four animation poses, no changes to colors, hairstyle, or item within row. In every row from left to right show 1 standing at rest; 2 anticipation compressed pose with bent knees, shoulders turned; 3 powerful lunging or casting forward towards screen upper right, one arm fully extended, back foot up, fabric trailing to lower left; 4 flinching recoil hunched, one arm outstretched sideways. Clear different silhouettes. Keep ALL edges separated NO contact, no partial bodies, no shadows, no particles, no scenery, no VFX, no weapons extending out of their square, NO grid lines, no labels, no text. Use precisely this row order, each row contains all FOUR frames of a single new character:
```

### [guards.webp](../../public/battle/guards.webp)

```text
1. Silver and sky blue light armor, polished silver helmet with flowing white plume, bright blue half cape, silver lance.
2. Heavy black Chinese lamellar armor with dark red sash, black helmet with tall red plume, long dark brass halberd.
3. Bare black hair knotted on top, sleeveless fur and brown leather armor, bulky gold mallet held low.
4. Teal and silver armored general with deep peacock teal long cape and black high topknot, long curved sword.
5. Ancient adventuress in ornate jade and copper bronze armor, twin high black hair buns joined with red braided ribbon, bronze axe.
6. Golden tan leather ranger with tall curved bow and quiver on back, brown fur shoulder cloak and tied hair.
```

### [courts.webp](../../public/battle/courts.webp)

```text
1. Scholar in silver gray Chinese robes, white cloth headdress and a white feather folding fan.
2. Magistrate with vivid scarlet ornate wide sleeves, flat winged black official headwear, tall ivory tablet.
3. Tall dark purple black robed royal advisor, black crown with gold decor, bright bronze scroll case and leather belt.
4. Female Chinese scholar in long layered ivory and lavender dress, elaborate tall black bun and gold hairpins, scroll.
5. Chinese musician in bright crimson and pale pink flowing silks, loose long black hair below shoulder blades, a lute over one shoulder.
6. Broad conical woven straw hat, worn dusty turquoise travel coat, large rolled sack on back, walking staff.
```

### [guild.webp](../../public/battle/guild.webp)

```text
1. Mechanic in rough tan tunic and brown apron, wood backpack and tiny wood bird held in hand, black hair tied up.
2. Blue and aquamarine robed Chinese astronomer, high black scholars cap, holding a large copper armillary ring.
3. Elder apothecary with gray tied hair, white and sage robes, square dark medicine chest on back.
4. Travelling monk with shaved head, rich crimson and saffron patchwork robe, small box strapped to back and pilgrim staff with gold hoop.
5. Woman in dark violet blue long Victorian dress with a pale white apron, brown hair in a bun, brass hand lantern.
6. Elder in renaissance burgundy and aubergine velvet coat, white wavy shoulder length hair, rolled parchment in hand.
```

### [voyagers.webp](../../public/battle/voyagers.webp)

```text
1. Bronze armored champion in plum violet cape, gold helmet and purple crest, long gold spear.
2. Roman fantasy captain in ornate patterned crimson cape, bronze cuirass, dark curls and gold laurel, round shield and short sword.
3. Ancient Mediterranean scholar with wavy salt and pepper hair and long draped ivory linen tunic with a purple sash, holding a big scroll.
4. Knight in shining silver armor, blonde ponytail, white red-trimmed triangular banner waving to one side.
5. Ceremonial officer with dark navy bicorne hat, navy long coat with gold epaulettes, red sash, white pants and black tall boots, drawn saber.
6. Royal lady in ornate crimson brocade court gown, white ruff, ornate golden red hair bun with tiny golden crown, golden scepter.
```

## 第二队终结技

内置 ImageGen 参考项目原画生成透明 PNG。三张双人立绘按通用段和各组补充段组合生成，左右顺序与参考图一致。图集转为 WebP，裁切坐标统一在 [art.ts](../../src/core/config/art.ts) 登记。技能题字、纹样、飞行物和命中特效由游戏实时绘制。

### 立绘通用段

```text
Create ONE wide 3:2 transparent PNG game art atlas, TWO separate waist-up character illustrations placed side by side in TWO equal portrait cells of 3:4 aspect, on a fully transparent canvas. Use the two provided project illustrations as the EXACT respective costume, face, and hair references of the original fantasy game characters. First reference goes in the LEFT half, second in the RIGHT half. This is an ultimate ability splash art upgrade. Capture two dramatically different, explosive action poses. Strong 3/4 faces TURNED TOWARD SCREEN RIGHT with sharp expressive eyes, the center of each face is at ABOUT 32 PERCENT from the TOP. Both characters at equal scale, dynamic low camera angle, foreshortened arms, realistic athletic anatomy. Frame each from head to lower waist, full top of head and hair with breathing room above. Bright faces with exquisite eye detail, expressive brows. High-end illustrated Chinese fantasy RPG splash art, elegant hand-painted volumetric details in hair, silk and aged gold metal, graphic clean cel-shadow edges, bold wind-swept silhouettes, dazzling thin warm gold rim lights and jewel colors, dramatic motion. Against truly TRANSPARENT EMPTY BACKGROUND ONLY. No backdrops, particles, smoke, abstract shapes outside the character, borders, shadows, writing, text, title, emblem, logo, or divider lines. Keep a CLEAR band of transparent space at the middle seam, no overlap between the subjects at all. Character shapes fit fully within their half, including their garments. Each waist can be cropped off at the bottom edge.
```

### [fury.webp](../../public/battle/fury.webp)

参考图从左到右为[赵云](../../public/portraits/zhaoyun.webp)、[张飞](../../public/portraits/zhangfei.webp)。

```text
LEFT sleek silver winged helmet, silver dragon scale plate pauldrons and windblown cobalt mantle. The athletic young guardian, fierce eyes, twisting into a dramatic dive, holding gleaming silver lance diagonally across the lower foreground, blue lining of cape flaring out. RIGHT huge dark-bearded champion in pitch black plate armor with heavy burgundy red cape. He unleashes a thunderous roar, torso surging forward, muscular arm outstretched, one clenched fist silhouetted against his breastplate, the shaft of a long bronze fantasy halberd crossing his lower chest. The two have VERY DIFFERENT faces, builds and costumes.
```

### [wings.webp](../../public/battle/wings.webp)

参考图从左到右为[李广](../../public/portraits/liguang.webp)、[鲁班](../../public/portraits/luban.webp)。

```text
LEFT the gray-bearded ranger, red headscarf fluttering, black cape and gold bronze bracers, very intense narrowed eyes, looking to the right past a beautiful golden curved bow with a feathered arrow. RIGHT the young black-haired inventor with a topknot and dark brown robe, green cuffs, projecting a majestic unfolding small jointed wooden bird with bronze fittings and articulated wings from his open palm, dramatic strong perspective, holding it within his half of the canvas close to the camera in front of his chest. Two very different silhouettes.
```

### [harmony.webp](../../public/battle/harmony.webp)

参考图从左到右为[诸葛亮](../../public/portraits/zhugeliang.webp)、[王昭君](../../public/portraits/wangzhaojun.webp)。

```text
LEFT commanding scholar of the first reference, thin dark moustache and goatee, white headband with long streaming ribbons, dark peacock mantle embroidered with silver and jade brocade. His spread white crane feather fan swirls across his lower chest as his right arm sweeps through the air, summoning a storm. RIGHT graceful adult musician from the second reference with gold pin phoenix hair ornament, long earrings, red silk robe with luminous turquoise inner sleeves and swirling long scarves. In a strong sweeping flourish she strums a pear shaped carved golden brown Chinese pipa held diagonally upright at her chest, fingers in motion. Focused, confident, elegant expression. Keep both of their heads fully inside the canvas.
```

### [techniques.webp](../../public/battle/techniques.webp)

动作参考依次为 [guards](../../public/battle/guards.webp)、[guild](../../public/battle/guild.webp)、[courts](../../public/battle/courts.webp)。四列六行，逐个姿势按透明轮廓取帧，保留弓身等分离部分，统一比例并对齐脚底。每格 128 × 128 像素，整张图集 512 × 768 像素。

```text
Create a NEW animation sprite sheet using only these three project sheets as design and style references. Portrait 2:3 transparent PNG, exactly 4 columns by 6 rows of square cells, 24 individual separate full-body sprites. Authentic crisp 64x64 pixel art, jewel colors, black stepped outlines, pale gold top rim light, same chunky proportions as the reference. ALL viewed from BEHIND and slightly above, away from camera facing toward screen upper right, no visible faces. Each ROW is one anonymous fantasy adventurer in FOUR distinctly different action frames of their signature magic ability. Large silhouettes and clearly different arm gestures in each pose, dynamic cloth. Each fits fully within its own cell with a generous transparent margin on all sides even for outstretched hands, absolutely no overlapping. No grid lines, no text, no backdrop, no glows, no separate particles, no unconnected parts, no shadows. Left to right EXACT poses and costumes:
ROW 1, silver armored guardian in blue cape with white plume (reference 1 row 1), crouched ready; then airborne with one knee up and cloak billowing as he turns; then dramatic horizontal diving lunge with silver lance extended to upper right; then landing on one knee.
ROW 2, very heavy black armored champion with red helmet plume, crimson sash, dark halberd (reference 1 row 2). Coiled low; then high leap raising item overhead, both knees tucked back; explosive downward sweeping arc of arms; low squat wide landing with hands close to ground.
ROW 3, brown cloak archer with curved gold bow and quiver (reference 1 last row), reaches back for arrow; then wide stance turning sideways drawing bow to face; then release into the sky; then one hand extended with bow lowered.
ROW 4, brown craftsman with square wooden backpack and topknot (reference 2 first row), hunched tinkering; lifting jointed wooden bird to chest; throwing bird from a raised palm, where it spreads wings while still perching on his hand; then empty hand extended upward and forward.
ROW 5, white turban, flowing white headband tails, silver Chinese robes, white feather fan (reference 3 row 1), leans right; raises spread fan overhead; whirls around in a flourish with sleeves unfurled and fan striking to upper right; then windswept robes with fan lowered at his side.
ROW 6, adult woman with long black hair, gold hair ornaments, red flowing silk gown and golden wooden pipa (reference 3 row 5). Twists to left holding pipa; raises one hand high; a full body turn right in a forceful strum with bright red fabric swirling wide; then final graceful bow with long sleeves falling down.
Strict 6 rows, strict 4 sprites per row, no repeated rows.
```

[设置页连放录像](gate-techniques.webm) · [鲁班「机关之巧」](gate-techniques.png) · [战场动作](gate-techniques-impact.png)

## 首领演出

使用内置 ImageGen 参考项目原图生成素材。首领图集的每帧为 288 × 192 像素。透明源图按姿势分离，保持同组各帧的相对大小并居中打包，使用 WebP 交付。场景和动作图集均在 [art.ts](../../src/core/config/art.ts) 登记。护盾、落雷、破裂碎片、题字、光照均由回放按时间绘制。

### [荒原巨影补帧](../../public/battle/fracture.webp)

参考 [原荒原巨影](../../public/battle/colossus.webp)。四帧分别用于苏醒、格挡、破盾硬直与崩解。

```text
Draw a new four frame action sheet for the EXACT SAME original fantasy stone golem in the provided project pixel sprite sheet. Keep the same pair of curved horns, bronze rings, stone armor, orange eyes and hovering tapered torso with no legs. Landscape 3:2 PNG with TRUE transparent background. STRICT 2 columns by 2 rows (4 separate, fully visible sprites, each occupying its own horizontal 3:2 cell with comfortable clear space on all sides). No text, no rectangle outlines, no grid lines, no shadow or floor or external vfx. Match the same chunky detailed jewel-like pixel art with stepped silhouettes. Four NEW action frames of this ONE same boss, frontal pose. Top left: AWAKENING from slumber, giant stone fists planted on either side down low, head bowed deeply, eyes dark. Top right: BRACE, two raised massive forearms forming a sturdy X in front of his chest protecting the core, a glint between his fingers. Bottom left: STAGGER, ward shattered, both hands flung out to the sides, face tilted back, golden luminous cracks through the armour, core exposed. Bottom right: CRUMBLING, head slumping forward between hunched shoulders, body falling apart into large broken pieces with glowing orange cracks through the armoured stone, arms fractured, still a clearly recognizable connected silhouette. Keep full range in every cell, all parts within their cell.
```

### [雷髓之主双形态](../../public/battle/thunder.webp)

风格参考 [原荒原巨影](../../public/battle/colossus.webp)。前两排蓝晶形态，后两排赤焰形态，每一组按待机、蓄势、出手、受击排列。

```text
Make a production transparent battle sprite sheet for an original Chinese fantasy HD pixel art game. Use the supplied project golem atlas ONLY as the style and scale reference, the new character is a different creature. STRICTLY PORTRAIT CANVAS 2:3. Grid of TWO COLUMNS by FOUR ROWS, 8 separate sprites in 8 equal landscape 3:2 cells, reading order left to right. No frames, no lines, no typography. NO BACKGROUND, transparent alpha. Each entire creature strictly contained in its own cell with generous transparent padding, never touching any other sprite or canvas edge. 8 clearly legible full upper body sprites looking DIRECTLY toward the player, consistent face and perspective. Show a giant ancient airborne lightning spirit of a Chinese thunder canyon: a broad snarling dragon-lion face inset in a great dark indigo iron mask, ornate gold bronze horns, huge layered dark navy broad shoulder armour, heavy gold rings, two enormous clawed hands, glowing cyan eyes, luminous electric cyan crystal plates. Hovering tapered torso, no legs, NO props or floor or detached effects. Each large silhouette fills its cell, side to side. Bold intricate pixel art with tight crisp chunky stepped outlines, jewel colors and fine pixel highlights like the reference.
Rows 1 and 2 = normal BLUE form. Row 1 LEFT glowering neutral, two giant open claws reaching down on both sides. RIGHT channeling, both claws raised into the air over its head, eyes brightly lit. Row 2 LEFT unleashing energy from one huge foreshortened outstretched hand toward camera. RIGHT hit reaction flinching with head down and arms crossed across chest.
Rows 3 and 4 = ENRAGED transformation of same demon, the blue crystalline armor has erupted into enormous jagged VERMILION RED and molten gold fins, a high flaring fiery vermilion mane, bright scarlet eyes, incandescent orange glowing seams. Fierce open mouth. Row 3 LEFT neutral, both claws low on either side. RIGHT channeling both claws overhead. Row 4 LEFT one open hand thrust towards viewer. RIGHT hit stagger, both arms crossed, head down. All 4 red sprites as distinct as the blue set. Strict 2 columns x 4 rows. Eight separate sprites total.
```

### [雷壑战场](../../public/battle/ravine.webp)

布局和像素质感参考 [第一章闸口](../../public/battle/gate.webp)，地平线在画高的 43% 左右。

```text
Paint a completely new location for the same Chinese HD pixel fantasy mobile RPG as the reference. Vertical portrait 9:16, edge to edge full bleed. A thunderstorm high over a BROKEN CANYON, dramatic indigo and violet night clouds, shafts of pale blue moonlight, elegant narrow forked lightning in the upper sky, jagged vertical rocky cliff pillars and mist receding very far into the center, a shattered thin stone bridge in silhouette, tiny ancient Chinese pagoda beacon at top left with warm orange lights, luminous network of cyan crystal veins climbing distant cliffs on the right. Match reference painting style, fine pixel texture, Chinese architecture, richly layered atmosphere, perspective. The huge OPEN EMPTY foreground area from 43 percent down through the bottom is a wide flat wet dark blue stone sacred causeway with faint warm copper and cool luminous reflections after rain, cracked stone pavement and subtle perspective, a HUGE faint worn gold concentric octagonal ceremonial inlay engraved flush with stone in the middle of the floor, very subtle, understated. KEEP the whole play area flat and empty, no clutter, no large objects in bottom half. Fine self-luminous blue reeds at extreme bottom corners only. Strong bright sky, cooler darker ground. HORIZON exactly 43 percent down image. NO PEOPLE, NO MONSTERS, NO LETTERS, no interface, no typography or logos.
```

## 第二、三章战场与首领

内置 ImageGen 生成，参考本项目已有图集。两张战场使用 [闸口](../../public/battle/gate.webp) 作为构图参考，普通敌人参考[第一章敌人](../../public/battle/foes.webp)，首领参考[荒原巨影](../../public/battle/colossus.webp)。以下保留生成时的英文提示词。透明图集按脚底对齐并打包为 WebP，裁取规则见[美术配置](../../src/core/config/art.ts)。

普通敌人按行依次为蜃楼幻身、掘沙兽、潮汐遗构、盐雾浮体。每行四帧，每帧 160 × 160。两位首领各有六帧，按行排列为待机、蓄势、出手、受击、机制动作和退场，每帧 288 × 192。

### [沙海战场](../../public/battle/dunes.webp)

```text
Create a wholly new original fantasy location as a high-end HD-2D detailed pixel painting for the same Chinese fantasy RPG as this project artwork, referencing only its composition and native style. Vertical 9:16 full bleed. Match beautiful detailed painterly pixel art technique and jewel-like colors, stepped edges, luminous clouds, dramatic atmospheric perspective. IMPORTANT: horizon precisely at 43% of image height from top. From 43% down through bottom 57% of the image keep one uninterrupted natural empty ground plane, with very subtle texture receding in perspective, NO OBSTACLES. Tiny environmental details at two very bottom corners only. Player formations must fit on the ground. NO characters, NO monsters, NO UI, NO writing, no frames, no text. Scene of the golden sand sea and a mysterious shimmering desert city mirage, warm copper sandstone caravan gateway ruins and monumental weathered twisted stone spires on the outer edges, sweeping elegant shapes of curving dunes and a chain of floating ruins in the distance. Turquoise tiled roof domes on a fantastical Silk Road walled oasis city with rays of golden sunlight at upper left, lilac hazy mountain silhouettes behind, glittering cyan mirage haze on the horizon under a brilliant sapphire sky streaked with long sunlit clouds. Glowing peach light and lavender shadows, cinematic and awe inspiring. Bottom 57% beautifully detailed empty, level, wind-scoured orange ocher sand with sweeping ripples, subtle darker cool foreground shadows for contrast, a few golden grass tufts at the extreme bottom corners.
```

### [潮汐战场](../../public/battle/harbor.webp)

```text
Create a wholly new original fantasy location as a high-end HD-2D detailed pixel painting for the same Chinese fantasy RPG as this project artwork, referencing only its composition and native style. Vertical 9:16 full bleed. Match beautiful detailed painterly pixel art technique and jewel-like colors, stepped edges, luminous clouds, dramatic atmospheric perspective. IMPORTANT: horizon precisely at 43% of image height from top. From 43% down through bottom 57% of the image keep one uninterrupted natural empty ground plane, with very subtle texture receding in perspective, NO OBSTACLES. Tiny environmental details at two very bottom corners only. Player formations must fit on the ground. NO characters, NO monsters, NO UI, NO writing, no frames, no text. Scene of ancient tidal harbor ruins among a sea of turquoise waves. A monumental half-submerged, verdigris bronze mechanical waterwheel on the upper right against tiered ancient Chinese harbor pagodas on the cliff, elegant broken stone arches emerging from the sea at upper left, luminous aquamarine cascades and white foam. A far-off beacon with warm lanterns. Golden glimmer of late afternoon through towering pearl clouds reflected in the open water between the ruins. Spectacular mint turquoise colors contrasting with dark blue-teal stone. A wide empty FLAT stone dock laid with large flat basalt paving stones begins at horizon 43% down and covers entire lower 57%. Thin shallow pools of water with glinting streaks in the grout lines and very faint worn old gold circular tidal compass inlaid on wet pavement. Tiny barnacles, corals and seaweed only at two extreme bottom corners. NO ships on the floor. Rich atmospheric fantasy panorama, more bright turquoise than blue.
```

### [四种普通敌人](../../public/battle/echoes.webp)

```text
Make a brand new transparent pixel art battle monster sprite atlas in the style and scale of the provided project sprite reference. SQUARE PNG, strict FOUR columns x FOUR rows, 16 equally spaced full body sprites, one per square cell with generous clear margins on every side. Four distinct original species, ONE species per ROW, each with four unique poses in the same order (1 idle facing player, 2 crouch or raise limbs gathering power, 3 dynamic strike extending toward the viewer, 4 flinch recoil sideways). Keep each character identical across its row. All monsters viewed from the FRONT toward the viewer. Bold stepped pixel contours and rich jewel-tone colors, ornate detailed pixel art, chunky silhouettes matching the reference. Transparent alpha background, no grid, no typography, no stickers, no shadows, NO disconnected elements or vfx, no creature crossing its cell, FULL shapes. ROW ONE: mysterious hovering desert mirage apparition, a striking ornate turquoise and gold jackal mask under a white silk hood, burning cyan eyes, two floating spectral arms with curling ivory and teal scarf cloak tapering into sand mist instead of legs. ROW TWO: low broad squat ferocious ochre armored pangolin burrowing beast, dark amber scalloped rock plates on back and enormous ivory digging claws, dark red eyes. ROW THREE: chunky ancient mechanical aquatic crab automaton, jade bronze shell, bright aquamarine circular eye, huge copper pincers, short crab legs. ROW FOUR: a luminescent hovering SALTWATER jellyfish wisp with a translucent lavender rounded cap like a little bell, bright pearl core, dangling curly turquoise flowing tendrils. Distinct designs! Exactly 4 rows of 4 sprites each.
```

### [沙海之蜃](../../public/battle/mirage.webp)

```text
Create a new original boss monster for the same hand-drawn Chinese fantasy RPG, using this project sprite sheet only as a reference for pixel technique and scale. Make a SQUARE, truly transparent PNG, a sprite atlas of SIX separate poses of this ONE creature. EXACT GRID of 2 COLUMNS and 3 ROWS. Each rectangular cell has width:height 3:2. Put one large, fully visible monster inside each cell with a little breathing room around it, every cell separate, never touching other sprites or the sheet edges. No grid lines, text, backdrop, floor, shadow or extra objects, no separate particles. Match the reference detailed sharp chunky PIXEL ART with carefully stepped outlines and high contrast jewel-like pixel highlights. Facing FRONT toward camera. Wide horizontal design, striking silhouette identifiable at a small size. Same costume, same identity and same scale across ALL SIX. The ancient desert mirage sovereign, colossal mystical FLOATING jackal-headed sphinx spirit with elegant black canine face, very tall black ears tipped gold, long sculpted teal-and-gold striped royal headdress, turquoise glowing eyes, lapis collar with a large glowing cyan scarab gemstone, gold bangles on two huge black clawed hands, broad golden feather-like mantle with white silk scarves billowing at the edges, waist transforming into a golden spiraling sand vortex, NO legs. A formidable ancient illusion of a lost desert city. Row 1 left calm levitating, both hands low and open. Row 1 right both hands high gathering power. Row 2 left reaches forward with a foreshortened claw, snarling. Row 2 right stagger with arms folded in front of chest, bowed. Row 3 LEFT summoning pose spreads both hands far to either side palms up, cyan energy in each palm, glowing eyes. Row 3 RIGHT collapsing, mask lowered, face breaking apart into golden sand at the edges and scarves pulled downward, connected silhouette. Strictly six jackal figures.
```

### [潮汐主宰](../../public/battle/sovereign.webp)

```text
Create a new original boss monster for the same hand-drawn Chinese fantasy RPG, using this project sprite sheet only as a reference for pixel technique and scale. Make a SQUARE, truly transparent PNG, a sprite atlas of SIX separate poses of this ONE creature. EXACT GRID of 2 COLUMNS and 3 ROWS. Each rectangular cell has width:height 3:2. Put one large, fully visible monster inside each cell with a little breathing room around it, every cell separate, never touching other sprites or the sheet edges. No grid lines, text, backdrop, floor, shadow or extra objects, no separate particles. Match the reference detailed sharp chunky PIXEL ART with carefully stepped outlines and high contrast jewel-like pixel highlights. Facing FRONT toward camera. Wide horizontal design, striking silhouette identifiable at a small size. Same costume, same identity and same scale across ALL SIX. The Tide Sovereign: colossal regal sentient ancient sea temple construct. A fantastical colossal sea turtle with a fierce stern beaked face, elaborate crown of branching VERMILION CORAL antlers, jade and oxidized green bronze shell with gold rim, ivory whiskers, glowing seafoam eyes, two huge armored sea turtle FLIPPERS out on either side, glimmering round pearl core at chest. Floating on a tight base of curling azure water and white foam, no legs. Feels like a sunken palace come alive, jaw and flippers articulate. Row 1 left proud idle with flippers lowered wide. Row 1 right raising both flippers, head high gathering tide. Row 2 left plunging toward the viewer with mouth wide open and one giant flipper forward. Row 2 right recoil with head tucked into shell and flippers withdrawn. Row 3 left REGENERATION, pearl blazing bright aqua as the creature raises head and cups flippers around a sphere of healing turquoise water and white foam. Row 3 right FALLEN, head drooping, shell cracked, coral fractured, body collapsing into foamy water. Six distinct poses of the same giant turtle.
```

## 雷壑与幽林

使用内置 ImageGen，以已入库的战场和图集为风格参考。[雷壑](../../public/battle/ravine.webp)沿用第四章首领战背景，幽林参考[闸口](../../public/battle/gate.webp)的地平线和透视。普通敌人参考[沙海和潮汐敌人](../../public/battle/echoes.webp)，首领参考[潮汐主宰](../../public/battle/sovereign.webp)的帧布局。下面是生成时使用的完整提示词。

普通敌人按行排列为电芒游丝、雷髓巨像、荆棘裂兽和孢雾翼，每行四帧，每帧 160 × 160。万木之影每帧 288 × 192，依次为待机、蓄势、出手、受击、荆棘反击和退场。透明图集按脚底对齐后打包为 WebP。

### [幽林战场](../../public/battle/grove.webp)

```text
Create an original HD-2D Chinese fantasy pixel art battle background painting. The input is the project's reference for composition, stepped pixel technique and perspective only. Vertical 9:16, full bleed. A different locale: the deep emerald twilight forest, immense old mossy trees twisting into a natural vaulted canopy in the top corners, shafts of honey gold sunshine streaming diagonally through the canopy of jewel-green leaves, pools of cool blue mist and distant depth. In the middle distance an ancient ornate Chinese apothecary shrine with upturned jade roofs and a tiny amber lantern nested among the gigantic roots at the upper left. A serene luminous opening in the middle of the trees. A few large glowing violet mushrooms at the extreme sides. Match perspective of reference with horizon exactly 43% from the top. Entire bottom 57% is an OPEN EMPTY flat dusky moss-covered ancient stone plaza, worn rectangular green-grey stone tiles in perspective diminishing upward, subtle flecks of golden dappled sun and low blue-green moss. Play area quiet, clean, spacious. Ground extends out the bottom of the frame. Some small sprigs, vivid fern tendrils and glowing purple mushroom caps framing extreme bottom corners ONLY. Atmospheric vivid color contrast with delicate pixel texture everywhere, polished high end RPG landscape background. Absolutely NO characters, no people, no animals, no enemies, NO text, no interface, no typography, no logos.
```

### [雷壑与幽林的四种敌人](../../public/battle/wilds.webp)

```text
Make a brand new transparent pixel art battle monster sprite atlas in the style and scale of the provided project sprite reference. SQUARE PNG, strict FOUR columns x FOUR rows, 16 equally spaced full body sprites, one per square cell with generous clear margins on every side. Four distinct original species, ONE species per ROW, each with four unique poses in the same order (1 idle facing player, 2 crouch or raise limbs gathering power, 3 dynamic strike extending toward the viewer, 4 flinch recoil sideways). Keep each character identical across its row. All monsters viewed from the FRONT toward the viewer. Bold stepped pixel contours and rich jewel-tone colors, ornate detailed pixel art, chunky silhouettes matching the reference. Transparent alpha background, no grid, no typography, no stickers, no shadows, NO disconnected elements or vfx, no creature crossing its cell, FULL shapes. ROW ONE: small storm spark wisp, a floating sharp indigo diamond crystal core with one brilliant yellow eye, lightning-bolt-shaped wings of electric cyan and amber, forked zigzag lightning tail. ROW TWO: chunky heavy stone golem, huge blocky slate basalt forearms and knuckles with glowing icy blue fissures, little blazing white eyes, a crown of pointed blue crystalline shards on its back. ROW THREE: fierce low quadruped wild boar monster with dark maroon fur, ivory tusks, covered in a mane of huge red-tipped woody thorns, moss-green leafy bristles, glaring amber eyes. ROW FOUR: fluttering little emerald dragon with two broad wing membranes shaped like brilliant purple and lavender mushroom caps spotted with gold, pale belly, curling tail, cute fierce snout. Four completely different families. Exact 4x4 layout. All sprites isolated on fully transparent background, disconnected from one another, one per equal cell.
```

### [万木之影](../../public/battle/guardian.webp)

```text
Create a new original boss monster for the same hand-drawn Chinese fantasy RPG, using this project sprite sheet only as a reference for pixel technique and scale. Make a SQUARE, truly transparent PNG, a sprite atlas of SIX separate poses of this ONE creature. EXACT GRID of 2 COLUMNS and 3 ROWS. Each rectangular cell has width:height 3:2. Put one large, fully visible monster inside each cell with a little breathing room around it, every cell separate, never touching other sprites or the sheet edges. No grid lines, text, backdrop, floor, shadow or extra objects, no separate particles. Match the reference detailed sharp chunky PIXEL ART with carefully stepped outlines and high contrast jewel-like pixel highlights. Facing FRONT toward camera. Wide horizontal design, striking silhouette identifiable at a small size. Same costume, same identity and same scale across ALL SIX. Design an imposing forest guardian spirit, the ancient Shadow of Ten Thousand Trees. Wide hulking living treant with a noble mask like an ivory stag face, luminous chartreuse eyes, a crown of branching antlers covered in tiny vivid copper and red maple leaves, beard of moss, shoulders of ancient twisted dark brown wood overgrown with thorns, two huge branch-claw hands planted wide, a polished glowing golden amber heart embedded in chest, powerful body ending in a spread base of gnarled roots instead of legs. Distinct, threatening and magical. Rich saturated malachite foliage contrasting orange and ivory. Facing camera, same creature and coloring throughout. Row 1 left idle frontal crouch; right raises both branch arms for windup. Row 2 left powerful sweeping swipe, right recoil with head wrenched sideways and claws clenched. Row 3 LEFT a defensive pose with a huge fan of bright crimson spikes growing outwards from BOTH forearms crossed under the chin to form a thorn shield, amber heart shines. Row 3 RIGHT defeated slumped low, dim eyes, wilted brittle leaves, crown bowed low and both hands rest on ground. Maintain clear separation of all six silhouettes with transparent padding. No other figures.
```

## 熔火地脉与霜寂山原

使用内置 ImageGen 生成五张原图。场景以 [荒原](../../public/battle/gate.webp) 的透视和地平线为参考，小怪与首领分别参考 [四行小怪图集](../../public/battle/echoes.webp) 和 [潮汐主宰](../../public/battle/sovereign.webp) 的排布。背景按 941 × 1672 导出 WebP。透明图集按轮廓留边，按行统一比例并对齐脚底，小怪每格 160 × 160，首领每格 288 × 192。首领最后一行依次为免疫和退场。

### [熔火地脉](../../public/battle/foundry.webp)

```text
Create an original HD-2D Chinese fantasy pixel art battle background painting. The input is the project's reference for composition, stepped pixel technique and perspective only. Vertical 9:16, full bleed. A different locale: the ancient volcanic foundry deep underground. Titanic weathered bronze Chinese furnace shrine high on the left, glowing furnace openings like eyes and an immense ribbed cauldron with upturned eaves. Huge hanging iron chains at the upper corners, glowing red embers and waterfalls of vivid golden-orange molten lava pouring down distant cliffs in the immense cavern, a deep central vista into luminous scarlet haze. Dramatic volumetric lighting, atmospheric charcoal violet volcanic rocks and rich dark cool shadows. Match perspective of reference with horizon exactly 43% from the top. Entire lower 57% of canvas is an OPEN EMPTY flat broad plaza of dark purple grey basalt flagstones, perspective diminishing upward, subtle soft orange reflections, quiet matte shadowed center for gameplay, a few scattered glowing hairline cracks on the extreme edges only. Ground extends out bottom of frame, small pools of lava in bottom corners ONLY. Rich color contrast and polished stepped pixel detail throughout. Absolutely NO characters, no people, no animals, no monsters, no text, no interface, no logos.
```

### [霜寂山原](../../public/battle/snowfield.webp)

```text
Create an original HD-2D Chinese fantasy pixel art battle background painting. The input is the project's reference for composition, stepped pixel technique and perspective only. Vertical 9:16, full bleed. A different locale: frost-blue twilight high in the winter mountains. Snow-laden antique Chinese monastery with upturned pagoda roofs and a few tiny golden lights on a vertical rocky cliff on the upper RIGHT of the image. Towering snowy mountains receding into soft lavender mist, a frozen waterfall and enormous crystalline blue icicles on the upper left, windswept snow-covered pines framing the extreme sides. A subtle silky jade aurora winding through the deep periwinkle-blue sky with tiny sparkling stars. Match perspective of reference with horizon exactly 43% from top. Entire lower 57% is an OPEN EMPTY flat snowy parade ground of broad dark blue slate flagstones in perspective diminishing upward, lightly covered in powder snow, frosty ice in the seams, soft glacier blue reflections, quiet and spacious for gameplay. Ground extends out bottom of frame. A few tiny iridescent ice crystals and snowy pine boughs in the extreme lower corners ONLY. Polished jewel colors delicate hand-crafted stepped pixel texture throughout. Absolutely NO characters, no people, no animals, no monsters, no text, no interface, no logos.
```

### [熔岩猎犬、炉心造物、霜寂幽影、冻岩守卫](../../public/battle/frontier.webp)

```text
Make a brand new transparent pixel art battle monster sprite atlas in the style and scale of the provided project sprite reference. SQUARE PNG, strict FOUR columns x FOUR rows, 16 equally spaced full body sprites, one per square cell with generous clear margins on every side. Four distinct original species, ONE species per ROW, each with four unique poses in the same order (1 idle facing player, 2 crouch or raise limbs gathering power, 3 dynamic strike extending toward the viewer, 4 flinch recoil sideways). Keep each character identical across its row. All monsters viewed from the FRONT toward the viewer. Bold stepped pixel contours and rich jewel-tone colors, ornate detailed pixel art, chunky silhouettes matching the reference. Transparent alpha background, no grid, no typography, no stickers, no shadows, NO disconnected elements or vfx, no creature crossing its cell, FULL shapes. ROW ONE: fierce black wolf-like magma hound, muscular quadruped with burning orange molten ribs, obsidian spikes, blazing pointed ears and flashing yellow fangs. ROW TWO: floating little round bronze Chinese furnace spirit, luminous fire core behind copper grill, sculpted golden cloud pattern and small heavy fists, little vermilion flame plume atop the lid. ROW THREE: eerie spectral ice wraith, head covered with a deep lavender hood, glowing cyan eyes and two long pale clawed hands, flowing lilac and turquoise vapor instead of feet. ROW FOUR: massive chunky frost warrior in blocky glacier-blue ice armor and steel, snow-white fur collar, horned helmet and large angular icy shield engraved with a white snowflake. Four completely different families. Exact 4x4 layout. All sprites isolated on fully transparent background, disconnected from one another, one per equal cell.
```

### [熔心巨像](../../public/battle/molten.webp)

```text
Create a new original boss monster for the same hand-drawn Chinese fantasy RPG, using this project sprite sheet only as a reference for pixel technique and scale. Make a SQUARE, truly transparent PNG, a sprite atlas of SIX separate poses of this ONE creature. EXACT GRID of 2 COLUMNS and 3 ROWS. Each rectangular cell has width:height 3:2. Put one large, fully visible monster inside each cell with a little breathing room around it, every cell separate, never touching other sprites or the sheet edges. No grid lines, text, backdrop, floor, shadow or extra objects, no separate particles. Match the reference detailed sharp chunky PIXEL ART with carefully stepped outlines and high contrast jewel-like pixel highlights. Facing FRONT toward camera. Wide horizontal design, striking silhouette identifiable at a small size. Same costume, same identity and same scale across ALL SIX. Design an immensely powerful obsidian rock giant with broad gorilla-like proportions, two huge black basalt fists, short sturdy legs, a furnace heart white hot within ornate copper chest armor, yellow eyes and two forge chimneys ablaze on the shoulders. Lava flows in orange cracks across the black rocky limbs, Chinese bronze lion-mask face. Rich red, amber and charcoal contrast. Row 1 left idle frontal crouch, right both fists raised gathering strength. Row 2 left huge powerful punching lunge, right recoil twisting away from the viewer. Row 3 LEFT a defensive fire absorption pose with magma-coated forearms crossed under the chin around a brilliant molten white-gold furnace core. Row 3 RIGHT defeated slumped low on the ground, head bowed, shoulders broken, furnace dark. Maintain clear separation of all six silhouettes with transparent padding. No other figures.
```

### [霜寂之主](../../public/battle/rime.webp)

```text
Create a new original boss monster for the same hand-drawn Chinese fantasy RPG, using this project sprite sheet only as a reference for pixel technique and scale. Make a SQUARE, truly transparent PNG, a sprite atlas of SIX separate poses of this ONE creature. EXACT GRID of 2 COLUMNS and 3 ROWS. Each rectangular cell has width:height 3:2. Put one large, fully visible monster inside each cell with a little breathing room around it, every cell separate, never touching other sprites or the sheet edges. No grid lines, text, backdrop, floor, shadow or extra objects, no separate particles. Match the reference detailed sharp chunky PIXEL ART with carefully stepped outlines and high contrast jewel-like pixel highlights. Facing FRONT toward camera. Wide horizontal design, striking silhouette identifiable at a small size. Same costume, same identity and same scale across ALL SIX. Design a regal ice phoenix sovereign, a huge elegant Chinese fantasy bird with glorious wide wings of faceted ice crystal feathers, a golden antler crown with long curled crest plumes, sharp golden beak, glowing icy eyes, swept midnight-blue neck and gold gorget with a brilliant sapphire. Pale glacier white, turquoise and lavender highlights on rich deep blue. Tail feathers curling around its talons. Row 1 left idle majestic frontal wings spread, right wings raised high gathering strength. Row 2 left a fierce lunging swoop, right recoil twisting sideways. Row 3 LEFT a defensive frost absorption pose with both wings wrapped around its chest like a radiant diamond shield of ice, huge glowing snowflake sigil at center. Row 3 RIGHT defeated slumped low on the ground with limp drooping wings, head and crest bowed. Maintain clear separation of all six silhouettes with transparent padding. No other figures.
```

## 织梦之境与沉渊

用内置 ImageGen 制作两张场景和三张透明图集。背景沿用[荒原](../../public/battle/gate.webp)的视角，输出 941 × 1672 WebP。小怪参考[四行图集](../../public/battle/echoes.webp)，每格 160 × 160。首领每格 288 × 192，按行等比缩放和对齐脚底。织梦者参照[潮汐主宰](../../public/battle/sovereign.webp)的六帧布局，末行分别为牵丝和落败。沉渊之瞳参照[雷髓之主](../../public/battle/thunder.webp)的八帧布局，前四帧为蓝瞳，后四帧为狂暴红瞳。

### [织梦之境](../../public/battle/reverie.webp)

```text
Create an original HD-2D Chinese fantasy pixel art battle background painting. The input is the project's reference for composition, stepped pixel technique and perspective only. Vertical 9:16, full bleed. A new locale: the Realm of Woven Dreams, fantastical Chinese celestial silk terraces at moonrise. Gently curving ribbons of luminous peach gold and blush silk arc high between pagoda roofs on floating islands. An enormous full buttercream moon against a dusky violet sky behind ancient purple wisteria boughs flowing down the top left corner. Distant inverted silhouettes of jade palaces suspended in layers of lilac-mauve clouds. Luminous pink blossoms and a few golden lanterns along the far edges. Dreamlike, serene, gorgeous twilight and warm light. Strong sense of scale and atmospheric perspective. Match the reference composition exactly with horizon at 43% from the top. Entire lower 57% is an OPEN EMPTY flat broad polished mauve stone terrace with tiled slabs in perspective diminishing upward, subtle lavender reflection of the moon and feathery gold cloud-inlay edging. Low contrast dark floor for gameplay, center completely empty, extends out of frame at bottom. A few luminous pink lotus blooms and wisps of mist framing extreme bottom corners ONLY. High-end RPG artwork with rich painterly stepped pixel detailing. Absolutely NO people, NO animals, no figures or characters, no words, no borders or interface.
```

### [沉渊](../../public/battle/chasm.webp)

```text
Create an original HD-2D Chinese fantasy pixel art battle background painting. The input is the project's reference for composition, stepped pixel technique and perspective only. Vertical 9:16, full bleed. A different locale: the silent sunken abyss. An endless subterranean chasm of dark indigo slate. A haunting ancient Chinese cliff elevator station with intricate teal bronze machinery, suspended chain pulleys and a few glowing amber windows abandoned high on the upper right cliff. Broken stone bridges stretching across a staggeringly deep void far away. Needle cliffs and giant broken ring structures amid bands of deep blue mist. A narrow shaft of celestial turquoise light slices from the tiny opening in the cavern ceiling far above, lighting wispy waterfalls receding into blue haze. A few small clusters of glowing cyan crystals on far cliff edges. Strong vanishing point and atmospheric scale. Match the reference perspective with horizon at precisely 43% from the top. Entire lower 57% of image an OPEN EMPTY flat ancient platform of dark blue-grey massive stone slabs in perspective diminishing upward, subtly reflecting the ethereal cyan glow of the abyss, mossy seams and a few tiny wet patches of glimmering teal. Broad clean spacious quiet shadowed floor extends out of frame at bottom. Cropped chain loops and bioluminescent turquoise shards at extreme bottom corners ONLY. Polished high-end RPG art with rich stepped pixel texture everywhere. No characters, no creatures, NO eyes, no signs, NO text or interface, no borders.
```

### [织梦丝影、镜中幻象、深渊潜伏者、虚空回响](../../public/battle/phantoms.webp)

```text
Make a brand new transparent pixel art battle monster sprite atlas in the style and scale of the provided project sprite reference. SQUARE PNG, strict FOUR columns x FOUR rows, 16 equally spaced full body sprites, one per square cell with generous clear margins on every side. Four distinct original species, ONE species per ROW, each with four unique poses in the same order (1 idle facing player, 2 crouch or raise limbs gathering power, 3 dynamic strike extending toward the viewer, 4 flinch recoil sideways). Keep each character identical across its row. All monsters viewed from the FRONT toward the viewer. Bold stepped pixel contours and rich jewel-tone colors, ornate detailed pixel art, chunky silhouettes matching the reference. Transparent alpha background, no grid, no typography, no stickers, no shadows, NO disconnected elements or vfx, no creature crossing its cell, FULL shapes. ROW ONE: little floating silkworm spirit, a round ivory cocoon with a cute golden face mask and two large elegant moth wings in shades of lavender and warm rose with gold dots, little curled antennae. ROW TWO: a levitating ornate octagonal golden Chinese magic mirror monster with violet reflective cracked glass, two huge separate-looking but attached clawed gauntlets of pale crystal reaching from the frame. ROW THREE: low menacing, muscular crouching deep sea lizard, four limbs, dark navy scales with jagged bright turquoise bioluminescent fins and fierce yellow eyes, long claws. ROW FOUR: an eerie floating black hollow sphere of void with concentric interlocking gilded blue metal rings and a glowing cyan spiral in its center like resonating sound. Four completely different families. Exact 4x4 layout. All sprites isolated on fully transparent background, disconnected from one another, one per equal cell.
```

### [织梦者](../../public/battle/weaver.webp)

```text
Create a new original boss monster for the same hand-drawn Chinese fantasy RPG, using this project sprite sheet only as a reference for pixel technique and scale. Make a SQUARE, truly transparent PNG, a sprite atlas of SIX separate poses of this ONE creature. EXACT GRID of 2 COLUMNS and 3 ROWS. Each rectangular cell has width:height 3:2. Put one large, fully visible monster inside each cell with a little breathing room around it, every cell separate, never touching other sprites or the sheet edges. No grid lines, text, backdrop, floor, shadow or extra objects, no separate particles. Match the reference detailed sharp chunky PIXEL ART with carefully stepped outlines and high contrast jewel-like pixel highlights. Facing FRONT toward camera. Wide horizontal design, striking silhouette identifiable at a small size. Same costume, same identity and same scale across ALL SIX. Design the Dream Weaver, a regal giant mystical silk moth empress with four sweeping butterfly wings that look like tapestries of pink peonies embroidered with gold, eye motifs and gradients from deepest amethyst to blushing rose. An elegant white ceramic opera mask with angular glowing violet eye slits, gleaming gold filigree phoenix crown, curved antennae, two pairs of ivory arms with long slender hand gestures. Lower body of flowing layered purple hanfu brocade robes and curled golden silk loops, no legs. Keep mask and arms distinct against dark royal purple. Row 1 left idle, graceful wings spread, right drawing hands up together gathering power. Row 2 left a forceful lunge with palms out and wings tilted back, right recoil twisting sideways with wings drawn in. Row 3 LEFT a distinctive summoning pose stretching a brilliant golden thread loom between four outstretched hands, wings held wide. Row 3 RIGHT exhausted slumped in defeat low, mask bowed and wings drooping folded on ground. Full frontal, same creature and colors. Clearly separate all six silhouettes with transparent padding.
```

### [沉渊之瞳](../../public/battle/watcher.webp)

```text
Create a new original boss monster for the same hand-drawn Chinese fantasy RPG, using this project sprite sheet only as a reference for pixel technique and scale. Make a VERTICAL 3:4 aspect ratio, truly transparent PNG, a sprite atlas of EIGHT separate poses of this ONE creature. EXACT GRID of 2 COLUMNS and 4 ROWS. Each rectangular cell has width:height 3:2. Put one large, fully visible monster inside each cell with a little breathing room around it, every cell separate, never touching other sprites or the sheet edges. No grid lines, text, backdrop, floor, shadow or extra objects, no separate particles. Match the reference detailed sharp chunky PIXEL ART with carefully stepped outlines and high contrast jewel-like pixel highlights. Facing FRONT toward camera. Wide horizontal design, striking silhouette identifiable at a small size. Same costume, same identity and same scale across ALL EIGHT. Design a gigantic floating one-eyed abyssal sea god without a body, a SINGLE huge almond-shaped blazing cyan eyeball with a black vertical slit pupil in the center of an ornate gilded midnight-blue Chinese bronze relic. An imposing spiky crown of broken ring segments and a fan of thick, curling black deep-sea tentacles with turquoise tracery clustered around that single central eye. Eye must be very prominent and centered, occupying 40% of the silhouette. Highly symmetrical, terrifying, iconic. No humanoid face or torso, no hands. TOP HALF calm form with turquoise eye and luminous cyan fins. Row 1 left idle staring directly, right gathering energy with the lid narrowed and tentacles lifted high. Row 2 left eye opened WIDE and bottom tendrils thrust outward attacking, right flinching with eye squeezed almost shut and tendrils curled in. BOTTOM HALF same entity transformed into its enraged version: black and antique gold spiked crown expanded, iris glow changed to luminous crimson and magenta, vigorous red-violet flaring fins. Row 3 left enraged idle, right enraged charge. Row 4 left red eye wide and tendrils extended attacking, right red eye tightly closed recoiling with tentacles folded inward. Precisely 2 columns and 4 rows, EIGHT independent silhouettes, generous transparent separation.
```

## 星陨

使用内置 ImageGen 参考项目内的[荒原战场](../../public/battle/gate.webp)、[沉渊之瞳](../../public/battle/watcher.webp)和[小怪图集](../../public/battle/phantoms.webp)。背景保留原始 941 × 1672 构图。两张透明图集用 Sharp 按行统一比例、对齐底线并打包成无损 WebP。首领每格 288 × 192，前四帧为待机、蓄势、攻击和受击，后四帧为起盾、吸收、破盾和退场。两行小怪每格 160 × 160。

### [星陨战场](../../public/battle/starfall.webp)

```text
An original high-end pixel art RPG battle environment called Starfall, last outpost of a Chinese fantasy world. Use the reference only for its HD pixel brushwork, portrait 9:16 framing, floor perspective and composition. A sublime, monumental, high mountain imperial observatory at the end of the world during a meteor shower. In the top third a vast fractured black planet with a brilliant ivory gold crescent, edged with coral fire and a few floating fragments, against a deep midnight ultramarine sky filled with delicate constellations, streaking warm orange meteors and an arcing ribbon of lavender Milky Way. On the right far edge an enormous ancient brass Chinese armillary sphere on a ruined pagoda platform. Distant spires, flying rocks and islands partly hidden by luminous peach cloud banks in an infinite twilight abyss. Silhouettes of ruined Chinese tile roofs on the left cliff. Dramatic scale, atmospheric and mysterious. Horizon 43 percent from top. Entire lower 57 percent OPEN EMPTY flat dark blue purple polished stone floor with ancient enormous brass celestial chart inlaid flush in its stone slabs, sweeping subtle fine golden concentric circles, clean tranquil low contrast play space with faint amber rim reflections in perspective diminishing to the horizon. A few small rubble stones at extreme bottom corners. Intricate crisp stepped pixels, restrained glints. Edge-to-edge portrait background, no figures, no monsters, no people, no text, no symbols resembling letters, no grid or interface.
```

### [星陨幻象](../../public/battle/empyrean.webp)

```text
Create a transparent pixel art sprite sheet for an original Chinese fantasy RPG final boss called the Starfall Apparition. Reference image is only for pixel style and 2x4 layout. A completely different creature. Portrait 3:4 ratio, strict TWO columns by FOUR rows of equal landscape cells, exactly eight separate sprites, generous transparent space on all sides. Always the same creature fully visible from the FRONT, facing camera, bold stepped outlines, exquisite chunky pixel details, clear readable silhouette, strong contrast for small sizes. A monumental floating celestial emperor, huge gold imperial crown with two long phoenix horns, chiseled ivory white emotionless Chinese guardian mask, luminous amber eyes, broad asymmetric lapels of deep violet flowing ceremonial robes inlaid with golden constellations, two mighty armored gold hands. No legs, trailing split scrolls of cosmic silk below the waist. A brilliant faceted vermilion diamond shaped fallen star in the center of its chest. Framed by an ornate giant broken golden astrolabe halo, wide and majestic with a fan of shard-like gold and scarlet metallic feathers on the shoulders. Dramatic warm gold, white, rich vermilion, blue-black palette. Exact same design and scale across poses. Row ONE left regal idle arms open, right hands gathering light before chest. Row TWO left lunging and extending one huge hand toward camera palm out, right flinch recoiling sideways. Row THREE left guarding with both forearms crossed over chest, right absorbing impact defensively with the arms braced out. Row FOUR left stunned arms thrown wide with a fractured halo, right defeated slumping down, crown bowed, shattered drooping halo and cloak collapsed around body. Crisp hand-pixeled outlines, 8 distinct poses. No eye monster, no tentacles. No extra objects, floor or cast shadows. NO disconnected effects, NO writing, NO grid, NO backdrop. Each sprite entirely inside its own cell and separated from all others by transparent margins.
```

### [星屑残片与虚像之镜](../../public/battle/stardust.webp)

```text
Make an original fantasy combat sprite sheet, a short and wide 2:1 image of EXACTLY TWO ROWS and FOUR COLUMNS on true transparent alpha. Use reference only for scale and pixel art style. Only 8 separate sprites. Two distinct original enemy species, one species per horizontal row. Perfectly square cells fully isolated with breathing room, no creatures touching. All monsters face FRONT towards viewer. Bold stepped pixels and crisp chunky outlines, gleaming highlights. Top row four poses of the same sharp little star spirit, a blazing red-orange diamond gemstone at the center of a spiky black meteorite shell with sharp brass and ivory four-pointed star blades, two glowing menacing golden eyes and two small attached rocky fists. Bottom row four poses of the same floating magical astronomical Chinese mirror, a circular ornate baroque gold and ivory mirror frame crowned with phoenix wings, glowing deep indigo cosmic surface with an eclipsed star shining in the middle, attached curled silver plumes and short red silk tassels. Each character identical within a row, the four poses left to right are idle, gathering power (curl in), lunge attack (unfurl forward), flinch recoil (turned and leaning sideways). Generous transparent separation around each, full silhouettes. NO fonts, text, guides or grid lines, no stickers, no shadows, no free floating effects, no background. Just TWO rows of four. Wide rectangular sheet.
```
