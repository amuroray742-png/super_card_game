# 竞技场与天梯战场

两张背景均由内置 ImageGen 生成，打包为 810 × 1440 WebP。镜像的正面站姿来自英灵现有的侧身与致意帧，我方 MVP 取原卡立绘。战旗、技能、退场光点与文字由播放器独立绘制。[战斗设计与录像](../hd2d-battle-design.md)

## [竞技场 · 双龙铜镜](../../public/battle/arena.webp)

> Original vertical 9:16 HD 16-bit pixel-art RPG battle background, full bleed. Mirror arena of ancient Chinese bronze mirrors at blue hour. A monumental round silver blue mirror framed by intertwined bronze dragons at the upper center reflecting a luminous red eclipse, stone gates and sloping deep teal tiled roofs either side, scarlet pennants on right and turquoise pennants on left, two dramatic warm braziers on sides. All architecture fully confined to top 32% of image. Lower 68% must be a single empty continuous flat dark, low contrast blue slate dueling floor, in subtle oblique perspective, a very faint inlaid circular bronze outline on the floor centered at mid image, atmospheric reflected light. No people, characters, letters, Chinese text, glyphs, frames, icons, grid, UI or watermark. Richly shaded square stepped pixels, detailed clusters, sharp silhouette, high contrast accents and atmospheric dusk, production game environment.

## [天梯 · 云上演武场](../../public/battle/ladder.webp)

> Original vertical 9:16 HD 16-bit pixel-art RPG battle background, full bleed. An ancient Chinese celestial sky ladder testing ground, high mountain summit at golden sunrise. In the top quarter only, show a grand receding stairway of jade floating steps ascending diagonally through a luminous sea of clouds, leading to a high Chinese palace in the distance, jagged peaks, dangling bronze bells and fluttering violet banners at edges. Pale gold, majestic violet, turquoise mist. All architecture confined to the TOP 30% of canvas. Below that horizon the remaining 70% of the image must be one uninterrupted broad, FLAT, empty, moderately dark weathered violet slate fighting floor in oblique perspective. Faint delicate brass constellation line inlays at the extreme lower edges of floor, subtle tile texture, dark quiet center. No obstacles, no steps on the foreground plane, no characters, people, text, labels, glyphs, icons, frames, UI or watermark. Hand-crafted richly lit pixel art, crisp clusters of square stepped pixels, cinematic depth, breathtaking scale, production game environment.

## 隔离复拍

```powershell
npm run art:capture -- --gate --duel arena --moment faceoff --viewport 360x640 --url http://127.0.0.1:4188 --api http://127.0.0.1:8791 --out artifacts/art-preview/duel-arena.png
npm run art:capture -- --gate --duel ladder --duel-tier 2 --soundtrack --moment mvp --viewport 360x800 --url http://127.0.0.1:4188 --api http://127.0.0.1:8791 --out artifacts/art-preview/duel-mvp.png
```

天梯层号从 0 开始。使用 `--moment ally` 或 `--moment enemy` 等待阵营切镜。使用 `--moment defeat` 需选择有战败收尾的对局。省略 `--soundtrack` 时可直接跳至尾声抓图。
