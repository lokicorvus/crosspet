// 贴边原地互动的角色性格编舞、表现立绘与手绘风 SVG 道具特效：
// 每个角色按 AI 娘图鉴人设，从屏幕边缘斜身探出真实表情立绘 + 大幅度多拍动作 + 专属矢量道具动效。
// 纯数据 + 纯函数，桌宠页（index.html）直接引，单测（tests/edge_personas.test.js）直接 require。
;(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory()
  else root.EdgePersonas = factory()
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict'

  const INK = '#4a2418'

  // 按角色与互动类型生成手绘风 SVG 道具（viewBox 0 0 116 116，纯 CSS 动画、零 JS 帧开销；挂在探头内侧）
  const SVG_PROPS = {
    claude: {
      pat: () =>
        `<g class="esvg-sway">` +
          `<g transform="translate(54 48)">` +
            `<g class="esvg-spin">` +
              `<ellipse cx="0" cy="-14" rx="5.5" ry="10" fill="#f7b24a" stroke="${INK}" stroke-width="2.2"/>` +
              `<ellipse cx="0" cy="14" rx="5.5" ry="10" fill="#f7b24a" stroke="${INK}" stroke-width="2.2"/>` +
              `<ellipse cx="-14" cy="0" rx="10" ry="5.5" fill="#f29b38" stroke="${INK}" stroke-width="2.2"/>` +
              `<ellipse cx="14" cy="0" rx="10" ry="5.5" fill="#f29b38" stroke="${INK}" stroke-width="2.2"/>` +
              `<ellipse cx="-10" cy="-10" rx="5" ry="9" transform="rotate(-45 -10 -10)" fill="#f8c866" stroke="${INK}" stroke-width="2"/>` +
              `<ellipse cx="10" cy="10" rx="5" ry="9" transform="rotate(-45 10 10)" fill="#f8c866" stroke="${INK}" stroke-width="2"/>` +
              `<ellipse cx="10" cy="-10" rx="5" ry="9" transform="rotate(45 10 -10)" fill="#f8c866" stroke="${INK}" stroke-width="2"/>` +
              `<ellipse cx="-10" cy="10" rx="5" ry="9" transform="rotate(45 -10 10)" fill="#f8c866" stroke="${INK}" stroke-width="2"/>` +
              `<circle cx="0" cy="0" r="6.5" fill="#d97524" stroke="${INK}" stroke-width="2.2"/>` +
            `</g>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(22 76)">` +
            `<path d="M0 4 C-6 -4 -14 2 0 13 C14 2 6 -4 0 4Z" fill="#ff8598" stroke="#fff" stroke-width="2.2"/>` +
          `</g>` +
          `<g transform="translate(82 78) rotate(-14)" opacity=".92">` +
            `<line x1="-6" y1="0" x2="-2" y2="-10" stroke="#f07e78" stroke-width="3" stroke-linecap="round"/>` +
            `<line x1="1" y1="2" x2="5" y2="-8" stroke="#f07e78" stroke-width="3" stroke-linecap="round"/>` +
            `<line x1="8" y1="4" x2="12" y2="-6" stroke="#f07e78" stroke-width="3" stroke-linecap="round"/>` +
          `</g>` +
        `</g>`,
      poke: () =>
        `<g class="esvg-pop">` +
          `<g transform="translate(46 42)">` +
            `<path d="M-20 -16 h40 a9 9 0 0 1 9 9 v16 a9 9 0 0 1 -9 9 h-26 l-9 9 l2 -9 h-7 a9 9 0 0 1 -9 -9 v-16 a9 9 0 0 1 9 -9z" fill="#fff" stroke="${INK}" stroke-width="2.8"/>` +
            `<text x="0" y="9" text-anchor="middle" font-size="24" font-weight="900" fill="#e07c38" font-family="sans-serif">!</text>` +
          `</g>` +
          `<g class="esvg-bob" transform="translate(84 68)">` +
            `<path d="M0 -13 C-9 0 -9 13 0 13 C9 13 9 0 0 -13Z" fill="#9cdbff" stroke="#3f8ec9" stroke-width="2.4"/>` +
            `<circle cx="-2.5" cy="3" r="2.2" fill="#fff" opacity=".85"/>` +
          `</g>` +
        `</g>`,
      love: () =>
        `<g class="esvg-sway">` +
          `<g class="esvg-pulse" transform="translate(56 42)">` +
            `<path d="M0 5 C-9 -7 -22 3 0 21 C22 3 9 -7 0 5Z" fill="#ff7894" stroke="#fff" stroke-width="2.6"/>` +
          `</g>` +
          `<g class="esvg-bob" transform="translate(26 70)">` +
            `<path d="M0 -10 L2.5 -2.5 L10 0 L2.5 2.5 L0 10 L-2.5 2.5 L-10 0 L-2.5 -2.5Z" fill="#f7b24a" stroke="${INK}" stroke-width="1.8"/>` +
          `</g>` +
          `<g class="esvg-bob" transform="translate(86 66)">` +
            `<path d="M0 -8 L2 -2 L8 0 L2 2 L0 8 L-2 2 L-8 0 L-2 -2Z" fill="#f8c866" stroke="${INK}" stroke-width="1.6"/>` +
          `</g>` +
        `</g>`,
    },
    gpt: {
      pat: () =>
        `<g class="esvg-bob">` +
          `<g transform="translate(56 48)">` +
            `<polygon points="0,-24 18,0 0,24 -18,0" fill="#ede8ff" stroke="#7c8db2" stroke-width="2.6"/>` +
            `<polygon points="0,-14 10,0 0,14 -10,0" fill="#c7bdf0" opacity=".8"/>` +
            `<line x1="-18" y1="0" x2="18" y2="0" stroke="#fff" stroke-width="1.6" opacity=".85"/>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(24 34)">` +
            `<path d="M0 -10 L2.5 -2.5 L10 0 L2.5 2.5 L0 10 L-2.5 2.5 L-10 0 L-2.5 -2.5Z" fill="#d8c8ff" stroke="#6f7ea2" stroke-width="1.8"/>` +
          `</g>` +
        `</g>`,
      poke: () =>
        `<g class="esvg-glint">` +
          `<g transform="translate(58 50)">` +
            `<circle cx="0" cy="0" r="24" fill="none" stroke="#c8bef2" stroke-width="2.4" stroke-dasharray="6 5" opacity=".9"/>` +
            `<path d="M0 -34 L5 -6 L34 0 L5 6 L0 34 L-5 6 L-34 0 L-5 -6Z" fill="#fff" stroke="#7b8bb6" stroke-width="2.4"/>` +
            `<circle cx="0" cy="0" r="5" fill="#9eaee0"/>` +
          `</g>` +
        `</g>`,
      love: () =>
        `<g class="esvg-bob">` +
          `<g transform="translate(56 46)">` +
            `<polygon points="0,-22 16,0 0,22 -16,0" fill="#f3ecff" stroke="#8595bc" stroke-width="2.4"/>` +
            `<path d="M0 -1 L-7 -9 C-14 -14 -20 -4 -10 4 L0 12 L10 4 C20 -4 14 -14 7 -9Z" fill="#e094c6" stroke="#fff" stroke-width="2"/>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(88 34)">` +
            `<path d="M0 -10 L2.5 -2.5 L10 0 L2.5 2.5 L0 10 L-2.5 2.5 L-10 0 L-2.5 -2.5Z" fill="#c7bdf0" stroke="#7b8bb6" stroke-width="1.6"/>` +
          `</g>` +
        `</g>`,
    },
    gemini: {
      pat: () =>
        `<g class="esvg-bob">` +
          `<g class="esvg-pulse" transform="translate(46 42)">` +
            `<path d="M0 -22 L6 -6 L22 0 L6 6 L0 22 L-6 6 L-22 0 L-6 -6Z" fill="#ff84c8" stroke="#fff" stroke-width="2.8"/>` +
            `<path d="M0 -11 L3 -3 L11 0 L3 3 L0 11 L-3 3 L-11 0 L-3 -3Z" fill="#ffd966"/>` +
          `</g>` +
          `<g class="esvg-wave" transform="translate(82 68)">` +
            `<path d="M-10 -8 Q-2 -14 4 -4 T18 -6" fill="none" stroke="#a680ff" stroke-width="3.4" stroke-linecap="round"/>` +
            `<path d="M-8 6 Q0 0 6 10 T20 8" fill="none" stroke="#ff82c4" stroke-width="3" stroke-linecap="round"/>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(22 72)">` +
            `<path d="M0 3 C-5 -4 -12 2 0 11 C12 2 5 -4 0 3Z" fill="#ff6da8" stroke="#fff" stroke-width="2"/>` +
          `</g>` +
        `</g>`,
      poke: () =>
        `<g class="esvg-jolt">` +
          `<g transform="translate(46 44)">` +
            `<polygon points="4,-24 -12,2 0,2 -8,24 14,-4 2,-4" fill="#ffd23f" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>` +
          `</g>` +
          `<g transform="translate(82 36)">` +
            `<path d="M-14 -14 h28 a8 8 0 0 1 8 8 v12 a8 8 0 0 1 -8 8 h-16 l-8 8 l2 -8 h-6 a8 8 0 0 1 -8 -8 v-12 a8 8 0 0 1 8 -8z" fill="#fff" stroke="${INK}" stroke-width="2.6"/>` +
            `<text x="0" y="7" text-anchor="middle" font-size="21" font-weight="900" fill="#e84f98" font-family="sans-serif">!</text>` +
          `</g>` +
          `<line x1="16" y1="68" x2="32" y2="58" stroke="#e864b4" stroke-width="3.2" stroke-linecap="round"/>` +
          `<line x1="20" y1="84" x2="38" y2="78" stroke="#8b68e8" stroke-width="3.2" stroke-linecap="round"/>` +
        `</g>`,
      love: () =>
        `<g class="esvg-bob">` +
          `<g class="esvg-pulse" transform="translate(44 40)">` +
            `<path d="M0 -20 L5.5 -5.5 L20 0 L5.5 5.5 L0 20 L-5.5 5.5 L-20 0 L-5.5 -5.5Z" fill="#ffd24c" stroke="${INK}" stroke-width="2.2"/>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(82 58)">` +
            `<path d="M0 5 C-9 -6 -20 3 0 19 C20 3 9 -6 0 5Z" fill="#ff6db0" stroke="#fff" stroke-width="2.4"/>` +
          `</g>` +
          `<g class="esvg-spin" transform="translate(24 76)">` +
            `<path d="M0 -10 L3 -3 L10 0 L3 3 L0 10 L-3 3 L-10 0 L-3 -3Z" fill="#9c7cf2" stroke="#fff" stroke-width="1.8"/>` +
          `</g>` +
        `</g>`,
    },
    deepseek: {
      pat: () =>
        `<g class="esvg-bob">` +
          `<g transform="translate(52 54)">` +
            `<path d="M-24 10 Q-12 -8 0 8 T26 2" fill="none" stroke="#4c98ee" stroke-width="4.2" stroke-linecap="round"/>` +
            `<path d="M-18 20 Q-6 8 6 18 T24 14" fill="none" stroke="#7bc5f8" stroke-width="3" stroke-linecap="round"/>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(34 32)">` +
            `<path d="M0 -12 C-8 0 -8 12 0 12 C8 12 8 0 0 -12Z" fill="#6cc0f8" stroke="#2f6cc8" stroke-width="2.2"/>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(78 36)">` +
            `<circle cx="0" cy="0" r="7" fill="#bfe6ff" stroke="#4c98ee" stroke-width="2.2"/>` +
            `<circle cx="-2" cy="-2" r="2" fill="#fff"/>` +
          `</g>` +
        `</g>`,
      poke: () =>
        `<g class="esvg-throb">` +
          `<g transform="translate(56 48)">` +
            `<circle cx="0" cy="0" r="24" fill="#fff4f4" stroke="#ef535d" stroke-width="2.2" opacity=".9"/>` +
            `<path d="M-14 -4 Q-4 -4 -4 -14 M14 -4 Q4 -4 4 -14 M-14 4 Q-4 4 -4 14 M14 4 Q4 4 4 14" fill="none" stroke="#ee3d4b" stroke-width="4.4" stroke-linecap="round"/>` +
          `</g>` +
          `<g class="esvg-bob" transform="translate(22 76)">` +
            `<path d="M0 -9 C-6 0 -6 9 0 9 C6 9 6 0 0 -9Z" fill="#68bcf6" stroke="#2d6ac8" stroke-width="2"/>` +
          `</g>` +
        `</g>`,
      love: () =>
        `<g class="esvg-bob">` +
          `<g class="esvg-pulse" transform="translate(54 42)">` +
            `<path d="M0 5 C-9 -6 -20 3 0 19 C20 3 9 -6 0 5Z" fill="#ff7498" stroke="#fff" stroke-width="2.4"/>` +
          `</g>` +
          `<g transform="translate(56 76)">` +
            `<path d="M-24 2 Q-12 -10 0 2 T24 0" fill="none" stroke="#4c98ee" stroke-width="4" stroke-linecap="round"/>` +
          `</g>` +
          `<circle cx="84" cy="34" r="6" fill="#bce6ff" stroke="#4c98ee" stroke-width="2"/>` +
        `</g>`,
    },
    kimi: {
      pat: () =>
        `<g class="esvg-sway">` +
          `<path d="M12 66 Q44 40 78 58 T106 42" fill="none" stroke="#7c96eb" stroke-width="2.2" opacity=".8"/>` +
          `<path d="M12 75 Q44 49 78 67 T106 51" fill="none" stroke="#9eb4f6" stroke-width="2" opacity=".75"/>` +
          `<g class="esvg-bob" transform="translate(38 48)">` +
            `<text font-size="30" font-weight="900" fill="#5168d2" stroke="#fff" stroke-width="3" paint-order="stroke" font-family="serif">♫</text>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(76 36)">` +
            `<path d="M8 -14 A15 15 0 1 0 12 12 A11 11 0 1 1 8 -14Z" fill="#ffe48c" stroke="#c89a34" stroke-width="2"/>` +
          `</g>` +
        `</g>`,
      poke: () =>
        `<g class="esvg-jolt">` +
          `<path d="M16 58 L34 40 L48 68 L64 36 L80 62 L98 44" fill="none" stroke="#6c84e2" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>` +
          `<g transform="translate(66 30)">` +
            `<text font-size="28" font-weight="900" fill="#e8648f" stroke="#fff" stroke-width="3.2" paint-order="stroke" font-family="serif">♪!</text>` +
          `</g>` +
        `</g>`,
      love: () =>
        `<g class="esvg-sway">` +
          `<g class="esvg-bob" transform="translate(26 52)">` +
            `<text font-size="28" font-weight="900" fill="#5b72d6" stroke="#fff" stroke-width="3" paint-order="stroke" font-family="serif">♫</text>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(72 44)">` +
            `<path d="M0 5 C-8 -6 -18 3 0 17 C18 3 8 -6 0 5Z" fill="#f078a0" stroke="#fff" stroke-width="2.4"/>` +
          `</g>` +
          `<g transform="translate(56 80)">` +
            `<path d="M6 -10 A11 11 0 1 0 10 8 A8 8 0 1 1 6 -10Z" fill="#ffe694" stroke="#c89a34" stroke-width="1.8"/>` +
          `</g>` +
        `</g>`,
    },
    qwen: {
      pat: () =>
        `<g class="esvg-fan">` +
          `<g transform="translate(58 76)">` +
            `<path d="M0 0 L-34 -24 A42 42 0 0 1 34 -24 Z" fill="#eef1ff" stroke="#5362c8" stroke-width="2.6"/>` +
            `<path d="M0 0 L-22 -33 A42 42 0 0 1 22 -33 Z" fill="#7080e0" opacity=".45"/>` +
            `<line x1="0" y1="0" x2="-18" y2="-34" stroke="#d9a441" stroke-width="2"/>` +
            `<line x1="0" y1="0" x2="0" y2="-39" stroke="#d9a441" stroke-width="2"/>` +
            `<line x1="0" y1="0" x2="18" y2="-34" stroke="#d9a441" stroke-width="2"/>` +
            `<circle cx="0" cy="0" r="4.5" fill="#d9a441" stroke="${INK}" stroke-width="1.6"/>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(26 36)">` +
            `<path d="M0 -9 L2.5 -2.5 L9 0 L2.5 2.5 L0 9 L-2.5 2.5 L-9 0 L-2.5 -2.5Z" fill="#e5b44e" stroke="${INK}" stroke-width="1.6"/>` +
          `</g>` +
        `</g>`,
      poke: () =>
        `<g class="esvg-pop">` +
          `<g transform="translate(56 48)">` +
            `<polygon points="0,-22 20,0 0,22 -20,0" fill="#eef2ff" stroke="#5b6bd6" stroke-width="2.8"/>` +
            `<text x="0" y="9" text-anchor="middle" font-size="22" font-weight="900" fill="#d69c32" font-family="sans-serif">?</text>` +
          `</g>` +
        `</g>`,
      love: () =>
        `<g class="esvg-fan">` +
          `<g transform="translate(56 76)">` +
            `<path d="M0 0 L-32 -22 A40 40 0 0 1 32 -22 Z" fill="#f3f5ff" stroke="#5b6bd6" stroke-width="2.4"/>` +
            `<line x1="0" y1="0" x2="-14" y2="-32" stroke="#e0ad48" stroke-width="2"/>` +
            `<line x1="0" y1="0" x2="14" y2="-32" stroke="#e0ad48" stroke-width="2"/>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(56 32)">` +
            `<path d="M0 4 C-8 -6 -18 2 0 16 C18 2 8 -6 0 4Z" fill="#f0789c" stroke="#fff" stroke-width="2.2"/>` +
          `</g>` +
        `</g>`,
    },
    grok: {
      pat: () =>
        `<g class="esvg-pop">` +
          `<g transform="translate(56 50)">` +
            `<line x1="-20" y1="-20" x2="20" y2="20" stroke="#e2b03c" stroke-width="7" stroke-linecap="round"/>` +
            `<line x1="20" y1="-20" x2="-20" y2="20" stroke="#e2b03c" stroke-width="7" stroke-linecap="round"/>` +
            `<line x1="-20" y1="-20" x2="20" y2="20" stroke="#2d2630" stroke-width="2.5" stroke-linecap="round"/>` +
            `<line x1="20" y1="-20" x2="-20" y2="20" stroke="#2d2630" stroke-width="2.5" stroke-linecap="round"/>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(86 30)">` +
            `<path d="M0 -10 L3 -3 L10 0 L3 3 L0 10 L-3 3 L-10 0 L-3 -3Z" fill="#e84b5c" stroke="#fff" stroke-width="1.8"/>` +
          `</g>` +
        `</g>`,
      poke: () =>
        `<g class="esvg-jolt">` +
          `<g transform="translate(46 48)">` +
            `<polygon points="6,-26 -14,2 0,2 -10,26 16,-4 2,-4" fill="#f0b938" stroke="#262028" stroke-width="2.8" stroke-linejoin="round"/>` +
          `</g>` +
          `<g transform="translate(82 54)">` +
            `<line x1="-11" y1="-11" x2="11" y2="11" stroke="#e64658" stroke-width="5" stroke-linecap="round"/>` +
            `<line x1="11" y1="-11" x2="-11" y2="11" stroke="#e64658" stroke-width="5" stroke-linecap="round"/>` +
          `</g>` +
        `</g>`,
      love: () =>
        `<g class="esvg-bob">` +
          `<g class="esvg-pulse" transform="translate(56 48)">` +
            `<path d="M0 5 C-10 -7 -22 3 0 21 C22 3 10 -7 0 5Z" fill="#e6465a" stroke="#f2c44e" stroke-width="2.6"/>` +
          `</g>` +
          `<g transform="translate(26 36)">` +
            `<line x1="-7" y1="-7" x2="7" y2="7" stroke="#e2b03c" stroke-width="3.6" stroke-linecap="round"/>` +
            `<line x1="7" y1="-7" x2="-7" y2="7" stroke="#e2b03c" stroke-width="3.6" stroke-linecap="round"/>` +
          `</g>` +
        `</g>`,
    },
    glm: {
      pat: () =>
        `<g class="esvg-swing">` +
          `<g transform="translate(58 22)">` +
            `<line x1="0" y1="0" x2="0" y2="14" stroke="${INK}" stroke-width="2.4"/>` +
            `<rect x="-18" y="14" width="36" height="46" rx="6" fill="#fff8e0" stroke="${INK}" stroke-width="2.6"/>` +
            `<circle cx="0" cy="22" r="3" fill="${INK}"/>` +
            `<text x="0" y="45" text-anchor="middle" font-size="21" font-weight="900" fill="#d49320" font-family="sans-serif">¥</text>` +
            `<path d="M0 56 L0 48 M-4 51 L0 47 L4 51" fill="none" stroke="#e24a4a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` +
          `</g>` +
        `</g>`,
      poke: () =>
        `<g class="esvg-swing">` +
          `<g transform="translate(54 20)">` +
            `<line x1="0" y1="0" x2="0" y2="14" stroke="${INK}" stroke-width="2.4"/>` +
            `<rect x="-20" y="14" width="40" height="48" rx="6" fill="#fff6d4" stroke="${INK}" stroke-width="2.8"/>` +
            `<circle cx="0" cy="22" r="3" fill="${INK}"/>` +
            `<text x="0" y="47" text-anchor="middle" font-size="22" font-weight="900" fill="#dc4a42" font-family="sans-serif">¥↑</text>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(24 44)">` +
            `<polygon points="0,-11 8,0 0,11 -8,0" fill="#5e78d6" stroke="#fff" stroke-width="2"/>` +
          `</g>` +
        `</g>`,
      love: () =>
        `<g class="esvg-bob">` +
          `<g transform="translate(46 48)">` +
            `<circle cx="0" cy="0" r="18" fill="#ffd95e" stroke="${INK}" stroke-width="2.6"/>` +
            `<text x="0" y="8" text-anchor="middle" font-size="22" font-weight="900" fill="#a86410" font-family="sans-serif">¥</text>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(82 40)">` +
            `<path d="M0 4 C-7 -5 -16 2 0 14 C16 2 7 -5 0 4Z" fill="#f078a0" stroke="#fff" stroke-width="2"/>` +
          `</g>` +
        `</g>`,
    },
    minimax: {
      pat: () =>
        `<g class="esvg-pop">` +
          `<g transform="translate(58 50)">` +
            `<path d="M-32 -22 h12 M-32 -22 v12 M32 -22 h-12 M32 -22 v12 M-32 22 h12 M-32 22 v-12 M32 22 h-12 M32 22 v-12" fill="none" stroke="#ff5a82" stroke-width="3.2" stroke-linecap="round"/>` +
            `<rect x="-24" y="-14" width="48" height="28" rx="6" fill="rgba(255,255,255,.92)" stroke="${INK}" stroke-width="2"/>` +
            `<circle class="esvg-blink" cx="-11" cy="0" r="5" fill="#ff3b5c"/>` +
            `<text x="8" y="5" text-anchor="middle" font-size="13" font-weight="900" fill="${INK}" font-family="sans-serif">REC</text>` +
          `</g>` +
        `</g>`,
      poke: () =>
        `<g class="esvg-clap">` +
          `<g transform="translate(56 58)">` +
            `<rect x="-26" y="-8" width="52" height="32" rx="5" fill="#2c2630" stroke="#fff" stroke-width="2.4"/>` +
            `<line x1="-18" y1="6" x2="18" y2="6" stroke="#fff" stroke-width="2" opacity=".7"/>` +
            `<line x1="-18" y1="15" x2="8" y2="15" stroke="#fff" stroke-width="2" opacity=".7"/>` +
            `<g class="esvg-clap-top" transform="translate(-26 -8)">` +
              `<rect x="0" y="-12" width="52" height="12" rx="3" fill="#ff5c84" stroke="#fff" stroke-width="2"/>` +
              `<path d="M8 -12 L16 0 M22 -12 L30 0 M36 -12 L44 0" stroke="#fff" stroke-width="3.2"/>` +
            `</g>` +
          `</g>` +
        `</g>`,
      love: () =>
        `<g class="esvg-bob">` +
          `<g class="esvg-pulse" transform="translate(56 46)">` +
            `<polygon points="0,-24 6.5,-7 24,-7 10,4 15,21 0,11 -15,21 -10,4 -24,-7 -6.5,-7" fill="#ff6a92" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/>` +
          `</g>` +
          `<g transform="translate(86 76)">` +
            `<text font-size="22" font-weight="900" fill="#f29558" stroke="#fff" stroke-width="2.6" paint-order="stroke">♪</text>` +
          `</g>` +
        `</g>`,
    },
    doubao: {
      pat: () =>
        `<g class="esvg-bob">` +
          `<g class="esvg-spin" transform="translate(56 50)">` +
            `<circle cx="0" cy="0" r="22" fill="none" stroke="#6c5ce7" stroke-width="4.5" stroke-dasharray="36 16" stroke-linecap="round"/>` +
            `<circle cx="0" cy="0" r="13" fill="none" stroke="#36bfd2" stroke-width="4" stroke-dasharray="22 12" stroke-linecap="round"/>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(56 50)">` +
            `<path d="M0 -8 L2.2 -2.2 L8 0 L2.2 2.2 L0 8 L-2.2 2.2 L-8 0 L-2.2 -2.2Z" fill="#ffd24c" stroke="${INK}" stroke-width="1.4"/>` +
          `</g>` +
        `</g>`,
      poke: () =>
        `<g class="esvg-pop">` +
          `<g transform="translate(56 46)">` +
            `<path d="M-24 -16 h48 a10 10 0 0 1 10 10 v16 a10 10 0 0 1 -10 10 h-30 l-10 10 l2 -10 h-10 a10 10 0 0 1 -10 -10 v-16 a10 10 0 0 1 10 -10z" fill="#fff" stroke="#6c5ce7" stroke-width="3"/>` +
            `<text x="0" y="9" text-anchor="middle" font-size="22" font-weight="900" fill="#36bfd2" font-family="sans-serif">!?</text>` +
          `</g>` +
        `</g>`,
      love: () =>
        `<g class="esvg-bob">` +
          `<g class="esvg-spin" transform="translate(56 48)">` +
            `<circle cx="0" cy="0" r="23" fill="none" stroke="#36bfd2" stroke-width="4" stroke-dasharray="34 14" stroke-linecap="round"/>` +
          `</g>` +
          `<g class="esvg-pulse" transform="translate(56 48)">` +
            `<path d="M0 4 C-8 -6 -18 2 0 16 C18 2 8 -6 0 4Z" fill="#ff78a8" stroke="#fff" stroke-width="2.2"/>` +
          `</g>` +
        `</g>`,
    },
    _default: {
      pat: () =>
        `<g class="esvg-pulse" transform="translate(56 48)">` +
          `<path d="M0 5 C-10 -7 -22 3 0 21 C22 3 10 -7 0 5Z" fill="#ff7698" stroke="#fff" stroke-width="2.6"/>` +
        `</g>`,
      poke: () =>
        `<g class="esvg-pop" transform="translate(56 48)">` +
          `<path d="M-18 -16 h36 a9 9 0 0 1 9 9 v16 a9 9 0 0 1 -9 9 h-22 l-9 9 l2 -9 h-7 a9 9 0 0 1 -9 -9 v-16 a9 9 0 0 1 9 -9z" fill="#fff" stroke="${INK}" stroke-width="2.6"/>` +
          `<text x="0" y="9" text-anchor="middle" font-size="24" font-weight="900" fill="#ff7a45" font-family="sans-serif">!</text>` +
        `</g>`,
      love: () =>
        `<g class="esvg-bob">` +
          `<g class="esvg-pulse" transform="translate(56 46)">` +
            `<path d="M0 6 C-11 -7 -24 3 0 22 C24 3 11 -7 0 6Z" fill="#ff6690" stroke="#fff" stroke-width="2.6"/>` +
          `</g>` +
        `</g>`,
    },
  }

  // poses：角色在不同互动下优先切换的真实表现立绘（按顺序找第一个已装立绘，找不到退回 edge_*_peek）
  // motions：挂在 #body 上的 CSS 动画类（都在 index.html 定义，入场 + 持续节奏不僵住）
  // bubble：气泡弹出风格（soft 轻柔滑出 / spring 弹性冒出 / snap 干脆利落）
  // fx：按互动类型（pat / poke / love / talk）冒出的专属小粒子 [{ t, c 颜色, s 字号, x, y, dx, dy, d 延迟ms, dur? }]
  const PROFILES = {
    claude: {
      bubble: 'soft',
      poses: { pat: ['pat', 'coaxed'], poke: ['surprised', 'sorry'], love: ['clawd', 'happy'], talk: ['hum', 'pat'] },
      motions: { pat: 'ep-shy-nuzzle', poke: 'ep-shy-hide', love: 'ep-gentle-sway', talk: 'ep-gentle-talk' },
      fx: {
        pat:  [{ t: '✿', c: '#e89b3c', s: 17, x: 4, y: 2, dx: 28, dy: -42, d: 0 },
               { t: '♥', c: '#f08c68', s: 15, x: 18, y: 14, dx: 42, dy: -30, d: 200 },
               { t: '✦', c: '#f3be68', s: 14, x: 10, y: -4, dx: 22, dy: -54, d: 420 }],
        poke: [{ t: '!', c: '#e08542', s: 18, x: 8, y: -4, dx: 30, dy: -34, d: 0, dur: 1100 },
               { t: '✿', c: '#e8a33d', s: 15, x: 20, y: 10, dx: 42, dy: -18, d: 140, dur: 1200 }],
        love: [{ t: '✿', c: '#e89b3c', s: 17, x: 2, y: 4, dx: 26, dy: -44, d: 0 },
               { t: '♥', c: '#f07b96', s: 17, x: 18, y: 12, dx: 42, dy: -34, d: 180 },
               { t: '✦', c: '#f3be68', s: 15, x: 10, y: -4, dx: 32, dy: -54, d: 380 },
               { t: '♥', c: '#f28ca4', s: 14, x: 6, y: 16, dx: 18, dy: -58, d: 560 }],
      },
    },
    gpt: {
      bubble: 'soft',
      poses: { pat: ['pat', 'proud'], poke: ['annoyed', 'surprised'], love: ['proud', 'happy'], talk: ['proud'] },
      motions: { pat: 'ep-aloof-nod', poke: 'ep-dragon-glare', love: 'ep-proud-lift', talk: 'ep-composed-talk' },
      fx: {
        pat:  [{ t: '◇', c: '#8ea2bd', s: 17, x: 6, y: 2, dx: 30, dy: -40, d: 160 },
               { t: '✧', c: '#b8a8dc', s: 16, x: 18, y: 12, dx: 42, dy: -28, d: 340 },
               { t: '♥', c: '#c9a6d6', s: 14, x: 12, y: -2, dx: 24, dy: -50, d: 560 }],
        poke: [{ t: '✧', c: '#8da4c4', s: 19, x: 6, y: -4, dx: 34, dy: -32, d: 0, dur: 1050 },
               { t: '!', c: '#7a8fa8', s: 18, x: 18, y: 8, dx: 42, dy: -20, d: 80, dur: 1050 }],
        love: [{ t: '◇', c: '#a4b5cf', s: 17, x: 2, y: 4, dx: 26, dy: -44, d: 0 },
               { t: '✧', c: '#c4b4e8', s: 17, x: 18, y: 10, dx: 42, dy: -34, d: 180 },
               { t: '♥', c: '#d89ec4', s: 17, x: 10, y: -4, dx: 28, dy: -52, d: 360 },
               { t: '◇', c: '#9db1ce', s: 14, x: 6, y: 14, dx: 18, dy: -56, d: 540 }],
      },
    },
    gemini: {
      bubble: 'spring',
      poses: { pat: ['pat', 'happy'], poke: ['surprised', 'puffed'], love: ['float', 'happy'], talk: ['hum', 'happy'] },
      motions: { pat: 'ep-cat-purr', poke: 'ep-cat-poof', love: 'ep-cat-pounce', talk: 'ep-cat-talk' },
      fx: {
        pat:  [{ t: '✦', c: '#e864b4', s: 18, x: 2, y: 0, dx: 30, dy: -44, d: 0 },
               { t: '♪', c: '#f2b33d', s: 17, x: 18, y: 14, dx: 44, dy: -28, d: 160 },
               { t: '♥', c: '#9b78e8', s: 16, x: 10, y: -4, dx: 22, dy: -54, d: 340 }],
        poke: [{ t: '⚡', c: '#f2b33d', s: 19, x: 6, y: -6, dx: 34, dy: -36, d: 0, dur: 1050 },
               { t: '!', c: '#e85a9c', s: 19, x: 20, y: 8, dx: 44, dy: -18, d: 70, dur: 1050 },
               { t: '✦', c: '#7b5cd6', s: 16, x: 12, y: -10, dx: 36, dy: -46, d: 150, dur: 1100 }],
        love: [{ t: '✦', c: '#e864b4', s: 18, x: 2, y: 2, dx: 26, dy: -46, d: 0 },
               { t: '✦', c: '#f2b33d', s: 17, x: 18, y: 10, dx: 44, dy: -34, d: 160 },
               { t: '♥', c: '#eb75b8', s: 18, x: 10, y: -4, dx: 30, dy: -54, d: 340 },
               { t: '♥', c: '#8d6ce0', s: 15, x: 6, y: 14, dx: 18, dy: -60, d: 520 }],
      },
    },
    deepseek: {
      bubble: 'spring',
      poses: { pat: ['pat', 'happy'], poke: ['pout', 'surprised'], love: ['swim', 'happy'], talk: ['slack', 'hum'] },
      motions: { pat: 'ep-whale-wag', poke: 'ep-whale-pout', love: 'ep-whale-splash', talk: 'ep-whale-talk' },
      fx: {
        pat:  [{ t: '💧', c: '#4c94e8', s: 16, x: 2, y: 2, dx: 28, dy: -42, d: 0 },
               { t: '✦', c: '#65b8f2', s: 17, x: 18, y: 10, dx: 44, dy: -28, d: 170 },
               { t: '♥', c: '#6088e6', s: 16, x: 10, y: -4, dx: 22, dy: -52, d: 340 }],
        poke: [{ t: '💢', c: '#ef5d68', s: 18, x: 6, y: -6, dx: 32, dy: -36, d: 0, dur: 1100 },
               { t: '!', c: '#3b6cd4', s: 18, x: 20, y: 10, dx: 44, dy: -16, d: 90, dur: 1100 },
               { t: '○', c: '#6cbcf5', s: 14, x: 12, y: -10, dx: 36, dy: -44, d: 180, dur: 1150 }],
        love: [{ t: '💧', c: '#4c94e8', s: 16, x: 2, y: 4, dx: 26, dy: -44, d: 0 },
               { t: '♥', c: '#f07b9a', s: 18, x: 18, y: 10, dx: 42, dy: -34, d: 160 },
               { t: '✦', c: '#65b8f2', s: 16, x: 10, y: -4, dx: 32, dy: -54, d: 340 },
               { t: '○', c: '#7cc6f8', s: 15, x: 6, y: 14, dx: 18, dy: -58, d: 520 }],
      },
    },
    kimi: {
      bubble: 'spring',
      poses: { pat: ['conduct', 'pat'], poke: ['surprised', 'oops'], love: ['conduct', 'happy'], talk: ['hum', 'conduct'] },
      motions: { pat: 'ep-music-waltz', poke: 'ep-string-twang', love: 'ep-music-encore', talk: 'ep-music-talk' },
      fx: {
        pat:  [{ t: '♪', c: '#5b72d6', s: 18, x: 2, y: 2, dx: 32, dy: -44, d: 0 },
               { t: '♫', c: '#8aa4f2', s: 17, x: 18, y: 12, dx: 44, dy: -30, d: 180 },
               { t: '☾', c: '#9eb8f8', s: 16, x: 10, y: -4, dx: 22, dy: -54, d: 360 }],
        poke: [{ t: '♪', c: '#6a82e0', s: 18, x: 6, y: -4, dx: 36, dy: -34, d: 0, dur: 1100 },
               { t: '!', c: '#e07a9c', s: 18, x: 20, y: 10, dx: 42, dy: -18, d: 80, dur: 1100 },
               { t: '✧', c: '#9eb8f8', s: 15, x: 12, y: -10, dx: 34, dy: -44, d: 160, dur: 1150 }],
        love: [{ t: '♫', c: '#6a82e0', s: 18, x: 2, y: 4, dx: 28, dy: -46, d: 0 },
               { t: '☾', c: '#99b4ff', s: 17, x: 18, y: 10, dx: 42, dy: -34, d: 160 },
               { t: '♥', c: '#ee7ea4', s: 18, x: 10, y: -4, dx: 30, dy: -54, d: 340 },
               { t: '♪', c: '#7a94eb', s: 16, x: 6, y: 14, dx: 18, dy: -58, d: 520 }],
      },
    },
    qwen: {
      bubble: 'soft',
      poses: { pat: ['pat', 'proud'], poke: ['surprised', 'annoyed'], love: ['gift', 'happy'], talk: ['proud', 'hum'] },
      motions: { pat: 'ep-lady-fan', poke: 'ep-lady-flutter', love: 'ep-lady-flourish', talk: 'ep-gentle-talk' },
      fx: {
        pat:  [{ t: '❖', c: '#5b6bd6', s: 17, x: 2, y: 2, dx: 28, dy: -42, d: 0 },
               { t: '✦', c: '#d9a441', s: 16, x: 18, y: 12, dx: 42, dy: -30, d: 180 },
               { t: '♥', c: '#e884a0', s: 16, x: 10, y: -4, dx: 22, dy: -52, d: 360 }],
        poke: [{ t: '❖', c: '#6d7ee0', s: 17, x: 6, y: -4, dx: 32, dy: -32, d: 0, dur: 1050 },
               { t: '?', c: '#d9a441', s: 18, x: 18, y: 10, dx: 42, dy: -20, d: 100, dur: 1100 }],
        love: [{ t: '❖', c: '#5b6bd6', s: 17, x: 2, y: 4, dx: 26, dy: -44, d: 0 },
               { t: '✦', c: '#e0ad48', s: 17, x: 18, y: 10, dx: 42, dy: -34, d: 180 },
               { t: '♥', c: '#eb7fa0', s: 18, x: 10, y: -4, dx: 30, dy: -54, d: 360 },
               { t: '✦', c: '#8694ea', s: 15, x: 6, y: 14, dx: 18, dy: -58, d: 540 }],
      },
    },
    grok: {
      bubble: 'snap',
      poses: { pat: ['sass', 'pat'], poke: ['sass', 'puffed', 'surprised'], love: ['proud', 'happy'], talk: ['sass', 'proud'] },
      motions: { pat: 'ep-cocky-lean', poke: 'ep-sassy-snap', love: 'ep-devil-strut', talk: 'ep-sassy-talk' },
      fx: {
        pat:  [{ t: '✕', c: '#c89b32', s: 17, x: 4, y: 2, dx: 32, dy: -40, d: 80 },
               { t: '✦', c: '#e0b044', s: 16, x: 18, y: 10, dx: 44, dy: -26, d: 240 },
               { t: '♥', c: '#d84b5a', s: 15, x: 10, y: -4, dx: 24, dy: -52, d: 400 }],
        poke: [{ t: '⚡', c: '#d8a434', s: 19, x: 6, y: -6, dx: 36, dy: -34, d: 0, dur: 1000 },
               { t: '✕', c: '#d84b5a', s: 18, x: 20, y: 8, dx: 46, dy: -16, d: 60, dur: 1000 },
               { t: '?', c: '#c19a3a', s: 17, x: 12, y: -10, dx: 36, dy: -44, d: 120, dur: 1050 }],
        love: [{ t: '✦', c: '#d8a434', s: 18, x: 2, y: 4, dx: 28, dy: -44, d: 0 },
               { t: '♥', c: '#e04c5a', s: 18, x: 18, y: 10, dx: 42, dy: -34, d: 160 },
               { t: '✕', c: '#c89b32', s: 16, x: 10, y: -4, dx: 32, dy: -54, d: 320 },
               { t: '♥', c: '#e86874', s: 15, x: 6, y: 14, dx: 18, dy: -58, d: 480 }],
      },
    },
    glm: {
      bubble: 'snap',
      poses: { pat: ['pricetag', 'pat'], poke: ['pricetag', 'masked', 'surprised'], love: ['proud', 'happy'], talk: ['pricetag', 'hum'] },
      motions: { pat: 'ep-fox-sly', poke: 'ep-fox-vanish', love: 'ep-fox-gleam', talk: 'ep-composed-talk' },
      fx: {
        pat:  [{ t: '¥', c: '#d8a336', s: 18, x: 4, y: 2, dx: 32, dy: -42, d: 140 },
               { t: '◆', c: '#546cc2', s: 16, x: 18, y: 12, dx: 42, dy: -28, d: 320 },
               { t: '✦', c: '#8ea2db', s: 15, x: 10, y: -4, dx: 22, dy: -52, d: 500 }],
        poke: [{ t: '◆', c: '#4b5a8a', s: 16, x: 6, y: -4, dx: 30, dy: -30, d: 0, dur: 1000 },
               { t: '¥', c: '#d8a336', s: 18, x: 18, y: 8, dx: 42, dy: -22, d: 520, dur: 1150 }],
        love: [{ t: '◆', c: '#546cc2', s: 17, x: 2, y: 4, dx: 26, dy: -44, d: 0 },
               { t: '✦', c: '#d8a336', s: 17, x: 18, y: 10, dx: 42, dy: -34, d: 180 },
               { t: '♥', c: '#e87ea0', s: 17, x: 10, y: -4, dx: 30, dy: -54, d: 340 },
               { t: '◆', c: '#7a8fd4', s: 14, x: 6, y: 14, dx: 18, dy: -56, d: 520 }],
      },
    },
    minimax: {
      bubble: 'spring',
      poses: { pat: ['filming', 'pat'], poke: ['surprised', 'filming'], love: ['happy', 'proud'], talk: ['filming', 'hum'] },
      motions: { pat: 'ep-director-nod', poke: 'ep-clapper-snap', love: 'ep-action-bounce', talk: 'ep-whale-talk' },
      fx: {
        pat:  [{ t: '★', c: '#e0527a', s: 18, x: 2, y: 2, dx: 30, dy: -42, d: 0 },
               { t: '♪', c: '#f29558', s: 17, x: 18, y: 12, dx: 44, dy: -28, d: 160 },
               { t: '♥', c: '#ee6f92', s: 16, x: 10, y: -4, dx: 22, dy: -54, d: 320 }],
        poke: [{ t: '!', c: '#e0527a', s: 19, x: 6, y: -6, dx: 34, dy: -34, d: 0, dur: 1050 },
               { t: '★', c: '#f29558', s: 17, x: 20, y: 8, dx: 44, dy: -18, d: 80, dur: 1100 },
               { t: '✦', c: '#f5b04c', s: 15, x: 12, y: -10, dx: 36, dy: -44, d: 160, dur: 1100 }],
        love: [{ t: '★', c: '#e0527a', s: 18, x: 2, y: 4, dx: 28, dy: -46, d: 0 },
               { t: '♪', c: '#f29558', s: 17, x: 18, y: 10, dx: 42, dy: -34, d: 160 },
               { t: '♥', c: '#f06b92', s: 18, x: 10, y: -4, dx: 30, dy: -54, d: 340 },
               { t: '★', c: '#f5b04c', s: 15, x: 6, y: 14, dx: 18, dy: -60, d: 520 }],
      },
    },
    doubao: {
      bubble: 'spring',
      poses: { pat: ['pat', 'happy'], poke: ['surprised', 'oops'], love: ['starspin', 'happy'], talk: ['hum', 'happy'] },
      motions: { pat: 'ep-mascot-bounce', poke: 'ep-mascot-duck', love: 'ep-mascot-cheer', talk: 'ep-cat-talk' },
      fx: {
        pat:  [{ t: '◎', c: '#6a5ad8', s: 17, x: 2, y: 2, dx: 30, dy: -42, d: 0 },
               { t: '✦', c: '#38b8c9', s: 17, x: 18, y: 12, dx: 44, dy: -28, d: 160 },
               { t: '♥', c: '#f07aa6', s: 16, x: 10, y: -4, dx: 22, dy: -52, d: 320 }],
        poke: [{ t: '!', c: '#6a5ad8', s: 18, x: 6, y: -4, dx: 32, dy: -32, d: 0, dur: 1050 },
               { t: '◎', c: '#38b8c9', s: 17, x: 20, y: 10, dx: 42, dy: -18, d: 100, dur: 1100 },
               { t: '?', c: '#8d7ee8', s: 16, x: 12, y: -10, dx: 36, dy: -44, d: 200, dur: 1150 }],
        love: [{ t: '◎', c: '#6a5ad8', s: 18, x: 2, y: 4, dx: 28, dy: -46, d: 0 },
               { t: '✦', c: '#38b8c9', s: 17, x: 18, y: 10, dx: 42, dy: -34, d: 160 },
               { t: '♥', c: '#f07aa6', s: 18, x: 10, y: -4, dx: 30, dy: -54, d: 340 },
               { t: '◎', c: '#54c4d4', s: 15, x: 6, y: 14, dx: 18, dy: -60, d: 520 }],
      },
    },
    _default: {
      bubble: 'spring',
      poses: { pat: ['pat'], poke: ['surprised'], love: ['happy'], talk: ['hum'] },
      motions: { pat: 'edge-pat', poke: 'edge-poke', love: 'edge-love', talk: 'edge-talk' },
      fx: {
        pat:  [{ t: '♥', c: '#f07b9a', s: 18, x: 0, y: 0, dx: 28, dy: -42, d: 0 },
               { t: '✦', c: '#f3b24c', s: 16, x: 18, y: 12, dx: 42, dy: -28, d: 160 },
               { t: '♥', c: '#f07b9a', s: 14, x: 10, y: -4, dx: 20, dy: -54, d: 320 }],
        poke: [{ t: '!', c: '#e86b58', s: 18, x: 6, y: -4, dx: 30, dy: -32, d: 0, dur: 1050 },
               { t: '✦', c: '#f2a93b', s: 16, x: 20, y: 12, dx: 44, dy: -16, d: 70, dur: 1050 },
               { t: '?', c: '#e86b58', s: 15, x: 14, y: -10, dx: 36, dy: -44, d: 140, dur: 1050 }],
        love: [{ t: '♥', c: '#f26b91', s: 19, x: 2, y: 4, dx: 24, dy: -46, d: 0 },
               { t: '♥', c: '#f26b91', s: 14, x: 18, y: 10, dx: 40, dy: -34, d: 180 },
               { t: '✦', c: '#f3b24c', s: 16, x: 10, y: -4, dx: 32, dy: -54, d: 360 },
               { t: '♥', c: '#f26b91', s: 19, x: 6, y: 14, dx: 18, dy: -60, d: 540 }],
      },
    },
  }

  const ALL_MOTIONS = [...new Set(Object.values(PROFILES).flatMap(p => Object.values(p.motions)))]
  const ALL_BUBBLES = ['edge-bub-soft', 'edge-bub-spring', 'edge-bub-snap']

  function baseOf(id) {
    if (typeof id !== 'string' || !id) return '_default'
    if (PROFILES[id]) return id
    const base = id.split('-')[0]
    return PROFILES[base] ? base : '_default'
  }

  function svgOf(id, kind) {
    const k = kind === 'poke' || kind === 'love' ? kind : kind === 'pat' ? 'pat' : null
    if (!k) return ''
    const set = SVG_PROPS[baseOf(id)] || SVG_PROPS._default
    const fn = set[k] || SVG_PROPS._default[k]
    return fn ? `<svg class="efx-svg" viewBox="0 0 116 116" xmlns="http://www.w3.org/2000/svg">${fn()}</svg>` : ''
  }

  function preloadPoses(id) {
    const p = PROFILES[baseOf(id)] || PROFILES._default
    return [...new Set(Object.values(p.poses).flat())]
  }

  function resolve(id, kind) {
    const k = kind === 'poke' || kind === 'love' || kind === 'talk' ? kind : 'pat'
    const persona = baseOf(id)
    const p = PROFILES[persona] || PROFILES._default
    return {
      persona,
      motion: p.motions[k] || PROFILES._default.motions[k],
      bubble: 'edge-bub-' + (p.bubble || 'spring'),
      poses: p.poses[k] || PROFILES._default.poses[k] || [],
      fx: p.fx[k] || [],
      svg: svgOf(persona, k),
    }
  }

  return { PROFILES, ALL_MOTIONS, ALL_BUBBLES, baseOf, svgOf, preloadPoses, resolve }
})
