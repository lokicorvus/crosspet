# Gemini · reset · 额度重置了

- 保存到：`art/任务/2026-12-19-Gemini-重置提醒/成品/gemini__reset__vN.png`：N 换成下一个没用过的数字（还没有就是 v1，已经有 v1、v2 就存 v3）。**每画一次都存新的一版，不要覆盖、删除、挪走旧的**（PNG，透明背景，生图时开 `transparent_background: true`）
- 附件（按顺序附上）：
  1. `characters/gemini/idle.webp`（设计参考）
  2. `docs/prompts/ref-gemini.webp`（设计参考）
  3. `characters/gemini/portrait.webp`（设计参考）

## 提示词

```text
You are drawing desktop-pet sprites for an existing chibi character. The attached images are the ONLY design reference.

FORMAT RULES (every image):
- Real transparent background (generate with transparent_background: true). Nothing else: no floor, no cast shadow, no glow, no vignette, no frame. Keep complete, clean edges. If an attached reference image has a plain white background, that is only because it was made before transparent output was available: do NOT copy the white background.
- No text, no letters, no speech bubbles, no symbols (no ?, !, hearts, music notes, Zzz, sparkles, sweat-drop icons floating in the air). The app draws all effects itself.
- Exactly one character, full body, standing, centered, facing the viewer like the reference. Head near the top and feet near the bottom; she fills about 90% of the image height, the same scale and position as the reference.
- A continuous, closed dark outline around the whole silhouette (hair, horns, ears, wings and tail included), so the edges stay clean against any background.
- Same art style as the reference: clean lineart, flat two-tone cel shading, soft palette, chibi about 2.5 heads tall, big head, round soft shapes.
- Square image, 1024x1024 or larger. One image per file, saved under the exact path given.
- Change ONLY the expression, the arms/hands, and small props. Hair, accessories, outfit, colors and body features stay exactly as in the reference.

CHARACTER LOCK — Gemini, the starry cat girl, anime-girl personification of Gemini (Google).
Personality: bright, playful, mischievous, curious and quick; a little smug (the ":3" cat smile); the "twin" theme shows as two-sided moods, from teasing to sweet.
Keep exactly:
- Long voluminous wavy hair, blue-violet at the top fading to pink-magenta at the tips; one curled ahoge; two small side buns.
- Blue-violet cat ears with pink inner fur and white fluff.
- Heterochromia: HER RIGHT eye (viewer's left) is pink-magenta, HER LEFT eye (viewer's right) is amber-gold. Keep this exactly.
- A large iridescent four-pointed star hairclip with gold rim on her left side (viewer's right) with small dangling star charms; small star earrings.
- Navy crop-top with a high collar and star gems, white off-shoulder sleeves with navy cuffs, a violet sash, a navy skirt over a white frilly petticoat, iridescent four-pointed star charms hanging from the outfit, white leg warmers, navy-violet platform shoes.
- A fluffy blue-violet cat tail on the viewer's right.
How she shows emotion: cat body language. Ears perk up or flatten, tail puffs, curls or swishes; cat-like poses (paw hands, stretching like a cat). The ":3" smile is her default.

POSE (reset): Her treats have just been refilled: she hugs a small round clear glass jar with a navy lid against her chest with both paw-hands, the jar filled to the brim with little iridescent star candies, every star inside the jar. Chin tucked just above the lid (the jar never covers her face), both eyes open and sparkling with delight, mouth open in a happy ":3" cat grin, light blush, ears perked straight up, tail raised high with its tip curled into a hook. The jar is about as wide as her waist and holds no text.
Save as: gemini__reset__vN.png
```
