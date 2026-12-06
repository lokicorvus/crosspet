# MiniMax：返修（第一轮审阅后）

54 张都看过了，整体很好：和定妆图比例一致，背景都是真透明，两张贴边的切口也合格。只有下面两张要处理，其他不用重画。

参数和之前一样（编辑接口、透明背景、1024×1024、最高质量、`n = 1`、只画 1 版）。

## 1. swamped_right：重画，存为 v2

**问题**：和 swamped_left 往同一个方向倒，都是往画面左边倒、包甩在左边。程序检查出来两张轮廓几乎重合。
**原因**：之前规定了「包背在她右肩、落在画面左边」，所以往右倒的时候包没敢甩过去。现在提示词改了：包带还挂在右肩，但包从身前甩到画面右边。
**底图**：`minimax__swamped_left__v1.png`（这次画的那张）。
**保存为**：`minimax__swamped_right__v2.png`


- 附件：1. `minimax__swamped_left__v1.png`　2. `minimax__idle__定稿.png`　3. `minimax__道具参考.png`（只看道具）
- 保存为：`minimax__swamped_right__v2.png`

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

## 2. edge_right_peek：补画

edge_right 已经确认可以用。按原来的提示词画，底图用 `minimax__edge_right__v1.png`。


- 附件：1. `minimax__edge_right__v1.png`　2. `minimax__idle__定稿.png`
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
