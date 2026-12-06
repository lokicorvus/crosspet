# MiniMax：整套立绘

定妆图已经定了：`minimax__idle__定稿.png`（2026-11-27，眨眼帧也已导入）。整套 55 张都以它为参考，提示词都已拼好，整段复制即可。

## 通用要求

- 接口和参数照 [新角色与新皮肤.md](新角色与新皮肤.md) 第 0 节：编辑接口、透明背景、1024×1024、最高质量、`n = 1`。**每张只画 1 版**，作者看过需要再说重画哪张。
- **每张单独调用**，只附本节写的附件。不要附这套里其他画好的姿态（有底图的除外），否则偏差会一张张累积：身子越画越长、脸越画越成熟。
- 附件 `minimax__idle__定稿.png` 就是定妆图，每张都附。有「底图」的几张，底图排第一个。
- 用到包、场记板、本子、录音笔的那些张，最后再多附一张 `minimax__道具参考.png`：从早期草稿上裁下来的道具特写，只让模型照道具的样子画（提示词里已经写明身材不照它）。
- 文件命名：`minimax__<姿态>__v<N>.png`，第一次画是 v1。
- **顺序有要求**：只有 5 张要等底图，其余 50 张可以同时画。
  - busy_left → busy_right
  - swamped_left → swamped_right
  - edge_left → edge_right、edge_left_peek
  - edge_right → edge_right_peek
  底图那张画完先给作者看，确认了再画派生的那张。
- **贴边四张**：切口不用正好压在边框上，导入时程序会自动裁；但必须是一条从身上直直切下去的竖线。
- portrait 是带完整背景的竖图：`background: "opaque"`、`size: "1024x1536"`。其他都是透明方图。

### 道具

- **海螺**是招牌道具，大多数动作都拿着。
- 定妆时收起来的东西，在合适的动作里拿出来用：
  - **托特包**：读文件、写代码、道别、额度快用完、手忙脚乱、晚上好、展示图。
  - **场记板**：跑命令（打板喊 Action）、出错（挡脸）、大活完成、红温（喊 Cut）、忙碌、晚上好、展示图。
  - **粉色本子**：读文件、写代码、画图（分镜）、派小帮手（卷成喇叭）、压缩上下文。
  - **录音笔**：等你回答（像采访一样递给你）、哼歌（当麦克风）、忙碌、凌晨问候。
- 闹别扭时把帽檐拉下来挡住眼睛，被哄时掀起帽檐偷看。
- 「MINIMAX」字样只出现在大衣胸口、工牌和托特包上；场记板、本子、录音笔上都不写字。
- **托特包同侧背**：带子挂在她右肩（正面看在画面左边），包也落在画面左边的胯旁，不是斜挎。
- **头像只有两只手**：她右手（画面左边）扒着底边，左手（画面右边）把海螺举在脸颊旁，海螺下半截被底边切掉。

### 自查（除了通用的那几条）

- 和定妆图并排放：头一样大、身子一样矮、裙子一样短。**最容易出的问题是身子和腿被画长**，长了就退回重画。
- 帽子上的蝴蝶结在**她自己的右边**（正面时在画面左边）；转身、贴边时跟着身体走，不跟着画面翻。
- 没有飘在空中的东西（手忙脚乱时包里的本子也只是露出包口）；「MINIMAX」写对了，别的地方没有乱码字。





## 清单

| # | 姿态 | 附件 |
|---|---|---|
| 1 | listening · 倾听 | 1. `minimax__idle__定稿.png` |
| 2 | thinking · 思考 | 1. `minimax__idle__定稿.png` |
| 3 | reading · 读文件 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 4 | writing · 写代码 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 5 | running · 跑命令 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 6 | happy · 完成 | 1. `minimax__idle__定稿.png` |
| 7 | oops · 出错 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 8 | pat · 摸头 | 1. `minimax__idle__定稿.png` |
| 9 | sleeping · 睡着 | 1. `minimax__idle__定稿.png` |
| 10 | searching · 搜索 | 1. `minimax__idle__定稿.png` |
| 11 | asking · 等你回答 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 12 | delegating · 派小帮手 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 13 | proud · 大活完成 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 14 | surprised · 吓一跳 | 1. `minimax__idle__定稿.png` |
| 15 | tired · 额度快用完 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 16 | drink · 喝水 | 1. `minimax__idle__定稿.png` |
| 17 | hum · 哼歌 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 18 | stretch · 伸懒腰 | 1. `minimax__idle__定稿.png` |
| 19 | yawn · 打哈欠 | 1. `minimax__idle__定稿.png` |
| 20 | drawing · 画图 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 21 | compact · 压缩上下文 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 22 | update · 有更新 | 1. `minimax__idle__定稿.png` |
| 23 | bye · 道别 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 24 | annoyed · 红温①不耐烦 | 1. `minimax__idle__定稿.png` |
| 25 | puffed · 红温②鼓腮 | 1. `minimax__idle__定稿.png` |
| 26 | redhot · 红温③红温 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 27 | sulk · 红温④闹别扭 | 1. `minimax__idle__定稿.png` |
| 28 | dizzy · 红温·晕 | 1. `minimax__idle__定稿.png` |
| 29 | coaxed · 红温⑤被哄 | 1. `minimax__idle__定稿.png` |
| 30 | forgiven · 红温⑥原谅 | 1. `minimax__idle__定稿.png` |
| 31 | busy_left · 忙碌（朝左） | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 32 | busy_right · 忙碌（朝右） | 1. `minimax__busy_left__v?.png`（作者选定的那版）　2. `minimax__idle__定稿.png`　3. `minimax__道具参考.png`（只看道具） |
| 33 | swamped_left · 手忙脚乱（朝左） | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 34 | swamped_right · 手忙脚乱（朝右） | 1. `minimax__swamped_left__v?.png`（作者选定的那版）　2. `minimax__idle__定稿.png`　3. `minimax__道具参考.png`（只看道具） |
| 35 | roll_call · 集合点名「到！」 | 1. `minimax__idle__定稿.png` |
| 36 | edge_left · 贴边（左） | 1. `minimax__idle__定稿.png` |
| 37 | edge_right · 贴边（右） | 1. `minimax__edge_left__v?.png`（作者选定的那版）　2. `minimax__idle__定稿.png` |
| 38 | edge_left_peek · 探头（左） | 1. `minimax__edge_left__v?.png`（作者选定的那版）　2. `minimax__idle__定稿.png` |
| 39 | edge_right_peek · 探头（右） | 1. `minimax__edge_right__v?.png`（作者选定的那版）　2. `minimax__idle__定稿.png` |
| 40 | greet_morning · 早安 | 1. `minimax__idle__定稿.png` |
| 41 | greet_noon · 午安 | 1. `minimax__idle__定稿.png` |
| 42 | greet_afternoon · 下午好 | 1. `minimax__idle__定稿.png` |
| 43 | greet_evening · 晚上好 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 44 | greet_night · 晚安 | 1. `minimax__idle__定稿.png` |
| 45 | greet_dawn · 凌晨问候 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 46 | fest_halloween · 万圣节 | 1. `minimax__idle__定稿.png` |
| 47 | fest_christmas · 圣诞节 | 1. `minimax__idle__定稿.png` |
| 48 | fest_newyear · 元旦 | 1. `minimax__idle__定稿.png` |
| 49 | fest_spring · 春节 | 1. `minimax__idle__定稿.png` |
| 50 | fest_lantern · 元宵节 | 1. `minimax__idle__定稿.png` |
| 51 | fest_dragonboat · 端午节 | 1. `minimax__idle__定稿.png` |
| 52 | fest_midautumn · 中秋节 | 1. `minimax__idle__定稿.png` |
| 53 | fest_national · 国庆出游 | 1. `minimax__idle__定稿.png` |
| 54 | portrait · 选角色页场景展示图 | 1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具） |
| 55 | avatar · 选角色页探头头像 | 1. `minimax__idle__定稿.png` |

---

## 基础

### 1. listening · 倾听

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__listening__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (listening): Holding the conch shell up to HER RIGHT ear (viewer's left) with both hands, listening to it like a seashell; eyes bright and wide looking at the viewer, eyebrows lifted, a small open "hm?" mouth, leaning forward a little.
Save as: minimax__listening__vN.png
```

### 2. thinking · 思考

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__thinking__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (thinking): The conch tucked in the crook of one arm; the index finger of her free hand tapping her chin. Eyes glancing up and to the side as a coordinated pair, a small puzzled pout, head tilted.
Save as: minimax__thinking__vN.png
```

### 3. reading · 读文件

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__reading__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (reading): The tote bag on her shoulder; she holds the pink notebook open in both hands at chest height and reads it with a calm interested smile. The pages show only simple lines, no text. No conch in this pose.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__reading__vN.png
```

### 4. writing · 写代码

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__writing__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (writing): The tote bag on her shoulder; writing in the pink notebook held in one arm with a pen from the bag, a focused little smile with the tip of her tongue showing. No conch in this pose.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__writing__vN.png
```

### 5. running · 跑命令

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__running__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

STANDING IN PLACE: "running" here means she is running a command on the computer, NOT running on foot. She stands still with both feet planted on the ground, body upright and facing the viewer like the reference. No running, walking, striding, hopping or kicking: no lifted leg, no mid-step, no leaning forward into motion, no hair or cloak flying back from speed. Show "hard at work" only with her face, arms, hands and small props.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (running): Director calling "Action!": holding the clapperboard up beside her chest with both hands and snapping it shut, feet planted, eyebrows set in friendly determination, a bright open shout-smile. The clapperboard stays below the top of her cap.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__running__vN.png
```

### 6. happy · 完成

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__happy__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (happy): Hugging the conch tight against her cheek with both arms, eyes closed in happy arcs, a big open laughing smile, bouncing on her toes.
Save as: minimax__happy__vN.png
```

### 7. oops · 出错

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__oops__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (oops): Holding the clapperboard up in front of the lower half of her face with both hands, only her eyes peeking over it: eyes wide with inner brows raised, an awkward little sweat drop on her cheek.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__oops__vN.png
```

### 8. pat · 摸头

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__pat__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (pat): Ducking her head so her cap tips forward a little, a happy squint with eyes closed, cheeks pink, a soft pleased smile; the conch hugged in both arms. Do not draw another person's hand.
Save as: minimax__pat__vN.png
```

### 9. sleeping · 睡着

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__sleeping__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (sleeping): Dozing while standing, hugging the conch like a pillow with her cheek resting on it, her cap slipped a little over one eye, eyes peacefully closed, mouth a tiny soft curve. No Zzz or floating symbols.
Save as: minimax__sleeping__vN.png
```

---

## 常用状态

### 10. searching · 搜索

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__searching__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (searching): Location scouting: making a rectangular director's frame with the thumbs and index fingers of both hands and peering through it toward the viewer's right, one eye squinted, lips pursed in concentration; the conch tucked under her arm.
Save as: minimax__searching__vN.png
```

### 11. asking · 等你回答

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__asking__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (asking): Holding the audio recorder out toward the viewer like an interviewer's microphone, waiting for your answer; head tilted, eyebrows raised, a hopeful little open smile; the conch in the crook of her other arm.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__asking__vN.png
```

### 12. delegating · 派小帮手

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__delegating__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (delegating): Directing the crew: pointing forward with one arm outstretched like a director giving orders, the other hand holding the pink notebook rolled up into a little megaphone at her mouth; a cheerful "you, go!" grin.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__delegating__vN.png
```

### 13. proud · 大活完成

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__proud__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (proud): Standing tall with chest puffed, one fist on her hip, the other arm holding the clapperboard against her chest; chin up, eyes closed in a satisfied smile, a light blush.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__proud__vN.png
```

### 14. surprised · 吓一跳

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__surprised__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (surprised): Hopping back a little, both arms squeezing the conch against her chest, eyes round and wide, a small round open mouth, her cap pushed up a little.
Save as: minimax__surprised__vN.png
```

### 15. tired · 额度快用完

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__tired__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (tired): Shoulders slumped, the tote bag's strap sliding off her shoulder so the bag hangs low by her side (strap still on her arm), the conch dangling loosely from one hand, half-closed droopy eyes, a small tired sigh.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__tired__vN.png
```

### 16. drink · 喝水

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__drink__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (drink): Taking a sip of water from a clear glass held with both hands just below her chin, eyes closed contentedly, cheeks a little pink. No conch in this pose. The glass does not cover her eyes or nose.
Save as: minimax__drink__vN.png
```

---

## 日常与收尾

### 17. hum · 哼歌

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__hum__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (hum): Singing into the audio recorder held up like a microphone, eyes closed happily, mouth open in a little song, swaying to the beat; the conch in the crook of her other arm. No floating notes.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__hum__vN.png
```

### 18. stretch · 伸懒腰

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__stretch__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (stretch): A comfortable stretch with both elbows bent outward and both hands lifted beside her head, below the top of her cap, eyes closed, mouth open in a relieved smile. No props in this pose.
Save as: minimax__stretch__vN.png
```

### 19. yawn · 打哈欠

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__yawn__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (yawn): Covering a small yawn with one hand, eyes closed, a tiny tear at the corner of one eye; the conch held loosely under her other arm.
Save as: minimax__yawn__vN.png
```

### 20. drawing · 画图

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__drawing__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (drawing): Storyboarding: sketching in the pink notebook with a pen; the open page shows three simple empty rectangles with tiny doodles of a conch shell and a star, no text; a delighted creative grin. No conch prop in this pose.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__drawing__vN.png
```

### 21. compact · 压缩上下文

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__compact__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (compact): Compressing the context: squashing a thick, puffy bundle of pink notebooks flat between both palms, the pages bulging out at the sides; her face concentrating with puffed cheeks and a determined little frown.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__compact__vN.png
```

### 22. update · 有更新

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__update__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (update): Holding out a small white gift box with a pink ribbon and a tag showing the sound-wave logo, with both hands at chest height; bright excited eyes and a big open smile. No conch in this pose.
Save as: minimax__update__vN.png
```

### 23. bye · 道别

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__bye__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (bye): Off home after the shoot: the tote bag on her shoulder, waving goodbye with her free hand, the conch under her other arm, body turned slightly as if leaving, a warm smile and a glance back at the viewer.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__bye__vN.png
```

---

## 情绪（红温）

### 24. annoyed · 红温①不耐烦

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__annoyed__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (annoyed): Arms folded tightly over the conch, hugging it hard against her chest, eyes half-lidded, a small displeased pout with one corner down.
Save as: minimax__annoyed__vN.png
```

### 25. puffed · 红温②鼓腮

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__puffed__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (puffed): Cheeks puffed with held breath, squeezing the conch hard with both hands, eyebrows knit, a closed pursed mouth.
Save as: minimax__puffed__vN.png
```

### 26. redhot · 红温③红温

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__redhot__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (redhot): A burst of cute indignation, like a director yelling "Cut!": face flushed pink-red, eyebrows down, mouth open in an emphatic complaint, one hand pointing at the viewer, the other raising the clapperboard (below the top of her cap). No flames, steam or symbols.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__redhot__vN.png
```

### 27. sulk · 红温④闹别扭

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__sulk__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (sulk): Sulking: she has pulled the brim of her cap down over her eyes with both hands, hiding her eyes; only her pouting mouth and pink cheeks show. Body turned slightly away, shoulders hunched. The cap stays below the HEIGHT LOCK.
Save as: minimax__sulk__vN.png
```

### 28. dizzy · 红温·晕

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__dizzy__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (dizzy): Wobbling, one foot lifted, her cap knocked askew, the conch slipping out from under her arm (still touching her fingers), eyes in soft uneven drooping curves, a small wobbly open mouth. No spiral eyes or floating stars.
Save as: minimax__dizzy__vN.png
```

### 29. coaxed · 红温⑤被哄

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__coaxed__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (coaxed): Her cap still pulled down low, she lifts its brim a little with one hand to peek out shyly: one eye, blushing cheeks and a tiny unsure smile visible; the other hand holds the conch against her chest.
Save as: minimax__coaxed__vN.png
```

### 30. forgiven · 红温⑥原谅

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__forgiven__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (forgiven): Cap pushed back up into place, rubbing the back of her own head with her free hand, a sheepish, relieved smile, cheeks pink; the conch under her other arm.
Save as: minimax__forgiven__vN.png
```

---

## 多会话与集合

### 31. busy_left · 忙碌（朝左）

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__busy_left__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

MULTI-TASKING ANIMATION FRAMES: she is handling several jobs at once. The app flips quickly between the LEFT frame and the RIGHT frame, so she looks like she is turning back and forth, busy on one side, then the other. Each image must read as "mid-action, a bit hectic", never as a static pose.

POSE EXCEPTION to the format rules (for these images only): she does NOT have to stand straight and face the viewer. She may lean, twist her body toward one side, turn her head, lift one foot slightly off balance, and her hair, ribbons, wings and tail may swing with the motion. Keep only these layout rules: the whole character is inside the image, same scale as the reference (about 90% of the image height), feet near the bottom, roughly centered.

KEEP IT CUTE AND GRACEFUL (very important):
- NO T-pose, NO arms spread straight out wide, NO raised-arms "surrender" pose, NO armpits showing. Elbows stay naturally bent; hands work close to her body, at most reaching a little past her shoulders.
- Asymmetric and natural: one hand actively working, the other reaching or steadying something; head turned toward the side she is working on.
- Expressions stay small and pretty: a flustered pout, pressed lips, a small "wah" mouth, a sweat drop on the cheek. NO wide-open screaming mouth, no ugly grimace.
- Every prop must TOUCH her or her hands (things can be tipping or slipping, but still touching). Nothing floats detached in the air: the app deletes detached pieces. A few short motion lines drawn right against her arm or hair are fine.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

TWO-FRAME PAIR: this image is the first of a left/right pair ("busy_right.png" will be drawn later as an edit of this one). Make the pose clearly directional toward the viewer's LEFT, so the partner can turn the other way. "left" and "right" mean the viewer's left and right.

POSE (busy_left): Two jobs at once, turned toward the viewer's LEFT: holding the audio recorder out on that side, recording, while her other hand steadies the clapperboard tipping over on the right (still touching her fingers). Eyes darting, a flustered little smile.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__busy_left__vN.png
```

### 32. busy_right · 忙碌（朝右）

- 附件：1. `minimax__busy_left__v?.png`（作者选定的那版）　2. `minimax__idle__定稿.png`　3. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__busy_right__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

MULTI-TASKING ANIMATION FRAMES: she is handling several jobs at once. The app flips quickly between the LEFT frame and the RIGHT frame, so she looks like she is turning back and forth, busy on one side, then the other. Each image must read as "mid-action, a bit hectic", never as a static pose.

POSE EXCEPTION to the format rules (for these images only): she does NOT have to stand straight and face the viewer. She may lean, twist her body toward one side, turn her head, lift one foot slightly off balance, and her hair, ribbons, wings and tail may swing with the motion. Keep only these layout rules: the whole character is inside the image, same scale as the reference (about 90% of the image height), feet near the bottom, roughly centered.

KEEP IT CUTE AND GRACEFUL (very important):
- NO T-pose, NO arms spread straight out wide, NO raised-arms "surrender" pose, NO armpits showing. Elbows stay naturally bent; hands work close to her body, at most reaching a little past her shoulders.
- Asymmetric and natural: one hand actively working, the other reaching or steadying something; head turned toward the side she is working on.
- Expressions stay small and pretty: a flustered pout, pressed lips, a small "wah" mouth, a sweat drop on the cheek. NO wide-open screaming mouth, no ugly grimace.
- Every prop must TOUCH her or her hands (things can be tipping or slipping, but still touching). Nothing floats detached in the air: the app deletes detached pieces. A few short motion lines drawn right against her arm or hair are fine.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

TWO-FRAME PAIR (very important): this image is the RIGHT partner of "busy_left.png", which is already finished and attached as the FIRST attachment.
- EDIT that finished image: same character, same outfit, same props, same scale, same image size, feet at the same height. Only the direction changes: now everything that faced or leaned toward the viewer's LEFT faces or leans toward the viewer's RIGHT, and the working hand / steadying hand swap roles.
- Do NOT mirror-flip the image. One-sided details stay on the SAME side of HER body as in the CHARACTER LOCK and the reference (hair ornaments, braids, earrings, horn shapes, the side the tail comes out on, eye colors). After turning, those details may move to the other side of the picture: that is correct.
- "left" and "right" always mean the viewer's left and right.

POSE (busy_right): Same as busy_left but turned toward the viewer's RIGHT; the recorder hand and the clapperboard hand swap sides.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__busy_right__vN.png
```

### 33. swamped_left · 手忙脚乱（朝左）

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__swamped_left__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

MULTI-TASKING ANIMATION FRAMES: she is handling several jobs at once. The app flips quickly between the LEFT frame and the RIGHT frame, so she looks like she is turning back and forth, busy on one side, then the other. Each image must read as "mid-action, a bit hectic", never as a static pose.

POSE EXCEPTION to the format rules (for these images only): she does NOT have to stand straight and face the viewer. She may lean, twist her body toward one side, turn her head, lift one foot slightly off balance, and her hair, ribbons, wings and tail may swing with the motion. Keep only these layout rules: the whole character is inside the image, same scale as the reference (about 90% of the image height), feet near the bottom, roughly centered.

KEEP IT CUTE AND GRACEFUL (very important):
- NO T-pose, NO arms spread straight out wide, NO raised-arms "surrender" pose, NO armpits showing. Elbows stay naturally bent; hands work close to her body, at most reaching a little past her shoulders.
- Asymmetric and natural: one hand actively working, the other reaching or steadying something; head turned toward the side she is working on.
- Expressions stay small and pretty: a flustered pout, pressed lips, a small "wah" mouth, a sweat drop on the cheek. NO wide-open screaming mouth, no ugly grimace.
- Every prop must TOUCH her or her hands (things can be tipping or slipping, but still touching). Nothing floats detached in the air: the app deletes detached pieces. A few short motion lines drawn right against her arm or hair are fine.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

TWO-FRAME PAIR: this image is the first of a left/right pair ("swamped_right.png" will be drawn later as an edit of this one). Make the pose clearly directional toward the viewer's LEFT, so the partner can turn the other way. "left" and "right" mean the viewer's left and right.

POSE (swamped_left): Too many jobs, leaning toward the viewer's LEFT: the tote bag swinging out to the left on its strap with notebooks and pens sticking out of its opening (nothing falls out into the air), the clapperboard slipping from under her arm (still touching her), the conch in her other hand; one foot lifted, a wobbly "wah" mouth, a sweat drop on her cheek.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__swamped_left__vN.png
```

### 34. swamped_right · 手忙脚乱（朝右）

- 附件：1. `minimax__swamped_left__v?.png`（作者选定的那版）　2. `minimax__idle__定稿.png`　3. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__swamped_right__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

MULTI-TASKING ANIMATION FRAMES: she is handling several jobs at once. The app flips quickly between the LEFT frame and the RIGHT frame, so she looks like she is turning back and forth, busy on one side, then the other. Each image must read as "mid-action, a bit hectic", never as a static pose.

POSE EXCEPTION to the format rules (for these images only): she does NOT have to stand straight and face the viewer. She may lean, twist her body toward one side, turn her head, lift one foot slightly off balance, and her hair, ribbons, wings and tail may swing with the motion. Keep only these layout rules: the whole character is inside the image, same scale as the reference (about 90% of the image height), feet near the bottom, roughly centered.

KEEP IT CUTE AND GRACEFUL (very important):
- NO T-pose, NO arms spread straight out wide, NO raised-arms "surrender" pose, NO armpits showing. Elbows stay naturally bent; hands work close to her body, at most reaching a little past her shoulders.
- Asymmetric and natural: one hand actively working, the other reaching or steadying something; head turned toward the side she is working on.
- Expressions stay small and pretty: a flustered pout, pressed lips, a small "wah" mouth, a sweat drop on the cheek. NO wide-open screaming mouth, no ugly grimace.
- Every prop must TOUCH her or her hands (things can be tipping or slipping, but still touching). Nothing floats detached in the air: the app deletes detached pieces. A few short motion lines drawn right against her arm or hair are fine.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

TWO-FRAME PAIR (very important): this image is the RIGHT partner of "swamped_left.png", which is already finished and attached as the FIRST attachment.
- EDIT that finished image: same character, same outfit, same props, same scale, same image size, feet at the same height. Only the direction changes: now everything that faced or leaned toward the viewer's LEFT faces or leans toward the viewer's RIGHT, and the working hand / steadying hand swap roles.
- Do NOT mirror-flip the image. One-sided details stay on the SAME side of HER body as in the CHARACTER LOCK and the reference (hair ornaments, braids, earrings, horn shapes, the side the tail comes out on, eye colors). After turning, those details may move to the other side of the picture: that is correct.
- "left" and "right" always mean the viewer's left and right.

POSE (swamped_right): Same situation as the base image (swamped_left), but the motion goes the OTHER way: she leans toward the viewer's RIGHT and everything slips to the RIGHT. The tote bag swings out to the viewer's right in front of her on its strap (the strap stays over HER RIGHT shoulder), with notebooks and pens sticking out of its opening (nothing falls out into the air); the clapperboard slips from under her arm toward the right (still touching her); the conch is in her other hand; she lifts the foot on the viewer's LEFT. Do NOT keep the base image's direction: the base leans to the LEFT, this one must lean to the RIGHT. Do not mirror the whole picture either: the cap's bow stays on the viewer's left and all text stays readable. A wobbly "wah" mouth, a sweat drop on her cheek.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__swamped_right__vN.png
```

### 35. roll_call · 集合点名「到！」

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__roll_call__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

ROLL-CALL FRAME: all the desktop pets are being gathered, and each one answers the roll call by raising a hand and calling out "Here!".
- One hand raised in a lively "Here!" gesture: the arm bent at the elbow, the hand open with the palm toward the viewer or a small salute. The raised hand reaches at most the height of the top of her head; it must NEVER go higher than the highest point of her hair, ears, horns, hat or hood, so the scale stays identical to the reference.
- The other arm stays natural and close to her body (holding her usual prop if she has one).
- Mouth open as if calling out "Here!", bright eyes looking at the viewer. Do NOT write the word: no text, no speech bubble.
- Standing, full body, centered, feet near the bottom, same scale as the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (roll_call): One hand raised beside her head in a lively "Here!", palm toward the viewer, fingertips below the top of her cap; the other arm hugging the conch; mouth open calling out, bright eyes on the viewer.
Save as: minimax__roll_call__vN.png
```

---

## 贴边与探头

### 36. edge_left · 贴边（左）

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__edge_left__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

EDGE-PEEK FRAMES: the desktop pet can be parked at the left or right edge of the user's screen. She hides behind the screen edge and peeks in. The app lines up the BORDER of the image with the edge of the screen, so the image border itself is the screen edge she is holding on to.

POSE EXCEPTION to the format rules (for these images only): she is NOT fully visible and NOT centered. The image border cuts straight down through her body; only about 55-65% of her (her face, both eyes, the near shoulder and arm, part of her body and skirt) is inside the picture, the rest is hidden beyond the border. Keep these rules: same scale as the reference (if she were fully visible she would be about 90% of the image height: same head size as the reference), head near the top but with a clear band of empty transparent background above her hair (the whole top of her head, including ears, horns, hats and ahoge, must be inside the picture), the visible part of her feet / skirt hem near the bottom. The cut along the border is a clean straight cut, no outline along it. Everything else in the format rules still applies (transparent background elsewhere, closed outline on all other sides, no floating symbols).

KEEP IT CUTE: her near hand grips the very border of the image as if holding the edge of a door frame; her head tilts slightly into the picture; hair, ribbons and tail drape naturally around the edge. NOT falling, NOT climbing; calm and a little playful, like peeking around a corner.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

TWO-FRAME PAIR: this image is the first of a left/right pair ("edge_right.png" will be drawn later as an edit of this one). Make the pose clearly directional toward the viewer's LEFT, so the partner can turn the other way. "left" and "right" mean the viewer's left and right.

POSE (edge_left): She is hiding beyond the LEFT border of the image and peeking in toward the right: the left border cuts through her body, her face and near hand are just inside it, the near hand gripping the left border. Her far arm hugs the conch against her chest; a curious bright smile.
Save as: minimax__edge_left__vN.png
```

### 37. edge_right · 贴边（右）

- 附件：1. `minimax__edge_left__v?.png`（作者选定的那版）　2. `minimax__idle__定稿.png`
- 保存为：`minimax__edge_right__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

EDGE-PEEK FRAMES: the desktop pet can be parked at the left or right edge of the user's screen. She hides behind the screen edge and peeks in. The app lines up the BORDER of the image with the edge of the screen, so the image border itself is the screen edge she is holding on to.

POSE EXCEPTION to the format rules (for these images only): she is NOT fully visible and NOT centered. The image border cuts straight down through her body; only about 55-65% of her (her face, both eyes, the near shoulder and arm, part of her body and skirt) is inside the picture, the rest is hidden beyond the border. Keep these rules: same scale as the reference (if she were fully visible she would be about 90% of the image height: same head size as the reference), head near the top but with a clear band of empty transparent background above her hair (the whole top of her head, including ears, horns, hats and ahoge, must be inside the picture), the visible part of her feet / skirt hem near the bottom. The cut along the border is a clean straight cut, no outline along it. Everything else in the format rules still applies (transparent background elsewhere, closed outline on all other sides, no floating symbols).

KEEP IT CUTE: her near hand grips the very border of the image as if holding the edge of a door frame; her head tilts slightly into the picture; hair, ribbons and tail drape naturally around the edge. NOT falling, NOT climbing; calm and a little playful, like peeking around a corner.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

TWO-FRAME PAIR (very important): this image is the RIGHT partner of "edge_left.png", which is already finished and attached as the FIRST attachment.
- EDIT that finished image: same character, same outfit, same props, same scale, same image size, feet at the same height. Only the direction changes: now everything that faced or leaned toward the viewer's LEFT faces or leans toward the viewer's RIGHT, and the working hand / steadying hand swap roles.
- Do NOT mirror-flip the image. One-sided details stay on the SAME side of HER body as in the CHARACTER LOCK and the reference (hair ornaments, braids, earrings, horn shapes, the side the tail comes out on, eye colors). After turning, those details may move to the other side of the picture: that is correct.
- "left" and "right" always mean the viewer's left and right.

POSE (edge_right): Same as edge_left but she is hiding beyond the RIGHT border and peeking in toward the left: the right border cuts through her body, the near hand gripping the right border. Same expression and props.
Save as: minimax__edge_right__vN.png
```

### 38. edge_left_peek · 探头（左）

- 附件：1. `minimax__edge_left__v?.png`（作者选定的那版）　2. `minimax__idle__定稿.png`
- 保存为：`minimax__edge_left_peek__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

EDIT the attached base image (the first attachment). It is the exact model reference: keep her head size, body proportions, outfit, hair, accessories, colors and art style EXACTLY the same, and keep the image border on the LEFT cutting straight down through her body (a clean straight cut, no outline along it), same image size, same scale, feet at the same height, the whole top of her head still inside the picture.
Change ONLY this: the user's mouse cursor just hovered over her, so she leans her head and upper body out from behind the LEFT border to look at the viewer with curiosity. Now about 70% of her is visible.
HOW SHE LEANS OUT (very important):
- Her near shoulder and her hips stay close to the LEFT border; she does NOT step away from it. The lean comes from tilting her upper body and head into the picture.
- Her near hand rests on the border right next to her near shoulder, elbow clearly bent, the fingers curling around the edge as if holding a door frame. The distance from her shoulder to that hand is less than half her head height.
- Chibi arm proportions exactly as in the reference: short arms. NO outstretched arm, NO long stretched arm or sleeve reaching across the picture, NO arm pointing straight at the border.
Expression: head tilted with curiosity, eyes open wide and looking straight at the viewer, a light blush.
Transparent background everywhere else (no white background, no floor, no shadow), closed dark outline on all other sides, no text, no question marks or any floating symbols.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (edge_left_peek): Leaning out further, she holds the conch up to her ear with her far hand as if listening for you; eyes wide and sparkling, a delighted open smile.
Save as: minimax__edge_left_peek__vN.png
```

### 39. edge_right_peek · 探头（右）

- 附件：1. `minimax__edge_right__v?.png`（作者选定的那版）　2. `minimax__idle__定稿.png`
- 保存为：`minimax__edge_right_peek__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

EDIT the attached base image (the first attachment). It is the exact model reference: keep her head size, body proportions, outfit, hair, accessories, colors and art style EXACTLY the same, and keep the image border on the RIGHT cutting straight down through her body (a clean straight cut, no outline along it), same image size, same scale, feet at the same height, the whole top of her head still inside the picture.
Change ONLY this: the user's mouse cursor just hovered over her, so she leans her head and upper body out from behind the RIGHT border to look at the viewer with curiosity. Now about 70% of her is visible.
HOW SHE LEANS OUT (very important):
- Her near shoulder and her hips stay close to the RIGHT border; she does NOT step away from it. The lean comes from tilting her upper body and head into the picture.
- Her near hand rests on the border right next to her near shoulder, elbow clearly bent, the fingers curling around the edge as if holding a door frame. The distance from her shoulder to that hand is less than half her head height.
- Chibi arm proportions exactly as in the reference: short arms. NO outstretched arm, NO long stretched arm or sleeve reaching across the picture, NO arm pointing straight at the border.
Expression: head tilted with curiosity, eyes open wide and looking straight at the viewer, a light blush.
Transparent background everywhere else (no white background, no floor, no shadow), closed dark outline on all other sides, no text, no question marks or any floating symbols.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (edge_right_peek): Leaning out further, she holds the conch up to her ear with her far hand as if listening for you; eyes wide and sparkling, a delighted open smile.
Save as: minimax__edge_right_peek__vN.png
```

---

## 时段与节日

### 40. greet_morning · 早安

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__greet_morning__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (greet_morning): Good morning: holding a slice of toast near her mouth with one hand, about to take a bite, waving with the other. No conch in this pose. Fresh, bright eyes.
Save as: minimax__greet_morning__vN.png
```

### 41. greet_noon · 午安

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__greet_noon__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (greet_noon): Lunchtime: holding a small lunch box with a pink lid in both hands, an eager hungry smile. No conch in this pose.
Save as: minimax__greet_noon__vN.png
```

### 42. greet_afternoon · 下午好

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__greet_afternoon__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (greet_afternoon): Afternoon break: holding a tall iced coffee with a straw in one hand, the conch under her other arm, a relaxed happy smile.
Save as: minimax__greet_afternoon__vN.png
```

### 43. greet_evening · 晚上好

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__greet_evening__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (greet_evening): Evening: the tote bag on her shoulder with the clapperboard sticking out of it, waving lightly with one hand, the conch under her other arm, a warm tired-but-happy smile.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__greet_evening__vN.png
```

### 44. greet_night · 晚安

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__greet_night__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (greet_night): Good night: hugging the conch like a pillow with one arm, waving sleepily with the other, eyes half-closed, a soft small smile.
Save as: minimax__greet_night__vN.png
```

### 45. greet_dawn · 凌晨问候

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__greet_dawn__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (greet_dawn): Still editing at dawn: a pair of pink over-ear headphones around her neck, holding the audio recorder close to her ear to check a recording; sleepy half-lidded eyes, a small yawn; the conch loosely under her other arm.
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__greet_dawn__vN.png
```

### 46. fest_halloween · 万圣节

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__fest_halloween__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (fest_halloween): Trick-or-treat: holding a small orange pumpkin candy bucket in one hand; the conch under her other arm wears a tiny black witch hat on its tip; a mischievous grin.
Save as: minimax__fest_halloween__vN.png
```

### 47. fest_christmas · 圣诞节

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__fest_christmas__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (fest_christmas): Holding a small wrapped gift in one hand; the conch under her other arm wears a tiny red Santa hat on its tip; a cheerful open smile.
Save as: minimax__fest_christmas__vN.png
```

### 48. fest_newyear · 元旦

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__fest_newyear__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (fest_newyear): New Year: holding a small party popper (no confetti in the air) in one hand; the conch under her other arm wears a tiny striped party hat; a bright excited smile.
Save as: minimax__fest_newyear__vN.png
```

### 49. fest_spring · 春节

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__fest_spring__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (fest_spring): Spring Festival: holding a red envelope with a gold pattern (no text) out to the viewer with both hands; no conch; a small red knot ornament clipped next to the pink bow on her cap. A big happy smile.
Save as: minimax__fest_spring__vN.png
```

### 50. fest_lantern · 元宵节

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__fest_lantern__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (fest_lantern): Lantern Festival: holding a small round red paper lantern on a short stick in one hand (the light stays inside), the conch under her other arm; a gentle delighted smile.
Save as: minimax__fest_lantern__vN.png
```

### 51. fest_dragonboat · 端午节

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__fest_dragonboat__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (fest_dragonboat): Dragon Boat Festival: holding a green leaf-wrapped zongzi tied with string in one hand, a five-color thread bracelet on that wrist, the conch under her other arm; a happy smile.
Save as: minimax__fest_dragonboat__vN.png
```

### 52. fest_midautumn · 中秋节

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__fest_midautumn__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (fest_midautumn): Mid-Autumn: holding a round golden mooncake with both hands, about to take a bite, cheeks pink; no conch.
Save as: minimax__fest_midautumn__vN.png
```

### 53. fest_national · 国庆出游

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__fest_national__vN.png`

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters (except the "MINIMAX" already printed on her coat, her ID badge and her tote bag), no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (fest_national): National Day trip: small round sunglasses resting on the brim of her cap (below the HEIGHT LOCK), pulling a small white rolling suitcase with one hand, the conch under her other arm; an excited holiday grin.
Save as: minimax__fest_national__vN.png
```

---

## 选角色页

### 54. portrait · 选角色页场景展示图

- 附件：1. `minimax__idle__定稿.png`　2. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__portrait__vN.png`

```text
Create one character-select showcase illustration with a complete softly illustrated background. Use the listed approved character reference for identity and style. Use a 2:3 portrait canvas, at least 1024×1536, transparent_background=false. Keep the complete character around 60% of canvas height with generous scene margins on all sides. The background fills every edge and stays softer and lower contrast than the character. No captions, interface elements, card border or additional characters. Preserve the approved chibi face, costume and anatomical sides of ornaments. Keep compact short arms and all props touching the hands.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (portrait): A bright, lively scene: a small outdoor film set on a sunny beach at golden hour, with a camera on a tripod, a boom microphone on a pole and a little folding director's chair, soft pink-orange sky and gentle waves. She stands in front of it in a compact full-body pose: the tote bag on her shoulder with the clapperboard sticking out, one arm pointing forward like a director calling "Action!", the conch in her other hand, a big cheerful open-mouthed smile. Use a 2:3 portrait canvas at least 1024×1536, character around 60% of image height with generous scene margins. Fill the entire canvas with an opaque scene; transparent_background=false. No text or logos in the scene (only the ones already on her outfit and bag).
PROP REFERENCE: the LAST attached image is only a close-up crop of her props from an earlier draft: the tote bag (with the clapperboard, pink notebooks and pens) and the audio recorder (with its fuzzy grey microphone and pink charm). Copy only how these props look. The pieces of coat, skirt and strap around them are leftovers from cropping: ignore them. The marks on the clapperboard slate are not writing: keep the slate blank. Her body, proportions and outfit come ONLY from the first design reference, never from this crop.
Save as: minimax__portrait__vN.png
```

### 55. avatar · 选角色页探头头像

- 附件：1. `minimax__idle__定稿.png`
- 保存为：`minimax__avatar__vN.png`

```text
Create one square character-select peek avatar, at least 1024×1024, with true transparent alpha and transparent_background=true. Show the approved character peeking up from the bottom-left, complete head, a little shoulder and two small hands holding the bottom image edge. The bottom edge intentionally cuts across the shoulders; the head and headdress stay complete with generous transparent room above and to the right. The head is around half the image height. No drawn desk, frame, scenery, shadow, captions or floating effects. Preserve the original rounded face, natural eyes and anatomical side of every ornament.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director.
Personality (draft): lively, outgoing and full of ideas; always "shooting" something, pointing at things like a director calling a scene; loves sounds and voices. Never mean. Her default face is a big cheerful open-mouthed smile.
Keep exactly (match the attached reference):
- Short, fluffy, wavy orange hair fading to pink at the ends, one small curved pink ahoge strand; big round coral-red eyes; pink blush; small spiral SEASHELL earrings.
- A white flat-cap / beret with a pink band, a small pink bow on HER RIGHT side (viewer's left), and a pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white open coat with a pink lining, reaching a little below the skirt hem, with pink film-strip trim down the front edges and at the cuffs, and the pink sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A white shirt under it; a pink lanyard with a small white ID badge showing the pink sound-wave logo.
- A short brown-beige plaid skirt (as in the reference sprite) with a pink film-strip slit on the viewer's right; a pink belt with a gold sound-wave-shaped buckle.
- White socks with pink stripes, chunky white-and-pink sneakers with pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL. Keep it in most poses (held, hugged, held to her ear) unless the pose says otherwise.
- Put-away props, drawn ONLY when the pose asks for them (otherwise not in the picture):
  - THE TOTE BAG: a small cream canvas tote on a brown strap over HER RIGHT shoulder (viewer's left), hanging at her hip on the same side, the viewer's left (not worn crossbody), printed with the colorful sound-wave logo and "MINIMAX", with pens in its front pocket.
  - THE CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top; its slate is blank (no writing).
  - THE PINK NOTEBOOK: a small pink notebook; any pages show only simple lines or boxes, no writing.
  - THE AUDIO RECORDER: a black handheld audio recorder with a fuzzy grey windscreen microphone on top and a small pink sound-wave charm; its tiny screen shows only a pink waveform.
  Scaled to her chibi body like everything else.
- "MINIMAX" appears only on her coat chest, her ID badge and the tote bag; no other text or letters anywhere.
- PROPORTIONS: exactly the chibi proportions of the reference: big round head, a short small soft body, the short plaid skirt, short legs, short stubby arms. Never draw her taller, slimmer or longer-legged than the reference.
- HEIGHT LOCK: the top of her cap is the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard) may go higher than it, so every sprite keeps the same scale.
NOT in any sprite: the floating hologram screen.
Palette: white, coral pink and orange, with brown-beige plaid. No other strong colors.
How she shows emotion: pointing like a director ("action!"), holding the conch to her ear to listen, framing a shot with her fingers, a big open-mouthed grin; drooping cap and slumped coat when sad.

POSE (avatar): Peeking up from the bottom-left corner of a square transparent image: her complete head with the cap and a little shoulder. EXACTLY TWO HANDS, both hers: HER RIGHT hand (viewer's left) grips the bottom image edge; HER LEFT hand (viewer's right) holds the conch up beside her cheek, the conch's lower end cut off by the bottom edge. No third hand, no hand appearing from nowhere. A bright curious smile. Her head is around half the image height, with generous transparent room above and to the right.
Save as: minimax__avatar__vN.png
```
