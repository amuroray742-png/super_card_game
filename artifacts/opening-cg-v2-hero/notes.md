# 《待旦》｜车前，项羽正面接爪

[新旧同屏](hero-compare.mp4)　[竖屏预演](hero-take.mp4)　[Blender 工程](hero-take.blend)

预演取全片第 35–45 秒，24 帧/秒，画面 540 × 960。对照版左侧是[原样片](../opening-cg-v2-kling-480p-clean.mp4)的同一段，右侧是独立制作的低模预演。左右共享新预演声轨。两版用同一记金属撞击对时，场景和动作均按各自的镜头呈现。

![正面抢入、接爪、反挑](storyboard.jpg)

[第一幅原图](01.png)　[第二幅原图](02.png)　[第三幅原图](03.png)

## 机位和表演

| 全片时间 | 预演时间 | 动作和摄影 |
| --- | --- | --- |
| 35.00–36.42 秒 | 0.00–1.42 秒 | 运粮车旁，守军扶住伤员。镜头贴着掉落的箭向后退，项羽从人群里抢到车前。 |
| 36.42–36.96 秒 | 1.42–1.96 秒 | 低机位抬升，项羽迎面逼近。视线先追向画面右侧，双手才抬戟。 |
| 36.96–37.71 秒 | 1.96–2.71 秒 | 爪尖砸中两手之间的戟杆。镜头短促下挫，压住双眼近景。戟杆下弯、肩沉、后脚滑停。 |
| 37.71–38.46 秒 | 2.71–3.46 秒 | 抬眼后蹬地，长戟从胸前推向右上。摄影机急降至约 40 厘米，拉至广角，交代双脚、爪子和身后的车。 |
| 38.46–40.72 秒 | 3.46–5.72 秒 | 爪子离开刃尖，摄影机绕到披风后方并升高。白旗从近处扫过，露出跟上的援军。 |
| 40.72–45.00 秒 | 5.72–10.00 秒 | 视野打开，群英越过守军，冲向城门前的怪潮。 |

第一张和第二张锁定眉眼、束发、层甲和红披风。第三张保留地面作为参照，让反挑的力量看得见。三张写实图用于定造型和构图，预演使用独立的三维角色、兵器、兽爪和场景。预演的脸部表演、布料和群演均为简化模型，后续拍摄仍需匹配车轮位置、晨光方向和白旗入画时机。

## 工程与审片

- 工程沿用全片帧号。用 Shift + 左方向键回到第 841 帧，空格播放。第 875、888、899、918、942 和 958 帧分别标出抢入、撞戟、锁目、反挑、绕后和白旗。工程只含画面，两个审片视频带声。
- 预演沿用原样片第 35–45 秒的无对白声轨，另外合成后脚擦地、受力低频和戟刃划过的声音。原片、首登流程和招募规则均保留。
- [动作脚本](../../tools/previs/hero_take.py)复用[原场景](../../tools/previs/opening.py)，[审片脚本](../../tools/previs/hero_review.py)复用[声效函数](../../tools/previs/review.py)。本次使用 Blender 5.2.2、Cycles 和每像素 6 个采样。仅审看成片无需运行脚本。

在项目根目录重建时请使用新的输出位置。下例假设 Blender 已加入 PATH，Windows 有微软雅黑字体，Python 环境已配置 numpy、scipy 和 imageio-ffmpeg。

```powershell
blender -b --factory-startup --python-exit-code 1 -P tools/previs/hero_take.py -- ./scratch/pickup.blend
blender -b --factory-startup ./scratch/pickup.blend -o //take/im-#### -s 841 -e 1080 -a
python tools/previs/hero_review.py ./scratch/take ./scratch/review
```

## 写实分镜生成记录

使用内置图像工具生成，以[项目角色立绘](../../public/portraits/xiangyu.webp)和既有样片画面为依据。第一幅经过一次兵器方向修正，最终以 01.png 为准。下列为实际输入，按制作顺序保留。

### 第一幅 · 抢入初稿

```text
Create one new photorealistic full-bleed vertical 9:16 action movie frame, not a poster or card, for a large-budget grounded historical Chinese fantasy film sequence. It is the missing FRONT ANGLE of the original fantasy champion in the supplied frames. Reference 1 is the actual project character portrait: preserve his specific clean-shaven square jaw, strong straight sword brows, dark focused eyes, large broad-shouldered powerful build, high black topknot with small engraved bronze binding, layered black lamellar, oxblood underrobes, worn crimson cape, and diagonal heavy dark pole weapon held in BOTH hands. Translate him into a tangible photoreal 30-year-old East Asian stunt performer in practical armor, realistic pores, sweat, grit in black hair, youthful strong nose and jaw. No beard, no helmet, no heavily ornamented crown. Reference 2 is a previous frame establishing ONLY the location and lighting: the dark timber wagon with a large iron rim wheel, dusty dry earth, a little warm brass oil lantern, the blurred wounded and the receding bridge ruins beneath cold slate dawn. Reference 3 is costume and weapon continuity ONLY; completely REVERSE that rear camera angle so we are now in the path of the creature looking straight into this man's face. Keep the creature OUT of this frame.
Key action: 0.45 second before impact, coming between the wounded and the oncoming beast. Immense force in a single forward sprint. He explodes toward the low retreating 30mm lens from the cart, one shoulder leading, center of mass leaning far forward, eyes blazing just to camera RIGHT at something about to pounce. Very strong three-quarter FRONT view, both eyes visible, chin tucked, jaw clenched, an unmistakable readable commanding face in sharpest focus, warm directional edge of dawn behind, soft warm lantern bounce catching eyes and cheekbones, cool grey sky. Neck muscles and dark red cloth straining. The high topknot is fully in frame. His head is near upper center, shoulders span nearly the width, crop around upper thighs. His weapon sweeps diagonally across his LOWER chest below his face. The steel, slender pointed Chinese ji head with a curved side blade is at the LEFT edge, two big anatomically correct hands gripping the SAME long wooden shaft, nearest fist at lower right. A huge flowing true crimson cape snaps into air behind him horizontally to screen left, unburnt cloth, torn edges. See buzzing tiny grains of dry dirt flung forward from lower frame, near and far depth planes, peripheral streak of motion but face and eyes critically sharp. Blackened metal glints, morning rim light, deep space behind, physically plausible scale. Live action epic IMAX VFX realism, slight film grain, restrained colors as in input 2, NO illustration or CGI plastic. No letters, no symbols, no titles, no watermarks, no graphic effects or auras, no frame borders, no collage.
```

### 第二幅 · 接爪

```text
Generate ONE edge-to-edge vertical 9:16 photoreal live-action feature film still, one second later in the exact same combat scene as reference 1. Strictly lock its actor identity, weary clean-shaven hard square jaw, heavy eyebrows, high bronze-bound black topknot, age 30 years, black practical lamellar plate armor, dark red underrobe, huge crimson cape, the same single heavy dark wooden Chinese ji halberd. Matching cool grey overcast slate dawn, warm practical orange light, earth and charcoal grade, high-budget historical fantasy handheld cinematography. The second image ONLY supplies the knobbly basalt scales and ivory claws of a huge beast, do NOT copy its camera position.
THE IMPACT: from the beast's side, on a low 40 mm lens, looking directly into the HERO'S FACE. A new substantially tighter shot than reference 1. Camera just below his clenched hands. Fierce charging face is now LARGE AND CENTRED in upper middle; head from topknot to jaw takes about 45% frame height; keep BOTH of his intense upturned eyes bright, crisp, unoccluded. Facial performance matters: his brow knits, jaw muscles stand out, cheek smeared with soil, eyes look sharply just above lens to camera right, loose strands of windblown black hair. His muscular frame has sunk beneath the blow, shoulders compressed and elbows flexing. He catches a giant falling claw on a single nearly horizontal halberd shaft across upper chest, below chin level. Both fists fully closed, far apart each on its own side of that shaft, bracing the crushing weight, weapon exits left and right frame. From extreme RIGHT foreground an enormous dark reptilian forepaw swings inward like a hammer into frame; one of its gigantic hooked pale ivory talons slams DOWN onto the metal binding of the staff at screen right under the hero's jawline, between hand grips, bending the shaft in a shallow elastic arc. Only show the edge of knuckles and the tips of the talons, perspective oversized, preserve face entirely clear to the left. A sharp tiny shower of real hot iron sparks arcs away at the impact, orange glint in each eye, fast flecks of earth streak past the edges, accurate material response, motion streaks restricted to edges, red cape snaps out to his left. Dense turbulent dust. No flames. Background soft out of focus cool grey sky and a hint of a dark wagon. Not a portrait pose: brutal live action captured at the instant of maximum pressure. Real actor and practical costume. No beard, blood, graphic injury, magic swirls, glowing energy or lightning. Never show his back. No numbers, writing, split screen, panels, UI, borders or watermark.
```

### 第三幅 · 反挑

```text
One 9:16 vertical full-frame photorealistic feature film still of the same original warrior as input 1 a moment later in battle, much wider than reference and different pose. Keep his clean shaven square jaw, high black hair topknot bound with small bronze crown ring, battered black lamellar armor, dark red underrobe, one billowing crimson cloth cape, single dark halberd with steel side blade. Input 2 is a reference ONLY for proportions of the dark plated beast with an ivory horn. Input 3 shows the wheel, cart and warm lantern far behind the action. Match these photos' wintery blue grey sky, deep ochre dust and morning highlights.
This is the instant of EXPLOSIVE UPWARD COUNTERSTRIKE. Scraping the ground with a low oblique 22mm stunt camera in the space IN FRONT AND TO THE SIDE of the warrior, looking up. See his determined face in CLEAR FRONT THREE-QUARTER VIEW facing UP toward screen RIGHT, no rear view. Show his entire body from his boots plowing through the soil to topknot. His figure on the left sweeps up and forward towards screen right from an extremely low wide grounded lunge. One foot leading, rear boot has just dug a deep furrow in the dry earth very near camera, legs driving, torso uncoiling. Both hands with closed grips far apart on a SINGLE continuous straight long dark wood Chinese halberd shaft which slashes a rising diagonal, butt low left toward point high right. The rising steel halberd blade sweeps the enormous CLAW of the charging horned black monster sharply upward OFF COURSE. The beast is staggered, recoiling away into top right corner off balance, its massive forepaw flipping backward. Sheer change in momentum. One clear readable triangle of human face, halberd blade and deflected paw against the stormy sky. A torn blood RED fabric cape lashes in the opposite direction screen LEFT in a swollen wave, NO flames. The action is above a strong arc of blast-driven soil, displaced actual clods and pebbles suspended and speeding outward past camera from the warrior's deeply planted rear foot. A few long hot sparks trail from the steel. Glimpse a small lantern and cart wheel behind him. Genuinely vast spatial depth, strong perspective foreshortening, crisp detail on fighter, directional motion blur in the nearest dirt. No floating, no leaping, maintain physical contact with the ground. Gritty photoreal practical movie stunt and incredibly realistic VFX. No extra weapons, no explosions, magic, fire, splatter or blood, no extra people in front. No UI, letters, calligraphy, panels, title, borders or watermarks.
```

### 第一幅 · 修正戟刃方向

```text
Very restrained continuity correction to the FIRST uploaded photograph of our fictional game fighter, the second photo shows the following motion in his scene for prop reference ONLY. Preserve the FIRST photograph exactly, down to this man's face, expression and features, eyes and topknot, composition, sprint, two hands and grips, camera, diagonal of the shaft, red cape, cart, lantern, grit, photorealism and colors. One edit only: the little pointed metal blade coming out of the LEFT FRAME EDGE just above his hand is on the wrong end of the weapon. Replace that blade with the dark cylindrical wooden rear section of the same shaft with a plain narrow aged bronze binding that CONTINUES PAST the left frame edge. In this exact shot the entire visible object in his hands is one long, plain, perfectly continuous dark hardwood pole extending out of both edges, no visible points, no blades (the spearhead is outside frame beyond the lower right). Do not change the pose, clothing or framing. Output one single full-bleed 9:16 vertical shot, no text or borders.
```
