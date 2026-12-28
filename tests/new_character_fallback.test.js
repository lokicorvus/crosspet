// 新角色刚加进来：只有立绘和基础台词，还没有和别人的成对对话、小本子留言时，
// 和别人一起站着、升级、互相反应、翻小本子都不能出错，只是她不参与。node --test tests/new_character_fallback.test.js
const test = require('node:test')
const assert = require('node:assert/strict')
const P = require('../app/web/pair-chat.js')
const T = require('../app/web/pet-talk.js')
const NF = require('../app/web/notebook-friends.js')
const NE = require('../app/web/notebook-events.js')
const NL = require('../app/web/notebook-lines.js')
const TH = require('../app/web/notebook-themes.js')
const BF = require('../app/web/notebook-backfill.js')

const NEW = 'not-written-yet'   // 要一个哪张表里都没有的 id；写真角色的话，她的台词一补齐这里就什么都没测到
const OTHERS = ['claude', 'gpt', 'doubao']
const seq = vals => { let i = 0; return () => vals[i++ % vals.length] }
const rnds = [() => 0, () => 0.5, () => 0.999, seq([0, 0.3, 0.7, 0.1, 0.9])]

test('成对对话、升级：新角色和别人站在一起不出错', () => {
  for (const other of OTHERS) {
    for (const rnd of rnds) {
      for (const present of [[NEW, other], [other, NEW], [NEW, other, 'deepseek']]) {
        for (const hearts of [0, 4, 9]) {
          assert.doesNotThrow(() => P.pick({ present, hearts10: () => hearts, nowMs: 1e9, lastAt: 0, recent: [], rnd }), `${present} ${hearts}`)
        }
        for (const level of [0, 1, 2, 3]) {
          assert.doesNotThrow(() => P.levelUp({ present, levelOf: () => level, shownOf: () => 0, rnd }), `${present} levelUp ${level}`)
        }
      }
    }
  }
})

test('一起闲聊、互相反应、数据对比：新角色不出错', () => {
  for (const rnd of rnds) {
    for (const present of [[NEW, 'claude'], [NEW, 'claude', 'gpt'], ['gpt', NEW, 'grok', 'kimi']]) {
      assert.doesNotThrow(() => T.groupPick({ present, busy: [], levelOf: () => 3, nowMs: 1e9, lastAt: 0, recent: [], rnd }))
      for (const kind of Object.keys(T.REACT || {})) {
        for (const actor of present) {
          assert.doesNotThrow(() => T.react({ kind, actor, present, levelOf: () => 3, nowMs: 1e9, rnd }), `${kind} ${actor}`)
        }
      }
    }
  }
  const facts = { rounds: { [NEW]: 3, claude: 5 }, pats: { [NEW]: 1, claude: 2 }, hours: 4 }
  assert.doesNotThrow(() => T.dataExchanges(NEW, 'claude', facts))
  assert.doesNotThrow(() => T.dataExchanges('claude', NEW, facts))
})

test('小本子：新角色的本子和别人本子里的她都不出错', () => {
  for (const level of [0, 1, 2, 3]) {
    for (const [owner, friend] of [[NEW, 'claude'], ['claude', NEW], [NEW, 'doubao']]) {
      const out = NF.block({ owner, friend, level, facts: { hours: 3, days: 5 }, day: '2026-12-06' })
      assert.ok(!JSON.stringify(out ?? null).includes('undefined'), `${owner}/${friend} ${level}`)
    }
  }
  assert.doesNotThrow(() => NF.cameo({ owner: NEW, friends: ['claude', 'gpt'], day: '2026-12-06' }))
  assert.doesNotThrow(() => NF.cameo({ owner: 'claude', friends: [NEW, 'gpt'], day: '2026-12-06' }))
  const events = [['levelup', { n: 1 }], ['levelup', { n: 2 }], ['levelup', { n: 3 }], ['chat', { q: '你好' }], ['anniv', { n: 30 }],
    ['busy', { n: 40 }], ['reunion', { n: 5 }], ['pats', { n: 9 }], ['pats', { n: 9, m: 'pokes' }], ['fest', { n: 'christmas' }]]
  for (const [kind, more] of events) {
    for (const [owner, friend] of [[NEW, 'claude'], ['claude', NEW]]) {
      const ev = { day: '2026-12-06', kind, owner, friend, ...more }
      for (const level of [1, 2, 3]) {
        const what = `${kind} ${JSON.stringify(more)} ${owner}/${friend} ${level}`
        const out = NE.block({ ev, owner, level })
        for (const line of out.lines) assert.ok(typeof line.text === 'string' && line.text && !line.text.includes('undefined'), what)
      }
    }
  }
  const view = { rounds: 10, workMs: 3_600_000, pats: 2, daysKnown: 3, todayRounds: 1, lastEnd: 0 }
  assert.equal(NL.notesFor(NEW, view).length, 3)
  assert.ok(NL.signFor(NEW, view, Date.UTC(2026, 11, 6, 12)))
  const theme = TH.themeFor(NEW)
  assert.ok(theme.book)
  assert.doesNotThrow(() => TH.noteFor(theme, view, 0))
  assert.doesNotThrow(() => TH.signFor(theme, view))
})

test('小本子补算：MiniMax 的模型名记到 minimax（和钩子同一套）', () => {
  for (const m of ['MiniMax-M2.5', 'minimax/minimax-m2', 'abab6.5s-chat']) assert.equal(BF.characterForModel(m), 'minimax', m)
})

test('小本子补算：混元的模型名（hy 加数字）记到 hunyuan', () => {
  for (const m of ['hunyuan-t1', 'Hy3', 'hy4.1-flash', 'tencent/hy3']) assert.equal(BF.characterForModel(m), 'hunyuan', m)
  assert.notEqual(BF.characterForModel('why3-large'), 'hunyuan')
})
