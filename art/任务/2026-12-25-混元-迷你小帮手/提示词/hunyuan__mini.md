# 混元 · mini · 迷你小帮手（好感度礼物）

- 保存到：`art/任务/2026-12-25-混元-迷你小帮手/成品/hunyuan__mini__vN.png`：N 换成下一个没用过的数字（还没有就是 v1，已经有 v1、v2 就存 v3）。**每画一次都存新的一版，不要覆盖、删除、挪走旧的**（PNG，透明背景，生图时开 `transparent_background: true`）
- 附件（按顺序附上）：
  1. `art/原图/hunyuan/delegating/v1.png`（混元派小帮手，只画其中的混元本人）
  2. `art/原图/hunyuan/idle/v1.png`（混元定妆）
  3. `docs/prompts/mini-style-claude.webp`（Claude 小人，仅作比例、线条、上色参考）

## 提示词

```text
Create a sprite sheet of a tiny "mini helper" version of the approved character. It is a desktop-pet companion shown at about 50 pixels tall next to her, so it must read clearly when very small.

REFERENCE: The first attachment (delegating) shows her sending out tiny helpers. The mini is always a tiny version of HER, never an animal, mascot or pet, even if the helpers in that image are animals. The LAST attachment is the approved mini sheet of another character in this app: match its proportions, head size, outline weight, flat shading and level of detail exactly so all the minis look like one set, but draw THIS character, not that one. The mini look: super-deformed, about 2 heads tall, very big head, short limbs, simplified outfit, but the same hair color and shape, hair ornament (on the same side), key outfit colors and signature prop, so it reads as her at a glance. The other attachments are the approved character design: follow them for colors and which side each ornament is on. Do not draw the big character.

LAYOUT: One square image, at least 1024x1024, with a real transparent background (transparent_background: true). Exactly four minis of the same character in a 2x2 grid, one per quadrant, each centered in its quadrant and drawn at the same scale (each about 380 px tall). Keep the same wide spacing as the third reference. Each silhouette fits completely inside the central 78% of its cell. Leave wide transparent gaps: no part of one mini may touch another mini or the image edge.

THE FOUR POSES, in this order (top-left, top-right, bottom-left, bottom-right):
1. idle: standing and facing the viewer, small calm smile, holding her prop.
2. happy: jumping with both arms raised (her prop in one hand), eyes closed in a happy ^^ smile, both feet off the ground.
3. sleep: sitting curled up and dozing, eyes closed, head tilted, prop hugged to her chest.
4. walk: walking toward the viewer's RIGHT in three-quarter view, mid-step, prop under one arm.

FORMAT: A thick, continuous dark outline around each whole silhouette; flat two-tone cel shading; few, chunky details and no thin lines that vanish when shrunk. No floor, cast shadow, glow, frame, text, letters, symbols, hearts, Zzz, sparkles or other effects: the app draws all effects itself.

ACTION (mini): Her tiny helper look: a super-deformed mini of HER, whose prop is one shrunken dark wooden abacus with chunky gold beads, held in both hands for idle. Follow the mini style reference for proportions (about 2 heads tall), not the full-size references. Keep what reads at 50 px: the long wavy very dark navy hair fading to pale periwinkle blue at the ends, teal eyes, the gold hairpin with its aqua tassel on the viewer's RIGHT, the big bright red scarf with its fringed end to the viewer's LEFT, the near-black navy cloak with white fluffy trim, the ice-blue top, the long white pleated skirt and little black shoes. Leave out the penguin charm, the wave medallion, the ledger, the earrings, the silver fret border and the toe beads at this size. The mini has no waist pieces. Hold the abacus as specified separately for each pose.

DON'T GET THESE WRONG:
- The gold hairpin with the aqua tassel is on the viewer's RIGHT. Never mirror it.
- The red scarf's long fringed end streams to the viewer's LEFT, the short end hangs down her chest on the viewer's right.
- Tiny helper only: omit all waist ornaments in EVERY cell, including the penguin and the medallion. Only a single hand-held abacus where the pose asks for it.
- The smooth top of her hair is the highest point.

Save as: hunyuan__mini__vN.png
```
