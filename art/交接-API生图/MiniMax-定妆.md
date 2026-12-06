# MiniMax：定妆 idle（照原设定 Q 版化）

> **已定稿（2026-11-27）**：v4 再用程序把身子压矮（B 档：上身 85%、裙子和腿 60%，头和鞋不动），存为 `minimax__idle__定稿.png`（仓库里是 `art/原图/minimax/idle/v3.png`）。下一步只画眨眼帧，附件用这张定稿图，见文末。

**原则：设定一点不改，画风也照原作者的，只把比例改成 Q 版。** 做法和豆包一样：设定图是唯一的设计来源，另附一张已有桌宠只用来参考 Q 版比例。

> 之前 2.6 画的几版（`art/原图/minimax/idle/`，记录在 `art/定妆/2026-11-Kimi与MiniMax.md`）都是拿千问当底图「换人」，还把头发、裙子改长、去掉了包，这次全部不用。

这一步只画**一张定妆 idle**，只画 1 版。作者确认后再画眨眼帧，然后出整套。

## 附件（按顺序，顺序不能反）

1. `minimax-设定图.png`：全身设定图（作者发，`docs/prompts/ref-minimax.webp`）。**唯一的设计来源**，脸、发型、衣服、颜色、配件、画法都照它。
2. `doubao-idle.png`：豆包的定妆图（作者发，`characters/doubao/idle.webp`）。**只用来参考 Q 版比例**：头多大、身子和手脚多短、在画面里多大。她的脸、画法、衣服一律不要照搬。

参数：编辑接口，`background: "transparent"`、`output_format: "png"`、`size: "1024x1024"`、最高质量，`n = 1`，只画 1 版。

保存为：`minimax__idle__v1.png`

## 和设定图不一样的地方（只有程序上做不到的）

- **空中的全息屏幕**：桌宠程序会把和身体不相连的部分当杂点删掉，画了也会被切掉，所以不画。
- **姿势**：设定图是一只手指向前方。idle 是整套的底图，按惯例改成正面站好，衣服和道具都不动。指人的动作留给别的姿态用。

其他照原样保留：短发、过膝格子包裙、长白大衣、托特包（连同场记板、本子、笔）、录音笔、海螺、「MINIMAX」字样。

> 字样：2.5 写字比较稳，所以先保留。如果画出来字母乱了，或者整套 50 多张里容易写错，再决定要不要去掉。

## 提示词

```text
Draw the official idle desktop-pet sprite of a NEW chibi character, MiniMax, from her design sheet. Two images are attached, and they have DIFFERENT jobs:
- Attached image 1 is her full-body DESIGN SHEET. It is the ONLY source for her face, hair, outfit, colors, accessories, props and drawing technique. Do not change, simplify, lengthen or restyle anything in her design: same short hair, same knee-covering plaid skirt, same coat, same bag, same everything. Only her body proportions become chibi.
- Attached image 2 is a sprite of a DIFFERENT character from the same set of desktop pets. Use it ONLY for the chibi PROPORTIONS and the scale in the frame: how big the head is, how short the torso, arms and legs are, how much of the image height she fills. Do NOT copy anything else from image 2: not its face, not its eye style, not its hair, outfit, colors or line style.

PROPORTIONS (follow image 2, not the adult proportions of image 1). She is a chibi about 2.2 heads tall:
- Her head (from the top of her cap down to her chin) takes up about 45% of her total height.
- The head is big and round, clearly wider than her shoulders.
- Short torso, short stubby arms, small round hands; short soft legs with no visible knees. The plaid skirt still reaches just below where her knees would be, exactly like image 1, so only a short part of her legs, the socks and the sneakers show below it.
- The tote bag, the conch shell and the audio recorder are scaled with her: still clearly readable, but the bag is not bigger than her head.

STYLE: draw her the way image 1 is drawn, just chibi: its face (coral-red eyes with soft gradients and highlights, its eyelashes), its warm orange-pink coloring, its clean lineart and soft cel shading. A cute, round, soft chibi face.

FORMAT:
- Real transparent background (transparent_background: true). No floor, no cast shadow, no glow, no frame.
- Nothing floats in the air: do NOT draw the floating hologram screen from image 1, and no sparkles or motion marks. Every prop touches her hands or body.
- Exactly one character, full body, standing, centered, facing the viewer. Head near the top and feet near the bottom; she fills about 90% of the image height, with a clear transparent margin on all four sides; her sneakers are drawn completely.
- A continuous, closed thin outline around the whole silhouette, including the bag.
- Square image, 1024x1024 or larger.

CHARACTER LOCK — MiniMax, the anime-girl personification of MiniMax (the Chinese AI company behind Hailuo "conch" video AI, speech and music models), an energetic little film-crew director. Lively, outgoing, full of ideas; her default face is a big cheerful open-mouthed smile.
Keep exactly (from image 1):
- Short, fluffy, wavy orange hair fading to pink at the ends, with a small pink strand sticking up; big coral-red eyes; spiral seashell earrings.
- A white flat cap with a pink-and-black band, a small pink bow on HER RIGHT side (viewer's left), and the pink sound-wave logo on the front.
- A black choker with a small gold ring.
- A white ribbed collared shirt.
- A long white open coat with a pink lining, pink film-strip trim along the front edges and cuffs, a loose pink strap hanging on the viewer's left, and the sound-wave logo with "MINIMAX" on the chest on the viewer's left.
- A pink lanyard with a small ID badge showing the sound-wave logo and "MINIMAX".
- A pink belt with a gold sound-wave-shaped buckle.
- A brown-beige plaid pencil skirt reaching below the knee, with a slit on the viewer's right lined in pink with film-strip trim.
- A black handheld audio recorder with a fuzzy grey windscreen microphone and a small pink sound-wave charm, hanging at her hip on the viewer's right.
- A cream canvas tote bag on a brown strap, at her hip on the viewer's left, printed with the colorful sound-wave logo and "MINIMAX", with a black-and-white clapperboard and pink notebooks sticking out of it and pens in its front pocket.
- White socks with pink stripes; chunky white sneakers with pink accents and pink laces.
- Signature prop: a big orange-and-cream spiral CONCH SHELL.
- HEIGHT LOCK: the top of her cap is the highest point of the image.
Palette: exactly as image 1: white, coral pink and orange, brown-beige plaid, black accents.

POSE (idle, the base image for the whole set): standing calmly facing the viewer, feet together. HER LEFT hand (viewer's right) holds the conch shell in front of her chest; HER RIGHT hand (viewer's left) rests lightly on the strap of her tote bag. Head upright with a tiny tilt. BOTH EYES FULLY OPEN, looking straight at the viewer (this image is the base for the blink frame). A big cheerful open-mouthed smile, a light blush.

Save as: minimax__idle__vN.png
```

## 画好后看

- 设定有没有被改：短发、过膝格子裙、长白大衣、托特包（场记板、本子、笔）、录音笔、海螺、帽子上的蝴蝶结和标志都在，颜色和设定图一样。
- 脸和画法像设定图，不像豆包。
- 比例：和其他桌宠的 idle 缩到一样高并排放，下巴大约在全身高度的 45%，头比肩宽。
- 四边留了空，鞋子完整；没有画全息屏幕，没有东西飘着。
- 「MINIMAX」几个字母写对没有；左右有没有画反（包和蝴蝶结在画面左边，录音笔和裙子开衩在画面右边）。

---

## 眨眼帧（定妆确认以后再画）

附件：`minimax__idle__定稿.png`（作者发）。参数同上，保存为 `minimax__idle-blink__v1.png`。

```text
BLINK FRAME: this image is an EDIT of the attached base image. Change ONLY the eyes to softly closed in a happy curve (her open smile stays). Everything else (pose, scale, position, hair, cap, outfit, bag, colors, mouth, the conch shell) must stay pixel-identical, because the app swaps this frame in for a split second to make her blink. Real transparent background (transparent_background: true).

Save as: minimax__idle-blink__v1.png
```

定妆确认以后，`art/角色/minimax.md` 的角色锁定要跟着改成「照原设定」：去掉及膝裙的改动，把托特包加回来。

---

## v2：在 v1 上改成 Q 版比例，收起包和录音笔

> **v1 的检查（2026-11-27）**：脸、画法、衣服都照着设定图，这部分对了。问题出在比例：
> - 按全身高度量，帽顶到下巴约占 44%，看着够 Q，但其中一大块是**帽子**。帽子又大又高，脸和头发反而小，所以整个头不像 Q 版的大圆头。
> - **身子太长**：下巴到裙摆占了约 43%（豆包约 35%），胸、腰、长包裙都是大人的身形；裙摆以下只剩约 13%。
> - **整个人太窄**：宽高比 0.58，其他桌宠在 0.8–0.9。头发没有比肩膀宽。
>
> 作者的决定：定妆先**把包和录音笔收起来**（以后的姿态里再拿出来用），只留海螺。

- 附件：1. `minimax__idle__v1.png`（要改的底图）
- 参数同上，只画 1 版，保存为 `minimax__idle__v2.png`

```text
EDIT the attached image (a chibi sprite of MiniMax). Keep her face drawing, eyes, open smile, hair colors and style, line style, shading, and the design of her cap, shirt, choker, lanyard badge, coat, belt, plaid skirt, socks and sneakers exactly as they are. Change ONLY her proportions and remove two props, so she matches the other chibi desktop pets in the same set (round big head, small soft body):

PROPORTIONS:
- Make her HEAD much bigger and rounder: her face and her fluffy hair grow, and the hair mass becomes clearly WIDER than her shoulders, puffing out on both sides.
- Make the CAP smaller and flatter: it sits on top of her head and is only slightly wider than her hair. From the top of the cap to the top of her hair is only a small part of the head; the face and hair are the main part of the head.
- From the top of the cap down to her chin is about HALF of her total height.
- SHORTEN the torso a lot: a small, soft, rounded child-like chibi body with no adult chest, no slim waist. From her chin down to the skirt hem is only about 30% of her total height.
- The plaid pencil skirt keeps its design (plaid, pink belt with the gold sound-wave buckle, the pink film-strip slit on the viewer's right) but becomes short and soft to fit the small body; the long coat shortens with it and still reaches a little below the skirt hem.
- From the skirt hem down to the soles is about 20% of her total height: short, chubby little legs, no visible knees, the striped socks and the chunky sneakers scaled to them.
- Short stubby arms, small round hands.
- The whole figure becomes wider and rounder: about 0.8 times as wide as it is tall.

REMOVE for this image (she has put them away): the tote bag and its strap (with the clapperboard, notebooks and pens), and the audio recorder with its microphone and charm. Nothing else is removed.

POSE: standing calmly facing the viewer, feet together, holding the big orange spiral CONCH SHELL in front of her chest with both small hands. BOTH EYES FULLY OPEN, looking at the viewer (this image is the base for the blink frame). Same big cheerful open-mouthed smile and light blush.

FORMAT: real transparent background (transparent_background: true); no floor, no shadow, no glow, no frame. Nothing floats in the air. She fills about 90% of the image height, centered, with a clear transparent margin on all four sides; the sneakers are drawn completely. The top of her cap is the highest point. A continuous, closed thin outline around the whole silhouette. Keep the existing "MINIMAX" text on the coat and badge spelled correctly and add no other text. Square image, 1024x1024 or larger.

Save as: minimax__idle__v2.png
```

画好后看：和豆包、Claude、千问的 idle 缩到一样高并排比，头是不是一样的大圆头（帽子不抢位置）；下巴大约在一半高度；裙摆以下约两成；整个人不再是竖条；包和录音笔没了，海螺还在；脸和衣服细节和 v1 一样。

> 如果改了还是不够 Q，下一步就换成豆包定妆时的做法：附件 2 加上豆包的 idle，只用来参考比例。

---

## v3：回到 v1 当底图，附豆包当比例尺

> **v2 的检查（2026-11-27）**：改过头了。把 v1、v2 和豆包、Claude、千问缩到一样高并排比：
> - 下巴的位置：豆包约 45%，Claude、千问约 40–45%，**v1 约 42%（其实已经接近了）**，**v2 到了 57%**。头大得吓人，身子只剩一小截。
> - v2 的脸也变了：嘴张得太大，眼睛分得太开，睫毛变粗。
> - 原因：v2 提示词写了「头大很多」「帽顶到下巴占一半」，又没给参照图，模型就往极端改。
>
> 回头看，v1 的头身比差得不多，真正不够 Q 的是：**身子窄、胸腰是大人的形状、整个人像竖条**（宽高比 0.58，家族 0.8–0.9）。
> 所以 v3 用 **v1 当底图**（脸是对的），附上**豆包的 idle 当比例尺**，让它照着对齐，不再用文字说「大很多」。

附件（按顺序）：
1. `minimax__idle__v1.png`：底图（第一次画的那张，带包的）
2. `doubao-idle.png`：豆包的定妆图（`characters/doubao/idle.webp`），**只当比例尺**

参数同上，只画 1 版，保存为 `minimax__idle__v3.png`

```text
EDIT the FIRST attached image (a chibi sprite of MiniMax). Keep her face exactly as it is: same eyes, same size of the eyes, same eyelashes, same nose, same mouth size and the same open smile, same blush. Keep her hair style and colors, line style, shading, and the design of her cap, shirt, choker, lanyard badge, coat, belt, plaid skirt, socks and sneakers.

The SECOND attached image is a different character from the same set of desktop pets. Use it ONLY as a proportion ruler; copy nothing else from it (not its face, hair, outfit or colors). Change MiniMax's body proportions to MATCH the second image when both are scaled to the same height:
- Her chin at the same height as the second character's chin (about 45% of the total height from the top). Her head stays about the size it is now; do NOT make the head or the face bigger than the second image's.
- The body below the chin like the second image: a small, soft, rounded child-like body, no adult chest, no slim waist; the skirt hem at about the same height as the second image's skirt hem; short chubby legs with no visible knees below it.
- The overall width like the second image: her fluffy hair a little fuller at the sides so the head is clearly wider than her shoulders, and the coat flares a little, so the whole figure is about 0.8 times as wide as it is tall. Not a narrow vertical shape.
- The plaid pencil skirt keeps its design (plaid, pink belt with the gold sound-wave buckle, pink film-strip slit on the viewer's right), just shorter to fit the small body; the coat reaches a little below the skirt hem.

REMOVE for this image (she has put them away): the tote bag and its strap (with the clapperboard, notebooks and pens), and the audio recorder with its microphone and charm.

POSE: standing calmly facing the viewer, feet together, holding the big orange spiral CONCH SHELL in front of her chest with both small hands. BOTH EYES FULLY OPEN, looking at the viewer (this image is the base for the blink frame).

FORMAT: real transparent background (transparent_background: true); no floor, no shadow, no glow, no frame. Nothing floats in the air. She fills about 90% of the image height, centered, with a clear transparent margin on all four sides; the sneakers are drawn completely. The top of her cap is the highest point. A continuous, closed thin outline around the whole silhouette. Keep the existing "MINIMAX" text on the coat and badge spelled correctly and add no other text. Square image, 1024x1024 or larger.

Save as: minimax__idle__v3.png
```

画好后看：和豆包缩到一样高并排，下巴、裙摆的位置差不多；脸和 v1 一样，嘴和眼睛没有变大；不再是竖条，也没有变成大头娃娃。

---

## v4：只在 v1 上收起包和录音笔，比例不动

> **v3 的检查（2026-11-27）**：两张都更不 Q。原因是 v3 提示词写了「裙子改短配小身子」，结果包裙变成迷你裙，腿和长袜露出一大截，人反而显得高。这是提示词的问题。
>
> **重新量了一遍**：把 v1、v3 和豆包、Claude、Kimi 缩到一样高并排比，**大家下巴的位置差不多，都在 42–45%，v1 的头身比其实和家族一样**。差别只在宽度：家族靠长到膝盖的大波浪头发（豆包靠抱着的头套和衣摆），宽高比 0.8–0.9；MiniMax 是短发，所以只有 0.58。
> 桌宠程序是按高度把立绘放进框里的，所以在桌面上她的头和别人一样大，只是人比较瘦。这是短发设计本身决定的，不改设计就宽不起来。
>
> 结论：**比例就用 v1 的，不再改**。这一步只收起包和录音笔。

附件：1. `minimax__idle__v1.png`（只附这一张）

参数同上，只画 1 版，保存为 `minimax__idle__v4.png`

```text
EDIT the attached image (a finished chibi sprite of MiniMax). This is a very small edit. Keep EVERYTHING exactly as it is: her face, eyes, mouth, hair, cap, earrings, choker, shirt, lanyard badge, coat, belt, the long plaid pencil skirt (same length, below where her knees would be), socks, sneakers, her body proportions, her size and position in the image, the line style and the coloring. Do not make anything longer, shorter, bigger or smaller.

Change ONLY these:
- Remove the tote bag and its strap (with the clapperboard, notebooks and pens). Where the bag was, draw what would be behind it: her coat and skirt.
- Remove the audio recorder with its microphone and charm from her hip; draw the skirt behind it.
- Her right hand (viewer's left), which held the bag strap, now joins her left hand: both small hands hold the conch shell together in front of her chest.

Real transparent background (transparent_background: true). Keep the existing "MINIMAX" text spelled correctly and add no other text. Square image, 1024x1024 or larger.

Save as: minimax__idle__v4.png
```

画好后看：除了包、录音笔和右手，其他地方和 v1 一样，尤其裙子长度没变。

---

## 定稿：程序压矮（不再让 GPT 改比例）

> **v4 的检查（2026-11-27）**：包和录音笔收好了，头对了，但身子还是长（裙子也又变短了）。前几次让 GPT 改比例都改歪了，所以这次不再交给它，**直接用程序压矮**：头、帽子、鞋子一个像素不动，脖子到腰压到 85%，腰到鞋面（裙子和腿）压到 60%，整体矮了约 11%。做了 A、B、C 三档，作者选 B，不再修。
>
> 以后新角色比例不对，也可以先这样压出几档来挑，比让模型反复改省钱、也更准。

## 眨眼帧：已导入（2026-11-27）

> 画回来的眨眼帧整张重画了，比定稿大约 7%，位置也偏了。先按轮廓等比缩小对齐到定稿上，再手动只把眼睛那一块贴回定稿（原图存档 `art/原图/minimax/idle-blink/v2.png`；v1 是对齐后的整张）。直接跑 fix_blink 会因为全身到处有细微差别，贴回去的区域占到全图 59%。
> 已导入 `characters/minimax/idle.webp`、`idle-blink.webp`。
