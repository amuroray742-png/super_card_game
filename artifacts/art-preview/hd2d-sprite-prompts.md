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
