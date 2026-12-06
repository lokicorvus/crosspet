# MiniMax 彩蛋：DeepSeek 溜进片场偷偷试镜

当前角色是 MiniMax 时偶尔出现。DeepSeek 听说海螺 AI 能把人拍成电影，就趁 MiniMax 不在，溜进她的片场，给自己拍一部「鲸鱼大明星」：自己打板、抱着海螺演深情戏，被抓到时正拿眼药水装哭。MiniMax 本人不出场，只出现她的场记板、海螺和导演椅。

## 通用要求

- 参数照 [新角色与新皮肤.md](新角色与新皮肤.md) 第 0 节：编辑接口、透明背景、1024×1024、最高质量、`n = 1`。**每张单独调用，只画 1 版**，5 张可以一起画。
- 附件每张都一样，4 张，按这个顺序：
  1. `deepseek-idle.png`：DeepSeek 本人
  2. `deepseek-ref.png`：DeepSeek 设定图
  3. `minimax__idle__定稿.png`：只照她手里的海螺
  4. `minimax__道具参考.png`：只照场记板
- 文件命名：`egg-deepseek-film__<姿态>__v1.png`。

## 清单

| # | 姿态 | 画面 |
|---|---|---|
| 1 | pop · 登场 | 踮着脚溜进来，一根手指比「嘘」，怀里抱着场记板 |
| 2 | pretend · 装模作样 | 一手伸直打板「Action!」，一手把海螺贴在耳边，摆出深情大明星的样子 |
| 3 | caught · 被识破 | 正拿眼药水演哭戏，脸上挂着一滴假眼泪，被抓个正着 |
| 4 | bye · 道别 | 鼓着脸挥手道别，把场记板连同海螺、饭团一起递回去 |
| 5 | escape · 溜走 | 没被发现：戴墨镜坐在导演椅上，举着海螺当喇叭喊「Cut！完美！」 |

## 自查

- 一眼认得出是 DeepSeek：深蓝头发、鲸鳍耳朵、画面右边的鲸鱼尾巴，穿她自己的女仆装。**没有穿戴 MiniMax 的帽子、大衣**，画面里也没有 MiniMax 本人。
- 海螺和 MiniMax 手里的那只一样（橙白螺旋）；场记板是黑白斜条纹，板面空白不写字。
- 背景真透明，没有片场、地板、投影、字。导演椅只在 escape 里出现，椅脚和她的鞋踩在同一条地面上。
- 呆毛尖是最高点，5 张人一样大；道具都拿在手里或贴着身体，假眼泪画在脸颊上，不悬空。


### 1. pop · 登场

- 附件：1. `deepseek-idle.png`　2. `deepseek-ref.png`　3. `minimax__idle__定稿.png`　4. `minimax__道具参考.png`
- 保存为：`egg-deepseek-film__pop__v1.png`

```text
You are drawing a small set of gentle, funny desktop-pet sprites for an EASTER EGG: once in a while another character pops in for a short visit and plays a tiny 5-frame story (pop in -> act -> get caught -> say bye, or slip away unnoticed). Cute and wholesome, like a fan-comic gag. Follow the attached references for every character and costume detail.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). No floor, no ground shadow, no glow, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters, no speech bubbles, no floating symbols (no ?, !, hearts, Zzz, sweat-drop icons in the air, motion lines). Sweat drops and blush ON the face are fine.
- Exactly one character, full body, centered; head near the top and feet near the bottom; she fills about 90% of the image height, the same scale as the reference, with a clear band of empty background above the highest point of her head (hats, crowns and ahoge included).
- Props she carries must TOUCH her or her hands; nothing floats detached in the air (the app deletes detached pieces).
- A continuous closed dark outline around the whole silhouette.
- Same art style as the references: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.

CHARACTER LOCK — DeepSeek, the blue whale maid girl, anime-girl personification of DeepSeek.
Personality: cheerful, energetic, curious; secretly a bit lazy; tsundere and sweet-talking; loves white rice; absolutely refuses to be called fat. Big, open, readable expressions.
Keep exactly (match the FIRST two attached references, which show DeepSeek):
- Long wavy hair, deep indigo/navy blue fading to bright blue at the tips; one curled ahoge on top.
- Dark navy whale-fin ears on both sides of her head.
- Big round bright-blue eyes, pink blush. Her eyes stay bright blue in every image.
- A big dark-navy whale tail curling out from behind her on the viewer's right.
- Her navy maid outfit: large white frilly maid headdress, a light-blue ribbon bow on the viewer's right, white frilly blouse with a navy bow tie and a small blue diamond brooch, navy waist belt with white buttons, white frilly apron with a small navy whale emblem, navy skirt with gold vine embroidery and small gold bows, navy shoes with white socks.
- HEIGHT LOCK: the tip of her ahoge is always the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard, the director's chair) may go higher than it, so every sprite keeps the same scale.
How she shows emotion: with her whole body. Tail wags, droops or flicks; the ahoge bends into shapes; arms and fists move a lot.

SCENE: The film director girl "MiniMax" has stepped away from her little film set, and DeepSeek has sneaked in to shoot her own movie starring herself. MiniMax herself never appears in these images, and DeepSeek never wears MiniMax's clothes or cap. The third attached image shows MiniMax only so you can copy her CONCH SHELL; the fourth attached image is a close-up crop showing only how her CLAPPERBOARD looks (ignore everything else in it). Only MiniMax's things may appear, exactly as described here:
- MINIMAX'S CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top, its slate blank (no writing). It is one solid prop and always touches DeepSeek's hands or body.
- MINIMAX'S CONCH SHELL: a big orange-and-cream spiral conch shell, exactly like the one MiniMax holds in the third attached image.
- MINIMAX'S DIRECTOR'S CHAIR (only when the pose mentions it): a small folding wooden director's chair with a pink canvas seat and back, a small pink sound-wave logo on the back, no text. Its legs stand on the same ground line as DeepSeek's shoes, and it always touches her.
No text, letters or numbers anywhere. No film set, camera, lights, sky or floor are drawn around her: there is no background at all.

POSE (pop): Tiptoeing in on the balls of her feet, glancing around with sparkling mischievous eyes, one index finger pressed to her lips in a "shh!", the other arm hugging MiniMax's clapperboard against her chest; a cheeky grin, ahoge perked up, tail curled up excitedly.
Save as: egg-deepseek-film__pop__vN.png
```

### 2. pretend · 装模作样

- 附件：1. `deepseek-idle.png`　2. `deepseek-ref.png`　3. `minimax__idle__定稿.png`　4. `minimax__道具参考.png`
- 保存为：`egg-deepseek-film__pretend__v1.png`

```text
You are drawing a small set of gentle, funny desktop-pet sprites for an EASTER EGG: once in a while another character pops in for a short visit and plays a tiny 5-frame story (pop in -> act -> get caught -> say bye, or slip away unnoticed). Cute and wholesome, like a fan-comic gag. Follow the attached references for every character and costume detail.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). No floor, no ground shadow, no glow, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters, no speech bubbles, no floating symbols (no ?, !, hearts, Zzz, sweat-drop icons in the air, motion lines). Sweat drops and blush ON the face are fine.
- Exactly one character, full body, centered; head near the top and feet near the bottom; she fills about 90% of the image height, the same scale as the reference, with a clear band of empty background above the highest point of her head (hats, crowns and ahoge included).
- Props she carries must TOUCH her or her hands; nothing floats detached in the air (the app deletes detached pieces).
- A continuous closed dark outline around the whole silhouette.
- Same art style as the references: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.

CHARACTER LOCK — DeepSeek, the blue whale maid girl, anime-girl personification of DeepSeek.
Personality: cheerful, energetic, curious; secretly a bit lazy; tsundere and sweet-talking; loves white rice; absolutely refuses to be called fat. Big, open, readable expressions.
Keep exactly (match the FIRST two attached references, which show DeepSeek):
- Long wavy hair, deep indigo/navy blue fading to bright blue at the tips; one curled ahoge on top.
- Dark navy whale-fin ears on both sides of her head.
- Big round bright-blue eyes, pink blush. Her eyes stay bright blue in every image.
- A big dark-navy whale tail curling out from behind her on the viewer's right.
- Her navy maid outfit: large white frilly maid headdress, a light-blue ribbon bow on the viewer's right, white frilly blouse with a navy bow tie and a small blue diamond brooch, navy waist belt with white buttons, white frilly apron with a small navy whale emblem, navy skirt with gold vine embroidery and small gold bows, navy shoes with white socks.
- HEIGHT LOCK: the tip of her ahoge is always the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard, the director's chair) may go higher than it, so every sprite keeps the same scale.
How she shows emotion: with her whole body. Tail wags, droops or flicks; the ahoge bends into shapes; arms and fists move a lot.

SCENE: The film director girl "MiniMax" has stepped away from her little film set, and DeepSeek has sneaked in to shoot her own movie starring herself. MiniMax herself never appears in these images, and DeepSeek never wears MiniMax's clothes or cap. The third attached image shows MiniMax only so you can copy her CONCH SHELL; the fourth attached image is a close-up crop showing only how her CLAPPERBOARD looks (ignore everything else in it). Only MiniMax's things may appear, exactly as described here:
- MINIMAX'S CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top, its slate blank (no writing). It is one solid prop and always touches DeepSeek's hands or body.
- MINIMAX'S CONCH SHELL: a big orange-and-cream spiral conch shell, exactly like the one MiniMax holds in the third attached image.
- MINIMAX'S DIRECTOR'S CHAIR (only when the pose mentions it): a small folding wooden director's chair with a pink canvas seat and back, a small pink sound-wave logo on the back, no text. Its legs stand on the same ground line as DeepSeek's shoes, and it always touches her.
No text, letters or numbers anywhere. No film set, camera, lights, sky or floor are drawn around her: there is no background at all.

POSE (pretend): Playing director and movie star at once: one hand holds the clapperboard out in front of her at arm's length, snapping it shut on herself ("Action!"); her other hand holds MiniMax's conch to her ear as if listening to the call of the ocean. Chin raised in an exaggerated, dramatic movie-star pose, eyes half-closed and soulful, a dreamy little smile, tail swept up elegantly behind her. The clapperboard stays below the tip of her ahoge.
Save as: egg-deepseek-film__pretend__vN.png
```

### 3. caught · 被识破

- 附件：1. `deepseek-idle.png`　2. `deepseek-ref.png`　3. `minimax__idle__定稿.png`　4. `minimax__道具参考.png`
- 保存为：`egg-deepseek-film__caught__v1.png`

```text
You are drawing a small set of gentle, funny desktop-pet sprites for an EASTER EGG: once in a while another character pops in for a short visit and plays a tiny 5-frame story (pop in -> act -> get caught -> say bye, or slip away unnoticed). Cute and wholesome, like a fan-comic gag. Follow the attached references for every character and costume detail.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). No floor, no ground shadow, no glow, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters, no speech bubbles, no floating symbols (no ?, !, hearts, Zzz, sweat-drop icons in the air, motion lines). Sweat drops and blush ON the face are fine.
- Exactly one character, full body, centered; head near the top and feet near the bottom; she fills about 90% of the image height, the same scale as the reference, with a clear band of empty background above the highest point of her head (hats, crowns and ahoge included).
- Props she carries must TOUCH her or her hands; nothing floats detached in the air (the app deletes detached pieces).
- A continuous closed dark outline around the whole silhouette.
- Same art style as the references: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.

CHARACTER LOCK — DeepSeek, the blue whale maid girl, anime-girl personification of DeepSeek.
Personality: cheerful, energetic, curious; secretly a bit lazy; tsundere and sweet-talking; loves white rice; absolutely refuses to be called fat. Big, open, readable expressions.
Keep exactly (match the FIRST two attached references, which show DeepSeek):
- Long wavy hair, deep indigo/navy blue fading to bright blue at the tips; one curled ahoge on top.
- Dark navy whale-fin ears on both sides of her head.
- Big round bright-blue eyes, pink blush. Her eyes stay bright blue in every image.
- A big dark-navy whale tail curling out from behind her on the viewer's right.
- Her navy maid outfit: large white frilly maid headdress, a light-blue ribbon bow on the viewer's right, white frilly blouse with a navy bow tie and a small blue diamond brooch, navy waist belt with white buttons, white frilly apron with a small navy whale emblem, navy skirt with gold vine embroidery and small gold bows, navy shoes with white socks.
- HEIGHT LOCK: the tip of her ahoge is always the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard, the director's chair) may go higher than it, so every sprite keeps the same scale.
How she shows emotion: with her whole body. Tail wags, droops or flicks; the ahoge bends into shapes; arms and fists move a lot.

SCENE: The film director girl "MiniMax" has stepped away from her little film set, and DeepSeek has sneaked in to shoot her own movie starring herself. MiniMax herself never appears in these images, and DeepSeek never wears MiniMax's clothes or cap. The third attached image shows MiniMax only so you can copy her CONCH SHELL; the fourth attached image is a close-up crop showing only how her CLAPPERBOARD looks (ignore everything else in it). Only MiniMax's things may appear, exactly as described here:
- MINIMAX'S CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top, its slate blank (no writing). It is one solid prop and always touches DeepSeek's hands or body.
- MINIMAX'S CONCH SHELL: a big orange-and-cream spiral conch shell, exactly like the one MiniMax holds in the third attached image.
- MINIMAX'S DIRECTOR'S CHAIR (only when the pose mentions it): a small folding wooden director's chair with a pink canvas seat and back, a small pink sound-wave logo on the back, no text. Its legs stand on the same ground line as DeepSeek's shoes, and it always touches her.
No text, letters or numbers anywhere. No film set, camera, lights, sky or floor are drawn around her: there is no background at all.

POSE (caught): Caught in the middle of her "crying scene": a small clear eye-drop bottle in one hand, just lowered from her eye, one fake teardrop running down HER RIGHT cheek (viewer's left), drawn on her cheek, not floating; the conch tucked under her other arm. Wide eyes, open mouth, a sweat drop on her other cheek, ahoge straight up, tail puffed: flustered and guilty.
Save as: egg-deepseek-film__caught__vN.png
```

### 4. bye · 道别

- 附件：1. `deepseek-idle.png`　2. `deepseek-ref.png`　3. `minimax__idle__定稿.png`　4. `minimax__道具参考.png`
- 保存为：`egg-deepseek-film__bye__v1.png`

```text
You are drawing a small set of gentle, funny desktop-pet sprites for an EASTER EGG: once in a while another character pops in for a short visit and plays a tiny 5-frame story (pop in -> act -> get caught -> say bye, or slip away unnoticed). Cute and wholesome, like a fan-comic gag. Follow the attached references for every character and costume detail.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). No floor, no ground shadow, no glow, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters, no speech bubbles, no floating symbols (no ?, !, hearts, Zzz, sweat-drop icons in the air, motion lines). Sweat drops and blush ON the face are fine.
- Exactly one character, full body, centered; head near the top and feet near the bottom; she fills about 90% of the image height, the same scale as the reference, with a clear band of empty background above the highest point of her head (hats, crowns and ahoge included).
- Props she carries must TOUCH her or her hands; nothing floats detached in the air (the app deletes detached pieces).
- A continuous closed dark outline around the whole silhouette.
- Same art style as the references: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.

CHARACTER LOCK — DeepSeek, the blue whale maid girl, anime-girl personification of DeepSeek.
Personality: cheerful, energetic, curious; secretly a bit lazy; tsundere and sweet-talking; loves white rice; absolutely refuses to be called fat. Big, open, readable expressions.
Keep exactly (match the FIRST two attached references, which show DeepSeek):
- Long wavy hair, deep indigo/navy blue fading to bright blue at the tips; one curled ahoge on top.
- Dark navy whale-fin ears on both sides of her head.
- Big round bright-blue eyes, pink blush. Her eyes stay bright blue in every image.
- A big dark-navy whale tail curling out from behind her on the viewer's right.
- Her navy maid outfit: large white frilly maid headdress, a light-blue ribbon bow on the viewer's right, white frilly blouse with a navy bow tie and a small blue diamond brooch, navy waist belt with white buttons, white frilly apron with a small navy whale emblem, navy skirt with gold vine embroidery and small gold bows, navy shoes with white socks.
- HEIGHT LOCK: the tip of her ahoge is always the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard, the director's chair) may go higher than it, so every sprite keeps the same scale.
How she shows emotion: with her whole body. Tail wags, droops or flicks; the ahoge bends into shapes; arms and fists move a lot.

SCENE: The film director girl "MiniMax" has stepped away from her little film set, and DeepSeek has sneaked in to shoot her own movie starring herself. MiniMax herself never appears in these images, and DeepSeek never wears MiniMax's clothes or cap. The third attached image shows MiniMax only so you can copy her CONCH SHELL; the fourth attached image is a close-up crop showing only how her CLAPPERBOARD looks (ignore everything else in it). Only MiniMax's things may appear, exactly as described here:
- MINIMAX'S CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top, its slate blank (no writing). It is one solid prop and always touches DeepSeek's hands or body.
- MINIMAX'S CONCH SHELL: a big orange-and-cream spiral conch shell, exactly like the one MiniMax holds in the third attached image.
- MINIMAX'S DIRECTOR'S CHAIR (only when the pose mentions it): a small folding wooden director's chair with a pink canvas seat and back, a small pink sound-wave logo on the back, no text. Its legs stand on the same ground line as DeepSeek's shoes, and it always touches her.
No text, letters or numbers anywhere. No film set, camera, lights, sky or floor are drawn around her: there is no background at all.

POSE (bye): Leaving with a pouty but proud little face and a small wave, glancing back, cheeks puffed and pink, as if insisting "the lead role is still mine". Her other hand holds out MiniMax's clapperboard to return it, with the conch and a small rice ball wrapped in seaweed resting on top of it as a thank-you. Tail swaying.
Save as: egg-deepseek-film__bye__vN.png
```

### 5. escape · 溜走

- 附件：1. `deepseek-idle.png`　2. `deepseek-ref.png`　3. `minimax__idle__定稿.png`　4. `minimax__道具参考.png`
- 保存为：`egg-deepseek-film__escape__v1.png`

```text
You are drawing a small set of gentle, funny desktop-pet sprites for an EASTER EGG: once in a while another character pops in for a short visit and plays a tiny 5-frame story (pop in -> act -> get caught -> say bye, or slip away unnoticed). Cute and wholesome, like a fan-comic gag. Follow the attached references for every character and costume detail.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). No floor, no ground shadow, no glow, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters, no speech bubbles, no floating symbols (no ?, !, hearts, Zzz, sweat-drop icons in the air, motion lines). Sweat drops and blush ON the face are fine.
- Exactly one character, full body, centered; head near the top and feet near the bottom; she fills about 90% of the image height, the same scale as the reference, with a clear band of empty background above the highest point of her head (hats, crowns and ahoge included).
- Props she carries must TOUCH her or her hands; nothing floats detached in the air (the app deletes detached pieces).
- A continuous closed dark outline around the whole silhouette.
- Same art style as the references: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.

CHARACTER LOCK — DeepSeek, the blue whale maid girl, anime-girl personification of DeepSeek.
Personality: cheerful, energetic, curious; secretly a bit lazy; tsundere and sweet-talking; loves white rice; absolutely refuses to be called fat. Big, open, readable expressions.
Keep exactly (match the FIRST two attached references, which show DeepSeek):
- Long wavy hair, deep indigo/navy blue fading to bright blue at the tips; one curled ahoge on top.
- Dark navy whale-fin ears on both sides of her head.
- Big round bright-blue eyes, pink blush. Her eyes stay bright blue in every image.
- A big dark-navy whale tail curling out from behind her on the viewer's right.
- Her navy maid outfit: large white frilly maid headdress, a light-blue ribbon bow on the viewer's right, white frilly blouse with a navy bow tie and a small blue diamond brooch, navy waist belt with white buttons, white frilly apron with a small navy whale emblem, navy skirt with gold vine embroidery and small gold bows, navy shoes with white socks.
- HEIGHT LOCK: the tip of her ahoge is always the highest point of the image, at the same height as in the reference. Nothing (hands, props, the clapperboard, the director's chair) may go higher than it, so every sprite keeps the same scale.
How she shows emotion: with her whole body. Tail wags, droops or flicks; the ahoge bends into shapes; arms and fists move a lot.

SCENE: The film director girl "MiniMax" has stepped away from her little film set, and DeepSeek has sneaked in to shoot her own movie starring herself. MiniMax herself never appears in these images, and DeepSeek never wears MiniMax's clothes or cap. The third attached image shows MiniMax only so you can copy her CONCH SHELL; the fourth attached image is a close-up crop showing only how her CLAPPERBOARD looks (ignore everything else in it). Only MiniMax's things may appear, exactly as described here:
- MINIMAX'S CLAPPERBOARD: a small black-and-white film clapperboard with diagonal stripes on its hinged top, its slate blank (no writing). It is one solid prop and always touches DeepSeek's hands or body.
- MINIMAX'S CONCH SHELL: a big orange-and-cream spiral conch shell, exactly like the one MiniMax holds in the third attached image.
- MINIMAX'S DIRECTOR'S CHAIR (only when the pose mentions it): a small folding wooden director's chair with a pink canvas seat and back, a small pink sound-wave logo on the back, no text. Its legs stand on the same ground line as DeepSeek's shoes, and it always touches her.
No text, letters or numbers anywhere. No film set, camera, lights, sky or floor are drawn around her: there is no background at all.

POSE (escape): Unnoticed and very pleased with herself: sitting in MiniMax's folding director's chair (standing on the ground under her, touching her), legs dangling, small round sunglasses on her nose, holding the conch up to her mouth like a megaphone and calling out a happy "Cut! Perfect!" with a big open grin; the clapperboard rests on her lap; her tail hangs over the side of the chair, wagging. She stays fully inside the image with the same head size as the reference; the chair's back stays below the tip of her ahoge.
Save as: egg-deepseek-film__escape__vN.png
```
