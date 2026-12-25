// 贴边时互动与多桌宠事件（方案 C + 设置开关 edgeDockInteract）：
// 跑的是 app/web/index.html 里整段真实脚本（page_harness.cjs）；不开窗口、不联网。
//   node tests/edge_dock_interact_test.cjs
'use strict'
const assert = require('node:assert/strict')
const { makePage } = require('./page_harness.cjs')

const MANIFEST = {
  characters: {
    claude: {
      name: 'Claude',
      poses: { idle: ['c-idle.png'], pat: ['c-pat.png'], surprised: ['c-surprised.png'], happy: ['c-happy.png'], edge_right: ['c-edge.png'], edge_right_peek: ['c-peek.png'] },
      lines: { pat: ['摸摸头好开心'], surprised: ['别戳啦！'], happy: ['太好啦'] },
    },
    gpt: {
      name: 'GPT',
      poses: { idle: ['g-idle.png'], pat: ['g-pat.png'], surprised: ['g-surprised.png'], happy: ['g-happy.png'], edge_left: ['g-edge.png'], edge_left_peek: ['g-peek.png'] },
      lines: { pat: ['嗯哼，不错'], surprised: ['干嘛戳我'] },
    },
    deepseek: {
      name: 'DeepSeek',
      poses: { idle: ['d-idle.png'], pat: ['d-pat.png'], surprised: ['d-surprised.png'], happy: ['d-happy.png'] },
      lines: { pat: ['摸鱼中'] },
    },
  },
}

async function setupMain(p, chars = ['gpt']) {
  p.run(`init(${JSON.stringify(MANIFEST)})`)
  p.run("setCharacter('claude', true)")
  p.run('setPageHidden(false)')
  p.run("setMultiPets({ on: true, rest: 'stay', mainPet: 'claude', soloPet: '' })")
  if (chars.length) p.run(`gathered = ${JSON.stringify(chars)}`)
  await p.advance(2000)   // 等 setCharacter 切完与 COMPANIONS_WARMUP (1500ms) 过完
  p.run('updateCompanions()')
}

function dockHolds(p) {
  return p.msgs().filter(m => m && m.dockHold).map(m => m.dockHold)
}

function companionCalls(p, fn) {
  return p.msgs().filter(m => m && m.companionCall && (!fn || m.companionCall.fn === fn)).map(m => m.companionCall)
}

const cases = [
  ['贴边摸头（开关开）：先发 dockHold 滑出，不写隐藏气泡；中途 peek 切换不丢待播动作；滑出后完整演 pat 和气泡', async () => {
    const p = makePage()
    await setupMain(p, [])
    p.run("setTucked('right', false)")
    p.shellMsgs.length = 0

    p.run("handleClick('pat')")
    const holds = dockHolds(p)
    assert.equal(holds.length, 1, '应发一次 dockHold')
    assert.equal(holds[0].extendOnly, false)
    assert.ok(holds[0].ms >= 5000, '探出时长应覆盖 pat 动画')
    assert.equal(p.state().bubble, '', '还没滑出时不该往隐藏气泡里写字')

    // 滑出前碰巧触发了一次悬停 peek 切换：不应把待播的摸头动作清掉
    p.run("setTucked('right', true)")
    p.run('setTucked(null)')
    assert.equal(p.state().pose, 'pat', '滑出后应立刻切到 pat 姿态，而不是被 restPose 盖成 idle')
    assert.equal(p.state().bubble, '摸摸头好开心', '滑出后应显示摸头气泡')

    // 已经临时探出时再摸一次：发 extendOnly: true 续期
    p.shellMsgs.length = 0
    p.run("handleClick('pat')")
    const ext = dockHolds(p)
    assert.equal(ext.length, 1)
    assert.equal(ext[0].extendOnly, true)
  }],

  ['贴边摸头（开关关）：保持安静，不发 dockHold、不写气泡，但仍记摸头次数', async () => {
    const p = makePage()
    await setupMain(p, ['gpt'])
    p.run('setEdgeDockInteract(false)')
    p.run("setTucked('right', false)")
    p.shellMsgs.length = 0

    p.run("handleClick('pat')")
    assert.equal(dockHolds(p).length, 0, '关开关后不应请求滑出')
    assert.equal(p.state().bubble, '', '不应暗中写气泡')
    assert.equal(p.run('noteStore().chars.claude.pats'), 1, '摸头记账仍应生效')
  }],

  ['贴边时普通闲聊和互怼不触发、不扣冷却、不写小本子；回桌面后正常恢复', async () => {
    const p = makePage()
    await setupMain(p, ['gpt'])
    // 给足好感（>=105 为 2 级）且 shown=2 已演过，不会走 levelUp，只走普通闲聊和互怼
    p.run(`localStorage.setItem('crosspet-friendship', JSON.stringify({ 'claude+gpt': { points: 120, shown: 2, giftShown: true } }))`)
    p.run("setTucked('right', false)")
    p.run('Math.random = () => 0.01')   // 保证普通闲聊骰子一定命中
    await p.advance(15 * 60 * 1000)     // 贴边挂机 15 分钟：期间每分钟 tryPairChat 都不应触发
    p.shellMsgs.length = 0

    const beforeAt = p.run('pairChatAt')
    p.run('tryPairChat()')
    assert.equal(p.run('pairChatAt'), beforeAt, '主桌宠贴边时不应消耗普通闲聊冷却')
    assert.equal(dockHolds(p).length, 0, '普通闲聊不应把贴边桌宠叫出来')
    assert.equal(p.run('noteStore().chats?.length || 0'), 0, '不应暗中写入小本子聊天记录')

    // 互怼也不应触发或扣 reactLast 冷却
    p.run("friendEvent('claude', 'done')")
    assert.equal(Object.keys(p.run('reactLast')).length, 0, '事主贴边时不应扣互怼冷却')

    // 换主桌宠回桌面、但额外桌宠贴边：同样跳过不扣冷却
    p.run('setTucked(null)')
    p.run("setCompanionTucked('gpt@gather', true)")
    p.run('tryPairChat()')
    assert.equal(p.run('pairChatAt'), beforeAt, '额外桌宠贴边时也不应消耗闲聊冷却')
    p.run("friendEvent('claude', 'done')")
    assert.equal(Object.keys(p.run('reactLast')).length, 0, '唯一能接话的朋友贴边时不应扣互怼冷却')

    // 额外桌宠也回到桌面后：立即正常触发
    p.run("setCompanionTucked('gpt@gather', false)")
    p.run('tryPairChat()')
    assert.ok(p.run('pairChatAt') > beforeAt, '两边都回桌面后应正常开聊')
    assert.ok((p.run('noteStore().chats?.length || 0')) > 0, '回桌面后正常记入小本子')
  }],

  ['关系升级对话（开关开）：主宠和副宠都贴边时同时滑出，等滑出后再写 shown 并完整开演', async () => {
    const p = makePage()
    await setupMain(p, ['gpt'])
    // points >= 15 为 1 级（认识了）
    p.run(`localStorage.setItem('crosspet-friendship', JSON.stringify({ 'claude+gpt': { points: 20, shown: 0 } }))`)
    p.run("setTucked('right', false)")
    p.run("setCompanionTucked('gpt@gather', true)")
    p.shellMsgs.length = 0

    p.run('tryPairChat()')
    const holds = dockHolds(p)
    assert.equal(holds.length, 2, '两边都贴边时应同时发两条 dockHold')
    assert.ok(holds.some(h => !h.id && h.extendOnly === false), '主桌宠应收到滑出请求')
    assert.ok(holds.some(h => h.id === 'gpt@gather' && h.extendOnly === false), '额外桌宠应收到滑出请求')
    assert.equal(p.run("JSON.parse(localStorage.getItem('crosspet-friendship'))['claude+gpt'].shown"), 0, '滑出完成前不应提前写 shown')

    // 模拟外壳滑出并回传 untuck
    p.run('setTucked(null)')
    p.run("setCompanionTucked('gpt@gather', false)")
    await p.advance(500)

    assert.equal(p.run("JSON.parse(localStorage.getItem('crosspet-friendship'))['claude+gpt'].shown"), 1, '滑出后应写入 shown=1')
    assert.ok(p.run('speakingUntil') > p.clk.now(), '升级对话应已开始排期')
    await p.advance(25000)
    assert.ok(p.says().some(s => s.line), '主桌宠应说出升级台词')
    assert.ok(companionCalls(p, 'chat').length > 0, '额外桌宠应收到升级台词 companionCall')
  }],

  ['关系升级对话安全网：若老外壳未响应 dockHold 导致仍贴边，绝不吞掉 shown、不卡死 speakingUntil 且不误伤 pairChatAt', async () => {
    const p = makePage()
    await setupMain(p, ['gpt'])
    p.run(`localStorage.setItem('crosspet-friendship', JSON.stringify({ 'claude+gpt': { points: 20, shown: 0 } }))`)
    p.run("setTucked('right', false)")
    p.shellMsgs.length = 0

    p.run('tryPairChat()')
    assert.equal(dockHolds(p).length, 2, '仍会尝试请求滑出/续期')
    assert.equal(p.run('pairChatAt'), 0, '420ms 确认滑出前不应提前改写 pairChatAt')
    // 不调用 setTucked(null)，模拟未支持 dockHold 的旧外壳
    await p.advance(600)
    assert.equal(p.run("JSON.parse(localStorage.getItem('crosspet-friendship'))['claude+gpt'].shown"), 0, '未滑出时绝不能把 shown 标成已演')
    assert.equal(p.run('speakingUntil'), 0, '失败兜底后应清掉 speakingUntil，不挡住其他桌面桌宠')
    assert.equal(p.run('pairChatAt'), 0, '滑出失败后绝不应误伤 pairChatAt 冷却')
  }],

  ['审计回归：升级滑出等待期间关闭开关，立刻释放 speakingUntil 且保留 shown', async () => {
    const p = makePage()
    await setupMain(p, ['gpt'])
    p.run(`localStorage.setItem('crosspet-friendship', JSON.stringify({ 'claude+gpt': { points: 20, shown: 0 } }))`)
    p.run("setTucked('right', false)")
    p.run('tryPairChat()')
    assert.ok(p.run('speakingUntil') > p.clk.now(), '等待期间应预占 speakingUntil')

    // 420ms 到达前用户关掉开关
    await p.advance(100)
    p.run('setEdgeDockInteract(false)')
    assert.equal(p.run('speakingUntil'), 0, '关闭开关取消 levelUpTimer 后必须清零 speakingUntil')
    await p.advance(500)
    assert.equal(p.run("JSON.parse(localStorage.getItem('crosspet-friendship'))['claude+gpt'].shown"), 0, 'shown 必须保留为 0')
  }],

  ['审计回归：friendEvent 提前续期；若 1.5s 延迟期间角色缩回贴边，干净放弃且不写小本子、回滚冷却', async () => {
    const p = makePage()
    await setupMain(p, ['gpt'])
    p.run(`localStorage.setItem('crosspet-friendship', JSON.stringify({ 'claude+gpt': { points: 120, shown: 2, giftShown: true } }))`)
    p.shellMsgs.length = 0

    p.run("friendEvent('claude', 'done')")
    const extHolds = dockHolds(p)
    assert.ok(extHolds.length >= 2 && extHolds.every(h => h.extendOnly === true), 'friendEvent 应提前为已探出参与者发 extendOnly 续期')

    // 1.5s REACT_DELAY 内主桌宠缩回贴边
    await p.advance(500)
    p.run("setTucked('right', false)")
    await p.advance(1500)
    assert.equal(p.run('noteStore().chats?.length || 0'), 0, '延迟期间贴边后绝不能写入未看见的聊天记录')
    assert.equal(Object.keys(p.run('reactLast')).length, 0, '取消后应回滚 reactLast 冷却')
    assert.equal(p.run('speakingUntil'), 0, '取消后应释放 speakingUntil')
  }],

  ['审计回归：贴边时小成就台词不写隐藏气泡；摸头等待滑出期间若换角则退回常态不错演旧姿态', async () => {
    const p = makePage()
    await setupMain(p, [])
    p.run("setTucked('right', false)")
    p.run("const st = noteStore(); st.chars = { ...(st.chars || {}), claude: { ...(st.chars?.claude || {}), rounds: 1 } }; noteCommit(st, 'claude', Date.now())")
    assert.equal(p.state().bubble, '', '主桌宠贴边时小成就台词不应写入隐藏气泡')

    p.run("handleClick('poke')")
    // 滑出前角色被切走
    p.run("setCharacter('gpt', true)")
    await p.advance(500)
    p.run('setTucked(null)')
    assert.equal(p.state().charId, 'gpt')
    assert.equal(p.state().pose, 'idle', '切角后过期的 pendingDockAction 应作废并退回 idle')
  }],

  ['关系升级对话（开关关）：贴边时不发 dockHold、不吞 shown，回到桌面立刻补演', async () => {
    const p = makePage()
    await setupMain(p, ['gpt'])
    p.run('setEdgeDockInteract(false)')
    p.run(`localStorage.setItem('crosspet-friendship', JSON.stringify({ 'claude+gpt': { points: 20, shown: 0 } }))`)
    p.run("setCompanionTucked('gpt@gather', true)")
    p.shellMsgs.length = 0

    p.run('tryPairChat()')
    assert.equal(dockHolds(p).length, 0, '开关关着时不应发 dockHold')
    assert.equal(p.run("JSON.parse(localStorage.getItem('crosspet-friendship'))['claude+gpt'].shown"), 0, 'shown 必须保留为 0')
    assert.equal(p.run('pairChatAt'), 0, '不应消耗 pairChatAt')

    p.run("setCompanionTucked('gpt@gather', false)")
    p.run('tryPairChat()')
    assert.equal(p.run("JSON.parse(localStorage.getItem('crosspet-friendship'))['claude+gpt'].shown"), 1, '回桌面后应立刻补演升级对话')
  }],

  ['混合状态（三只里一只贴边、两只在桌面）：桌面上的两只照常互动，贴边那只绝不被挑中', async () => {
    const p = makePage()
    await setupMain(p, ['gpt', 'deepseek'])
    p.run(`localStorage.setItem('crosspet-friendship', JSON.stringify({
      'claude+gpt': { points: 120, shown: 2, giftShown: true },
      'claude+deepseek': { points: 120, shown: 2, giftShown: true },
      'deepseek+gpt': { points: 120, shown: 2, giftShown: true },
    }))`)
    p.run("setCompanionTucked('deepseek@gather', true)")
    p.run('Math.random = () => 0.01')
    await p.advance(15 * 60 * 1000)
    p.shellMsgs.length = 0

    p.run('pairChatAt = 0; speakingUntil = 0; tryPairChat()')
    await p.advance(30000)
    const calls = companionCalls(p, 'chat')
    assert.ok(calls.some(c => c.id === 'gpt@gather'), '桌面上的 GPT 应正常参与闲聊')
    assert.ok(!calls.some(c => c.id === 'deepseek@gather'), '贴边中的 DeepSeek 绝不应被挑中说话')
  }],

  ['额外桌宠窗口被戳（开关开）：发 poked 与 dockHold，滑出后演戳反应和气泡', async () => {
    const p = makePage()
    p.run(`init(${JSON.stringify(MANIFEST)})`)
    p.run("setRole('companion', { id: 'gpt@gather', key: 'gpt@gather', character: 'gpt', client: null, label: '' })")
    p.run("setCharacter('gpt', true)")
    p.run('setPageHidden(false)')
    await p.advance(500)
    p.run("setTucked('left', false)")
    p.shellMsgs.length = 0

    p.run("handleClick('poke')")
    assert.ok(p.msgs().some(m => m.poked === true), '应上报 poked 给主桌宠记账')
    const holds = dockHolds(p)
    assert.equal(holds.length, 1)
    assert.equal(holds[0].extendOnly, false)
    assert.equal(holds[0].id, undefined, '额外桌宠自己上报 dockHold 不带 id')
    assert.equal(p.state().bubble, '', '滑出前不应写隐藏气泡')

    p.run('setTucked(null)')
    assert.equal(p.state().pose, 'surprised')
    assert.equal(p.state().bubble, '干嘛戳我')
  }],
]

;(async () => {
  let failed = 0
  for (const [name, fn] of cases) {
    try { await fn(); console.log('ok  ', name) }
    catch (e) { failed++; console.log('FAIL', name, '—', e && e.stack || e) }
  }
  console.log(`${cases.length - failed}/${cases.length} 通过`)
  process.exit(failed ? 1 : 0)
})()
