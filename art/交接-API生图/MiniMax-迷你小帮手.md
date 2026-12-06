# MiniMax：迷你小帮手

好感度升到「好朋友」那天，MiniMax 会送对方「一只迷你的我」，陪在桌宠脚边（显示时只有 50～100 像素高）。现在要画 4 张：小帮手的 4 格基础图，再加 3 张动作图。

## 通用要求

- 接口和参数照 `新角色与新皮肤.md` 第 0 节：编辑接口、透明背景、最高质量、`n = 1`。**每张只画 1 版**，作者看过需要再说重画哪张。
- 尺寸：`mini` 是 1024×1024 方图；`mini_more`、`mini_work`、`mini_carry` 是 **1536×1024 横图**。
- **每张单独调用**，只附下表写的附件，按顺序传，第一张是底图。
- 文件命名：`minimax__<姿态>__v<N>.png`，第一次画是 v1。
- **必须按顺序画，每一步交回、等作者选定再往下**（后面的底图就是前面画好的那张）：
  1. 先只画 `mini`，交回。
  2. 作者选定后，用选定的那版当底图，画 `mini_more` 和 `mini_work`（这两张可以一起画），交回。
  3. `mini_work` 选定后，再画 `mini_carry`。

## 清单

| # | 姿态 | 尺寸 | 附件（按顺序） |
|---|---|---|---|
| 1 | mini · 4 个：待机、开心、睡觉、走路 | 1024×1024 | 1. `minimax__delegating.png`　2. `minimax__idle__定稿.png`　3. `mini-style-claude.png`（画风参考） |
| 2 | mini_more · 6 个：跑步 3 帧、挥手、看书、着急 | 1536×1024 | 1. `minimax__mini__v?.png`（作者选定的那版）　2. `minimax__idle__定稿.png` |
| 3 | mini_work · 6 个：思考 2 帧、记笔记、抱书跑、指你、递礼物 | 1536×1024 | 1. `minimax__mini__v?.png`（作者选定的那版）　2. `minimax__idle__定稿.png` |
| 4 | mini_carry · 抱书跑 3 帧 | 1536×1024 | 1. `minimax__mini_work__v?.png`（作者选定的那版）　2. `minimax__idle__定稿.png` |

## MiniMax 这只要注意的

- 小帮手是**她自己的 Q 版**（约 2 头身），怀里抱着一只缩小的橙白海螺。不是单独一只海螺，也不是别的小动物。
- 第 1 张附件 delegating 只是给你看她本人，图里她在拿本子当喇叭指挥剧组，没有小帮手。
- 比例按第 3 张画风参考（Claude 的小帮手）来，所有角色的小帮手要像一套。提示词里 PROPORTIONS、HEIGHT LOCK 两条写的是大立绘，小帮手不按它们。
- 只留 50 像素也认得出的特征：
  - 橙色到粉色的蓬松短卷发，头顶一根弯弯的粉色呆毛；
  - 白色贝雷帽带粉色帽带，粉色蝴蝶结在**她自己的右边**（正面时在画面左边）；
  - 白色敞开的大衣，粉色内衬、粉色胶片纹的边；
  - 棕米色格子短裙；
  - 粉条纹白袜、白粉色的厚底球鞋。
- 托特包、场记板、粉色本子、录音笔、挂绳、工牌、耳环、腰带扣都太小看不清，**不画**；这么小的尺寸下也不写「MINIMAX」字样。
- `mini_work` 里「记笔记」和「抱书跑」用的本子和书是通用的小道具，不用画成她的粉色本子。

### 自查

- 背景真透明，没有地板、投影、特效、字。
- 每格一个小人，彼此不碰、不碰边框，大小一致。
- `mini_more`、`mini_work`、`mini_carry` 里的小人和选定的 `mini` 是同一个：头一样大、发色和蝴蝶结的方向一致。
- `mini_carry` 三帧和 `mini_work` 左下那个抱书的一模一样，只有腿在动。

## 提示词

每段整段复制，不要改。

### 1. mini

```text
Create a sprite sheet of a tiny "mini helper" version of the approved character. It is a desktop-pet companion shown at about 50 pixels tall next to her, so it must read clearly when very small.

REFERENCE: The first attachment (delegating) shows her directing her film crew; it has no helpers in it. The mini is always a tiny version of HER, never an animal, mascot, conch or pet on its own. The LAST attachment is the approved mini sheet of another character in this app: match its proportions, head size, outline weight, flat shading and level of detail exactly so all the minis look like one set, but draw THIS character, not that one. The mini look: super-deformed, about 2 heads tall, very big head, short limbs, simplified outfit, but the same hair color and shape, hair ornament (on the same side), key outfit colors and signature prop, so it reads as her at a glance. The other attachments are the approved character design: follow them for colors and which side each ornament is on. Do not draw the big character.

LAYOUT: One square image, at least 1024x1024, with a real transparent background (transparent_background: true). Exactly four minis of the same character in a 2x2 grid, one per quadrant, each centered in its quadrant and drawn at the same scale (each about 380 px tall). Leave wide transparent gaps: no part of one mini may touch another mini or the image edge.

THE FOUR POSES, in this order (top-left, top-right, bottom-left, bottom-right):
1. idle: standing and facing the viewer, small calm smile, holding her prop.
2. happy: jumping with both arms raised (her prop in one hand), eyes closed in a happy ^^ smile, both feet off the ground.
3. sleep: sitting curled up and dozing, eyes closed, head tilted, prop hugged to her chest.
4. walk: walking toward the viewer's RIGHT in three-quarter view, mid-step, prop under one arm.

FORMAT: A thick, continuous dark outline around each whole silhouette; flat two-tone cel shading; few, chunky details and no thin lines that vanish when shrunk. No floor, cast shadow, glow, frame, text, letters, symbols, hearts, Zzz, sparkles or other effects: the app draws all effects itself.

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

POSE (mini): Her tiny helper look: a super-deformed mini of HER, hugging a shrunken orange-and-white conch shell in her arms. The PROPORTIONS and HEIGHT LOCK lines above are for the full-size character; for the mini follow the mini style reference instead (about 2 heads tall). Keep what reads at 50 px: the short fluffy wavy orange hair fading to pink at the ends with the small curved pink ahoge, the white beret-like cap with its pink band and the pink bow on HER RIGHT side (viewer's left), the white open coat with pink lining and pink film-strip trim, the short brown-beige plaid skirt, white socks with pink stripes and chunky white-and-pink sneakers. Leave out the tote bag, clapperboard, notebook, audio recorder, lanyard, badge, earrings and belt buckle; no "MINIMAX" text anywhere at this size.
Save as: minimax__mini__vN.png
```

### 2. mini_more

```text
Create a second sprite sheet for the SAME tiny "mini helper" as the first attachment. The first attachment is her approved mini sheet (idle, happy, sleep, walk): copy that exact mini — same head size, face, eyes, hair, hair ornaments on the same side, outfit, colors, signature prop, outline weight and shading. It must look like more frames from the same sheet, not a new design. The other attachments are the approved big character design, for colors only. Do not draw the big character. It is shown at about 100 pixels tall next to her, so it must read clearly when small.

LAYOUT: One landscape image, 1536x1024, with a real transparent background (transparent_background: true). Exactly six minis in a 3-column x 2-row grid, one per cell, each centered in its cell and drawn at the same scale as each other and as the minis in the first attachment (each about 360 px tall when standing). Leave wide transparent gaps: no part of one mini may touch another mini or the image edge.

TOP ROW, left to right: a 3-frame run cycle, all three running toward the viewer's RIGHT in three-quarter view, the same angle as the walk pose in the first attachment, her signature prop tucked under one arm or held in one hand. Same head size and same body proportions in all three frames; only the legs, arms, hair and skirt move.
1. run-a: her near (front) leg stretched forward with the heel just touching the ground, back leg pushing off behind her, opposite arm swinging forward; body slightly low.
2. run-b: passing pose: body at its highest, both feet off the ground, one knee bent up under her, legs close together; hair and skirt lifted a little.
3. run-c: the mirror step of run-a: her far (back) leg now stretched forward touching the ground and the near leg pushing off behind; the other arm swinging forward; body slightly low.

BOTTOM ROW, left to right:
4. wave: standing and facing the viewer, cheerful smile, one hand raised high waving, her signature prop held against her chest with the other arm.
5. read: sitting on the ground with legs out in front, a small book open on her lap, looking down reading it, calm content face.
6. worried: standing and facing the viewer, hugging her signature prop tightly to her chest with both arms, eyebrows raised in worry, small wobbly mouth.

FORMAT: A thick, continuous dark outline around each whole silhouette; flat two-tone cel shading; few, chunky details and no thin lines that vanish when shrunk. No floor, ground line, cast shadow, motion lines, dust, glow, frame, text, letters, numbers, symbols, hearts, sweat drops, sparkles or other effects: the app draws all effects itself.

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

POSE (mini_more): Her tiny helper look from the attached mini sheet, with the same tiny orange-and-white conch shell. The PROPORTIONS and HEIGHT LOCK lines above are for the full-size character; match the attached mini sheet's proportions and scale instead.
Save as: minimax__mini_more__vN.png
```

### 3. mini_work

```text
Create a third sprite sheet for the SAME tiny "mini helper" as the first attachment. The first attachment is her approved mini sheet (idle, happy, sleep, walk): copy that exact mini — same head size, face, eyes, hair, hair ornaments on the same side, outfit, colors, signature prop, outline weight and shading. It must look like more frames from the same sheet, not a new design. The other attachments are the approved big character design, for colors only. Do not draw the big character. It is shown at about 100 pixels tall next to her, so it must read clearly when small.

LAYOUT: One landscape image, 1536x1024, with a real transparent background (transparent_background: true). Exactly six minis in a 3-column x 2-row grid, one per cell, each centered in its cell and drawn at the same scale as each other and as the minis in the first attachment (each about 360 px tall when standing). Leave wide transparent gaps: no part of one mini may touch another mini or the image edge.

TOP ROW, left to right:
1. think-a: standing and facing the viewer, one finger on her chin, eyes looking up to one side, small thoughtful "hmm" mouth, her signature prop held against her side with the other arm.
2. think-b: the second frame of the same thinking loop: exactly the same body, feet, prop and arm as think-a; only her head tilts a little to the OTHER side, eyes looking up to the other side, and the finger taps her cheek instead of her chin.
3. notes: standing in three-quarter view, a small notebook held open in one hand, writing in it with a tiny pencil in the other hand, focused face.

BOTTOM ROW, left to right:
4. carry: running toward the viewer's RIGHT in three-quarter view, mid-stride, carrying a tall stack of three books in both arms, peeking over the stack, busy determined face.
5. point: standing and facing the viewer, looking straight at the viewer, one arm stretched up pointing at the viewer as if saying "hey, you!", mouth open, her signature prop under her other arm.
6. gift: bowing slightly toward the viewer, holding out a small wrapped gift box with a ribbon in both hands, shy happy smile, eyes closed; her signature prop is not in this pose.

FORMAT: A thick, continuous dark outline around each whole silhouette; flat two-tone cel shading; few, chunky details and no thin lines that vanish when shrunk. No floor, ground line, cast shadow, motion lines, dust, glow, frame, text, letters, numbers, question marks, symbols, hearts, sweat drops, sparkles or other effects: the app draws all effects itself.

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

POSE (mini_work): Her tiny helper look from the attached mini sheet, with the same tiny orange-and-white conch shell. The PROPORTIONS and HEIGHT LOCK lines above are for the full-size character; match the attached mini sheet's proportions and scale instead.
Save as: minimax__mini_work__vN.png
```

### 4. mini_carry

```text
Create a run cycle for the SAME tiny "mini helper" as the first attachment. The first attachment is her approved mini sheet whose bottom-left mini is "carry": running to the right with a stack of three books in her arms. Copy that exact mini — same head size, face, eyes, hair, hair ornaments on the same side, outfit, colors, book stack, outline weight and shading. It must look like more frames from the same sheet, not a new design. The other attachments are the approved big character design, for colors only. Do not draw the big character. It is shown at about 100 pixels tall next to her, so it must read clearly when small.

LAYOUT: One landscape image, 1536x1024, with a real transparent background (transparent_background: true). Exactly three minis side by side in one row, each centered in its third of the image and vertically centered, all drawn at the same scale as each other and as the minis in the first attachment (each about 360 px tall). Leave wide transparent gaps: no part of one mini may touch another mini or the image edge. Nothing else in the image.

THE THREE FRAMES, left to right: a 3-frame run cycle, all three running toward the viewer's RIGHT in three-quarter view at the same angle as "carry" in the first attachment, holding the same stack of three books in both arms and peeking over it with a busy, determined face. The head, arms and book stack stay exactly the same in all three frames; only the legs, hair and skirt move. The legs must clearly differ between the frames:
1. carry-a: her near (front) leg stretched far forward with the heel just touching the ground, the far leg stretched far back pushing off; body slightly low.
2. carry-b: passing pose: body at its highest, both feet off the ground, the near knee bent up under her and the far foot tucked behind; hair and skirt lifted a little.
3. carry-c: the opposite step: the FAR (back) leg now stretched far forward touching the ground, and the NEAR leg stretched far back pushing off; body slightly low.

FORMAT: A thick, continuous dark outline around each whole silhouette; flat two-tone cel shading; few, chunky details and no thin lines that vanish when shrunk. No floor, ground line, cast shadow, motion lines, dust, glow, frame, text, letters, numbers, symbols, hearts, sweat drops, sparkles or other effects: the app draws all effects itself.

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

POSE (mini_carry): Her tiny helper look from the attached mini sheet, carrying a stack of books exactly like the "carry" mini in that sheet. The PROPORTIONS and HEIGHT LOCK lines above are for the full-size character; match the attached mini sheet's proportions and scale instead.
Save as: minimax__mini_carry__vN.png
```
