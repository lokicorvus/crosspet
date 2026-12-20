# Gemini 皮肤「反重力」：定妆 idle

> **2026-12-06 改方向**：v1（原版 Gemini 换衣服）效果不满意，改成**以「Gemini 4 Carbon」的 Q 版图为基础**，发型、眼睛、耳机猫耳都照它。**作者选定了一版底稿（2026-12-09），现在用文末「定稿第二次」那段**，前面几版都作废。

皮肤 id：`gemini-antigravity`（名字可以再改）

## 设计

**我们的 Gemini 穿上「Gemini 4 Carbon」那套衣服，配色按 Antigravity 的图标来。**

- **人不变**：脸、异色瞳（画面左边粉、右边金）、蓝紫到品红的长卷发、呆毛、两个侧发髻、真的猫耳、猫尾、四角星发夹都是现在的 Gemini。
- **衣服照设定图换**：白色宽松连帽外套、蓝色背带挂星星、大蓝领结、白色百褶裙、白色堆堆袜、厚底运动鞋，再加一副白色耳机。
- **配色照 Antigravity 图标**：图标是白底上一道拱形，大部分是亮蓝色（约 `#3A8EF2`），拱顶渐变成绿、黄、橙、红。对应到衣服上：
  - **白色**当底色，**亮蓝**当主色（条纹、背带、领结、蝴蝶结、裙摆、鞋底）。
  - **渐变**只用在几个小亮点上：领结下的四角星吊坠、耳机两边的星星，都做成从蓝、绿到黄、橙、红的渐变，和图标的拱顶一样。
  - 设定图本来就是白、蓝加彩虹星星，所以主要是把蓝色调成图标那种更亮更正的蓝，彩虹改成图标的渐变顺序。

和设定图不一样的地方：

| 设定图 | 这套皮肤 | 原因 |
|---|---|---|
| 猫耳造型的耳机 | 普通的白色耳机，头带从两只真猫耳中间穿过 | Gemini 自己有猫耳，再加耳机猫耳就是四只耳朵 |
| 浅蓝色长发、双马尾 | Gemini 自己的蓝紫到品红长卷发、两个侧发髻；侧发髻上系设定图那种蓝蝴蝶结 | 认得出是 Gemini |
| 彩虹星空眼 | Gemini 的异色瞳 | 同上 |
| 双子座发夹 | Gemini 的四角星发夹 | 同上 |
| 鞋上的「G」标 | 换成一颗小的渐变四角星 | 不画字母和商标 |
| 左下角的眼睛特写框、文字 | 不画 | 那是设定说明，不是衣服 |

**致谢**：服装设计参考来自「谷歌gemini吧」的「Gemini 4 Carbon」设定图（作者同意非商用使用）。导入时写进 README 致谢和 `characters/LICENSE.md`。

## 附件（按顺序，顺序不能反）

1. `gemini-idle.png`：原版 Gemini 的待机图，**底图**。脸、头发、猫耳、猫尾、身材比例、大小和位置、画法都照它。
2. `反重力Gemini-服装设定.jpg`：「Gemini 4 Carbon」的全身设定图，**只看衣服**。它的脸、发型、眼睛、比例都不照。

> 为什么拿原版 Gemini 当底图：之前 MiniMax 定妆时试过，让模型从别的设定图重新画，比例很容易歪；在已有的 Q 版上「换衣服」，比例和画风都能从底图继承下来。

参数：编辑接口，`background: "transparent"`、`output_format: "png"`、`size: "1024x1024"`、最高质量，`n = 1`，只画 1 版。

保存为：`gemini-antigravity__idle__v1.png`

## 提示词

```text
This is an EDIT of the FIRST attached image, the original Gemini desktop-pet sprite. Keep her exactly as she is drawn there: the same face, the same eyes, the same hair, cat ears, cat tail, the same chibi body proportions, the same size and position, the same pose and the same drawing style (thin soft dark-violet lineart, soft cel shading, glossy hair). Only REPLACE HER OUTFIT with the outfit from the SECOND attached image, recolored as described below.

The SECOND attached image is a full-body outfit design sheet of a different-looking girl. Take ONLY her clothes and accessories from it. Do NOT copy its face, its eyes, its light-blue hair, its twin tails, its body proportions, its cat-ear headphones, its Gemini-symbol hairclip, the "G" logos, the eye close-up box or any text.

KEEP FROM THE FIRST IMAGE (do not change):
- Long voluminous wavy hair, blue-violet at the top fading to pink-magenta at the tips; one curled ahoge; two small side buns.
- Her real blue-violet cat ears with pink inner fur and white fluff.
- Heterochromia: HER RIGHT eye (viewer's left) is pink-magenta, HER LEFT eye (viewer's right) is amber-gold.
- Her large iridescent gold-rimmed four-pointed star hairclip on HER LEFT side (viewer's right) with its small dangling star charms.
- Her fluffy blue-violet cat tail on the viewer's right.
- Her face and the ":3" cat smile, both eyes fully open (this image is the base for the blink frame).
- Her chibi proportions: big head, short body, short arms and legs. Do not make her taller or slimmer.

NEW OUTFIT (from the second image):
- White headphones worn on her head: the white headband goes over the top of her head BETWEEN her two real cat ears (the cat ears stay fully visible and are the only ears on top), and round white ear cups sit at the sides of her head over her hair. Each ear cup has a small four-pointed star in the gradient described below. No cat-ear shapes on the headphones.
- A bright blue ribbon bow tied on each of her two side buns.
- An oversized white hooded jacket worn open, with a bright blue hood lining, a bright blue stripe down each sleeve, puffy sleeves with ribbed white cuffs that cover her hands up to the fingers, and two front pockets each decorated with a bright blue bow.
- Under it a white collared shirt with small white buttons and a big bright blue bow at the collar, with a glossy four-pointed star pendant hanging from the bow.
- Two bright blue straps (like suspender straps) down the front of the jacket, each with a silver buckle and a short silver chain holding a small cyan crystal four-pointed star.
- A white pleated skirt with a light-blue stripe and a bright blue hem.
- Slouchy white leg warmers with a bright blue buckle strap at the top and a small cyan star charm.
- Chunky white sneakers with bright blue soles and blue laces; on each sneaker a small gradient four-pointed star instead of any logo.

COLORS (the color scheme of the Antigravity app icon: a bright blue arch on white whose top blends into green, yellow, orange and red):
- White is the base color of the outfit.
- One bright, clear azure blue (about #3A8EF2) for all the blue parts: hood lining, sleeve stripes, bows, straps, skirt hem, sneaker soles and laces.
- The gradient accent appears ONLY on the small four-pointed stars (the pendant under her collar bow, the stars on the headphone cups and on the sneakers): each star blends from blue at the bottom through green and yellow to orange and red at the top point, glossy like enamel.
- No navy, no gold except her own star hairclip rim. Her hair keeps its own blue-violet to pink-magenta colors.

FORMAT: real transparent background (transparent_background: true); no floor, no shadow, no glow, no frame. No text, letters or logos anywhere. Nothing floats in the air: every charm hangs from her clothes. Exactly one character, full body, centered, facing the viewer; she fills about 90% of the image height with a clear transparent margin on all four sides, the tip of her ahoge is the highest point. A continuous, closed thin dark outline around the whole silhouette. Square image, 1024x1024 or larger.

Save as: gemini-antigravity__idle__v1.png
```

## 画好后看

- 是不是还是**我们的 Gemini**：发色、异色瞳（画面左边粉、右边金）、猫耳、猫尾、星星发夹都在，脸没变。
- 比例和原版 Gemini 一样，没有变高变瘦。拿 `gemini-idle.png` 并排比。
- 耳机头带从两只猫耳中间过，耳机上没有多出一对猫耳。
- 衣服认得出是设定图那套：白色连帽外套、蓝条纹、背带挂星星、大蓝领结、白色百褶裙、堆堆袜、厚底鞋。
- 蓝色是图标那种亮蓝，不是藏青；渐变只在几颗小星星上。
- 没有字母、没有「G」标；四边留了空。

---

## 眨眼帧（定妆确认以后再画）

附件：选定的定妆图。参数同上，保存为 `gemini-antigravity__idle-blink__v1.png`。

```text
BLINK FRAME: this image is an EDIT of the attached base image. Change ONLY the eyes to softly closed in a happy curve (her ":3" smile stays). Everything else (pose, scale, position, hair, ears, headphones, outfit, colors, mouth, tail, every charm) must stay pixel-identical, because the app swaps this frame in for a split second to make her blink. Real transparent background (transparent_background: true).

Save as: gemini-antigravity__idle-blink__v1.png
```

---

## v2：以 Q 版图为基础（作废）

> v1 是在原版 Gemini 上只换衣服，作者不满意。v2 改成**整个人照「Gemini 4 Carbon」的 Q 版图来画**：浅蓝长发、双马尾、蓝眼睛、猫耳耳机、白色猫尾、画法和配色都照它，配色本来就是白、亮蓝加彩虹星星，和 Antigravity 图标对得上。
> 那张 Q 版图是趴着生气的动作，看不到全身，所以另附两张：原版 Gemini 的待机图只当**比例尺和站姿**（不照她的长相），全身设定图只补**被挡住的衣服细节**。

附件（按顺序，顺序不能反）：
1. `反重力Gemini-参考Q版.jpg`：**主参考**。长相、发型、眼睛、耳机、猫尾、画法、配色都照它。
2. `gemini-idle.png`：原版 Gemini 待机图，**只当比例尺和站姿**：头多大、身子多短、在画面里多大、怎么站。她的脸、头发、衣服、颜色都不照。
3. `反重力Gemini-服装设定.jpg`：全身设定图，**只补衣服细节**（外套口袋、背带、裙子、袜套、鞋）。它的脸和比例不照。

参数同上，只画 1 版，保存为 `gemini-antigravity__idle__v2.png`

```text
Draw the official idle desktop-pet sprite of a chibi character. Three images are attached, and they have DIFFERENT jobs:
- Attached image 1 is the MAIN REFERENCE: a chibi of this exact girl. Copy her look and drawing style from it: her face, big blue eyes, light-blue hair with lavender tips, curled ahoge, long twin tails tied with bright blue bows, the white cat-ear headphones (white cat-ear shells with blue inner panels and white stars; round white ear cups with a rainbow four-pointed star), her white cat tail with a blue outline, the clean blue lineart, the soft pastel coloring and the white-and-bright-blue palette. Ignore its pose (crawling), the anger puff, the motion lines and the floor shadow.
- Attached image 2 is a sprite of a DIFFERENT character from the same set of desktop pets. Use it ONLY as a ruler for the chibi PROPORTIONS, the SCALE in the frame and the standing pose: how big the head is, how short the body, arms and legs are, how much of the image height she fills, the calm front-facing stance. Copy NOTHING else from it: not its face, hair, ears, eyes, outfit or colors.
- Attached image 3 is a full-body outfit design sheet of the same girl in adult proportions. Use it ONLY for outfit details that image 1 does not show (the jacket's front pockets with blue bows, the straps, the skirt, the leg warmers and the shoes). Ignore its proportions, its eye close-up box, its text and the "G" logos.

CHARACTER — Gemini in her "Antigravity" look (an alternate skin of Gemini, the starry cat girl): bright, playful, mischievous and a little smug; her default face is the ":3" cat smile.
- Light-blue long hair fading to soft lavender at the tips, side bangs, one big curled ahoge, long twin tails each tied with a bright blue ribbon bow.
- Big round blue eyes with soft highlights, light pink blush.
- White cat-ear headphones: a white headband with white cat-ear shapes on top (bright blue inner panels with a small white four-pointed star), round white ear cups with a glossy rainbow four-pointed star.
- An oversized white hooded jacket with bright blue stripes down the sleeves and a bright blue hood lining, puffy sleeves with ribbed cuffs, two front pockets each with a bright blue bow.
- A white collared shirt with a bright blue bow at the collar and a small rainbow four-pointed star pendant.
- Two bright blue straps down the front with silver buckles and short silver chains holding small cyan crystal four-pointed stars.
- A white pleated skirt with a light-blue stripe and a bright blue hem, a small blue bow and a cyan star charm at one side.
- Slouchy white leg warmers with a bright blue band and a small blue star; chunky white sneakers with bright blue soles and laces, a small rainbow four-pointed star on each instead of any logo.
- A white cat tail with a bright blue outline, curling up on the viewer's right.
Colors: white as the base, one bright clear azure blue (about #3A8EF2) for stripes, bows, straps, hems and soles; the rainbow appears only on the small four-pointed stars. No navy, no other strong colors.

PROPORTIONS: follow image 2, not image 3. Big round head with the chin at about 45% of her total height, a short soft body, short stubby arms with the hands half hidden in the sleeves, short legs. The twin tails reach about her knees.

POSE (idle, the base image for the whole skin): standing calmly facing the viewer like image 2, feet together, both hands loosely in front of her in the long sleeves, head upright with a tiny tilt. BOTH EYES FULLY OPEN, looking at the viewer (this image is the base for the blink frame). A soft ":3" cat smile, light blush. Tail curling up on the viewer's right.

FORMAT: real transparent background (transparent_background: true); no floor, no shadow, no glow, no frame. No text, letters, logos or effect symbols (no anger puff, no motion lines). Nothing floats in the air. Exactly one character, full body, centered; she fills about 90% of the image height with a clear transparent margin on all four sides; the tip of her ahoge is the highest point. A continuous, closed outline around the whole silhouette. Square image, 1024x1024 or larger.

Save as: gemini-antigravity__idle__v2.png
```

画好后看：长相和画风像 Q 版图（浅蓝头发、蓝眼睛、猫耳耳机、白猫尾）；比例和原版 Gemini 并排一样大、一样矮；衣服细节和设定图对得上；没有字和「G」标、没有生气符号；四边留了空。

---

## v3：在 v2 上改画法（作废）

> **v2 的检查（2026-12-06）**：比例和大小都对（宽高比 0.83，家族 0.8–0.9），设计也照着 Q 版图画出来了。但**画风和其他桌宠完全不是一家**，因为它太忠实于那张同人 Q 版的淡彩画风：
> - 颜色太淡：大片浅蓝加白，发白发虚。家族的颜色都饱和、对比清楚。
> - 线条是蓝色粗描边。家族是深色细线，头发有一条条亮面高光和深一层的阴影。
> - 眼睛又大又平，没有层次，像娃娃。家族的眼睛是上深下浅的渐变瞳孔，有清楚的黑瞳孔和亮点，上眼线是一条细黑线。
> - 姿势左右完全对称，很僵。
>
> v3 在 v2 上**只改画法**：造型、比例、大小一律不动。原版 Gemini 的待机图当**画风样板**。

附件（按顺序，顺序不能反）：
1. `gemini-antigravity__idle__v2.png`：**底图**，造型、比例、大小、位置都照它
2. `gemini-idle.png`：原版 Gemini，**只当画风样板**（线条、上色、头发高光、眼睛画法），她的长相、发色、衣服都不照

参数同上，只画 1 版，保存为 `gemini-antigravity__idle__v3.png`

```text
EDIT the FIRST attached image. Keep its character design, proportions, size and position exactly: the same light-blue twin-tailed hair with blue bows, curled ahoge, white cat-ear headphones with rainbow stars, white hooded jacket with blue stripes and pocket bows, blue collar bow with the rainbow star pendant, blue straps with cyan star charms, white pleated skirt with blue hem, white leg warmers, white-and-blue sneakers, white cat tail. The same head size, body size, short legs and framing.

Change ONLY the DRAWING STYLE, so she looks like she was drawn by the same artist as the SECOND attached image (another sprite from the same set of desktop pets). Use the second image ONLY as a style sample: do NOT copy its face shape changes, its purple hair, its cat ears, its eye colors or its outfit.

STYLE to copy from the second image:
- Lineart: thin, crisp, DARK lines (deep navy-violet, not bright blue), slightly thicker on the outer silhouette, fine lines inside. No thick bright-blue outlines.
- Coloring: rich, saturated colors with clear contrast and a deeper shadow layer. Her hair becomes a clearer, more saturated sky blue with deeper periwinkle-blue shadows, fading to lavender at the tips; glossy hair with distinct bright highlight bands, like the second image's hair. The white jacket, shirt and leg warmers get soft cool blue-grey shading so they are not flat; the blue parts become a strong, saturated azure blue (about #3A8EF2) with darker blue shading.
- Eyes: the same eye size and position as now, but drawn like the second image's eyes: curved upper lids with a thin dark upper lash line, irises with a gradient from deep blue at the top to bright light blue at the bottom, clearly visible dark pupils, one big white highlight plus one small highlight, a little sparkle. Not flat, not blank.
- Small details get crisp little highlights: the rainbow stars glossy like enamel, the cyan crystal stars faceted, the silver buckles and chains shiny.
- A little life in the pose: tilt her head very slightly, and let her two sleeve-covered hands rest a bit differently (one slightly higher than the other), like the relaxed stance of the second image. Feet stay where they are.

KEEP: both eyes fully open looking at the viewer (this image is the base for the blink frame), the ":3" cat smile and light blush, transparent background (transparent_background: true), no floor, no shadow, no text, no logos, nothing floating, the same clear margin on all four sides, the tip of her ahoge as the highest point. Square image, 1024x1024 or larger.

Save as: gemini-antigravity__idle__v3.png
```

画好后看：和原版 Gemini、豆包、Claude 缩到一样高并排，线条、颜色深浅、头发高光、眼睛画法像一家；造型和比例和 v2 一样；没有变成紫头发、没有长出 Gemini 的真猫耳。

---

## v5：在 v4 上改头发和衣服的画法（作废）

> **v4 的检查（2026-12-08）**：作者自己调出来的一版，水手领加蓝裙子，造型以它为准。和原版 Gemini、千问、Kimi 等缩到一样高并排比：
> - **比例、脸不用动**：宽高比 0.84（家族多在 0.8–0.96）；眼睛、嘴、腮红和千问、Kimi 几乎是同一种画法。
> - **头发**：像喷枪喷的，从蓝一路糊到近白，刘海和脸糊在一起。家族是一个实的底色，加边缘清楚的阴影和亮面。
> - **衣服**：大块平涂，没有花边和刺绣。家族衣服上都有细密的小装饰，还有一块压得住的深色；这张深色只占 6%，原版 Gemini、千问、Kimi 在 16%–18%。
> - **看不出是 Gemini**：尾巴和星星发夹都没了，和千问、Kimi 这两只蓝白系的排在一起容易认混。
>
> 试过用程序只加深颜色，没用：会变得刺眼，画法还是不像。所以要重画头发和衣服。

附件（按顺序，顺序不能反）：
1. `gemini-antigravity__idle__v4.png`：**底图**，脸、比例、姿势、造型都照它
2. `gemini-idle.png`：原版 Gemini，**只看头发和衣服的画法，以及尾巴、星星发夹的样子**

参数同上，`background: "transparent"`，只画 1 版，保存为 `gemini-antigravity__idle__v5.png`

```text
EDIT the FIRST attached image. It is a chibi desktop-pet sprite whose hair and clothes are painted too softly and plainly for the set she belongs to. The SECOND attached image is a finished sprite from that set.

KEEP from the first image, unchanged: her face (eye shape, eye size, blue-violet eyes, open smile, blush), head size, body proportions, pose, hairstyle (long wavy twin tails, bangs, curled ahoge), and the outfit design (white cat-ear headphones, blue hair bows, white sailor-collar blouse, blue collar bow with rainbow star, blue suspender skirt with white stripes, white frilled petticoat, cyan star charms, blue shoes).

REDRAW the hair and the clothes in the technique of the second image. Take only its technique, not its purple hair color, cat ears, eye colors or outfit.

1. HAIR: solid cel-shaded hair instead of airbrushed gradients.
- Bangs, crown, ahoge and the upper two thirds of the twin tails are one solid medium azure blue. The bangs stay blue to their tips, so they stand out clearly against her face.
- Only the last third of the twin tails changes to a clear medium lavender. No hair is white or nearly white.
- Shadows are one step darker blue with crisp edges; highlights are a few small sharp light-blue shapes. The inner hair behind her neck is deep blue.
- Hair is drawn in well-defined locks with thin dark navy-violet lines.

2. CLOTHES: richer small details and a dark anchor color.
- The hair bows, collar bow, waistband and shoes become deep royal navy with bright azure (#3A8EF2) edging. The skirt stays bright azure, with navy shadows inside the pleats.
- Add fine trim: a thin silver line along the sailor collar, cuffs and skirt stripes; a row of small silver four-pointed star embroidery above the skirt hem; a thin silver chain with two tiny star charms across the front of the skirt; narrow lace on the petticoat edge.
- White fabric gets crisp pale blue-grey shadow shapes.

3. HEADPHONES: the same design, with a slimmer headband and cups and crisp cel shading. The blue inside the ears is a flat bright blue, without glow.

4. GEMINI'S OWN FEATURES, so she is recognizable:
- Add the second image's fluffy cat tail, recolored azure blue with a lavender tip, coming from behind her skirt on the viewer's right, in front of the twin tail.
- Add the second image's gold-rimmed iridescent four-pointed star hairclip, at about half its size, in her bangs on the viewer's right, below the headband.

LINES: thin dark navy-violet lines everywhere, the same weight as the second image; no white border around the figure.

FORMAT: real transparent background; no floor, shadow or glow. No text or logos. Nothing floats apart from her. Full body, centered, about 90% of the image height, with a clear margin on all four sides; the ahoge tip is the highest point. Both eyes fully open, looking at the viewer. Square image, 1024x1024.

Save as: gemini-antigravity__idle__v5.png
```

画好后看：
- 刘海是实的蓝色，和脸分得开；头发没有发白的地方。
- 脸、比例、姿势和 v4 一样。
- 和原版 Gemini、千问、Kimi 并排像一家，又认得出是 Gemini（尾巴、星星发夹）。
- 背景是真透明。

---

## 定稿第一次：把身体转回来（作废）

> 作者 2026-12-09 选定 `gemini-antigravity__idle__选定底稿.png`：浅蓝双马尾、猫耳耳机、水手领蓝裙子、举着小拳头张嘴笑。长相、画风、表情、衣服都定了，**只剩一个问题：身体侧得太多**（上身和裙子明显朝画面左边转）。要转回来，但**不是完全正面**：和其他桌宠的待机图一样，身体基本朝前，只带一点自然的角度，不僵。
> 另外两处小问题顺便修：底稿是白底，要输出真透明；人只占画面高度的 84%，放大到 90% 左右。

附件：只附 1 张，`gemini-antigravity__idle__选定底稿.png`。

参数同上（编辑接口，`background: "transparent"`，1024×1024，最高质量，`n = 1`），只画 1 版，保存为 `gemini-antigravity__idle__vN.png`（N 用下一个没用过的数字）。

```text
EDIT the attached image. It is the approved chibi desktop-pet sprite. Keep EVERYTHING exactly as it is: her face, eyes, open smile, eyebrows, blush, hair color, the twin tails and blue bows, the curled ahoge, the white cat-ear headphones with rainbow stars, the sailor-collar blouse, the blue collar bow with the rainbow star, the blue suspender skirt with white stripes and cyan star charms, the frilled petticoat, the striped socks, the navy shoes, both little fists raised at her chest, her head size, body proportions, line style and coloring.

Change ONLY how much her body is turned: right now her torso, skirt and feet are turned too far toward the viewer's left. Turn her back so she stands mostly facing the viewer, like a typical chibi desktop-pet idle pose: the body facing forward with only a slight, natural three-quarter angle (about 10 to 15 degrees), not a stiff perfectly symmetric front view and not a side view. Both feet stand on the ground close together, toes pointing mostly forward. The collar bow and the rainbow star sit near the middle of her chest, and both suspender straps are visible. Her head faces the viewer with a tiny tilt. Both fists stay raised in front of her chest.

FORMAT: a real transparent background (transparent_background: true); remove the white background completely, with no white halo around the hair. No floor, no shadow, no glow, no text. Exactly one character, full body, centered; she fills about 90% of the image height, with a clear transparent margin on all four sides, and the tip of her ahoge is the highest point. Both eyes fully open, looking at the viewer (this image is the base for the blink frame). A continuous, closed thin outline around the whole silhouette. Square image, 1024x1024.

Save as: gemini-antigravity__idle__vN.png
```

画好后看：
- 身体基本朝前，带一点角度，和其他桌宠的待机图并排看不突兀；不是完全对称的正面，也不再明显侧身。两只脚站稳。
- 脸、表情、发型、衣服和底稿一样，没有被顺手改掉。
- 背景是真透明，头发边上没有白边；四边留了空，呆毛是最高点。

定稿确认以后，再用上面「眨眼帧」那段画眨眼。

---

## 定稿第二次：朝向照 Claude 的待机图，头身比照底稿（用这版）

> 第一次的结果作者不满意，两处：
> 1. **头身比变了**：头画大了，身子变短。底稿里从呆毛尖到下巴，不到全身高的一半（约 48%）；第一次画成了一半多（约 53%）。
> 2. **朝向不对**：头还是明显朝画面左边转。但也**不要完全正面**：要像 Claude、原版 Gemini 的待机图那样，身体基本朝前，脸稍微偏向一边，眼睛看着用户。
>
> 这次加一张别的桌宠的待机图，**只用来看脸朝哪、怎么站**；长相、衣服、头发、颜色一样都不能学。

附件（按顺序，顺序不能反）：
1. `gemini-antigravity__idle__选定底稿.png`：要改的图，人就是她。
2. `gemini-antigravity__朝向参考.png`：Claude 的待机图，只看朝向和站姿。

参数同上（编辑接口，`background: "transparent"`，1024×1024，最高质量，`n = 1`），只画 1 版，保存为 `gemini-antigravity__idle__vN.png`（N 用下一个没用过的数字）。

```text
EDIT the FIRST attached image. It is the approved chibi desktop-pet sprite, and the girl in it must stay exactly this girl: same face, eyes, open smile, eyebrows, blush, hair color and line style, the twin tails and blue bows, the curled ahoge, the white cat-ear headphones with rainbow stars, the sailor-collar blouse, the blue collar bow with the rainbow star, the blue suspender skirt with white stripes and cyan star charms, the frilled petticoat, the striped socks, the navy shoes, and both little fists raised at her chest.

The SECOND attached image is a different character. Use it ONLY for which way she faces and how she stands. Do NOT copy anything else from it: not its face, orange hair, book, dress, colors, accessories or proportions.

Change ONLY her direction: in the first image her head and body are turned too far toward the viewer's left. Match the angle of the second image exactly: her body faces almost forward, and her face is turned only slightly toward the viewer's left, a gentle three-quarter view, with her eyes looking at the viewer. Not a stiff, perfectly symmetric front view, and not turned as far as in the first image. Feet side by side, standing steady.

PROPORTIONS: keep the head-to-body ratio of the FIRST image exactly. Do NOT make the head bigger or the body shorter. From the tip of the ahoge down to her chin is a little LESS than half of her full height (about 48%); her torso, skirt and legs keep their current lengths.

FORMAT: a real transparent background (transparent_background: true); remove the white background completely, with no white halo around the hair. No floor, no shadow, no glow, no text. Exactly one character, full body, centered; she fills about 90% of the image height, with a clear transparent margin on all four sides, and the tip of her ahoge is the highest point. Both eyes fully open, looking at the viewer (this image is the base for the blink frame). A continuous, closed thin outline around the whole silhouette. Square image, 1024x1024.

Save as: gemini-antigravity__idle__vN.png
```

画好后看：
- 角度和 Claude 的待机图差不多：身体基本朝前，脸稍微偏一点、眼睛看着用户；不是完全对称的正面，也不像底稿转得那么多。
- 头身比和底稿一样：头没变大，身子没变短。可以把新图和底稿缩到同样高度并排比下巴的位置。
- 脸、表情、发型、衣服和底稿一样；没有学到参考图的橙色头发、书和裙子。
- 背景是真透明，头发边上没有白边；四边留了空，呆毛是最高点。

定稿确认以后，再用上面「眨眼帧」那段画眨眼。
