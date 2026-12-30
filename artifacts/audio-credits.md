# 音频来源与许可

音乐和音效由下列素材加工或生成，都可商用，不含人声。成品在 [public/audio](../public/audio/)，共 5.79 MB。

| 成品 | 来源 | 许可 |
|---|---|---|
| 开场 CG《收帆》的配乐和拟音 | [review_v3.py](../tools/previs/review_v3.py) 合成弦乐、风、水、绞盘、战斗撞击和脚步，配合本机 ACE-Step 生成的器乐候选 `$SGW_AUDIO_LAB/loops/battle-a0.wav`。执行 `python artifacts/opening-cg-v3-kling/assemble.py game` 生成 60 秒分轨和游戏版 MP4，不使用可灵同期音轨 | 自制，ACE-Step 版本同下 |
| 旧版《井里有一条江》离线导出分轨 | [make_opening.py](../tools/audiogen/make_opening.py) 程序合成，存放在 [原版音轨目录](opening-cg-v1-audio/) | 自制 |
| 刀剑、枪、钝器、弓箭的出手和命中，格挡、破盾 | OpenGameArt，StarNinjas，[20 Sword Sound Effects (Attacks and Clashes)](https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes) | CC0 |
| 同上，补充布料、金属和木质声 | OpenGameArt，Kenney，[50 RPG sound effects](https://opengameart.org/content/50-rpg-sound-effects) | CC0 |
| 五行、治疗、蓄力、首领、短旋律单音、胜负短曲 | [make_sfx.py](../tools/audiogen/make_sfx.py) 合成 | 自制 |
| 切页、打开面板、遗物强化、领取、追击的实录部分 | 上面两个素材包 | CC0 |
| 开包演出的撕包、发牌、翻牌的实录部分 | 上面第二个素材包 | CC0 |
| 其余开包音效 | [make_gacha_sfx.py](../tools/audiogen/make_gacha_sfx.py) 合成 | 自制 |
| 其余界面与养成音效、削弱 | [make_ui_sfx.py](../tools/audiogen/make_ui_sfx.py) 合成 | 自制 |
| 五首音乐 | 本机 [ACE-Step 1.5](https://github.com/ace-step/ACE-Step-1.5) 生成，纯器乐。模型 `ACE-Music/Ace-Step1.5`，版本 `19671f4` | 代码和模型为 MIT |

五首音乐由试听选定：

| 场景 | 候选 | 种子 | 循环长度 |
|---|---|---|---|
| 主线普通关与副本 | `battle-c2` | 3313 | 81.2 秒 |
| 主线章末首领 | `boss-c3` | 4421 | 64.0 秒 |
| 竞技场与天梯 | `duel-a1` | 2207 | 75.4 秒 |
| 远征、营地等页面 | `lobby-a3` | 4421 | 72.0 秒 |
| 招募 | `gacha-a2` | 3313 | 36.6 秒 |

## 重新生成

原始素材、模型和未压缩成品放在仓库外的实验目录，用环境变量 `SGW_AUDIO_LAB` 指定。用其中 ACE-Step 的 Python 环境依次运行：

1. [gen_bgm.py](../tools/audiogen/gen_bgm.py) 生成候选音乐。
2. [loop_bgm.py](../tools/audiogen/loop_bgm.py) 选出循环段，统一响度到 −16 LUFS。
3. [make_sfx.py](../tools/audiogen/make_sfx.py) 生成战斗音效，[make_ui_sfx.py](../tools/audiogen/make_ui_sfx.py) 生成界面与养成音效的 A/B 两版，[make_gacha_sfx.py](../tools/audiogen/make_gacha_sfx.py) 生成开包音效。三者共用 [synth.py](../tools/audiogen/synth.py)。
4. [publish.py](../tools/audiogen/publish.py) 压缩到 `public/audio`，并写出[音效位置表](../src/core/config/audio-sprite.ts)。换曲或换音效只改其中的 `CHOSEN`、`CHOSEN_UI` 和 `CHOSEN_BATTLE`。
