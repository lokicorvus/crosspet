// 贴边原地互动的角色性格编舞与专属微特效：每个角色按人设走自己的边缘动作和粒子，不千篇一律地上下蠕动。
// 纯数据 + 纯函数，桌宠页（index.html）直接引，单测（tests/edge_personas.test.js）直接 require。
;(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory()
  else root.EdgePersonas = factory()
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict'

  // motion：挂在 #body 上的 CSS 动画类（都在 index.html 定义，切口锁在屏幕边缘不露缝）
  // bubble：气泡弹出风格（soft 轻柔滑出 / spring 弹性冒出 / snap 干脆利落）
  // fx：按互动类型（pat / poke / love / talk）冒出的专属小粒子 [{ t, c 颜色, s 字号, x, y, dx, dy, d 延迟ms, dur? }]
  const PROFILES = {
    claude: {
      bubble: 'soft',
      motions: { pat: 'ep-shy-nuzzle', poke: 'ep-shy-hide', love: 'ep-gentle-sway', talk: 'ep-gentle-talk' },
      fx: {
        pat:  [{ t: '✿', c: '#e89b3c', s: 15, x: 2, y: 2, dx: 24, dy: -34, d: 0 },
               { t: '♥', c: '#f08c68', s: 13, x: 16, y: 12, dx: 34, dy: -24, d: 180 },
               { t: '✦', c: '#f3be68', s: 12, x: 8, y: -4, dx: 18, dy: -46, d: 340 }],
        poke: [{ t: '!', c: '#e08542', s: 15, x: 6, y: -2, dx: 24, dy: -26, d: 0, dur: 950 },
               { t: '✿', c: '#e8a33d', s: 13, x: 18, y: 10, dx: 34, dy: -14, d: 120, dur: 1100 }],
        love: [{ t: '✿', c: '#e89b3c', s: 15, x: 2, y: 4, dx: 22, dy: -38, d: 0 },
               { t: '♥', c: '#f07b96', s: 15, x: 16, y: 10, dx: 34, dy: -30, d: 180 },
               { t: '✦', c: '#f3be68', s: 13, x: 10, y: -4, dx: 26, dy: -48, d: 360 },
               { t: '♥', c: '#f28ca4', s: 12, x: 6, y: 14, dx: 16, dy: -52, d: 520 }],
      },
    },
    gpt: {
      bubble: 'soft',
      motions: { pat: 'ep-aloof-nod', poke: 'ep-dragon-glare', love: 'ep-proud-lift', talk: 'ep-composed-talk' },
      fx: {
        pat:  [{ t: '◇', c: '#8ea2bd', s: 15, x: 4, y: 2, dx: 24, dy: -32, d: 180 },
               { t: '✧', c: '#b8a8dc', s: 14, x: 16, y: 10, dx: 34, dy: -22, d: 360 },
               { t: '♥', c: '#c9a6d6', s: 12, x: 10, y: -2, dx: 20, dy: -42, d: 560 }],
        poke: [{ t: '✧', c: '#8da4c4', s: 16, x: 6, y: -4, dx: 28, dy: -24, d: 0, dur: 900 },
               { t: '!', c: '#7a8fa8', s: 15, x: 16, y: 6, dx: 34, dy: -16, d: 70, dur: 900 }],
        love: [{ t: '◇', c: '#a4b5cf', s: 15, x: 2, y: 4, dx: 22, dy: -38, d: 0 },
               { t: '✧', c: '#c4b4e8', s: 15, x: 16, y: 10, dx: 34, dy: -28, d: 180 },
               { t: '♥', c: '#d89ec4', s: 15, x: 10, y: -4, dx: 24, dy: -46, d: 360 },
               { t: '◇', c: '#9db1ce', s: 12, x: 6, y: 14, dx: 16, dy: -50, d: 540 }],
      },
    },
    gemini: {
      bubble: 'spring',
      motions: { pat: 'ep-cat-purr', poke: 'ep-cat-poof', love: 'ep-cat-pounce', talk: 'ep-cat-talk' },
      fx: {
        pat:  [{ t: '✦', c: '#e864b4', s: 16, x: 2, y: 0, dx: 24, dy: -36, d: 0 },
               { t: '♪', c: '#f2b33d', s: 15, x: 16, y: 12, dx: 38, dy: -22, d: 140 },
               { t: '♥', c: '#9b78e8', s: 14, x: 8, y: -4, dx: 18, dy: -46, d: 280 }],
        poke: [{ t: '⚡', c: '#f2b33d', s: 16, x: 6, y: -4, dx: 28, dy: -28, d: 0, dur: 900 },
               { t: '!', c: '#e85a9c', s: 16, x: 18, y: 8, dx: 38, dy: -14, d: 60, dur: 900 },
               { t: '✦', c: '#7b5cd6', s: 13, x: 12, y: -10, dx: 30, dy: -38, d: 130, dur: 950 }],
        love: [{ t: '✦', c: '#e864b4', s: 16, x: 2, y: 2, dx: 22, dy: -40, d: 0 },
               { t: '✦', c: '#f2b33d', s: 15, x: 18, y: 10, dx: 36, dy: -28, d: 160 },
               { t: '♥', c: '#eb75b8', s: 16, x: 10, y: -4, dx: 26, dy: -48, d: 320 },
               { t: '♥', c: '#8d6ce0', s: 13, x: 6, y: 14, dx: 14, dy: -54, d: 480 }],
      },
    },
    deepseek: {
      bubble: 'spring',
      motions: { pat: 'ep-whale-wag', poke: 'ep-whale-pout', love: 'ep-whale-splash', talk: 'ep-whale-talk' },
      fx: {
        pat:  [{ t: '💧', c: '#4c94e8', s: 14, x: 2, y: 2, dx: 24, dy: -34, d: 0 },
               { t: '✦', c: '#65b8f2', s: 15, x: 16, y: 10, dx: 38, dy: -22, d: 150 },
               { t: '♥', c: '#6088e6', s: 14, x: 8, y: -4, dx: 18, dy: -46, d: 300 }],
        poke: [{ t: '💢', c: '#ef5d68', s: 15, x: 6, y: -4, dx: 26, dy: -28, d: 0, dur: 950 },
               { t: '!', c: '#3b6cd4', s: 16, x: 18, y: 10, dx: 38, dy: -12, d: 80, dur: 950 },
               { t: '○', c: '#6cbcf5', s: 12, x: 12, y: -10, dx: 30, dy: -36, d: 160, dur: 1000 }],
        love: [{ t: '💧', c: '#4c94e8', s: 14, x: 2, y: 4, dx: 22, dy: -38, d: 0 },
               { t: '♥', c: '#f07b9a', s: 16, x: 16, y: 10, dx: 36, dy: -28, d: 160 },
               { t: '✦', c: '#65b8f2', s: 14, x: 10, y: -4, dx: 28, dy: -48, d: 320 },
               { t: '○', c: '#7cc6f8', s: 13, x: 6, y: 14, dx: 16, dy: -52, d: 480 }],
      },
    },
    kimi: {
      bubble: 'spring',
      motions: { pat: 'ep-music-waltz', poke: 'ep-string-twang', love: 'ep-music-encore', talk: 'ep-music-talk' },
      fx: {
        pat:  [{ t: '♪', c: '#5b72d6', s: 16, x: 2, y: 2, dx: 26, dy: -36, d: 0 },
               { t: '♫', c: '#8aa4f2', s: 15, x: 16, y: 12, dx: 38, dy: -24, d: 180 },
               { t: '☾', c: '#9eb8f8', s: 14, x: 8, y: -4, dx: 18, dy: -46, d: 340 }],
        poke: [{ t: '♪', c: '#6a82e0', s: 16, x: 6, y: -2, dx: 30, dy: -28, d: 0, dur: 950 },
               { t: '!', c: '#e07a9c', s: 15, x: 18, y: 10, dx: 36, dy: -14, d: 70, dur: 950 },
               { t: '✧', c: '#9eb8f8', s: 13, x: 12, y: -10, dx: 28, dy: -38, d: 140, dur: 1000 }],
        love: [{ t: '♫', c: '#6a82e0', s: 16, x: 2, y: 4, dx: 24, dy: -38, d: 0 },
               { t: '☾', c: '#99b4ff', s: 15, x: 18, y: 10, dx: 36, dy: -28, d: 160 },
               { t: '♥', c: '#ee7ea4', s: 16, x: 10, y: -4, dx: 26, dy: -48, d: 320 },
               { t: '♪', c: '#7a94eb', s: 14, x: 6, y: 14, dx: 16, dy: -52, d: 480 }],
      },
    },
    qwen: {
      bubble: 'soft',
      motions: { pat: 'ep-lady-fan', poke: 'ep-lady-flutter', love: 'ep-lady-flourish', talk: 'ep-gentle-talk' },
      fx: {
        pat:  [{ t: '❖', c: '#5b6bd6', s: 15, x: 2, y: 2, dx: 24, dy: -34, d: 0 },
               { t: '✦', c: '#d9a441', s: 14, x: 16, y: 12, dx: 34, dy: -24, d: 180 },
               { t: '♥', c: '#e884a0', s: 14, x: 8, y: -4, dx: 18, dy: -44, d: 340 }],
        poke: [{ t: '❖', c: '#6d7ee0', s: 15, x: 6, y: -2, dx: 26, dy: -26, d: 0, dur: 950 },
               { t: '?', c: '#d9a441', s: 15, x: 18, y: 10, dx: 34, dy: -16, d: 90, dur: 1000 }],
        love: [{ t: '❖', c: '#5b6bd6', s: 15, x: 2, y: 4, dx: 22, dy: -38, d: 0 },
               { t: '✦', c: '#e0ad48', s: 15, x: 18, y: 10, dx: 36, dy: -28, d: 180 },
               { t: '♥', c: '#eb7fa0', s: 16, x: 10, y: -4, dx: 26, dy: -48, d: 360 },
               { t: '✦', c: '#8694ea', s: 13, x: 6, y: 14, dx: 16, dy: -52, d: 520 }],
      },
    },
    grok: {
      bubble: 'snap',
      motions: { pat: 'ep-cocky-lean', poke: 'ep-sassy-snap', love: 'ep-devil-strut', talk: 'ep-sassy-talk' },
      fx: {
        pat:  [{ t: '✕', c: '#c89b32', s: 15, x: 4, y: 2, dx: 26, dy: -32, d: 80 },
               { t: '✦', c: '#e0b044', s: 14, x: 16, y: 10, dx: 38, dy: -20, d: 220 },
               { t: '♥', c: '#d84b5a', s: 13, x: 10, y: -4, dx: 20, dy: -44, d: 380 }],
        poke: [{ t: '⚡', c: '#d8a434', s: 16, x: 6, y: -4, dx: 30, dy: -26, d: 0, dur: 850 },
               { t: '✕', c: '#d84b5a', s: 15, x: 18, y: 8, dx: 40, dy: -12, d: 50, dur: 850 },
               { t: '?', c: '#c19a3a', s: 15, x: 12, y: -10, dx: 30, dy: -36, d: 110, dur: 900 }],
        love: [{ t: '✦', c: '#d8a434', s: 16, x: 2, y: 4, dx: 24, dy: -38, d: 0 },
               { t: '♥', c: '#e04c5a', s: 16, x: 18, y: 10, dx: 36, dy: -28, d: 150 },
               { t: '✕', c: '#c89b32', s: 14, x: 10, y: -4, dx: 28, dy: -48, d: 300 },
               { t: '♥', c: '#e86874', s: 13, x: 6, y: 14, dx: 16, dy: -52, d: 460 }],
      },
    },
    glm: {
      bubble: 'snap',
      motions: { pat: 'ep-fox-sly', poke: 'ep-fox-vanish', love: 'ep-fox-gleam', talk: 'ep-composed-talk' },
      fx: {
        pat:  [{ t: '¥', c: '#d8a336', s: 15, x: 4, y: 2, dx: 26, dy: -34, d: 160 },
               { t: '◆', c: '#546cc2', s: 14, x: 16, y: 12, dx: 36, dy: -22, d: 320 },
               { t: '✦', c: '#8ea2db', s: 13, x: 8, y: -4, dx: 18, dy: -44, d: 480 }],
        poke: [{ t: '◆', c: '#4b5a8a', s: 14, x: 6, y: -2, dx: 26, dy: -24, d: 0, dur: 900 },
               { t: '¥', c: '#d8a336', s: 15, x: 16, y: 8, dx: 34, dy: -16, d: 480, dur: 1000 }],
        love: [{ t: '◆', c: '#546cc2', s: 15, x: 2, y: 4, dx: 22, dy: -38, d: 0 },
               { t: '✦', c: '#d8a336', s: 15, x: 18, y: 10, dx: 36, dy: -28, d: 180 },
               { t: '♥', c: '#e87ea0', s: 15, x: 10, y: -4, dx: 26, dy: -46, d: 340 },
               { t: '◆', c: '#7a8fd4', s: 12, x: 6, y: 14, dx: 16, dy: -50, d: 500 }],
      },
    },
    minimax: {
      bubble: 'spring',
      motions: { pat: 'ep-director-nod', poke: 'ep-clapper-snap', love: 'ep-action-bounce', talk: 'ep-whale-talk' },
      fx: {
        pat:  [{ t: '★', c: '#e0527a', s: 16, x: 2, y: 2, dx: 26, dy: -34, d: 0 },
               { t: '♪', c: '#f29558', s: 15, x: 16, y: 12, dx: 38, dy: -22, d: 140 },
               { t: '♥', c: '#ee6f92', s: 14, x: 8, y: -4, dx: 18, dy: -46, d: 280 }],
        poke: [{ t: '!', c: '#e0527a', s: 17, x: 6, y: -4, dx: 28, dy: -28, d: 0, dur: 900 },
               { t: '★', c: '#f29558', s: 15, x: 18, y: 8, dx: 38, dy: -14, d: 70, dur: 950 },
               { t: '✦', c: '#f5b04c', s: 13, x: 12, y: -10, dx: 30, dy: -38, d: 150, dur: 950 }],
        love: [{ t: '★', c: '#e0527a', s: 16, x: 2, y: 4, dx: 24, dy: -38, d: 0 },
               { t: '♪', c: '#f29558', s: 15, x: 18, y: 10, dx: 36, dy: -28, d: 160 },
               { t: '♥', c: '#f06b92', s: 16, x: 10, y: -4, dx: 26, dy: -48, d: 320 },
               { t: '★', c: '#f5b04c', s: 13, x: 6, y: 14, dx: 16, dy: -54, d: 480 }],
      },
    },
    doubao: {
      bubble: 'spring',
      motions: { pat: 'ep-mascot-bounce', poke: 'ep-mascot-duck', love: 'ep-mascot-cheer', talk: 'ep-cat-talk' },
      fx: {
        pat:  [{ t: '◎', c: '#6a5ad8', s: 15, x: 2, y: 2, dx: 26, dy: -34, d: 0 },
               { t: '✦', c: '#38b8c9', s: 15, x: 16, y: 12, dx: 38, dy: -22, d: 140 },
               { t: '♥', c: '#f07aa6', s: 14, x: 8, y: -4, dx: 18, dy: -46, d: 280 }],
        poke: [{ t: '!', c: '#6a5ad8', s: 16, x: 6, y: -2, dx: 26, dy: -26, d: 0, dur: 900 },
               { t: '◎', c: '#38b8c9', s: 15, x: 18, y: 10, dx: 36, dy: -14, d: 90, dur: 950 },
               { t: '?', c: '#8d7ee8', s: 14, x: 12, y: -10, dx: 30, dy: -36, d: 180, dur: 1000 }],
        love: [{ t: '◎', c: '#6a5ad8', s: 16, x: 2, y: 4, dx: 24, dy: -38, d: 0 },
               { t: '✦', c: '#38b8c9', s: 15, x: 18, y: 10, dx: 36, dy: -28, d: 160 },
               { t: '♥', c: '#f07aa6', s: 16, x: 10, y: -4, dx: 26, dy: -48, d: 320 },
               { t: '◎', c: '#54c4d4', s: 13, x: 6, y: 14, dx: 16, dy: -54, d: 480 }],
      },
    },
    _default: {
      bubble: 'spring',
      motions: { pat: 'edge-pat', poke: 'edge-poke', love: 'edge-love', talk: 'edge-talk' },
      fx: {
        pat:  [{ t: '♥', c: '#f07b9a', s: 16, x: 0, y: 0, dx: 24, dy: -34, d: 0 },
               { t: '✦', c: '#f3b24c', s: 14, x: 16, y: 12, dx: 36, dy: -22, d: 140 },
               { t: '♥', c: '#f07b9a', s: 12, x: 8, y: -4, dx: 16, dy: -46, d: 280 }],
        poke: [{ t: '!', c: '#e86b58', s: 16, x: 6, y: -2, dx: 26, dy: -26, d: 0, dur: 950 },
               { t: '✦', c: '#f2a93b', s: 14, x: 18, y: 12, dx: 38, dy: -10, d: 60, dur: 950 },
               { t: '?', c: '#e86b58', s: 12, x: 14, y: -10, dx: 32, dy: -36, d: 120, dur: 950 }],
        love: [{ t: '♥', c: '#f26b91', s: 17, x: 2, y: 4, dx: 20, dy: -38, d: 0 },
               { t: '♥', c: '#f26b91', s: 12, x: 18, y: 10, dx: 34, dy: -28, d: 180 },
               { t: '✦', c: '#f3b24c', s: 14, x: 10, y: -4, dx: 28, dy: -46, d: 340 },
               { t: '♥', c: '#f26b91', s: 17, x: 6, y: 14, dx: 14, dy: -52, d: 520 }],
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

  function resolve(id, kind) {
    const k = kind === 'poke' || kind === 'love' || kind === 'talk' ? kind : 'pat'
    const p = PROFILES[baseOf(id)] || PROFILES._default
    return {
      persona: baseOf(id),
      motion: p.motions[k] || PROFILES._default.motions[k],
      bubble: 'edge-bub-' + (p.bubble || 'spring'),
      fx: p.fx[k] || [],
    }
  }

  return { PROFILES, ALL_MOTIONS, ALL_BUBBLES, baseOf, resolve }
})
