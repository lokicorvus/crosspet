// 贴边原地互动动作、贴边方向气泡、边缘微特效与多桌宠事件（设置开关 edgeDockInteract）：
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

function companionCalls(p, fn) {
  return p.msgs().filter(m => m && m.companionCall && (!fn || m.companionCall.fn === fn)).map(m => m.companionCall)
}

const cases = [
  ['混元在桌面缩到 95%，左右贴边、探头和贴边互动保持原大小，换角色不沿用', async () => {
    const p = makePage()
    const poses = Object.fromEntries(['idle', 'pat', 'writing', 'edge_left', 'edge_left_peek', 'edge_right', 'edge_right_peek'].map(k => [k, [k + '.webp']]))
    const scale = () => Number(p.run("$('body').style.scale") || 1)
    p.run(`init(${JSON.stringify({ characters: { hunyuan: { name: '混元', poses, lines: {} }, claude: MANIFEST.characters.claude } })})`)
    p.run("setCharacter('hunyuan', true)")
    await p.advance(800)
    assert.equal(scale(), 0.95)
    p.run("show('writing', true)")
    assert.equal(scale(), 0.95)
    for (const side of ['left', 'right']) {
      p.run(`setTucked('${side}')`)
      assert.equal(scale(), 1)
      p.run(`setTucked('${side}', true)`)
      assert.equal(scale(), 1)
      p.run("handleClick('pat')")
      assert.equal(p.state().pose, 'pat')
      assert.equal(scale(), 1)
      p.run('setTucked(null)')
      assert.equal(scale(), 0.95)
    }
    p.run("setCharacter('claude', true)")
    await p.advance(800)
    assert.equal(scale(), 1)
  }],

  ['贴边原地摸头（开关开）：不拉出窗口，原地切探头图 + 边缘蹭蹭动画 + 边缘气泡 + 爱心特效；中途移开鼠标不打断，结束后收回', async () => {
    const p = makePage()
    await setupMain(p, [])
    p.run("setTucked('right', true)")
    p.shellMsgs.length = 0

    p.run("handleClick('pat')")
    assert.ok(!p.msgs().some(m => m && m.dockHold), '不应再发 dockHold 拉出窗口')
    assert.equal(p.state().pose, 'pat', '有表现立绘时应原地斜探切换为真实摸头立绘')
    assert.ok(p.run("document.documentElement.classList.contains('tucked')"), '应仍处于贴边状态')
    assert.ok(p.run("document.documentElement.classList.contains('edge-interact')"), '应开启 edge-interact')
    assert.ok(p.run("document.documentElement.classList.contains('edge-pose')"), '应开启 edge-pose 斜探定位')
    assert.ok(p.run("document.documentElement.classList.contains('edge-bubble')"), '应显示边缘气泡')
    assert.ok(p.run("$('body').classList.contains('ep-shy-nuzzle')"), 'Claude 身体应挂上专属 ep-shy-nuzzle 害羞微蹭动画')
    assert.ok(p.run("$('bubble').classList.contains('edge-kind-pat') && $('bubble').classList.contains('edge-bub-soft') && $('bubble').classList.contains('edge-pop')"), 'Claude 气泡应带柔滑弹出样式')
    assert.equal(p.state().bubble, '摸摸头好开心', '应直接显示摸头台词')
    assert.ok(p.run("$('edgeFx').children.some(c => c.className === 'efx-wrap' && c.innerHTML.includes('<svg'))"), '应渲染角色专属手绘 SVG 道具')
    assert.equal(p.run("dockCut('right')"), p.run("$('wrap').getBoundingClientRect().right"), '站出来时 dockCut 是窗口边，不带偏窗口定位')

    // 0.3s 后鼠标移开导致外壳发 setTucked('right', false)：不得打断正在播的摸头气泡和动画
    await p.advance(300)
    p.run("setTucked('right', false)")
    assert.equal(p.state().bubble, '摸摸头好开心', '悬停移开不应把摸头气泡清掉')
    assert.ok(p.run("document.documentElement.classList.contains('edge-interact')"), '悬停移开不应提前终止边缘动作')

    // 4 秒摸头结束：自动收起气泡、特效并按 tuckedPeek=false 退回 edge_right
    await p.advance(4000)
    assert.equal(p.state().bubble, '', '结束后应清空边缘气泡')
    assert.ok(!p.run("document.documentElement.classList.contains('edge-interact')"))
    assert.ok(!p.run("document.documentElement.classList.contains('edge-pose')"))
    assert.ok(!p.run("document.documentElement.classList.contains('edge-bubble')"))
    assert.equal(p.run("$('edgeFx').children.length"), 0, '结束后应清空边缘微特效')
    assert.equal(p.state().pose, 'edge_right', '鼠标不在身上时应退回半探头 edge_right')
  }],

  ['贴边原地戳一下（开关开）：演 Claude 专属害羞缩藏 ep-shy-hide；鼠标仍在身上时结束后留在 edge_*_peek', async () => {
    const p = makePage()
    await setupMain(p, [])
    p.run("setTucked('right', true)")

    p.run("handleClick('poke')")
    assert.ok(p.run("$('body').classList.contains('ep-shy-hide')"))
    assert.ok(p.run("$('bubble').classList.contains('edge-kind-poke')"))
    assert.equal(p.state().bubble, '别戳啦！')

    await p.advance(3450)
    assert.equal(p.state().bubble, '')
    assert.equal(p.state().pose, 'edge_right_peek', '鼠标仍悬停时应留在 edge_right_peek')
  }],

  ['站在桌面上点她用她自己的道具；AI 事件换来的惊讶照旧用通用特效', async () => {
    const p = makePage()
    await setupMain(p, [])
    p.run("handleClick('poke')")
    await p.advance(300)
    assert.match(p.run("$('fx').innerHTML"), /ei ei-/)
    await p.advance(6000)
    assert.doesNotMatch(p.run("$('fx').innerHTML"), /ei ei-/, '演完要收掉')
    p.run("show('surprised', true)")
    await p.advance(300)
    assert.doesNotMatch(p.run("$('fx').innerHTML"), /ei ei-/)
  }],

  ['关点击特效只去掉小道具，保留动作、气泡、记账与同名的非点击特效', async () => {
    const p = makePage()
    await setupMain(p, [])
    p.run("setClickEffects(false); handleClick('poke')")
    await p.advance(350)
    assert.equal(p.state().pose, 'surprised')
    assert.equal(p.state().bubble, '别戳啦！')
    assert.equal(p.run("notebookFor('claude').pokes"), 1)
    assert.ok(p.run("$('fx').classList.contains('hide')"))
    await p.advance(5000)
    p.run("show('surprised', true)")
    await p.advance(350)
    assert.ok(!p.run("$('fx').classList.contains('hide')"))
    assert.match(p.run("$('fx').innerHTML"), /<svg/)
    p.run("setClickEffects(true); handleClick('pat')")
    await p.advance(350)
    assert.match(p.run("$('fx').innerHTML"), /ei ei-/)
    p.run("setClickEffects(false)")
    assert.ok(p.run("$('fx').classList.contains('hide')"))
    assert.equal(p.state().pose, 'pat')
  }],

  ['点完马上关闭特效，延迟渲染也不能再挂回去；AI 工作照旧', async () => {
    const p = makePage()
    await setupMain(p, [])
    p.run("handleClick('pat'); setClickEffects(false)")
    await p.advance(350)
    assert.ok(p.run("$('fx').classList.contains('hide')"))
    p.run("show('reading', true)")
    await p.advance(350)
    assert.ok(!p.run("$('fx').classList.contains('hide')"))
    assert.match(p.run("$('fx').innerHTML"), /<svg/)
  }],

  ['摸头唤醒、哄她也算点击，平常打哈欠仍有特效', async () => {
    const p = makePage()
    await setupMain(p, [])
    p.run("setClickEffects(false); show('sleeping', true); handleClick('pat')")
    await p.advance(350)
    assert.equal(p.state().pose, 'yawn')
    assert.ok(p.state().fxHidden)
    p.run("addAnger(30); handleClick('pat')")
    await p.advance(350)
    assert.equal(p.state().pose, 'forgiven')
    assert.ok(p.state().fxHidden)
    p.run("show('yawn',true)")
    await p.advance(350)
    assert.ok(!p.state().fxHidden)
  }],

  ['贴边关点击特效仍能摸头和聊天，聊天触发的同款道具不受影响', async () => {
    const p = makePage()
    await setupMain(p, [])
    p.run("setTucked('right'); handleClick('pat'); setClickEffects(false)")
    assert.equal(p.run("$('edgeFx').children.length"), 0)
    p.run("handleClick('poke')")
    await p.advance(350)
    assert.equal(p.run("$('edgeFx').children.length"), 0)
    assert.ok(p.run("$('fx').classList.contains('hide')"))
    assert.equal(p.state().pose, 'surprised')
    assert.equal(p.state().bubble, '别戳啦！')
    p.run("chat('hi', 'surprised', null, 3000)")
    assert.equal(p.run("$('edgeFx').children.length"), 1)
    p.run("setClickEffects(true); handleClick('pat')")
    assert.equal(p.run("$('edgeFx').children.length"), 1)
  }],

  ['不同角色专属贴边动作：Gemini 呼噜/炸毛、GLM 狐影匿藏、自定义角色退回默认', async () => {
    const p = makePage()
    const m = {
      characters: {
        gemini: { name: 'Gemini', poses: { idle: ['i.png'], edge_right: ['e.png'], edge_right_peek: ['ep.png'] }, lines: { pat: ['呼噜呼噜…'], surprised: ['喵！？'] } },
        glm: { name: 'GLM', poses: { idle: ['i.png'], edge_right: ['e.png'], edge_right_peek: ['ep.png'] }, lines: { pat: ['再摸要收费哦'], surprised: ['呜哇！'] } },
        custompet: { name: 'Custom', poses: { idle: ['i.png'], edge_right: ['e.png'], edge_right_peek: ['ep.png'] }, lines: { pat: ['贴贴'] } },
      },
    }
    p.run(`init(${JSON.stringify(m)})`)
    p.run("setCharacter('gemini', true); setPageHidden(false)")
    await p.advance(500)
    p.run("setTucked('right', false)")
    p.run("handleClick('pat')")
    assert.equal(p.state().pose, 'edge_right_peek', '极简角色没有 pat 立绘时应优雅退回 edge_*_peek')
    assert.ok(!p.run("document.documentElement.classList.contains('edge-pose')"))
    assert.ok(p.run("$('body').classList.contains('ep-cat-purr')"), 'Gemini 摸头应演 ep-cat-purr')
    p.run("handleClick('poke')")
    assert.ok(p.run("$('body').classList.contains('ep-cat-poof')"), 'Gemini 被戳应演炸毛 ep-cat-poof')

    p.run("setCharacter('glm', true)")
    await p.advance(500)
    p.run("handleClick('pat')")
    assert.ok(p.run("$('body').classList.contains('ep-fox-sly')"), 'GLM 摸头应演狡黠 ep-fox-sly')
    p.run("handleClick('poke')")
    assert.ok(p.run("$('body').classList.contains('ep-fox-vanish')"), 'GLM 被戳应演狐影匿藏 ep-fox-vanish')

    p.run("setCharacter('custompet', true)")
    await p.advance(500)
    p.run("setTucked('right', true)")
    assert.ok(p.run("document.documentElement.classList.contains('edge-hover')"), '贴边悬停应开启 edge-hover 动效')
    assert.ok(p.run("$('body').classList.contains('edge-hover-go')"), '首次探头应触发弹簧入场动画')
    p.run("handleClick('pat')")
    assert.ok(p.run("$('body').classList.contains('edge-pat')"), '自定义角色应平滑退回默认 edge-pat')
  }],

  ['同边探头和收回时，立绘的弹簧位移不应再让舞台反向滑动', async () => {
    const p = makePage()
    await setupMain(p, [])
    p.run("setTucked('right', false)")
    // 模拟预读好的两张图。探头动画第一帧向右移 8px，立绘右边从 260 变成 268。
    p.run(`
      $('a').naturalWidth = $('b').naturalWidth = 100
      shownRect = () => ({ left: !tucked ? 80 : tuckedPeek ? 168 : 160, top: 100, width: 100, height: 160 })
    `)
    for (const peek of [true, false]) {
      p.run(`setTucked('right', ${peek})`)
      assert.equal(p.run("$('body').classList.contains('edge-hover-go')"), peek)
      assert.ok(!p.run("$('stage').style.transition"), '同边换图不应移动舞台，否则鼠标留在最右端也会掉出命中区')
    }
    p.run('setTucked(null)')
    assert.ok(p.run("$('stage').style.transition"), '回到桌面时仍应滑动舞台')
  }],

  ['贴边互动（开关关）：保持极致安静，不冒气泡不演动画，但仍记摸头次数', async () => {
    const p = makePage()
    await setupMain(p, ['gpt'])
    p.run('setEdgeDockInteract(false)')
    p.run("setTucked('right', false)")

    p.run("handleClick('pat')")
    assert.equal(p.state().bubble, '', '关开关后不应显示气泡')
    assert.ok(!p.run("document.documentElement.classList.contains('edge-interact')"))
    assert.equal(p.run("$('edgeFx').children.length"), 0)
    assert.equal(p.run('noteStore().chars.claude.pats'), 1, '摸头记账仍应生效')
    p.run("setTucked('right', true)")
    assert.equal(p.state().pose, 'edge_right_peek', '鼠标移上来还是会探头')
    assert.ok(!p.run("document.documentElement.classList.contains('edge-hover')"), '关着时探头不晃')
  }],

  ['边缘互动中途关掉开关：立刻停止动画、收起气泡与微特效', async () => {
    const p = makePage()
    await setupMain(p, [])
    p.run("setTucked('right', false)")
    p.run("handleClick('pat')")
    assert.equal(p.state().bubble, '摸摸头好开心')

    p.run('setEdgeDockInteract(false)')
    assert.equal(p.state().bubble, '', '关开关后应立即收起气泡')
    assert.ok(!p.run("document.documentElement.classList.contains('edge-interact')"))
    assert.equal(p.run("$('edgeFx').children.length"), 0)
    assert.equal(p.state().pose, 'edge_right')
  }],

  ['贴边时普通闲聊和互怼不触发、不扣冷却、不写小本子；延迟窗口内贴边干净取消并回滚冷却', async () => {
    const p = makePage()
    await setupMain(p, ['gpt'])
    p.run(`localStorage.setItem('crosspet-friendship', JSON.stringify({ 'claude+gpt': { points: 120, shown: 2, giftShown: true } }))`)
    p.run("setTucked('right', false)")
    p.run('Math.random = () => 0.01')
    await p.advance(15 * 60 * 1000)

    const beforeAt = p.run('pairChatAt')
    p.run('tryPairChat()')
    assert.equal(p.run('pairChatAt'), beforeAt, '主桌宠贴边时不应消耗普通闲聊冷却')
    assert.equal(p.run('noteStore().chats?.length || 0'), 0, '不应暗中写入小本子聊天记录')

    p.run("friendEvent('claude', 'done')")
    assert.equal(Object.keys(p.run('reactLast')).length, 0, '事主贴边时不应扣互怼冷却')

    // 换主桌宠回桌面、但额外桌宠贴边：同样跳过不扣冷却
    p.run('setTucked(null)')
    p.run("setCompanionTucked('gpt@gather', true)")
    p.run('tryPairChat()')
    assert.equal(p.run('pairChatAt'), beforeAt, '额外桌宠贴边时也不应消耗闲聊冷却')

    // 两边都在桌面触发 friendEvent，1.5s 内主桌宠贴边 -> 干净取消并回滚 reactLast
    p.run("setCompanionTucked('gpt@gather', false)")
    p.run("friendEvent('claude', 'done')")
    await p.advance(500)
    p.run("setTucked('right', false)")
    await p.advance(1500)
    assert.equal(p.run('noteStore().chats?.length || 0'), 0, '延迟内贴边不得写小本子')
    assert.equal(Object.keys(p.run('reactLast')).length, 0, '延迟内贴边应回滚 reactLast')
    assert.equal(p.run('speakingUntil'), 0, '取消后应清零 speakingUntil')

    // 两边都回桌面后正常开聊
    p.run('setTucked(null)')
    p.run('tryPairChat()')
    assert.ok(p.run('pairChatAt') > beforeAt, '回桌面后应正常开聊')
    assert.ok((p.run('noteStore().chats?.length || 0')) > 0)
  }],

  ['关系升级对话（开关开）：贴边原地直接演完（不拉出窗口），带边缘爱心气泡和特效；2 级送礼小帮手留到回桌面再补演', async () => {
    const p = makePage()
    await setupMain(p, ['gpt'])
    // points=120 达到 2 级（好朋友），shown=0
    p.run(`localStorage.setItem('crosspet-friendship', JSON.stringify({ 'claude+gpt': { points: 120, shown: 0 } }))`)
    p.run("setTucked('right', false)")
    p.run("setCompanionTucked('gpt@gather', true)")
    p.shellMsgs.length = 0

    p.run('tryPairChat()')
    assert.ok(!p.msgs().some(m => m && m.dockHold), '升级对话应直接在边缘演，不应发 dockHold 拉窗')
    const rec = p.run("JSON.parse(localStorage.getItem('crosspet-friendship'))['claude+gpt']")
    assert.equal(rec.shown, 2, '应立即记下 shown=2 并开演')
    assert.notEqual(rec.giftShown, true, '贴边看不到脚边小帮手，giftShown 必须先保留等回桌面补演')

    await p.advance(25000)
    assert.ok(p.says().some(s => s.line), '主桌宠应在边缘说出升级台词')
    assert.ok(companionCalls(p, 'chat').length > 0, '额外桌宠应收到升级台词并在自己边缘播放')
  }],

  ['关系升级对话（开关关）：贴边时不触发、不吞 shown，回到桌面立刻补演', async () => {
    const p = makePage()
    await setupMain(p, ['gpt'])
    p.run('setEdgeDockInteract(false)')
    p.run(`localStorage.setItem('crosspet-friendship', JSON.stringify({ 'claude+gpt': { points: 20, shown: 0 } }))`)
    p.run("setCompanionTucked('gpt@gather', true)")

    p.run('tryPairChat()')
    assert.equal(p.run("JSON.parse(localStorage.getItem('crosspet-friendship'))['claude+gpt'].shown"), 0)
    assert.equal(p.run('pairChatAt'), 0)

    p.run("setCompanionTucked('gpt@gather', false)")
    p.run('tryPairChat()')
    assert.equal(p.run("JSON.parse(localStorage.getItem('crosspet-friendship'))['claude+gpt'].shown"), 1)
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

  ['额外桌宠窗口（贴左边）：被戳与收到升级 chat 均直接在边缘演动作、方向气泡与微特效', async () => {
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
    assert.ok(!p.msgs().some(m => m && m.dockHold), '不应发 dockHold 拉窗')
    assert.equal(p.state().pose, 'surprised', 'GPT 无 annoyed 时应顺着候选链切到 surprised 表现立绘')
    assert.ok(p.run("document.documentElement.classList.contains('edge-pose')"))
    assert.ok(p.run("$('body').classList.contains('ep-dragon-glare')"), 'GPT 被戳应演高冷白龙 ep-dragon-glare')
    assert.equal(p.state().bubble, '干嘛戳我')

    // 收到关系升级 chat（带 friend_up / hearts）：切换为 GPT 专属 ep-proud-lift 动画 + 粉色升级气泡 + 菱晶与爱心微特效
    p.run("chat('以后就是好朋友啦！', 'friend_up', 'hearts', 5000)")
    assert.ok(p.run("$('body').classList.contains('ep-proud-lift')"))
    assert.ok(p.run("$('bubble').classList.contains('edge-kind-love')"))
    assert.equal(p.state().bubble, '以后就是好朋友啦！')
  }],

  ['贴边互动中 AI 干活滑出桌面或切角色：干净收掉所有边缘类与微特效；贴边时小成就台词不写隐藏气泡', async () => {
    const p = makePage()
    await setupMain(p, [])
    p.run("setTucked('right', false)")
    p.run("const st = noteStore(); st.chars = { ...(st.chars || {}), claude: { ...(st.chars?.claude || {}), rounds: 1 } }; noteCommit(st, 'claude', Date.now())")
    assert.equal(p.state().bubble, '', '主桌宠贴边时小成就台词不应写入气泡')

    p.run("handleClick('pat')")
    assert.ok(p.run("document.documentElement.classList.contains('edge-interact')"))
    // AI 干活滑出桌面
    p.run('setTucked(null)')
    assert.ok(!p.run("document.documentElement.classList.contains('edge-interact')"))
    assert.ok(!p.run("document.documentElement.classList.contains('edge-bubble')"))
    assert.equal(p.run("$('edgeFx').children.length"), 0)

    // 再次贴边后摸头，中途换角色 -> 同样清理旧角色边缘气泡与动画，且无贴边图的新角色正确同步 tucked-art=false
    p.run("setTucked('right', false)")
    p.run("handleClick('pat')")
    p.run("setCharacter('deepseek', true)")
    await p.advance(500)
    assert.ok(!p.run("document.documentElement.classList.contains('edge-interact')"))
    assert.equal(p.state().charId, 'deepseek')
    assert.ok(!p.run("document.documentElement.classList.contains('tucked-art')"), '切到无贴边图角色应同步关闭 tucked-art')
  }],

  ['审计边界回归：副桌宠贴边里程碑不顶摸头、退出/更新/开发预览清 edgeInteract、悬停类不残留、按需懒预读', async () => {
    const p = makePage()
    p.run('var __loaded = []; Image = class { set src(u) { __loaded.push(u) } }')
    await setupMain(p, ['gpt'])
    // 桌面未贴边时 preloadEdges 只预读基础 6 组，不应提前把 pat/surprised 表现立绘全部拉进来
    assert.ok(!p.run("__loaded.includes('c-pat.png')"), '未贴边时不应预读贴边表现立绘')

    // 贴边副桌宠达成小成就：不得向副桌宠发 chat 顶掉其本地摸头互动
    p.run("setCompanionTucked('gpt@gather', true)")
    p.shellMsgs.length = 0
    p.run("const st = noteStore(); st.chars = { ...(st.chars || {}), gpt: { ...(st.chars?.gpt || {}), rounds: 1 } }; noteCommit(st, 'gpt', Date.now())")
    assert.equal(companionCalls(p, 'chat').length, 0, '贴边副桌宠达成里程碑不应下发 chat 顶掉摸头')

    // 进入贴边后才懒预读表现立绘
    p.run("setTucked('right', false)")
    assert.ok(p.run("__loaded.includes('c-pat.png')"), '进入贴边后应懒预读表现立绘')

    // 悬停后点摸头：清掉 edge-hover-go；互动中 devShow / setUpdateProgress / farewell 均立即清理 edgeInteract
    p.run("setTucked('right', true)")
    assert.ok(p.run("$('body').classList.contains('edge-hover-go')"))
    p.run("handleClick('pat')")
    assert.ok(!p.run("$('body').classList.contains('edge-hover-go')"), '开始边缘互动后应移除 edge-hover-go')
    p.run("devShow('claude', 'idle', '')")
    assert.ok(!p.run("document.documentElement.classList.contains('edge-interact')"), 'devShow 应清理 edgeInteract')
    p.run('devRelease()')

    p.run("handleClick('pat')")
    assert.ok(p.run("document.documentElement.classList.contains('edge-interact')"))
    p.run("setUpdateProgress(50, '更新中')")
    assert.ok(!p.run("document.documentElement.classList.contains('edge-interact')"), 'setUpdateProgress 应清理 edgeInteract')
    p.run('endUpdate()')

    p.run("handleClick('pat')")
    assert.ok(p.run("document.documentElement.classList.contains('edge-interact')"))
    p.run("farewell('拜拜', 1500)")
    assert.ok(!p.run("document.documentElement.classList.contains('edge-interact')"), 'farewell 应清理 edgeInteract')
    assert.equal(p.run("$('edgeFx').children.length"), 0)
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
