# Qwen · 职场正装 · swamped_right · 手忙脚乱（朝右）

- 保存到：`art/任务/2026-12-28-皮肤-职场正装/成品/qwen-office__swamped_right__vN.png`：N 换成下一个没用过的数字（还没有就是 v1，已经有 v1、v2 就存 v3）。**每画一次都存新的一版，不要覆盖、删除、挪走旧的**（PNG，透明背景，生图时开 `transparent_background: true`）
- 附件（按顺序附上）：
  1. `art/任务/2026-12-28-皮肤-职场正装/成品/qwen-office__swamped_left__vN.png`（底图：swamped_left（本批画好的那张：loki 在验收页选了哪版就用哪版，没选用版本号最大的））　⚠️ 文件还不存在：先画它
  2. `characters/qwen-office/idle.webp`（设计参考）
  3. `art/交接-API生图/Qwen-正装皮肤-方案/道具参考.png`（道具参考，只看道具）

## 提示词

```text
Draw this character exactly as she looks in the attached reference: the same art style, head-to-body proportions, face, line weight, colors and shading. The reference image decides how she looks, not this text. Change only what the ACTION asks for; anything it does not mention stays as in the reference.

FORMAT: one character, the whole figure inside the frame, at the same size and position as in the reference. Square PNG with a real transparent background (transparent_background: true), at least 1024x1024. No floor, shadow, glow, frame, text (except the word Qwen on her ID badge) or floating effects (no ?, !, hearts, notes, Zzz, sparkles). Anything she holds touches her hands or body. If a reference has a white background, do not copy it.

MULTI-TASKING ANIMATION FRAMES: she is handling several jobs at once. The app flips quickly between the LEFT frame and the RIGHT frame, so she looks like she is turning back and forth, busy on one side, then the other. Each image must read as "mid-action, a bit hectic", never as a static pose.

POSE EXCEPTION to the format rules (for these images only): she does NOT have to stand straight and face the viewer. She may lean, twist her body toward one side, turn her head, lift one foot slightly off balance, and her hair, ribbons, wings and tail may swing with the motion. Keep only these layout rules: the whole character is inside the image, same scale as the reference (about 90% of the image height), feet near the bottom, roughly centered.

KEEP IT CUTE AND GRACEFUL (very important):
- NO T-pose, NO arms spread straight out wide, NO raised-arms "surrender" pose, NO armpits showing. Elbows stay naturally bent; hands work close to her body, at most reaching a little past her shoulders.
- Asymmetric and natural: one hand actively working, the other reaching or steadying something; head turned toward the side she is working on.
- Expressions stay small and pretty: a flustered pout, pressed lips, a small "wah" mouth, a sweat drop on the cheek. NO wide-open screaming mouth, no ugly grimace.
- Every prop must TOUCH her or her hands (things can be tipping or slipping, but still touching). Nothing floats detached in the air: the app deletes detached pieces. A few short motion lines drawn right against her arm or hair are fine.

TWO-FRAME PAIR (very important): this image is the RIGHT partner of "swamped_left.png", which is already finished and attached as the FIRST attachment.
- EDIT that finished image: same character, same outfit, same props, same scale, same image size, feet at the same height. Only the direction changes: now everything that faced or leaned toward the viewer's LEFT faces or leans toward the viewer's RIGHT, and the working hand / steadying hand swap roles.
- Do NOT mirror-flip the image. One-sided details stay on the SAME side of HER body as in the reference (hair ornaments, braids, earrings, horn shapes, the side the tail comes out on, eye colors). After turning, those details may move to the other side of the picture: that is correct.
- "left" and "right" always mean the viewer's left and right.

PROP REFERENCE: the LAST attached image only shows her two props: the slim white tablet and the cup of bubble milk tea. Copy only how these props look. Her body, proportions and outfit come ONLY from the first reference.

ACTION (swamped_right): same as swamped_left but leaning toward the viewer's RIGHT, the tablet, phone and papers swapping sides accordingly.

DON'T GET THESE WRONG:
- No folding fan, no hat, no handbag in this outfit.
- One low ponytail with a navy ribbon, hanging on the viewer's right; the hair stays close to her body, not spread wide.
- The ID badge reads only Qwen; the lanyard is plain orange. No company logo or company name anywhere.
- Short straight parallel legs with white socks; never pigeon-toed, never tights.

Save as: qwen-office__swamped_right__vN.png
```
