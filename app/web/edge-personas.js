// 贴边原地互动的角色性格编舞、表现立绘与手绘风 SVG 道具特效：
// 每个角色从屏幕边缘斜身探出自己的表情立绘，配专属动作和贴纸风小道具。
// 纯数据 + 纯函数，桌宠页（index.html）直接引，单测（tests/edge_personas.test.js）直接 require。
;(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory()
  else root.EdgePersonas = factory()
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict'

  const INK = '#4a2418'

  // ---- 贴纸风小道具 ----
  // 画布都是 64×64：先垫一圈白边，再画深棕线的形状，明暗只用两层平涂（和立绘的赛璐璐上色一致）。
  // 每件是一张不动的图，动的是外面那层（index.html 的 .ei-*，只用 transform / opacity），
  // 所以演的时候不用逐帧重画。别把动画类挂到图里面的零件上。
  const W = '#fff'
  // 一个形状：白边 + 填色 + 描线
  const S = (d, fill, w = 2.6, ink = INK) =>
    `<path d="${d}" fill="${W}" stroke="${W}" stroke-width="${w + 5}" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<path d="${d}" fill="${fill}" stroke="${ink}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`
  const F = (d, fill, o = 1) => `<path d="${d}" fill="${fill}"${o < 1 ? ` opacity="${o}"` : ''}/>`
  const L = (d, c = INK, w = 2.2) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
  const at = (x, y, k, body, r = 0) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${k}) translate(-32 -32)">${body}</g>`
  const circ = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`

  const HEART = 'M32 55C14 43 7 33 9 22C11 11 25 9 32 20C39 9 53 11 55 22C57 33 50 43 32 55Z'
  const STAR4 = 'M32 6C34.5 23 41 29.5 58 32C41 34.5 34.5 41 32 58C29.5 41 23 34.5 6 32C23 29.5 29.5 23 32 6Z'
  const STAR5 = 'M32 7L39.6 23.500L57.5 25.700L44.3 38L47.7 55.700L32 47L16.3 55.700L19.7 38L6.5 25.700L24.4 23.500Z'
  const DROP = 'M32 8C24 23 15 31 15 41C15 51 23 57 32 57C41 57 49 51 49 41C49 31 40 23 32 8Z'
  const BUBBLE = 'M19 9H45C52 9 57 14 57 21V33C57 40 52 45 45 45H30L19 56L21 45H19C12 45 7 40 7 33V21C7 14 12 9 19 9Z'

  const ART = {
    heart: (c = '#ff86a0', s = '#ee5f82') => S(HEART, c) + F('M32 52C46 42 53 33 52 23C46 36 36 42 20 43C24 47 28 50 32 52Z', s, .75) + F('M16 23C17 17 22 16 25 18C21 19 19 22 19 27C16 27 15.5 25 16 23Z', W, .9),
    spark: (c = '#ffd669', s = '#f2ae3a') => S(STAR4, c) + F('M32 53C33.5 40 40 34 53 32C42 33 33 33 25 39C29 42 31 46 32 53Z', s, .8) + F(circ(28, 26, 2.6), W, .95),
    star: (c = '#ff86a6', s = '#ec5b86') => S(STAR5, c) + F('M32 44L45 51L42 37L53 27C47 34 38 40 20 42L19 51Z', s, .7) + F('M31 14L27 24L18 25.500C24 21 27 19 31 14Z', W, .8),
    drop: (c = '#8fd6fb', s = '#56aee9') => S(DROP, c, 2.6, '#2c5f8f') + F('M32 54C41 54 46 49 46 41C41 48 32 51 21 49C24 52 28 54 32 54Z', s) + F('M24 34C21 38 20 41 21 44C24 44 26 38 27 33C26 32 25 32 24 34Z', W, .95),
    note: (c = '#7f95ee', s = '#5b72d4') => S('M24 14L50 8V41A8 7 0 1 1 44 34V20L30 23V47A8 7 0 1 1 24 40Z', c) + F('M30 17L44 14V19L30 22Z', s) + F(circ(20, 44, 2), W, .9),
    flower: (c = '#ffb84f', s = '#f08f2e') => {
      let p = ''
      for (let i = 0; i < 8; i++) p += `<g transform="rotate(${i * 45} 32 32)"><path d="M32 30C24 23 24 9 32 5C40 9 40 23 32 30Z" fill="${W}" stroke="${W}" stroke-width="7" stroke-linejoin="round"/></g>`
      for (let i = 0; i < 8; i++) p += `<g transform="rotate(${i * 45} 32 32)"><path d="M32 30C24 23 24 9 32 5C40 9 40 23 32 30Z" fill="${i % 2 ? c : '#ffcf7d'}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>${L('M32 24V15', s, 1.8)}</g>`
      return p + S(circ(32, 32, 8.5), '#c9692a', 2.2) + F(circ(29.5, 29.5, 2.4), '#f0a562')
    },
    // 对话泡：里面是画出来的符号，不用字体（各系统字形不一样）
    bubble: (mark = 'bang', c = '#ee7b3a') => S(BUBBLE, '#fffdf8') + F('M12 34C13 39 16 41 20 41H45C50 41 53 38 53 33C50 37 46 38 40 38H20C16 38 14 37 12 34Z', '#f1e4d6') +
      (mark === 'dots' ? F(circ(20, 27, 3.6) + circ(32, 27, 3.6) + circ(44, 27, 3.6), c)
        : mark === 'both' ? F('M21 14H28L26.5 30H22.500Z' + circ(24.5, 35, 2.7), c) + L('M36 19C37 14 46 14 46 20C46 25 41 25 41 30', c, 4) + F(circ(41, 35.5, 2.5), c)
          : mark === 'ask' ? L('M25 20C26 13 39 13 39 21C39 27 32 26 32 31', c, 4.6) + F(circ(32, 37, 2.8), c)
            : F('M28 13H36L34.3 30H29.700Z' + circ(32, 35.5, 3), c)),
    crystal: (c = '#e9e4ff', s = '#b9aef0') => S('M32 5L50 22L32 59L14 22Z', c, 2.6, '#5f6796') + F('M32 59L50 22H38Z', s) + F('M14 22L32 5L26 22Z', W, .85) + F('M26 22H38L32 59Z', '#d5ccfa') + L('M14 22H50M26 22L32 5L38 22M26 22L32 59L38 22', '#7f86b5', 1.5),
    crystalHeart: () => S(HEART, '#efe6ff', 2.6, '#5f6796') + F('M32 55L46 24L55 22C57 33 50 43 32 55Z', '#c3aeec') + F('M32 20L20 26L32 55L44 26Z', '#e2c3ee') + F('M9 22C11 13 19 11 25 14L20 26Z', W, .85) + L('M9.5 26H54.500M20 26L25 14M44 26L39 14M20 26L32 55L44 26L32 20Z', '#8d86bd', 1.4),
    glint: () => F(circ(32, 32, 21), '#cfd6ff', .45) + S(STAR4, '#f5f7ff', 2.4, '#5f6fa3') + F('M32 53C33.5 40 40 34 53 32C42 33 33 33 25 39C29 42 31 46 32 53Z', '#aab8ee') + F(circ(32, 32, 4), W),
    paw: () => S('M32 32C42 32 50 40 48 48C46 56 38 53 32 53C26 53 18 56 16 48C14 40 22 32 32 32Z', '#ff9fd0') + S(circ(13, 29, 5.5), '#ff9fd0', 2.2) + S(circ(25, 18, 6), '#ff9fd0', 2.2) + S(circ(40, 18, 6), '#ff9fd0', 2.2) + S(circ(51, 29, 5.5), '#ff9fd0', 2.2) + F('M24 40C26 36 30 36 32 37C28 38 26 41 25 44C23 44 23 42 24 40Z', W, .85),
    bolt: (c = '#ffd749', s = '#f5a92e') => S('M37 5L13 36H28L22 59L51 26H35Z', c) + F('M22 59L51 26H45L28 47Z', s) + F('M34 13L21 31H26L35 14Z', W, .75),
    whale: () => S('M8 36C8 23 20 18 32 20C42 21 46 28 50 28C48 22 49 17 54 14C55 19 57 20 61 20C60 26 57 30 54 33C54 45 44 53 30 53C16 53 8 47 8 36Z', '#6fb2f6', 2.6, '#24406f') + F('M10 41C18 45 34 45 46 40C42 48 36 51 29 51C18 51 12 47 10 41Z', '#eaf6ff') + F(circ(20, 35, 2.8), '#24406f') + F(circ(19, 34, 1), W) + F('M24 40C27 42 30 42 32 40', 'none') + L('M24 41C26 43 29 43 31 41', '#24406f', 1.8) + F(circ(16, 40, 2.3), '#ffa9b8', .9) + L('M29 15C29 9 24 8 22 10M29 15C29 9 34 7 37 10', '#4aa3ee', 3),
    anger: () => F(circ(32, 32, 27), W) + F(circ(32, 32, 24), '#ffe4e2') + L('M13 26C22 27 27 22 26 13M38 13C37 22 42 27 51 26M51 38C42 37 37 42 38 51M26 51C27 42 22 37 13 38', '#a82f38', 8.5) + L('M13 26C22 27 27 22 26 13M38 13C37 22 42 27 51 26M51 38C42 37 37 42 38 51M26 51C27 42 22 37 13 38', '#f4545d', 5),
    moon: () => S('M41 8C22 8 10 21 10 34C10 48 21 58 35 57C45 56 52 50 55 42C45 47 32 43 29 31C27 21 32 12 41 8Z', '#ffe38a') + F('M12 38C15 49 24 55 35 54C42 53 48 50 51 46C36 52 20 48 12 38Z', '#f4bd4c') + F('M20 22C23 17 27 14 31 12C27 17 25 22 25 27C22 28 19 26 20 22Z', W, .75) + at(48, 22, .42, ART.note()),
    noteBreak: () => S('M12 20L23 13L29 25L40 15L45 27L55 21', 'none', 3, '#6a80dc') + at(33, 41, .62, ART.note('#ff9ab8', '#e8648f'), -14),
    fan: () => S('M32 56L6 28C18 10 46 10 58 28Z', '#eef0ff', 2.6, '#36408c') + F('M32 45L12.5 26.500C22 14 42 14 51.5 26.500Z', '#8d9cf0') + F('M32 45L41 17.500C46 19.5 49 22.5 51.5 26.500Z', '#6b7be0') + L('M32 54L18 18.500M32 54L25.5 15.800M32 54V15M32 54L38.5 15.800M32 54L46 18.5', '#dfa945', 1.9) + S(circ(32, 54, 4), '#f0bb52', 2) + L('M32 58C31 61 33 62 32 64', '#dfa945', 2.2),
    gift: () => S('M11 28H53V56H11Z', '#8493ee', 2.6, '#36408c') + F('M42 28H53V56H42Z', '#6675d8') + S('M8 19H56V30H8Z', '#a5b1f8', 2.6, '#36408c') + F('M28 19H36V56H28Z', '#ffd573') + L('M28 20V55M36 20V55', '#c4913a', 1.5) + S('M32 19C22 19 17 14 20 9C24 5 31 10 32 19C33 10 40 5 44 9C47 14 42 19 32 19Z', '#ffd573', 2.2),
    devilHeart: () => S('M17 15C13 12 12 7 13 3C18 5 23 8 25 13M47 15C51 12 52 7 51 3C46 5 41 8 39 13', '#3a3038', 2.4, '#241c26') + S('M50 46C58 47 60 53 55 56L62 58L58 62', 'none', 2.6, '#3a3038') + at(32, 34, .93, ART.heart('#ef5468', '#c43049')),
    crown: () => S('M9 49L5 20L20 32L32 10L44 32L59 20L55 49Z', '#ffcf57') + F('M13 45L10 29L20 37L32 20C30 30 28 40 24 45Z', '#ffe59c') + S('M9 47H55V55H9Z', '#f0ab3a', 2.4) + F(circ(32, 38, 4.5), '#ef5468') + F(circ(18, 41, 2.8) + circ(46, 41, 2.8), W) + S(circ(32, 9, 3.6), '#ef5468', 2),
    tag: (up = false) => L('M32 3C29 7 35 9 32 14', INK, 2.4) + S('M32 9L50 22V54C50 57 48 59 45 59H19C16 59 14 57 14 54V22Z', '#fff3cf') + F('M45 25V54H18C18 56 19 56.5 20 56.500H45C47 56.5 48 55.5 48 54V24Z', '#f1d38d') + S(circ(32, 20, 3), '#8a5a34', 1.6) + (up ? L('M20 30L26 38L32 30M26 38V52M21 42H31M21 47H31', '#d8453f', 3.2) + L('M41 51V34M36.5 39L41 33.500L45.5 39', '#d8453f', 3.2) : L('M24 30L32 40L40 30M32 40V54M25 44H39M25 49H39', '#d18a1d', 3.4)),
    coin: () => S(circ(32, 32, 25), '#ffd75c') + F('M54 36C52 47 43 54 32 54C22 54 14 49 10 40C20 50 42 50 54 36Z', '#f2ab35') + `<circle cx="32" cy="32" r="18.5" fill="none" stroke="#c8872a" stroke-width="2"/>` + L('M24 21L32 31L40 21M32 31V45M25 35H39M25 40H39', '#a8651a', 3.6) + F('M14 26C16 19 21 15 26 13C22 18 19 22 18 28C15 30 13 29 14 26Z', W, .8),
    rec: () => S('M10 14H54C57 14 59 16 59 19V45C59 48 57 50 54 50H10C7 50 5 48 5 45V19C5 16 7 14 10 14Z', '#3b323f') + F('M9 20C9 18 10 18 11 18H53C54 18 55 18 55 20V44C55 46 54 46 53 46H11C10 46 9 46 9 44Z', '#ffe9ef') + L('M14 27V23H19M45 23H50V27M50 37V41H45M19 41H14V37', '#ff6a90', 2.6) + S(circ(32, 32, 7), '#ff4b69', 2.2) + F(circ(29.5, 29.5, 2), W, .9),
    clapper: () => S('M8 27H56V53C56 55 55 56 53 56H11C9 56 8 55 8 53Z', '#463c4b') + F('M11 45H53V53H11Z', '#322a37') + L('M15 36H37M15 43H29', '#d9cfe0', 2.4) + at(46, 42, .24, ART.star()) + S('M7 24L52 9L55 17L10 32Z', '#ffe9ef') + F('M14 21.600L21 19.300L22 28L15 30.300ZM28 17L35 14.600L36.5 23.200L29.5 25.500ZM42 12.300L49 10L51 18.300L44 20.700Z', '#ff6a90') + S(circ(10, 28, 2.6), '#ffd669', 1.8),
    bun: (mouth = 'M28 42C30 45 34 45 36 42') => S('M32 12C49 12 59 26 58 40C57 51 47 55 32 55C17 55 7 51 6 40C5 26 15 12 32 12Z', '#fff6ea') + F('M10 44C18 50 44 51 55 41C54 49 46 52 32 52C20 52 12 50 10 44Z', '#f3d9bd') + L('M32 13C31 18 27 20 23 20M32 13C33 18 37 20 41 20M32 13V21', '#b98a63', 2.2) + S('M32 13C28 11 28 6 32 4C36 6 36 11 32 13Z', '#8c7bf0', 2) + F(circ(22, 36, 3) + circ(42, 36, 3), INK) + F(circ(21, 35, 1.1) + circ(41, 35, 1.1), W) + F(circ(15.5, 42, 3.2) + circ(48.5, 42, 3.2), '#ffaebb', .9) + L(mouth, INK, 2),
    book: () => S('M13 9H49C52 9 54 11 54 14V52C54 55 52 57 49 57H13Z', '#465089', 2.6, '#252c55') + F('M47 9H49C52 9 54 11 54 14V52C54 55 52 57 49 57H47Z', '#323a6b') + L('M13 17H20M13 28H20M13 39H20M13 50H20M20 10V56', '#e6d7a8', 2) + S('M27 15H43V42H27Z', '#fbf3dc', 1.8, '#252c55') + F(circ(35, 24, 3) + circ(39.5, 28, 3) + circ(37.7, 33, 3) + circ(32.3, 33, 3) + circ(30.5, 28, 3), '#d8404a') + F(circ(35, 29, 1.6), '#ffd98a'),
    hairpin: () => S('M6 24L54 10L55.5 14.500L7.5 28Z', '#e8bd62', 2.2) + S(circ(44, 17, 6.5), '#f4d385', 2.2) + L('M44 23V31', '#c8963c', 2) + S(circ(44, 32, 4), '#fbf7ef', 2) + S(circ(44, 40, 3.2), '#8bd8da', 2) + S('M40 45H48L51 60C46 58 42 58 37 60Z', '#a9e6e4', 2.2, '#3a7d82') + L('M42 48L41 57M46 48L47 57', '#5cb5b8', 1.5),
    seal: () => S('M25 11C25 5 39 5 39 11C39 17 36 18 36 25H28C28 18 25 17 25 11Z', '#d8404a', 2.4) + S('M17 25H47V35H17Z', '#e85a60', 2.4) + F('M39 25H47V35H39Z', '#b92f3c') + F('M29 9C30 7.5 32 7.5 33 8C31 10 30.5 13 31 16C28.5 15 28 11 29 9Z', W, .7) + at(32, 49, .4, S(circ(32, 18, 9) + circ(46, 28, 9) + circ(41, 44, 9) + circ(23, 44, 9) + circ(18, 28, 9), '#ee6a6e', 2, '#b92f3c') + F(circ(32, 33, 6), '#ffe0a0')),
  }

  // 每次互动摆哪几件：[哪张图, 边长 px, 离人物那侧的横向 px, 从上往下 px, 动法, 晚几毫秒出现]
  // 第一件是主角；最多三件，再多就乱了。左右两边自动镜像位置（图本身不翻，字和符号不会反）
  const PROPS = {
    claude: {
      pat: [[ART.flower(), 50, 14, 24, 'turn', 0], [ART.heart(), 24, 62, 12, 'float', 140], [ART.spark(), 18, 2, 6, 'beat', 260]],
      poke: [[ART.bubble('bang'), 50, 12, 20, 'pop', 0], [ART.drop(), 23, 62, 44, 'bob', 160]],
      love: [[ART.heart(), 52, 14, 22, 'beat', 0], [ART.flower(), 27, 62, 8, 'turn', 140], [ART.spark(), 19, 4, 4, 'float', 260]],
    },
    gpt: {
      pat: [[ART.crystal(), 52, 14, 20, 'bob', 0], [ART.glint(), 26, 60, 10, 'beat', 180]],
      poke: [[ART.glint(), 62, 10, 14, 'pop', 0], [ART.bubble('dots', '#7382ad'), 30, 66, 46, 'bob', 220]],
      love: [[ART.crystalHeart(), 54, 14, 20, 'beat', 0], [ART.glint(), 26, 64, 6, 'float', 160], [ART.crystal(), 20, 2, 4, 'bob', 280]],
    },
    gemini: {
      pat: [[ART.spark('#ff9ed2', '#c77bf0'), 54, 12, 20, 'turn', 0], [ART.paw(), 28, 62, 8, 'bob', 150], [ART.spark(), 18, 2, 4, 'beat', 270]],
      poke: [[ART.bolt(), 54, 12, 16, 'shake', 0], [ART.bubble('bang', '#e84f98'), 32, 62, 8, 'pop', 130]],
      love: [[ART.paw(), 48, 14, 24, 'beat', 0], [ART.heart('#ff8fc4', '#e65da2'), 27, 62, 10, 'float', 140], [ART.spark('#c4a4ff', '#9670ea'), 20, 4, 4, 'turn', 260]],
    },
    deepseek: {
      pat: [[ART.whale(), 58, 12, 18, 'swim', 0], [ART.drop(), 20, 70, 6, 'float', 180]],
      poke: [[ART.anger(), 46, 16, 22, 'beat', 0], [ART.drop(), 23, 64, 44, 'bob', 160]],
      love: [[ART.whale(), 58, 12, 24, 'swim', 0], [ART.heart(), 28, 58, 2, 'float', 150], [ART.heart('#8cc9ff', '#5aa5ee'), 18, 12, 2, 'float', 300]],
    },
    kimi: {
      pat: [[ART.moon(), 54, 14, 18, 'sway', 0], [ART.note(), 23, 66, 6, 'float', 160]],
      poke: [[ART.noteBreak(), 60, 10, 16, 'shake', 0]],
      love: [[ART.note('#8ea2f4', '#5b72d4'), 48, 14, 22, 'sway', 0], [ART.heart(), 27, 60, 8, 'float', 140], [ART.spark(), 18, 4, 4, 'beat', 260]],
    },
    qwen: {
      pat: [[ART.fan(), 58, 12, 18, 'fan', 0], [ART.spark(), 20, 68, 6, 'beat', 180]],
      poke: [[ART.bubble('ask', '#5f6fdc'), 50, 14, 20, 'pop', 0], [ART.drop(), 21, 64, 46, 'bob', 160]],
      love: [[ART.gift(), 52, 14, 24, 'bob', 0], [ART.heart(), 27, 60, 6, 'float', 140], [ART.spark(), 19, 6, 4, 'beat', 260]],
    },
    grok: {
      pat: [[ART.devilHeart(), 54, 14, 18, 'sway', 0], [ART.spark('#ffcf57', '#eda433'), 20, 66, 6, 'beat', 170]],
      poke: [[ART.bolt('#ffd04a', '#ef8f2e'), 54, 12, 16, 'shake', 0], [ART.anger(), 27, 62, 8, 'beat', 130]],
      love: [[ART.crown(), 52, 14, 22, 'bob', 0], [ART.devilHeart(), 28, 62, 6, 'float', 150], [ART.spark('#ffcf57', '#eda433'), 18, 4, 4, 'beat', 270]],
    },
    glm: {
      pat: [[ART.tag(), 56, 14, 14, 'swing', 0], [ART.spark(), 19, 64, 8, 'beat', 180]],
      poke: [[ART.tag(true), 60, 12, 12, 'swing', 0], [ART.coin(), 24, 66, 42, 'bob', 160]],
      love: [[ART.coin(), 48, 16, 24, 'beat', 0], [ART.heart(), 27, 60, 8, 'float', 140], [ART.coin(), 19, 4, 6, 'float', 260]],
    },
    minimax: {
      pat: [[ART.rec(), 58, 12, 18, 'pop', 0], [ART.star(), 23, 68, 4, 'turn', 170]],
      poke: [[ART.clapper(), 58, 12, 16, 'shake', 0], [ART.bubble('bang', '#ff4b78'), 28, 68, 4, 'pop', 160]],
      love: [[ART.star(), 52, 14, 20, 'beat', 0], [ART.heart(), 25, 62, 8, 'float', 140], [ART.star('#ffd669', '#f2ae3a'), 20, 4, 4, 'turn', 260]],
    },
    doubao: {
      pat: [[ART.bun(), 52, 14, 22, 'bob', 0], [ART.heart(), 23, 62, 8, 'float', 150]],
      poke: [[ART.bubble('both', '#6c5ce7'), 52, 14, 16, 'pop', 0], [ART.bun('M29 44C30 41 34 41 35 44'), 30, 64, 44, 'shake', 140]],
      love: [[ART.bun('M27 41C28 47 36 47 37 41Z'), 54, 14, 22, 'bob', 0], [ART.heart(), 27, 62, 4, 'float', 140], [ART.spark('#8fe3e6', '#4cc0cc'), 20, 4, 4, 'turn', 260]],
    },
    hunyuan: {
      pat: [[ART.hairpin(), 56, 14, 16, 'swing', 0], [ART.heart('#f2787c', '#d8404a'), 22, 66, 8, 'float', 180]],
      poke: [[ART.bubble('dots', '#465089'), 50, 14, 20, 'pop', 0], [ART.drop(), 21, 64, 46, 'bob', 180]],
      love: [[ART.seal(), 54, 14, 18, 'stamp', 0], [ART.book(), 30, 62, 8, 'bob', 160]],
    },
    _default: {
      pat: [[ART.heart(), 48, 14, 22, 'beat', 0], [ART.spark(), 21, 60, 10, 'float', 150]],
      poke: [[ART.bubble('bang'), 50, 14, 20, 'pop', 0]],
      love: [[ART.heart(), 52, 14, 20, 'beat', 0], [ART.heart('#ffb0c2', '#f07b9a'), 25, 62, 8, 'float', 140], [ART.spark(), 19, 4, 4, 'float', 260]],
    },
  }

  // poses：角色在不同互动下优先切换的真实表现立绘（按顺序找第一个已装立绘，找不到退回 edge_*_peek）
  // motions：挂在 #body 上的 CSS 动画类（都在 index.html 定义，入场 + 持续节奏不僵住）
  // bubble：气泡弹出风格（soft 轻柔滑出 / spring 弹性冒出 / snap 干脆利落）
  const PROFILES = {
    claude: {
      bubble: 'soft',
      poses: { pat: ['pat', 'coaxed'], poke: ['surprised', 'sorry'], love: ['clawd', 'happy'], talk: ['hum', 'pat'] },
      motions: { pat: 'ep-shy-nuzzle', poke: 'ep-shy-hide', love: 'ep-gentle-sway', talk: 'ep-gentle-talk' },
    },
    gpt: {
      bubble: 'soft',
      poses: { pat: ['pat', 'proud'], poke: ['annoyed', 'surprised'], love: ['proud', 'happy'], talk: ['proud'] },
      motions: { pat: 'ep-aloof-nod', poke: 'ep-dragon-glare', love: 'ep-proud-lift', talk: 'ep-composed-talk' },
    },
    gemini: {
      bubble: 'spring',
      poses: { pat: ['pat', 'happy'], poke: ['surprised', 'puffed'], love: ['float', 'happy'], talk: ['hum', 'happy'] },
      motions: { pat: 'ep-cat-purr', poke: 'ep-cat-poof', love: 'ep-cat-pounce', talk: 'ep-cat-talk' },
    },
    deepseek: {
      bubble: 'spring',
      poses: { pat: ['pat', 'happy'], poke: ['pout', 'surprised'], love: ['swim', 'happy'], talk: ['slack', 'hum'] },
      motions: { pat: 'ep-whale-wag', poke: 'ep-whale-pout', love: 'ep-whale-splash', talk: 'ep-whale-talk' },
    },
    kimi: {
      bubble: 'spring',
      poses: { pat: ['conduct', 'pat'], poke: ['surprised', 'oops'], love: ['conduct', 'happy'], talk: ['hum', 'conduct'] },
      motions: { pat: 'ep-music-waltz', poke: 'ep-string-twang', love: 'ep-music-encore', talk: 'ep-music-talk' },
    },
    qwen: {
      bubble: 'soft',
      poses: { pat: ['pat', 'proud'], poke: ['surprised', 'annoyed'], love: ['gift', 'happy'], talk: ['proud', 'hum'] },
      motions: { pat: 'ep-lady-fan', poke: 'ep-lady-flutter', love: 'ep-lady-flourish', talk: 'ep-gentle-talk' },
    },
    grok: {
      bubble: 'snap',
      poses: { pat: ['sass', 'pat'], poke: ['sass', 'puffed', 'surprised'], love: ['proud', 'happy'], talk: ['sass', 'proud'] },
      motions: { pat: 'ep-cocky-lean', poke: 'ep-sassy-snap', love: 'ep-devil-strut', talk: 'ep-sassy-talk' },
    },
    glm: {
      bubble: 'snap',
      poses: { pat: ['pricetag', 'pat'], poke: ['pricetag', 'masked', 'surprised'], love: ['proud', 'happy'], talk: ['pricetag', 'hum'] },
      motions: { pat: 'ep-fox-sly', poke: 'ep-fox-vanish', love: 'ep-fox-gleam', talk: 'ep-composed-talk' },
    },
    minimax: {
      bubble: 'spring',
      poses: { pat: ['filming', 'pat'], poke: ['surprised', 'filming'], love: ['happy', 'proud'], talk: ['filming', 'hum'] },
      motions: { pat: 'ep-director-nod', poke: 'ep-clapper-snap', love: 'ep-action-bounce', talk: 'ep-whale-talk' },
    },
    doubao: {
      bubble: 'spring',
      poses: { pat: ['pat', 'happy'], poke: ['surprised', 'oops'], love: ['starspin', 'happy'], talk: ['hum', 'happy'] },
      motions: { pat: 'ep-mascot-bounce', poke: 'ep-mascot-duck', love: 'ep-mascot-cheer', talk: 'ep-cat-talk' },
    },
    hunyuan: {
      bubble: 'soft',
      poses: { pat: ['pat', 'happy'], poke: ['surprised', 'oops'], love: ['proud', 'happy'], talk: ['hum'] },
      motions: { pat: 'ep-scholar-nod', poke: 'ep-scholar-startle', love: 'ep-scholar-stamp', talk: 'ep-composed-talk' },
    },
    _default: {
      bubble: 'spring',
      poses: { pat: ['pat'], poke: ['surprised'], love: ['happy'], talk: ['hum'] },
      motions: { pat: 'edge-pat', poke: 'edge-poke', love: 'edge-love', talk: 'edge-talk' },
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
    if (kind !== 'poke' && kind !== 'love' && kind !== 'pat') return ''
    return (PROPS[baseOf(id)] || PROPS._default)[kind].map(([art, size, x, y, move, delay]) =>
      `<svg class="ei ei-${move}" style="--x:${x}px;--y:${y}px;--w:${size}px;--in:${delay}ms" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">${art}</svg>`).join('')
  }

  // 站在桌面上摸头、戳一下：同一批道具，围着头摆。人站在正中间、头发往下变宽，只有左右上角有空，
  // 所以主角放右上角，两件小的放左上角。没有专属道具的角色返回空，照旧用通用特效
  const DESK = [['right', 12, 14, 1], ['left', 24, 26, 1.15], ['left', 54, 6, 1]]   // [靠哪边, 离那边 px, 从上往下 px, 放大]
  function deskSvgOf(id, kind) {
    const base = baseOf(id)
    if (base === '_default' || (kind !== 'pat' && kind !== 'poke')) return ''
    return PROPS[base][kind].map(([art, size, , , move, delay], i) => {
      const [side, x, y, k] = DESK[i]
      return `<svg class="ei ei-${move}" style="${side}:${x}px;top:${y}px;--w:${Math.round(size * k)}px;--in:${delay}ms" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">${art}</svg>`
    }).join('')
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
      get svg() { return svgOf(persona, k) },
    }
  }

  return { PROFILES, ALL_MOTIONS, ALL_BUBBLES, baseOf, svgOf, deskSvgOf, preloadPoses, resolve }
})
