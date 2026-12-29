# 《待旦》首登开场 CG · 井里有一条江

**初稿存档｜45 秒｜9∶16 竖屏｜国风手绘电影｜无旁白、无人声｜全程可跳过**

首登与回看现已改用[第二稿《门又开了》](opening-cg-v2.md)。以下保留初稿的设计和实现记录。

[观看 MP4](opening-cg.mp4) · [游戏内播放器](../src/presentation/components/OpeningFilm.vue) · [镜头及时间轴](../src/presentation/utils/opening-film.ts) · [声音来源](audio-credits.md)

> 一只木桶从快要见底的井里升起来。桶里的水还倒不满一只碗，却映着一整条奔涌的江。

怎样让第一次来到荒原的玩家想亲手发出求援？希望他在打开第一个招募卡包前，心里已经有了一句问话。

**「原来我能向别的时代求援。谁会回应我？」**

让观众先看见江，再发现井里没多少水。等那根竹竿第二次落下，观众才看清江边的人生活在战国。此后每换一个时代，都让观众看见一个能帮上忙的人。片尾，求援信还在领队手里。

## 45 秒分镜

时间从第一帧起算。表内引号中的文字为屏幕字幕，人物题签只在各自镜头里出现一次。

| 时间 | 画面与动作 | 声音与文字 |
|---|---|---|
| 00–04 秒 | **江。** 满屏白浪。青袍人俯下身，一根有两道刻痕的竹竿朝镜头探来。竿尖一点，涟漪碰到了木桶的内壁。整条江晃了一下。 | 江涛骤停。只剩井绳绷紧的吱呀声。无字。 |
| 04–08 秒 | **井。** 镜头随桶越过井沿。天还黑着。守夜人把桶倾到底，只倒出半碗水。镜头贴着碗口横移，后面还排着一长列空碗。 | 一小股水声，逐渐断成单滴。「村里的井，快见底了。」 |
| 08–12 秒 | **闸。** 碗边的缺口切成干渠的豁口。贴着渠床逆行，掠过翻倒的补给车。远处闸顶闪着水光，一只戴铜箍的巨大石手按住闸门。 | 石粉簌落，一记低沉的闷响。「水还在上游。」 |
| 12–17 秒 | **车。** 同样的位置，一只满是老茧的手按住新闸板，拉紧车绳。守夜人举灯照向车前。营门外，风卷着沙掠过空路。他转向镜头，递来一枚蓝金色结晶。 | 麻绳勒紧，灯罩轻碰。「领队，天一亮就得把闸板送上去。」 |
| 17–22 秒 | **裂隙。** 从领队眼中看去，掌心的结晶与营地里修补过的召唤装置重合。晶面一道细缝掠过断桥，缝的另一侧竟是白昼。镜头穿过那道光。 | 一根低弦起音。「裂隙撕开了时空。」随后换行淡入「这台装置，能把信送到别的时代。」 |
| 22–27 秒 | **测水。** 回到开头的同一帧。这次镜头跟着竹竿穿过水面。李冰扎着袖口，拇指按住第二道刻痕，抬眼沿江寻找分水处。水面一粒金光升起。 | 江涛接回开头断掉的半拍。题签「战国 · 李冰」。 |
| 27–32 秒 | **守夜。** 金光变成黄铜提灯。南丁格尔把灯压低，免得照醒床上的人。她替那人掖好滑落的被角，侧身挑开帘布，灯光从布后透红。 | 灯柄轻响，远处一声钟。题签「近代英国 · 南丁格尔」。 |
| 32–37 秒 | **护送。** 帘布翻成江岸上的赤披风。一辆粮车卡在石坎前。项羽收戟侧身，腾出一只手抵住车尾。肩背发力，车轮越过石坎。 | 木轴吱嘎一声，车轮重新滚动。题签「秦末 · 项羽」。 |
| 37–42 秒 | **待发。** 车轮转过镜头，切回营地。同一位置的车轮仍被木楔抵住。镜头退到领队手边，装置上压着一张写好的信。握着结晶的手停在空槽上方。 | 风声渐弱。信笺上分两行写「天亮，我们去夺回水闸。」「有人愿意同行吗？」信下方清晰显示「未发送」。 |
| 42–45 秒 | **待旦。** 一线晨色爬上井沿。半碗水中映出金色片名「待旦」。圆形水纹散开，露出招募页的裂隙结晶图标和真实价格。 | 最后一滴水落下，留一拍安静。片名淡出，接招募页音乐。 |

## 镜头与声音

- **让观众认出同一条江。** 第 1 镜和第 6 镜共用竹节刻痕、激流形状和落竿动作。第一次在水面折返，第二次越过水面。桶中倒影是剪辑上的预告，跨时空联络仍由召唤装置完成。
- **让三个时代各有一种光。** 荒原用靛青和土灰，金光引导视线。江上是冷白晨光，长廊是一盏暖灯，江岸是赤金残阳。脸和手画细，背景留大笔触。人物保持侧视，三人都在做自己的事。服饰与道具参照[李冰](../public/portraits/libing.webp)、[南丁格尔](../public/portraits/nangdengel.webp)、[项羽](../public/portraits/xiangyu.webp)的卡面，石手参照[荒原巨影](../public/battle/colossus.webp)。
- **把回答留给开包。** 竹竿、灯柄、车轮各给一记清楚的声音。三声之后留白，招募成功后才响起现有的开包蓄力音。音乐沿用招募的 D 小调，片中让页面配乐让位。遵循账号音乐、音效开关，静音时情节完整。
- **竖屏构图。** 竹竿、结晶、手和信集中在画面中间四分之三区域。右上留给「跳过」，人物题签靠左，字幕避开手和信。片尾用圆形水纹揭开已排好版的招募页，窄屏不依赖卡包封面完整露出。

## 从首次登录到发出求援

1. **自动播放一次。** 建议由服务端确认账号首次新建存档后，在第一步「发出求援」的教学卡显示前播放。旧档、导入档、刷新和换设备续玩不自动重播。仅凭仍在教学第一步无法区分首次进入与中途返回。
2. **随时退出。** 第一帧就能点「跳过」。首登播完、跳过或素材加载失败都进入原有教学，跳过操作不得穿透到购买按钮。中断后可从「引导回看」手动重看。回看时片名淡出就回原页，不显示招募页。影片不扣结晶、不推进教学，也不遮挡需要单独访问的概率公示与账号恢复页面。
3. **把信交给玩家。** 建议将第一步的叙事引子统一精简为「村井快见底了。领队，向别的时代求援吧。」看过片子的玩家得到下一步，跳过的人也知道缘由。价格、保底、概率和「购买并开包」沿用现有界面。只有玩家主动购买且服务端返回成功后，才用实际招募结果揭晓回应者。

## 首版验证

先做十镜带时长的手绘草稿，连上现有[窄屏招募页](art-preview/tutorial-opening-1-360x640.png)，请没玩过《待旦》的人静音看一遍。

- [ ] **停在第 27 秒。** 请观众说说开头那条江在哪里。若以为村里已经通水，先改桶沿露出和半碗水的镜头。
- [ ] **停在信笺。** 问「这封信发出去了吗？谁会来？」若观众认定三人都会加入，检查视线、题签和转场有没有暗示他们接到了信。
- [ ] **交还操作。** 分别走完播和跳过两条路径，观察玩家能否找到购买按钮、读到消耗并理解自己即将发出求援。将看片时间与进入招募页后的犹豫时间分开看。

首版不补叙内战史，不安排三人穿越入队，不提前放水庆功。把篇幅留给三个时代，把相遇留给招募，把重新通水留给首章结束。

依据见[世界观与第一章](plan.md#世界观与叙事设计)、[开场三步](../src/core/config/tutorial.ts)、[新手招募规则](../src/core/systems/gachaRates.ts)和[首章通水反馈](../src/core/config/chapter-map.ts)。

## 制作与接入记录

首版采用动态绘本演出。镜头用现有三张人物卡面和九幅新场景，人物动作靠姿态、局部特写和切镜衔接，保留项羽原卡面的正视角度。水花、涟漪、扬尘、光点与幕布按影片秒数绘制。手部动作和车轮越坎采用关键画面剪接，未逐帧绘制全身动作。独立影片在片名处结束，游戏首登版的片尾水纹揭开实际招募页。

- [游戏加载流程](../src/presentation/stores/game.ts)只在本次首次建档成功时发出播放请求。影片由 [App.vue](../src/presentation/App.vue) 挂载，支持暂停和切后台暂停。加载画面失败或等待超过 6 秒会退出播放器，音轨失败时可静音继续。回看入口在「设置 → 查看新手引导 · 回看开场 → 回看开场《井里有一条江》」。
- 游戏只加载三联画、既有卡面和已启用的分轨。独立 MP4 是审片文件，规格为 H.264、720×1280、24 帧/秒，声音为 AAC。通过[离线导出脚本](../tools/capture/render-opening.mjs)调用同一个绘制函数。
- [首登回归](../tests/e2e/opening-film.spec.ts)覆盖暂停、完播、跳过、换设备、导入、素材故障和回看。手机画面用 `npm run art:capture -- --opening-film --url http://127.0.0.1:4188 --api http://127.0.0.1:8790 --viewport 360x800 --out artifacts/art-preview/opening.png` 在隔离预览和测试后端上采集。上文的观众理解测试仍待真人试玩。

### 场景素材生成记录

内置 ImageGen 分三次生成，每次使用以下共用提示词加一段分镜提示词。用项目的 Sharp 转为 WebP，质量 87，保留 1536×1024 的原始画幅。每列宽 512，由播放器按列取景。

> A landscape 3:2 TRIPTYCH asset atlas, exactly THREE equal width edge-to-edge TALL NARROW vertical panels side by side, each panel aspect ratio 1:2. Panels touch exactly at 1/3 and 2/3. Each panel is a completely separate full bleed exquisite keyframe in one Chinese guofeng hand-painted animated feature about a post-catastrophe village before dawn. Absolutely no divider, no gutter, no frame, no text, no lettering, no watermark, no collage within a panel. Dramatic cinematic semi-realistic painterly illustration, nuanced thick brush marks, aged bronze and wood, nocturnal teal indigo shadows, thin mist, honey amber highlights, delicate rim light, strong light and shade, grounded and weathered, visually exceptional. Center the subject within each narrow panel. No decorative design.

**[井台与闸口](../public/opening/well.webp)**

> LEFT THIRD: top-down close shot looking straight down into ONE open old wooden water bucket being hauled up a dark stone well by two rough ropes. Circular rim centered exactly in middle of panel and fills almost entire panel width. Inside is mirror-smooth dim deep blue water as a dark empty reflective disk, no handle across it, light catches wet wooden staves. MIDDLE THIRD: at a stone village well a rough wooden pail tipped from upper left pours the very last thin trickle of water into one shallow chipped blue white bowl resting on stone at the center, a long line of EMPTY ceramic bowls leads away into depth toward ruined village houses in blue predawn, tiny lit windows. Tight low angle, lyrical, still life. RIGHT THIRD: epic low angle from bed of a parched canal dramatically receding towards huge wooden sluice gate between two ruined stone fortifications blocking a river high in the background. A colossal articulated dark boulder golem hand with fingers of carved basalt and wide bronze cuffs gripping top of the dam, looming high against clouds, only one gigantic monstrous stone hand and forearm visible. A wrecked overturned wooden cart at left, dust. Dramatic scale.

**[守夜人与装置](../public/opening/camp.webp)**

> LEFT THIRD: close up of weathered old Chinese night watchman with dark grey beard and coarse indigo hood and cloak in pale blue predawn. Standing beside a wooden wagon carrying a lashed flat wooden sluice gate plank. A hanging paper lantern lights his weary face from below. He reaches one open palm toward viewer, offering a single tiny glowing faceted golden and pale blue diamond-like crystal. Twilight camp gate in background. MIDDLE THIRD: extreme cinematic view of an ancient human-built mechanical communication device in a ramshackle workshop open onto a ruined broken viaduct. One large circular astrolabe made of concentric broken brass rings and coils with ornaments and hand repairs, a suspended pale blue and gold diamond crystal at its center in front of a hairline vertical glowing gold crack in time through which one glimpses a bright daylight mountain valley. Emphasize mechanical realism, dusty indigo shadows. RIGHT THIRD: cinematic point of view close-up of a gloved hand entering from TOP right holding a radiant faceted pale blue and golden diamond-shaped crystal poised over the empty receptacle on a weathered bronze device on a desk, in the TOP THIRD. Below it, one large upright completely BLANK rectangular sheet of lightly textured cream letter paper on the desk fills almost entire WIDTH of frame and most of bottom two thirds, seen straight on. Warm amber lantern light from left and cold teal rim. Paper entirely blank, no writing or lines.

**[江水与人物细节](../public/opening/river.webp)**

> LEFT THIRD: luminous dawn running rapids of a Chinese jade river wild with little crests of white foam, very low camera looking just above the rushing blue-green water. Vivid energetic splashes, mountains in a silver mist and brilliant sun breaking the horizon at top. No people, no boats. MIDDLE THIRD: intimate cinematic insert shot in a dark nineteenth-century infirmary. Extreme closeup of the hands only of a nurse in long dark emerald sleeves with white cuff gently tucking in a sleeping patient's white blanket next to a low glowing brass lantern. A deep red curtain drapes one edge of the scene. Only hands, no faces. Rich tactile folds and warm lamplight in night blue darkness. RIGHT THIRD: kinetic closeup from ground level of a large old wooden spoked wagon wheel climbing over a stone step on a dusty ancient Chinese riverbank road at fiery golden sunset. A powerful forearm in dark lamellar bracer enters above, hand pushing wooden rear of wagon piled with sacks, glimpse of windblown red cape. Just arm, no face. Wheel side-on in the center. Copper rim light, red gold clouds, silhouetted reeds.
