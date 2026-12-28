// 换角色的那 330 毫秒里别的事件 / 计时器不能串到别的角色上。
// 跑的是 app/web/index.html 里整段真实脚本（加上几个辅助脚本），DOM 和时钟是假的；不开窗口、不联网。
//   node tests/page_switch_test.cjs
'use strict'
const { makePage, START, WEB } = require('./page_harness.cjs')
const path = require('path')

const POSES = ['idle', 'thinking', 'listening', 'reading', 'writing', 'running', 'delegating', 'happy', 'oops', 'asking', 'busy_left', 'busy_right',
  'edge_left', 'edge_right', 'edge_left_peek', 'edge_right_peek', 'sleeping', 'tired', 'surprised', 'pat', 'dizzy']
const frames = (id, list) => Object.fromEntries(list.map(p => [p, [`${id}/${p}.webp`]]))
function manifest() {
  return { characters: {
    gpt: { name: 'GPT', greeting: 'GPT hello', lines: { busy: ['GPT busy!'], asking: ['GPT asks'] }, poses: frames('gpt', POSES) },
    grok: { name: 'Grok', greeting: 'Grok hello', lines: { busy: ['Grok busy!'] }, poses: frames('grok', POSES) },
    claude: { name: 'Claude', greeting: 'Claude hello', lines: { busy: ['Claude busy!'] }, poses: frames('claude', POSES) },
    'egg-gpt': { name: 'EggGPT', egg: true, host: 'gpt', lines: { pop: ['egg pop'], pretend: ['egg pretend'], caught: ['egg caught'], bye: ['egg bye'] },
      poses: frames('egg-gpt', ['pop', 'pretend', 'caught', 'bye']) },
  } }
}
function withGemini() {
  const m = manifest()
  m.characters.gemini = { name: 'Gemini', greeting: 'Gemini hello', lines: {}, poses: frames('gemini', POSES) }
  return m
}
// 和外壳一样启动：init（先换上排第一的），再安静地换回上次的 GPT
async function fresh() {
  const e = makePage()
  e.run(`init(${JSON.stringify(manifest())})`)
  await e.advance(1000)
  e.run(`setCharacter('gpt', true)`)
  await e.advance(1000)
  e.run(`hook('grok','idle','SessionStart');hook('claude','idle','SessionStart')`)
  return e
}
function assert(c, msg) { if (!c) throw Error(msg) }

const cases = [
  ['render_recovery_says_why_she_vanished', async e => {
    e.run(`justRecovered()`)
    await e.advance(3000)
    assert(e.state().bubble.includes('重启'), 'no recovery line: ' + e.state().bubble)
    await e.advance(9000)
    assert(e.state().bubble === '', 'recovery line stuck: ' + e.state().bubble)
  }],
  ['shaken_while_several_sessions_work_shows_dizzy_then_back_to_busy', async e => {
    e.run(`setSessions('gpt', sess(['a','running'],['b','reading']))`)
    await e.advance(2000)
    assert(e.state().pose.startsWith('busy_'), 'not busy: ' + e.state().pose)
    for (let i = 0; i < 8; i++) {   // 甩 3.2 秒，中间左右换图、新状态都不能打断
      e.run('shaken()')
      if (i % 3 === 1) e.run(`setSessions('gpt', sess(['a','writing'],['b','reading']))`)
      await e.advance(400)
      assert(e.state().pose === 'dizzy', `shake ${i}: ${e.state().pose}`)
    }
    await e.advance(1300)
    assert(e.state().pose.startsWith('busy_'), 'did not go back to busy: ' + e.state().pose)
  }],
  ['shaken_while_one_session_works_shows_dizzy_then_back_to_work', async e => {
    e.run(`hook('gpt','running','PreToolUse')`)
    await e.advance(3000)
    e.run('shaken()'); await e.advance(300)
    assert(e.state().pose === 'dizzy', 'not dizzy: ' + e.state().pose)
    await e.advance(1200)
    assert(e.state().pose === 'running', 'did not go back to work: ' + e.state().pose)
  }],
  ['shaken_while_one_of_several_sessions_asks_keeps_asking', async e => {
    e.run(`setSessions('gpt', sess(['a','running'],['b','asking']))`)
    await e.advance(2000)
    e.run('shaken()'); await e.advance(300)
    assert(e.state().pose === 'asking', 'asking was hidden: ' + e.state().pose)
  }],
  ['async_reset_answer_is_cancelled_after_switching_away_and_back', async e => {
    e.run(`resets.gpt.on=true; devResetsSaved={id:'gpt'}; var __resetAnswers=0; tellReset=()=>{__resetAnswers++}; void askReset()`)
    await e.advance(100)
    e.run(`setCharacter('claude',true)`)
    await e.advance(100)
    e.run(`setCharacter('gpt',true)`)
    await e.advance(1500)
    assert(e.run('__resetAnswers')===0, 'obsolete asynchronous reset response changed a new GPT display')
  }],
  ['peak_outfit_change_treats_pending_character_switch_as_busy', async e => {
    assert(!e.run('peakBusy()'), 'precondition: idle page is not busy')
    e.run(`setCharacter('claude',true)`)
    assert(e.run('peakBusy()'), 'peak outfit migration could run during character swap')
    await e.advance(1000)
    assert(!e.run('peakBusy()'), 'completed quiet switch left peak outfit migration busy')
  }],
  ['old_outfit_speech_does_not_survive_new_display_generation', async e => {
    e.run(`manifest.characters.gpt.skin='sleep'; manifest.characters.gpt.lines.peakStart=['old outfit']; outfitLine={id:'gpt',skin:'sleep',key:'peakStart',at:Date.now()}; refreshLook('gpt')`)
    await e.advance(400)
    e.run(`setCharacter('claude',true)`)
    await e.advance(100)
    e.run(`setCharacter('gpt',true)`)
    await e.advance(1000)
    assert(e.state().charId==='gpt' && e.state().bubble!=='old outfit', `old peak outfit speech crossed display generation: ${JSON.stringify(e.state())}`)
  }],
  ['cancel_pending_switch_back_keeps_stage_visible', async e => {
    e.run(`setCharacter('claude')`)
    await e.advance(100)
    e.run(`setCharacter('gpt',true)`)
    await e.advance(2000)
    assert(e.state().charId==='gpt' && !e.state().stageHidden, `return switch hid current character: ${JSON.stringify(e.state())}`)
  }],
  ['repeated_foreground_poll_does_not_postpone_switch_forever', async e => {
    for (let i=0;i<10;i++) {
      e.run(`setCharacter('claude',true)`)
      await e.advance(300)
    }
    assert(e.state().charId==='claude' && !e.state().stageHidden, `repeated polling starves switch: ${JSON.stringify(e.state())}`)
  }],
  ['sessions_during_switch_do_not_juggle_the_new_character', async e => {
    e.run(`setSessions('gpt', sess(['s1','writing'],['s2','reading']))`)
    await e.advance(2000)
    assert(e.state().multi, 'precondition: GPT juggles two sessions')
    e.run(`setCharacter('claude')`)
    await e.advance(150)
    e.run(`setSessions('gpt', sess(['s1','running'],['s2','reading']))`)   // 下一次轮询：GPT 那边还在忙
    await e.advance(250)
    let s = e.state()
    assert(s.charId === 'claude' && !s.multi && s.cards === 0, `Claude shows GPT's cards: ${JSON.stringify(s)}`)
    await e.advance(1000)
    s = e.state()
    assert(s.bubble === 'Claude hello' && !/^busy_/.test(s.pose), `Claude's greeting was cut by GPT's cards: ${JSON.stringify(s)}`)
  }],
  ['delegating_is_shown_before_the_subagent_makes_her_juggle', async e => {
    // Antigravity 派子代理：子代理是另一个会话，紧跟着就开始思考。先演完派活，再手忙脚乱
    e.run(`hook('gpt','delegating','PreToolUse'); setSessions('gpt', sess(['s1','delegating'],['s2','thinking','PreInvocation']))`)
    await e.advance(1500)
    let s = e.state()
    assert(!s.multi && s.pose === 'delegating', `delegating was cut short: ${JSON.stringify(s)}`)
    await e.advance(1500)
    s = e.state()
    assert(s.multi && s.cards === 2, `never juggles the two sessions: ${JSON.stringify(s)}`)
  }],
  ['current_sessions_join_own_sessions', async e => {
    // Cursor 这类多模型宿主的 current 会话：和她自己的会话一起演，谁也不盖掉谁（先到后到都一样）
    e.run(`setSessions('gpt', sess(['s1','writing'])); setSessions('current', sess(['x1','reading']))`)
    await e.advance(2000)
    let s = e.state()
    assert(s.multi && s.cards === 2, `current overwrote GPT's own sessions: ${JSON.stringify(s)}`)
    e.run(`setSessions('gpt', sess(['s1','running']))`)   // 下一次轮询她自己的会话：current 那张还在
    await e.advance(500)
    s = e.state()
    assert(s.multi && s.cards === 2, `own sessions overwrote current: ${JSON.stringify(s)}`)
  }],
  ['restored_listening_moves_on_to_thinking', async e => {
    e.run(`hook('claude','listening','UserPromptSubmit'); setCharacter('claude')`)   // Windows 跟着最新的事件换角色
    await e.advance(5000)
    assert(e.state().pose === 'thinking', `stuck in '${e.state().pose}'`)
  }],
  ['no_egg_while_switching', async e => {
    e.run(`setCharacter('grok')`)
    await e.advance(100)
    assert(e.run(`playEgg(true)`) === false, 'an egg started during the switch')
    await e.advance(50000)
    assert(e.state().charId === 'grok', `ended on ${e.state().charId}`)
  }],
  ['switch_during_egg_poof_cancels_the_egg', async e => {
    e.run(`playEgg(true)`)
    await e.advance(100)
    e.run(`setCharacter('grok'); setCharacter('grok')`)
    await e.advance(2000)
    const s = e.state()
    assert(s.charId === 'grok' && !s.egg && !s.stageHidden, `after the switch: ${JSON.stringify(s)}`)
    assert(!e.errors.length, `page errors: ${JSON.stringify(e.errors)}`)
    e.run(`hook('grok','writing','PreToolUse')`)
    await e.advance(500)
    assert(e.state().pose === 'writing', 'Grok ignores her own work')
  }],
  ['celebration_during_switch_waits_for_her', async e => {
    const now = e.clk.now() / 1000
    e.run(`setQuota('gpt', {text:'5h 20%', windows:[{label:'5h', used:80, reset:${now + 3600}}]})`)
    e.run(`setCharacter('grok')`)
    await e.advance(150)
    e.run(`setQuota('gpt', {text:'5h 95%', windows:[{label:'5h', used:5, reset:${now + 3600 + 18000}}]})`)   // 提前重置了
    await e.advance(1000)
    e.run(`setCharacter('gpt')`)
    await e.advance(2000)
    assert(['reset', 'happy'].includes(e.state().pose), `GPT never celebrated: ${e.state().pose}`)
  }],
  ['asking_cards_keep_effects_hidden', async e => {
    e.run(`setSessions('gpt', sess(['s1','asking','Notification'],['s2','writing']))`)
    await e.advance(300)
    const s = e.state()
    assert(s.multi && s.pose === 'asking' && s.fxHidden, `effects shown next to the cards: ${JSON.stringify(s)}`)
  }],
  ['switched_in_character_stays_awake', async e => {
    await e.advance(11 * 60 * 1000)   // 十来分钟没动静
    e.run(`setCharacter('grok')`)     // 你切到了 Cursor
    await e.advance(21000)
    assert(e.state().pose !== 'sleeping', 'Grok fell asleep right after showing up')
  }],
  ['never_sleep_setting', async e => {
    // 设置里打开「不睡觉」：正睡着就醒；闲多久、AI 会话结束都不睡；关掉后照旧会睡
    await e.advance(12 * 60 * 1000)
    assert(e.state().pose === 'sleeping', `did not fall asleep normally: ${e.state().pose}`)
    e.run('setNeverSleep(true)')
    assert(e.state().pose === 'idle', `did not wake up: ${e.state().pose}`)
    await e.advance(30 * 60 * 1000)
    assert(e.state().pose !== 'sleeping', 'fell asleep with the setting on')
    e.run(`hook('gpt','sleeping','SessionEnd')`)
    await e.advance(2000)
    assert(e.state().pose !== 'sleeping', 'slept on SessionEnd with the setting on')
    e.run('setNeverSleep(false)')
    await e.advance(12 * 60 * 1000)
    assert(e.state().pose === 'sleeping', `did not sleep after turning it off: ${e.state().pose}`)
  }],
  ['gemini_reset_is_told_once_and_only_by_gemini', async e => {
    e.run(`init(${JSON.stringify(withGemini())})`)
    const data = JSON.stringify({ data: { latest_reset: { id: 'g1', reset_type: 'full', scope: 'all', verification: 'curated', announced_at: new Date(e.clk.now() - 7200e3).toISOString() }, stats: { days_since_last: 0, avg_interval_days: 11 } } })
    e.run(`resets.gemini.on = true; resets.gemini.data = CodexResets.parse(${data}, 'gemini'); announceReset(); renderQuota()`)
    await e.advance(5000)
    assert(!e.says().some(x => /重置过/.test(x.line || '')), 'another character told the Gemini reset')
    e.run(`setCharacter('gemini')`)
    await e.advance(1000)
    e.run(`say('')`)
    await e.advance(12000)
    const told = () => e.says().filter(x => x.charId === 'gemini' && /重置过 Gemini 额度/.test(x.line || '')).length
    assert(told() === 1, 'Gemini told it ' + told() + ' times')
    assert(e.run(`(() => { const el = $('quota'); appendResetNotice(el); return el.children.at(-1).textContent })()`).includes('2 小时前官方重置过'), 'no line under the quota')
    e.run(`setCharacter('gpt')`); await e.advance(2000); e.run(`setCharacter('gemini'); `); await e.advance(30000)
    assert(told() === 1, 'told again')
  }],
  ['announced_reset_is_under_the_merged_quota_when_gpt_is_away', async e => {
    const iso = ms => new Date(e.clk.now() + ms).toISOString()
    e.run(`setCharacter('claude', true)`); await e.advance(1000)
    e.run(`resets.gpt.on = true; resets.gpt.data = CodexResets.parse(${JSON.stringify({ data: { scheduled_reset: { id: 'r8', announced_at: iso(-60000) } } })}); setQuota('gpt', { text: '5小时 剩余 80%' })`)
    const line = cls => e.run(`(() => { const el = $('quota'); el.replaceChildren(); el.className = '${cls}'; appendResetNotice(el); return el.children.map(c => c.textContent).join('|') })()`)
    assert(line('agg') === 'GPT 🔔 官方已宣布重置，还没生效', 'merged: ' + line('agg'))
    assert(line('') === '', 'shown under Claude\'s own quota')
  }],
  ['random_outfit_changes_only_after_she_left', async e => {
    e.run(`init(${JSON.stringify(withGemini())})`)
    e.run(`setCharacter('gpt', true)`); await e.advance(1000)
    e.run(`for (const id of ['gpt', 'gemini']) { manifest.characters[id].skinIds = ['x-' + id]; delete manifest.characters[id].skin }; setRandomOutfit(true)`)
    const wears = () => e.msgs().filter(m => m.wear).map(m => m.wear)
    await e.advance(4000)
    assert(wears().length === 1 && wears()[0].id === 'gpt' && wears()[0].skin === 'x-gpt', 'startup: ' + JSON.stringify(wears()))
    await e.advance(60000)
    assert(wears().length === 1, 'changed while on stage')
    e.run(`setCharacter('gemini')`); await e.advance(4000)
    assert(wears().length === 1, 'changed before she had left')
    await e.advance(20000)
    assert(wears().length === 2 && wears()[1].id === 'gpt', 'after leaving: ' + JSON.stringify(wears()))
    e.run(`peakSkins = { gemini: { peak: '' } }; setCharacter('gpt')`); await e.advance(30000)
    assert(wears().length === 2, 'peak outfits were overridden')
    e.run(`peakSkins = {}; setRandomOutfit(false); setCharacter('gemini')`); await e.advance(30000)
    assert(wears().length === 2, 'changed with the switch off')
  }],
  ['reset_notice_is_not_used_up_on_the_fading_stage', async e => {
    e.run(`resets.gpt.on = true; resets.gpt.data = CodexResets.parse({data:{scheduled_reset:{id:'r1', announced_at:new Date(Date.now()-60000).toISOString(), scheduled_for:new Date(Date.now()+3600000).toISOString()}}}); announceReset()`)
    await e.advance(2800)
    e.run(`setCharacter('grok')`)    // 3 秒那次刚好落在换角色的时候
    await e.advance(1000)
    assert(e.run(`resetsTold().length`) === 0, 'the notice was marked as told while GPT was being switched away')
    e.run(`setCharacter('gpt')`)
    await e.advance(1000)
    e.run(`say('')`)                 // 招呼说完，闲下来了
    await e.advance(10000)
    assert(e.says().some(x => x.charId === 'gpt' && /重置/.test(x.line || '')), 'GPT never told the notice')
  }],
  ['new_manifest_keeps_a_pending_switch', async e => {
    e.run(`setCharacter('grok')`)
    await e.advance(100)
    e.run(`init(${JSON.stringify(manifest())})`)   // 换衣服时外壳重新 init
    await e.advance(1000)
    const s = e.state()
    assert(s.charId === 'grok' && !s.stageHidden, `after init: ${JSON.stringify(s)}`)
  }],
  ['switch_to_a_removed_character_is_dropped', async e => {
    const m = manifest(); delete m.characters.grok
    e.run(`setCharacter('grok')`)
    await e.advance(100)
    e.run(`init(${JSON.stringify(m)})`)
    await e.advance(1000)
    const s = e.state()
    assert(s.charId === 'gpt' && !s.stageHidden && s.caption === 'GPT', `after init: ${JSON.stringify(s)}`)
    assert(!e.errors.length, `page errors: ${JSON.stringify(e.errors)}`)
  }],
  ['redress_does_not_take_over_a_pending_switch', async e => {
    e.run(`setCharacter('grok')`)
    await e.advance(400)
    e.run(`setCharacter('claude')`)
    e.run(`refreshLook('grok')`)     // 还显示着 Grok 时给她换了衣服
    await e.advance(1000)
    assert(e.state().charId === 'claude', `ended on ${e.state().charId}`)
  }],
]

// ---- 多桌宠（主桌宠页面）----
const MULTI_KEYS = ['companions', 'companionLeave', 'companionCall', 'eggAllowed', 'friendship', 'patted', 'gone']
const multiMsgs = e => e.msgs().filter(m => MULTI_KEYS.some(k => k in m))
const companionLists = e => e.msgs().filter(m => 'companions' in m).map(m => m.companions)
const lastCompanions = e => companionLists(e).slice(-1)[0]
// companions 消息里带着 gathering（正集合着：外壳菜单显示「解散」）
const lastGathering = e => e.msgs().filter(m => 'companions' in m).slice(-1)[0]?.gathering
// 外壳打开开关后先交一轮状态；页面开头等一下再算（见 index.html 的 COMPANIONS_WARMUP）
async function multiOn(e, main, extra = '') {
  if (main && e.state().charId !== main) { e.run(`setCharacter('${main}', true)`); await e.advance(1000) }
  e.run(`setRole('main'); setMultiPets({ on: true, rest: 'auto', mainPet: '' }); ${extra}`)
  await e.advance(2000)
}
// 额外那只（或对照用的主桌宠）的页面：外壳先 setRole 再 init。localStorage 写入、联网都记下来
async function rolePage(role, m = manifest()) {
  const e = makePage()
  e.run(`var __writes = []; { const set = localStorage.setItem; localStorage.setItem = (k, v) => { __writes.push(k); return set(k, v) } }
         var __fetches = 0; fetch = () => { __fetches++; return new Promise(() => {}) }`)
  if (role === 'companion') e.run(`setRole('companion', { id: 'gpt@codex', key: 'gpt@codex', character: 'gpt', client: 'codex', label: '终端' })`)
  e.run(`init(${JSON.stringify(m)})`)
  await e.advance(1000)
  return e
}
// 第四节那些只该做一次的事挨个来一遍：登场招呼（时段）、换衣服、重置提醒、插件更新、新功能卡片、有新版本、事件、额度
async function onceOnlyRound(e) {
  e.run(`setCharacter('gpt')`)
  await e.advance(1000)
  e.run(`setPeakSkins({ deepseek: { peak: 'night', valley: '' } }); setCodexResets(true)`)
  e.run(`setPluginUpdates([{ bundled: '2.0.0', installed: '1.0.0', label: 'Codex' }]); justUpdated('1.3.8', '1.3.6')`)
  e.run(`hook('gpt','writing','PreToolUse')`)
  await e.advance(3000)
  e.run(`hook('gpt','happy','Stop')`)
  const now = e.clk.now() / 1000
  e.run(`setQuota('gpt', {text:'5h 20%', windows:[{label:'5h', used:80, reset:${now + 3600}}]})`)
  e.run(`setQuota('gpt', {text:'5h 95%', windows:[{label:'5h', used:5, reset:${now + 3600 + 18000}}]})`)
  await e.advance(10 * 60000)
  e.run(`notifyUpdate('v9.9.9')`)
  await e.advance(100)
  return {
    writes: e.run('__writes'), fetches: e.run('__fetches'), wear: e.msgs().filter(m => m.wear).length,
    news: e.run(`$('newsText').textContent`), says: e.says().map(x => x.line).join('|'), egg: e.run('playEgg(true)'),
  }
}
const friendStore = e => { const s = e.run(`localStorage.getItem('crosspet-friendship')`); return s ? JSON.parse(s) : {} }
const friendRows = e => e.msgs().filter(m => 'friendship' in m).map(m => m.friendship).slice(-1)[0]
const multiCases = [
  // 最后一条事件是 1～3 分钟前的：登场时还演思考，但以前没上卡住兜底，之后没有新事件就一直思考下去（1.4.3 反馈：Codex 额度用完后 GPT 思考了 20 多分钟）
  ['extra_pet_arriving_late_still_goes_back_to_idle', async e0 => {
    for (const ago of [5, 59, 61, 120, 179, 181, 400]) {
      const e = await rolePage('none')
      e.run(`charId = null; pose = null; setRole('companion', { id: 'gpt@codex', key: 'gpt@codex', character: 'gpt', client: 'codex', label: '' });
        init(manifest); applyCharState('gpt', { pose: 'thinking', event: 'PostToolUse', ts: Date.now() / 1000 - ${ago} })`)
      await e.advance(1000)
      const early = e.state().pose
      assert(ago < 170 ? early === 'thinking' : true, `${ago}s ago, on arrival: ${early}`)
      await e.advance(185000)
      assert(!['thinking', 'running'].includes(e.state().pose), `${ago}s ago: still ${e.state().pose} after 3 more minutes`)
    }
  }],
  ['changing_outfit_mid_work_keeps_the_stuck_fallback', async e => {
    e.run(`hook('gpt','thinking','PostToolUse')`)
    await e.advance(90000)
    assert(e.state().pose === 'thinking', 'precondition: ' + e.state().pose)
    e.run(`refreshLook('gpt')`)
    await e.advance(1000)
    assert(e.state().pose === 'thinking', 'after outfit change: ' + e.state().pose)
    await e.advance(92000)
    assert(e.state().pose === 'idle', 'stuck after outfit change: ' + e.state().pose)
  }],
  ['solo_pet_plays_every_ai_and_stops_when_unfixed_or_multi', async e => {
    const solo = (id, on = false) => e.run(`setMultiPets({ on: ${on}, rest: 'auto', mainPet: '', soloPet: '${id}' })`)
    const client = () => e.run(`clickedClient()`)
    const sess = (id, client, pose, event) => e.run(`setSessions('${id}', { s_${id}: { pose: '${pose}', event: '${event}', ts: Date.now() / 1000, client: '${client}' } })`)
    e.run(`setCharacter('gpt',true)`); await e.advance(1000)
    e.run(`hook('claude','thinking','PostToolUse')`); await e.advance(2000)
    assert(e.state().pose === 'idle', 'control: not fixed, Claude works: ' + e.state().pose)
    solo('gpt')
    for (const id of ['claude', 'grok']) {
      e.run(`hook('${id}','thinking','PostToolUse')`); await e.advance(2000)
      assert(e.state().pose === 'thinking', `fixed GPT should play ${id}: ` + e.state().pose)
      e.run(`hook('${id}','happy','Stop')`); await e.advance(30000)
      assert(e.state().pose === 'idle', `fixed GPT after ${id} stops: ` + e.state().pose)
    }
    sess('gpt', 'codex', 'happy', 'Stop'); await e.advance(2000); sess('claude', 'claude-desktop', 'happy', 'Stop')
    assert(client() === 'claude-desktop', 'double click opens the latest AI: ' + client())
    await e.advance(30000)
    solo('claude')   // 固定的不是现在这只（外壳还没换过来）：不代演
    e.run(`hook('grok','thinking','PostToolUse')`); await e.advance(2000)
    assert(e.state().pose === 'idle', 'fixed on someone else: ' + e.state().pose)
    solo('')
    e.run(`hook('grok','running','PreToolUse')`); await e.advance(2000)
    assert(e.state().pose === 'idle', 'unfixed: ' + e.state().pose)
    assert(client() === 'codex', 'unfixed double click: ' + client())
    solo('gpt', true)
    assert(e.run(`standsIn('claude')`) === false, 'multi pets on: the setting must be ignored')
  }],
  ['solo_pet_can_still_gather_friends', async e => {
    e.run(`setCharacter('gpt',true); setMultiPets({ on: false, rest: 'auto', mainPet: '', soloPet: 'gpt' })`)
    await e.advance(1000)
    e.run(`gather()`); await e.advance(30000)
    const out = e.run(`(companionsState?.pets||[]).map(p=>p.character+':'+(p.client||'')).sort().join()`)
    assert(out === 'claude:,grok:', 'gather: ' + out)
    e.run(`hook('claude','thinking','PostToolUse')`); await e.advance(2000)
    assert(e.state().pose === 'thinking', 'fixed GPT plays Claude while gathered: ' + e.state().pose)
  }],
  ['custom_main_pet_reacting_to_all_can_gather_call_and_dismiss', async e => {
    const custom = { name: 'Mine', greeting: 'Mine hello', reactTo: '*', lines: {}, poses: frames('mine', POSES) }
    e.run(`manifest.characters.mine=${JSON.stringify(custom)}; setCharacter('mine',true)`)
    await e.advance(1000)
    const out = () => e.run(`(companionsState?.pets||[]).map(p=>p.character).sort().join()`)
    e.run(`callCompanion('grok')`)
    await e.advance(20000)
    assert(out()==='grok', 'callCompanion: '+out())
    e.run(`gather()`)
    await e.advance(30000)
    assert(out()==='claude,gpt,grok', 'gather: '+out())
    e.run(`dismiss()`)
    await e.advance(30000)
    assert(out()==='', 'dismiss: '+out())
  }],
  ['companion_does_no_once_only', async e => {
    const m = manifest()
    m.characters.gpt.lines.greet_morning = ['早上好']
    m.characters.deepseek = { name: 'DeepSeek', greeting: 'DS hello', poses: frames('deepseek', POSES) }
    // 对照：主桌宠页面同样一轮，这些事都会做（测试本身能看出来）
    const main = await onceOnlyRound(await rolePage('main', m))
    for (const k of ['crosspet-greeted', 'crosspet-peak-applied', 'crosspet-quota-memory'])
      assert(main.writes.includes(k), `control: main did not write ${k}: ${JSON.stringify(main.writes)}`)
    assert(main.fetches > 0 && main.wear > 0 && main.news && main.says.includes('有新版本') && main.says.includes('插件有新版本') && main.egg === true,
      `control: ${JSON.stringify(main)}`)
    // 额外那只：一样都不做，也不写 localStorage
    const c = await rolePage('companion', m)
    const r = await onceOnlyRound(c)
    assert(r.writes.length === 0, `companion wrote localStorage: ${JSON.stringify(r.writes)}`)
    assert(r.fetches === 0, 'companion fetched codex-resets')
    assert(r.wear === 0, 'companion changed outfits')
    assert(!r.news, `companion showed the news card: ${r.news}`)
    assert(!r.says.includes('有新版本') && !r.says.includes('插件有新版本') && !r.says.includes('早上好'), `companion said once-only lines: ${r.says}`)
    assert(r.egg === false && !c.state().egg, 'companion played an egg')
    // 事件、摸头、气泡照常
    c.run(`hook('gpt','writing','PreToolUse')`)
    await c.advance(3000)
    assert(c.state().pose === 'writing', `companion ignores her events: ${c.state().pose}`)
    c.run(`handleClick('pat')`)
    await c.advance(100)
    assert(c.state().pose === 'pat', `companion not patted: ${c.state().pose}`)
    assert(c.msgs().filter(m => m.patted === true).length === 1, `no patted message: ${JSON.stringify(c.msgs())}`)
    assert(!c.msgs().some(m => 'companions' in m || 'friendship' in m), `companion did main-page work: ${JSON.stringify(c.msgs())}`)
    assert(c.run(`$('caption').dataset.label`) === '终端', 'client label not shown under the name')
    assert(!c.errors.length, `page errors: ${JSON.stringify(c.errors)}`)
  }],
  ['main_claimed_keeps_first_comer', async e => {
    // 谁先来谁当主桌宠：主桌宠的角色有会话时，外壳问「跟随前台」换不换，答案是不换（11-03）
    await multiOn(e, 'claude')
    const ask = () => e.run(`FollowPolicy.foregroundTarget(Object.assign({ foregroundId: 'gpt', current: 'claude', mainPet: '', standing: [] }, { mainClaimed: mainClaimed() }))`)
    assert(ask() === 'gpt', `main with no sessions should follow the first comer: ${ask()}`)
    e.run(`setSessions('claude', csess(['s1','writing','claude-desktop'])); setForeground({ kind: 'ai', character: 'claude', client: 'claude-desktop' })`)
    await e.advance(3000)
    assert(e.run('mainClaimed()') === true, 'claude sessions did not claim the main pet')
    assert(ask() === null, `switched away from the first comer: ${ask()}`)
  }],
  ['stale_main_yields_to_standing_companion', async e => {
    // 11-09 Windows 反馈：主桌宠 Claude 只剩前天的会话、GPT 在干活冒成额外那只 → 前台是 GPT 时主桌宠换成 GPT，
    // 那只说 bye 走，不留一只 Claude 在桌面上
    await multiOn(e, 'claude')
    e.run(`setSessions('claude', { w: { pose: 'proud', event: 'Stop', ts: Date.now() / 1000 - 230780, client: 'claude-cli' } })`)
    e.run(`setSessions('gpt', csess(['s1','writing','codex'])); setForeground({ kind: 'ai', character: 'gpt', client: 'codex' })`)
    await e.advance(3000)
    assert(JSON.stringify(lastCompanions(e).map(p => p.id)) === '["gpt@codex"]', `before: ${JSON.stringify(lastCompanions(e))}`)
    assert(e.run('mainClaimed()') === false, 'a two-day-old session still claims the main pet')
    const ask = e.run(`FollowPolicy.foregroundTarget(Object.assign({ foregroundId: 'gpt', current: 'claude', mainPet: '', standing: ['gpt'] }, { mainClaimed: mainClaimed() }))`)
    assert(ask === 'gpt', `did not follow the foreground: ${ask}`)
    e.run(`setCharacter('gpt')`)
    await e.advance(3000)
    assert(e.msgs().some(m => m.companionLeave === 'gpt@codex'), `extra GPT did not leave: ${JSON.stringify(multiMsgs(e).slice(-4))}`)
    await e.advance(20000)
    assert(JSON.stringify(lastCompanions(e)) === '[]', `after: ${JSON.stringify(lastCompanions(e))}`)
    assert(e.run('mainClaimed()') === true, 'main GPT did not take the codex client')
    assert(!e.errors.length, `page errors: ${JSON.stringify(e.errors)}`)
  }],
  ['companion_waves_on_quit', async e => {
    // 退出时外壳也让额外那只 farewell：她挥手（bye）、说一句道别，之后状态事件不再打断
    const c = await rolePage('companion')
    c.run('farewell(null, 2000)')
    await c.advance(300)
    const s = c.state()
    assert(s.pose === 'bye', `companion did not wave: ${JSON.stringify(s)}`)
    c.run(`hook('gpt','writing','PreToolUse')`)
    await c.advance(500)
    assert(c.state().pose === 'bye', `work event interrupted the farewell: ${c.state().pose}`)
  }],
  ['companion_leave_now', async e => {
    const c = await rolePage('companion')
    c.run(`setCharacter('gpt', true)`)
    await c.advance(1000)
    c.run(`leaveNow()`)
    await c.advance(100)
    const line = c.state().bubble
    assert(line, 'no bye line')
    assert(/m-bob|m-leave/.test(c.run(`$('body').className`)), `no bye motion: ${c.run(`$('body').className`)}`)
    await c.advance(500)
    assert(c.run(`$('body').className`) === 'm-leave', `no leave motion before the poof: ${c.run(`$('body').className`)}`)
    assert(!c.msgs().some(m => m.gone), 'gone before the bye line was shown')
    c.run(`say('别的话'); leaveNow()`)   // 道别时别的话盖不掉；再调一次也只走一次
    assert(c.state().bubble === line, `bye line replaced: ${c.state().bubble}`)
    await c.advance(3000)
    assert(c.msgs().filter(m => m.gone === true).length === 1, `gone: ${JSON.stringify(c.msgs())}`)
    assert(c.state().stageHidden, 'still visible after poof')
    assert(!c.errors.length, `page errors: ${JSON.stringify(c.errors)}`)
  }],
  ['friendship_together_ten_minutes', async e => {
    e.run(`pageHidden = false`)   // 测试页默认按「窗口看不见」跑（不画特效）；在场要看得见。直接改变量，不开逐帧刷新
    e.run(`gather()`)
    await e.advance(1500)
    await e.advance(8 * 60000)
    assert(!friendStore(e)['gpt+grok']?.points, `points before 10 minutes: ${JSON.stringify(friendStore(e))}`)
    await e.advance(2 * 60000)
    const s = friendStore(e)
    assert(s['gpt+grok']?.points === 1 && s['claude+gpt']?.points === 1 && s['claude+grok']?.points === 1, `after 10 minutes: ${JSON.stringify(s)}`)
    const rows = friendRows(e)
    assert(rows && rows.length === 3 && rows.some(r => r.label === 'GPT ♥ Grok'), `rows: ${JSON.stringify(rows)}`)
    // 只在变化时发
    const n = e.msgs().filter(m => 'friendship' in m).length
    await e.advance(60000)
    assert(e.msgs().filter(m => 'friendship' in m).length === n, 'unchanged rows were re-sent')
    // 窗口藏起来（锁屏 / 全屏隐藏）时不算在场
    e.run(`pageHidden = true`)
    await e.advance(10 * 60000)
    assert(friendStore(e)['gpt+grok'].points === 1, `counted while hidden: ${JSON.stringify(friendStore(e))}`)
    // 坏掉的存储：当成空的，照样记
    e.run(`localStorage.setItem('crosspet-friendship', '{oops')`)
    e.run(`pageHidden = false`)
    await e.advance(10 * 60000)
    assert(friendStore(e)['gpt+grok']?.points === 1, `corrupt store: ${JSON.stringify(friendStore(e))}`)
  }],
  ['pair_chat_gather', async e => {
    e.run(`pageHidden = false; Math.random = () => 0`)   // 掷骰子都取 0：第一对（claude+gpt）、第一档第一段
    e.run(`globalThis.__said = []; { const o = say; say = l => { if (l) __said.push(l); return o(l) } }`)
    e.run(`gather()`)
    await e.advance(1500)
    const calls = () => e.msgs().filter(m => m.companionCall?.fn === 'chat')
    await e.advance(65000)
    const [[w1, l1], [w2, l2]] = e.run(`PairChat.LINES['claude+gpt'][0][0]`)
    const main = e.run(`mainCharacter()`)
    // 一句由额外那只说（外壳转 companionCall），一句由主桌宠自己说，先后隔 REPLY_MS
    const [other, own, otherLine, ownLine] = w1 === main ? [w2, w1, l2, l1] : [w1, w2, l1, l2]
    assert(own === main, `precondition: main ${main} not in claude+gpt`)
    const otherId = e.run(`companionsState.pets.find(p => p.character === '${other}').id`)
    assert(calls().length === 1 && calls()[0].companionCall.id === otherId && calls()[0].companionCall.args[0] === otherLine, `companion line: ${JSON.stringify(calls())}`)
    assert(e.run(`__said`).includes(ownLine), `main line: ${JSON.stringify(e.run(`__said`))}`)
    await e.advance(20000)
    assert(e.state().bubble !== ownLine, 'own line not cleared')
    // 8 分钟内不再说；之后再说时换一段
    await e.advance(6 * 60000)
    assert(calls().length === 1, `chatted again too soon: ${calls().length}`)
    await e.advance(3 * 60000)
    const later = e.msgs().filter(m => m.companionCall?.fn === 'chat').length + (e.state().bubble ? 1 : 0)
    assert(later >= 1, 'no second chat')
    // 主桌宠在干活：她不说（也不挑她）
    e.run(`hook('${main}','writing','PreToolUse')`)
    await e.advance(100)
    e.run(`chat('不该说')`)
    assert(e.state().bubble !== '不该说', 'chatted while working')
    assert(!e.errors.length, `page errors: ${JSON.stringify(e.errors)}`)
  }],
  ['friend_level_up', async e => {
    // 已经攒到好朋友（4 颗心 = 105 分）、还没演过：集合后两只都闲着，下一分钟演升级，记下演过；不再重复演
    e.run(`localStorage.setItem('crosspet-friendship', JSON.stringify({ 'claude+gpt': { points: 105, day: '2026-01-01', today: 0, lastCowork: 0 } }))`)
    e.run(`pageHidden = false; Math.random = () => 0.9`)
    e.run(`globalThis.__said = []; { const o = say; say = l => { if (l) __said.push(l); return o(l) } }`)
    e.run(`gather()`)
    await e.advance(1500)
    await e.advance(65000)
    const ups = e.msgs().filter(m => m.companionCall?.fn === 'chat' && m.companionCall.args[2] === 'friend_up')
    const main = e.run(`mainCharacter()`), other = main === 'gpt' ? 'claude' : 'gpt'
    const lines = e.run(`PairChat.LEVEL_LINES`)
    assert(ups.length === 1 && ups[0].companionCall.args[0] === lines[other][1], `companion level line: ${JSON.stringify(ups)}`)
    assert(ups[0].companionCall.args[1] === e.run(`PairChat.LEVEL_POSES`)[other][1], `companion level pose: ${JSON.stringify(ups)}`)
    assert(e.run(`__said`).includes(lines[main][1]), `main level line: ${JSON.stringify(e.run(`__said`))}`)
    assert(friendStore(e)['claude+gpt'].shown === 2, `shown not saved: ${JSON.stringify(friendStore(e))}`)
    await e.advance(30 * 60000)
    assert(e.msgs().filter(m => m.companionCall?.args?.[2] === 'friend_up').length === 1, 'level-up played twice')
    // 主桌宠说的那一刻换上配这句的图，特效是升级的飘心
    e.run(`chat('测试', 'pat', 'friend_up')`)
    await e.advance(300)
    assert(e.state().pose === 'pat', `level-up pose: ${e.state().pose}`)
    assert(e.run(`$('fx').innerHTML`) === e.run(`'<svg viewBox="0 0 ' + CrossFx.CW + ' ' + CrossFx.CH + '" xmlns="http://www.w3.org/2000/svg">' + CrossFx.surroundings('friend_up') + '</svg>'`), 'level-up fx not hearts')
    assert(!e.errors.length, `page errors: ${JSON.stringify(e.errors)}`)
  }],
  ['companion_chat_line', async e => {
    const c = await rolePage('companion')
    c.run(`setCharacter('gpt', true)`)
    await c.advance(1000)
    const before = c.state().pose
    c.run(`chat('一起喝茶？')`)
    assert(c.state().bubble === '一起喝茶？', `companion bubble: ${c.state().bubble}`)
    assert(c.state().pose === before, `no look given but pose changed: ${c.state().pose}`)
    await c.advance(6500)
    assert(c.state().bubble === '一起喝茶？', 'companion chat cleared before 12s')
    await c.advance(6000)
    assert(c.state().bubble !== '一起喝茶？', 'companion chat not cleared')
    // 带立绘：说的时候换上，气泡收起时回到常态；不带干活的特效（happy 平时配清单彩带）
    c.run(`chat('好耶 :3', 'happy')`)
    assert(c.state().pose === 'happy', `chat look: ${c.state().pose}`)
    await c.advance(300)
    assert(c.run(`$('fx').innerHTML`) === '', `chat fx: ${c.run(`$('fx').innerHTML`)}`)
    c.run(`chat('好朋友！', 'proud', 'friend_up')`)
    await c.advance(300)
    assert(c.run(`$('fx').innerHTML`).includes(c.run(`CrossFx.surroundings('friend_up')`)), 'companion level-up fx not hearts')
    await c.advance(12500)
    assert(c.state().pose !== 'happy', `chat look not reverted: ${c.state().pose}`)
    c.run(`chat('乱写的', 'nope')`)
    assert(c.state().pose !== 'nope', 'unknown look applied')
    assert(!c.errors.length, `page errors: ${JSON.stringify(c.errors)}`)
  }],
  ['friendship_cowork_cofinish_pats', async e => {
    await multiOn(e, 'claude')
    e.run(`setForeground({ kind: 'ai', character: 'claude', client: 'claude-desktop' })`)
    e.run(`setSessions('claude', csess(['d1','writing','claude-desktop'])); setSessions('gpt', csess(['s1','writing','codex']))`)
    await e.advance(100)
    assert(lastCompanions(e).length === 1, `precondition: ${JSON.stringify(lastCompanions(e))}`)
    assert(friendStore(e)['claude+gpt']?.points === 2, `cowork: ${JSON.stringify(friendStore(e))}`)
    await e.advance(30000)
    assert(friendStore(e)['claude+gpt'].points === 2, 'cowork counted twice within 10 minutes')
    // 前后脚干完（5 分钟内）
    e.run(`setSessions('gpt', csess(['s1','happy','codex','Stop']))`)
    await e.advance(60000)
    e.run(`setSessions('claude', csess(['d1','happy','claude-desktop','Stop']))`)
    await e.advance(100)
    assert(friendStore(e)['claude+gpt'].points === 4, `cofinish: ${JSON.stringify(friendStore(e))}`)
    // 5 分钟内分别摸了两只（额外那只由外壳转 notePat，主桌宠是自己被点）
    e.run(`notePat('gpt')`)
    await e.advance(1000)
    e.run(`handleClick('pat')`)
    await e.advance(100)
    assert(friendStore(e)['claude+gpt'].points === 6, `pats: ${JSON.stringify(friendStore(e))}`)
    // 同角色不算、只有一只时不记
    e.run(`notePat('claude')`)
    assert(Object.keys(friendStore(e)).length === 1, `extra pairs: ${JSON.stringify(friendStore(e))}`)
  }],
  ['cofinish_same_pair_not_repeated', async e => {
    // 前后脚干完记过一次后，这一对的「干完时间」清掉：同一对在 5 分钟内不能再靠一个人干完反复 +2
    await multiOn(e, 'claude')
    e.run(`setForeground({ kind: 'ai', character: 'claude', client: 'claude-desktop' })`)
    e.run(`setSessions('claude', csess(['d1','writing','claude-desktop'])); setSessions('gpt', csess(['s1','writing','codex']))`)
    await e.advance(100)
    const base = friendStore(e)['claude+gpt'].points
    e.run(`setSessions('gpt', csess(['s1','happy','codex','Stop']))`)
    await e.advance(30000)
    e.run(`setSessions('claude', csess(['d1','happy','claude-desktop','Stop']))`)
    await e.advance(100)
    assert(friendStore(e)['claude+gpt'].points === base + 2, `cofinish: ${JSON.stringify(friendStore(e))}`)
    e.run(`setSessions('gpt', csess(['s1','writing','codex']))`)
    await e.advance(30000)
    e.run(`setSessions('gpt', csess(['s1','happy','codex','Stop']))`)
    await e.advance(100)
    assert(friendStore(e)['claude+gpt'].points === base + 2, `cofinish repeated: ${JSON.stringify(friendStore(e))}`)
  }],
  ['friendship_rows_sent_after_init', async e => {
    // 重启后开关关着：主桌宠页面 init 完把存着的友谊交一次给外壳（设置页显示灰的列表）；额外那只不发
    const seeded = page => page.run(`localStorage.setItem('crosspet-friendship', JSON.stringify(Friendship.award({}, 'claude', 'gpt', 'cofinish', Date.now())))`)
    const f = makePage()
    seeded(f)
    f.run(`init(${JSON.stringify(manifest())})`)
    await f.advance(1000)
    const sent = f.msgs().filter(m => 'friendship' in m)
    assert(sent.length === 1 && sent[0].friendship.length === 1 && sent[0].friendship[0].label.includes('Claude'), `main: ${JSON.stringify(sent)}`)
    f.run(`init(${JSON.stringify(manifest())})`)   // 换衣服时外壳会重新 init：不重复发
    await f.advance(1000)
    assert(f.msgs().filter(m => 'friendship' in m).length === 1, `re-sent on re-init: ${JSON.stringify(f.msgs())}`)
    const g = makePage()   // 存储是空的：不发
    g.run(`init(${JSON.stringify(manifest())})`)
    await g.advance(1000)
    assert(!g.msgs().some(m => 'friendship' in m), `empty store sent: ${JSON.stringify(g.msgs())}`)
    const c = makePage()
    seeded(c)
    c.run(`setRole('companion', { id: 'gpt@codex', key: 'gpt@codex', character: 'gpt', client: 'codex', label: '' })`)
    c.run(`init(${JSON.stringify(manifest())})`)
    await c.advance(1000)
    assert(!c.msgs().some(m => 'friendship' in m), `companion sent friendship: ${JSON.stringify(c.msgs())}`)
  }],
  ['friendship_backup_restore', async e => {
    // 外壳载入完先交回 friendship.json：网页的存储被清掉了也能找回；init 发的友谊行就是并好的；记账时每次都交一份给外壳存
    const rec = points => ({ points, day: '2026-01-01', today: 0, lastCowork: 0 })
    const f = makePage()
    f.run(`restoreFriendship(${JSON.stringify({ 'claude+gpt': rec(105) })})`)
    assert(friendStore(f)['claude+gpt'].points === 105, `not restored: ${JSON.stringify(friendStore(f))}`)
    assert(!f.msgs().some(m => 'friendshipStore' in m), `echoed an unchanged backup: ${JSON.stringify(f.msgs())}`)
    f.run(`init(${JSON.stringify(manifest())})`)
    await f.advance(1000)
    const rows = f.msgs().filter(m => 'friendship' in m)
    assert(rows.length === 1 && rows[0].friendship[0].hearts === 4, `rows: ${JSON.stringify(rows)}`)
    f.run(`friendAward([['claude', 'gpt']], 'pats')`)
    const backups = f.msgs().filter(m => 'friendshipStore' in m)
    assert(backups.length === 1 && backups[0].friendshipStore['claude+gpt'].points === 107, `backup: ${JSON.stringify(backups)}`)
    // 网页这边比备份新（或备份没有）：回写一次让备份跟上；没有备份、网页也是空的：不发
    const g = makePage()
    g.run(`localStorage.setItem('crosspet-friendship', ${JSON.stringify(JSON.stringify({ 'claude+gpt': rec(50) }))})`)
    g.run(`restoreFriendship(${JSON.stringify({ 'claude+gpt': rec(20) })})`)
    const up = g.msgs().filter(m => 'friendshipStore' in m)
    assert(up.length === 1 && up[0].friendshipStore['claude+gpt'].points === 50 && friendStore(g)['claude+gpt'].points === 50, `stale backup: ${JSON.stringify(up)}`)
    const h = makePage()
    h.run('restoreFriendship(null)')
    assert(!h.msgs().some(m => 'friendshipStore' in m) && !h.run(`localStorage.getItem('crosspet-friendship')`), 'empty restore wrote something')
  }],
  ['companion_first_character_gets_entrance', async e => {
    // 额外那只的角色正好是清单里排第一的（claude）：init 不能先悄悄换上她，让外壳的 setCharacter 成了空操作、没有噗和招呼
    const c = makePage()
    c.run(`setRole('companion', { id: 'claude@claude-cli', key: 'claude@claude-cli', character: 'claude', client: 'claude-cli', label: '' })`)
    c.run(`var __poofs = 0; { const p = $('poof'), add = p.classList.add.bind(p.classList); p.classList.add = (...a) => { if (a.includes('go')) __poofs++; return add(...a) } }`)
    c.run(`init(${JSON.stringify(manifest())}); setCharacter('claude')`)
    await c.advance(1000)
    assert(c.state().charId === 'claude', `charId: ${c.state().charId}`)
    assert(c.run('__poofs') >= 1, 'no poof for the first character')
    assert(c.says().some(x => x.line === 'Claude hello'), `no greeting: ${JSON.stringify(c.says())}`)
    assert(!c.errors.length, `page errors: ${JSON.stringify(c.errors)}`)
  }],
  ['gather_entrance_is_uniform', async e => {
    // 集合来的（id 是 <角色>@gather，重号的带 #n）：不管哪个角色、招呼冷却没冷却，都演同一个得意动作、说「（名字）到！」；
    // 干活来的照旧说自己的招呼
    for (const [id, ch, name] of [['claude@gather', 'claude', 'Claude'], ['gpt@gather#2', 'gpt', 'GPT']]) {
      const c = makePage()
      c.run(`setRole('companion', { id: '${id}', key: '${ch}@gather', character: '${ch}', client: null, label: '' })`)
      c.run(`init(${JSON.stringify(manifest())}); setCharacter('${ch}')`)
      await c.advance(1000)
      assert(c.says().some(x => x.line === `${name}到！`), `${id} says: ${JSON.stringify(c.says())}`)
      assert(c.state().pose === 'proud', `${id} pose: ${c.state().pose}`)
      await c.advance(7000)
      assert(c.state().pose === 'idle', `${id} did not settle: ${c.state().pose}`)
      assert(!c.errors.length, `page errors: ${JSON.stringify(c.errors)}`)
    }
    // 画了举手答到的专属图（roll_call）就用它
    const r = makePage(), m = manifest()
    m.characters.claude.poses.roll_call = m.characters.claude.poses.idle
    r.run(`setRole('companion', { id: 'claude@gather', key: 'claude@gather', character: 'claude', client: null, label: '' })`)
    r.run(`init(${JSON.stringify(m)}); setCharacter('claude')`)
    await r.advance(1000)
    assert(r.state().pose === 'roll_call', `roll_call pose: ${r.state().pose}`)
    await r.advance(7000)
    assert(r.state().pose === 'idle', `roll_call did not settle: ${r.state().pose}`)
    const w = makePage()
    w.run(`setRole('companion', { id: 'claude@claude-cli', key: 'claude@claude-cli', character: 'claude', client: 'claude-cli', label: '' })`)
    w.run(`init(${JSON.stringify(manifest())}); setCharacter('claude')`)
    await w.advance(1000)
    assert(!w.says().some(x => x.line.endsWith('到！')), `work pet says: ${JSON.stringify(w.says())}`)
  }],
  ['send_home_prefers_window_id', async e => {
    // 窗口 id 和别的那只的 key 撞了（集合接管后 id 留着旧 key）：先按 id 认
    await multiOn(e, 'gpt')
    e.run(`var __sent = []; { const sh = Companions.sendHome; Companions.sendHome = (s, k, t) => { __sent.push(k); return sh(s, k, t) } }`)
    e.run(`companionsState = { pets: [
      { id: 'claude@claude-cli#2', key: 'claude@claude-cli', character: 'claude', client: 'claude-cli', via: 'work', quota: false },
      { id: 'claude@claude-cli', key: 'claude@claude-desktop', character: 'claude', client: 'claude-desktop', via: 'gather', quota: true },
    ], awaySince: null, idleSince: {}, sentHome: {}, gatherKeys: {} }`)
    e.run(`sendHome('claude@claude-cli')`)
    assert(JSON.stringify(e.run('__sent')) === '["claude@claude-desktop"]', `sent home: ${JSON.stringify(e.run('__sent'))}`)
  }],
  ['open_mode_program_open_shows_pet', async e => {
    // 「AI 程序开着就在」：Claude 桌面开着、还没会话 → 冒一只 Claude；关掉 → 她走
    await multiOn(e, 'gpt')
    e.run(`setMultiPets({ on: true, rest: 'open', mainPet: '' }); setRunning(['claude@claude-desktop', 'gpt@claude-desktop'])`)
    await e.advance(100)
    const list = lastCompanions(e)
    assert(list && list.length === 1 && list[0].key === 'claude@claude-desktop' && list[0].character === 'claude', `companions: ${JSON.stringify(companionLists(e))}`)
    e.run(`setRunning([])`)
    await e.advance(6000)
    assert(!(lastCompanions(e) || []).some(p => p.key === 'claude@claude-desktop'), `still there after close: ${JSON.stringify(companionLists(e))}`)
  }],
  ['gather_answers_present_pet', async e => {
    // 已经站着的那只（程序开着就在）：集合时不另开，叫她就地答到；解散时她不走
    await multiOn(e, 'gpt')
    e.run(`setMultiPets({ on: true, rest: 'open', mainPet: '' }); setRunning(['claude@claude-desktop', 'gpt@claude-desktop'])`)
    await e.advance(100)
    const id = lastCompanions(e)[0].id
    e.run(`gather()`)
    await e.advance(20000)
    const calls = e.msgs().filter(m => m.companionCall?.fn === 'answerRoll')
    assert(calls.length === 1 && calls[0].companionCall.id === id, `answerRoll: ${JSON.stringify(calls)}`)
    assert(lastCompanions(e).filter(p => p.character === 'claude').length === 1, `claude twice: ${JSON.stringify(lastCompanions(e))}`)
    const leaves = () => e.msgs().filter(m => m.companionLeave === id).length
    e.run(`dismiss()`)
    await e.advance(20000)
    assert(leaves() === 0, 'open-program pet left on dismiss')
    assert(lastCompanions(e).length === 1 && lastCompanions(e)[0].id === id, `after dismiss: ${JSON.stringify(lastCompanions(e))}`)
  }],
  ['switch_main_swaps_with_companion', async e => {
    // 主桌宠 Claude、叫出来的 GPT 在场；主桌宠换成 GPT → 那只同一个窗口就地换成 Claude，不说 bye、不并排两只 GPT，之后也不另冒 Claude
    await multiOn(e, 'claude')
    e.run(`callCompanion('gpt')`)
    await e.advance(3000)
    assert(JSON.stringify(lastCompanions(e).map(p => p.id + '/' + p.character)) === '["gpt@gather/gpt"]', `before: ${JSON.stringify(lastCompanions(e))}`)
    const n = companionLists(e).length
    e.run(`setCharacter('gpt')`)
    await e.advance(50)
    const first = companionLists(e)[n]
    assert(first && first.length === 1 && first[0].id === 'gpt@gather' && first[0].character === 'claude', `first list after switch: ${JSON.stringify(companionLists(e).slice(n))}`)
    await e.advance(20000)
    assert(!e.msgs().some(m => m.companionLeave), `left: ${JSON.stringify(e.msgs().filter(m => m.companionLeave))}`)
    assert(JSON.stringify(lastCompanions(e).map(p => p.id + '/' + p.character)) === '["gpt@gather/claude"]', `after: ${JSON.stringify(lastCompanions(e))}`)
    assert(e.run(`JSON.stringify(gathered)`) === '["claude"]', `gathered: ${e.run(`JSON.stringify(gathered)`)}`)
    // 换回 Claude：再对调回来
    e.run(`setCharacter('claude')`)
    await e.advance(2000)
    assert(JSON.stringify(lastCompanions(e).map(p => p.id + '/' + p.character)) === '["gpt@gather/gpt"]', `back: ${JSON.stringify(lastCompanions(e))}`)
    assert(!e.errors.length, `page errors: ${JSON.stringify(e.errors)}`)
  }],
  ['yield_fades_page', async e => {
    // 外壳调 setYield：整页变透明（html.yield），再调一次回来
    e.run(`setYield(true)`)
    assert(e.run(`document.documentElement.classList.contains('yield')`) === true, 'yield on')
    e.run(`setYield(false)`)
    assert(e.run(`document.documentElement.classList.contains('yield')`) === false, 'yield off')
    assert(!e.errors.length, `page errors: ${JSON.stringify(e.errors)}`)
  }],
  ['feedback_diagnose_pets', async e => {
    // 反馈「几只桌宠不对」附的状态：网页算出的那几只、外壳交来的窗口、开着的程序都在，能 JSON 化
    await multiOn(e, 'claude')
    e.run(`callCompanion('gpt')`)
    await e.advance(3000)
    e.run(`setRunning(['gpt@codex', 'claude@codex'])`)
    const d = JSON.parse(e.run(`JSON.stringify(diagnosePets([{ id: 'gpt@gather', character: 'gpt' }]))`))
    assert(d.on === true && d.main === 'claude', `head: ${JSON.stringify(d)}`)
    assert(JSON.stringify(d.pets.map(p => p.id + '/' + p.character + '/' + p.via)) === '["gpt@gather/gpt/gather"]', `pets: ${JSON.stringify(d.pets)}`)
    assert(JSON.stringify(d.running) === '["codex"]' && d.characterOf.codex, `running: ${JSON.stringify(d)}`)
    assert(JSON.stringify(d.gathered) === '["gpt"]' && d.windows.length === 1, `rest: ${JSON.stringify(d)}`)
    assert(!e.errors.length, `page errors: ${JSON.stringify(e.errors)}`)
  }],
  ['gather_answers_called_pet', async e => {
    // 先「叫她出来」一只，再集合：她不另开，轮到她时就地答到，别的照常一只只来
    await multiOn(e, 'claude')
    e.run(`callCompanion('gpt')`)
    await e.advance(3000)
    const id = lastCompanions(e)[0].id
    e.run(`gather()`)
    await e.advance(20000)
    const calls = e.msgs().filter(m => m.companionCall?.fn === 'answerRoll')
    assert(calls.length === 1 && calls[0].companionCall.id === id, `answerRoll: ${JSON.stringify(calls)}`)
    const list = lastCompanions(e)
    assert(list.filter(p => p.character === 'gpt').length === 1 && list.length > 1, `list: ${JSON.stringify(list)}`)
  }],
  ['companion_answer_roll', async e => {
    const c = await rolePage('companion')
    c.run(`setCharacter('gpt', true)`)
    await c.advance(1000)
    c.run(`answerRoll()`)
    assert(c.state().bubble === c.run(`char().name`) + '到！', `bubble: ${c.state().bubble}`)
    assert(['roll_call', 'proud'].includes(c.state().pose), `pose: ${c.state().pose}`)
  }],
  // 节日集合：菜单换名字，按下后大家穿节日装站着
  ...(() => {
    const fests = ['christmas', 'spring'], XMAS = Date.UTC(2026, 11, 24, 9)
    const withFest = () => {
      const m = manifest()
      for (const id of ['gpt', 'grok', 'claude']) {
        for (const f of fests) { m.characters[id].poses['fest_' + f] = [`${id}/fest_${f}.webp`]; m.characters[id].lines['fest_' + f] = [`${id} ${f}`] }
      }
      return m
    }
    const labels = e => e.msgs().filter(m => 'gatherLabel' in m).map(m => m.gatherLabel)
    const open = async (ms, m = withFest(), role) => {
      const e = makePage(ms)
      if (role) e.run(`setRole('companion', { id: 'gpt@gather', key: 'gpt@gather', character: 'gpt', client: null, label: '' })`)
      e.run(`init(${JSON.stringify(m)}); setCharacter('gpt', true)`)
      await e.advance(8000)
      return e
    }
    const img = e => e.run('currentUrl')
    return [
      ['festival_gather_label_follows_the_date', async () => {
        const e = await open(Date.UTC(2026, 11, 23, 23, 59, 30))
        assert(labels(e)[0] === '', JSON.stringify(labels(e)))
        await e.advance(60000)
        assert(labels(e).slice(-1)[0] === '🎄 圣诞集合！', JSON.stringify(labels(e)))
        const after = await open(Date.UTC(2026, 11, 25, 23, 59, 30))
        assert(labels(after)[0] === '🎄 圣诞集合！', JSON.stringify(labels(after)))
        await after.advance(60000)
        assert(labels(after).slice(-1)[0] === '' && labels(after).length === 2, JSON.stringify(labels(after)))
      }],
      ['ordinary_gather_is_unchanged', async () => {
        const e = await open(Date.UTC(2026, 11, 23, 9))
        e.run('gather()'); await e.advance(12000)
        assert(e.run('festive') === null && img(e) === 'gpt/idle.webp', img(e))
        assert(e.says().some(x => x.line === 'GPT到！'), JSON.stringify(e.says()))
      }],
      ['festival_gather_dresses_until_dismissed', async () => {
        const e = await open(XMAS)
        assert(e.run('gather()') === true, 'gather')
        assert(img(e) === 'gpt/fest_christmas.webp' && e.state().bubble === 'gpt christmas', `${img(e)} ${e.state().bubble}`)
        await e.advance(15 * 60000)
        assert(img(e) === 'gpt/fest_christmas.webp' && e.state().pose === 'idle' && !e.state().bubble.includes('christmas'), JSON.stringify(e.state()))
        e.run(`hook('gpt','writing','PreToolUse')`); await e.advance(3000)
        assert(img(e) === 'gpt/writing.webp', 'working: ' + img(e))
        e.run(`hook('gpt','happy','Stop')`); await e.advance(12000)
        assert(img(e) === 'gpt/fest_christmas.webp', 'after work: ' + img(e))
        e.run('dismiss()'); await e.advance(10000)
        assert(e.run('festive') === null && img(e) === 'gpt/idle.webp' && !e.run(`localStorage.getItem('crosspet-festive-gather')`), img(e))
        assert(!e.errors.length, JSON.stringify(e.errors))
      }],
      ['festival_gather_ends_at_midnight', async () => {
        const e = await open(Date.UTC(2026, 11, 24, 23, 58))
        e.run('gather()'); await e.advance(30000)
        assert(img(e) === 'gpt/fest_christmas.webp', 'before midnight: ' + img(e))
        await e.advance(120000)
        assert(e.run('festive') === null && !img(e).includes('fest_'), img(e))
        assert(e.run('gathered.length') === 2, 'they should stay')
      }],
      ['festival_gather_redresses_pets_already_out', async () => {
        const e = await open(Date.UTC(2026, 11, 23, 23, 58))
        e.run('gather()'); await e.advance(180000)
        const n = e.msgs().length
        e.run('gather()'); await e.advance(5000)
        const calls = e.msgs().slice(n).filter(m => m.companionCall?.fn === 'answerRoll').map(m => m.companionCall)
        assert(calls.length === 2 && calls.every(c => c.args[0] === 'christmas'), JSON.stringify(calls))
        assert(img(e) === 'gpt/fest_christmas.webp', img(e))
      }],
      ['festival_companion_answers_and_goes_back', async () => {
        const e = await open(XMAS, withFest(), true)
        assert(img(e) === 'gpt/idle.webp', img(e))
        e.run(`localStorage.setItem('crosspet-festive-gather', JSON.stringify({ fest: 'christmas', day: '2026-12-24' })); answerRoll('christmas')`)
        await e.advance(100)
        assert(img(e) === 'gpt/fest_christmas.webp' && e.state().bubble === 'gpt christmas', `${img(e)} ${e.state().bubble}`)
        e.run(`localStorage.removeItem('crosspet-festive-gather')`); await e.advance(4000)
        assert(img(e) === 'gpt/idle.webp', img(e))
      }],
      ['festival_skin_without_art_borrows_the_original', async () => {
        const m = withFest(), g = m.characters.gpt
        g.festPoses = { fest_christmas: ['gpt/orig_christmas.webp'] }; delete g.poses.fest_christmas
        const e = await open(XMAS, m)
        e.run('gather()'); await e.advance(9000)
        assert(img(e) === 'gpt/orig_christmas.webp', img(e))
      }],
      ['festival_custom_pet_without_art_still_answers', async () => {
        const e = await open(XMAS, manifest())
        e.run('gather()')
        assert(e.state().bubble === 'GPT到！', e.state().bubble)
        await e.advance(9000)
        assert(img(e) === 'gpt/idle.webp', img(e))
      }],
    ]
  })(),
  ['open_mode_remembers_host_character', async e => {
    // Cursor 里上次用的是 GPT：会话没了、Cursor 还开着 → 出 GPT；记在 localStorage 里
    await multiOn(e, 'claude')
    e.run(`setMultiPets({ on: true, rest: 'open', mainPet: '' }); setSessions('gpt', csess(['s1','writing','cursor']))`)
    await e.advance(100)
    assert(JSON.parse(e.run(`localStorage.getItem('crosspet-client-characters')`)).cursor === 'gpt', 'cursor → gpt not remembered')
    e.run(`setSessions('gpt', '{}'); setRunning(['claude@cursor', 'gpt@cursor'])`)
    await e.advance(100)
    const list = lastCompanions(e)
    assert(list && list.length === 1 && list[0].key === 'gpt@cursor', `companions: ${JSON.stringify(companionLists(e))}`)
  }],
  ['multi_off_untouched', async e => {
    // 开关关着：会话、按客户端的状态、前台、集合都来了，也不发任何多桌宠消息，主桌宠照旧演
    e.run(`setSessions('gpt', csess(['s1','writing','codex'])); setSessions('claude', csess(['c1','reading','claude-cli']))`)
    e.run(`setForeground({ kind: 'terminal' }); setRunning(['claude@claude-desktop'])`)
    e.run(`applyClientState('gpt', 'codex', { pose: 'reading', event: 'PreToolUse', ts: Date.now() / 1000 })`)
    await e.advance(500)
    assert(e.state().pose !== 'reading', 'applyClientState played while the switch is off')
    e.run(`hook('gpt','writing','PreToolUse')`)
    await e.advance(3000)
    assert(e.state().pose === 'writing', `main pet ignores her own work: ${e.state().pose}`)
    assert(e.run(`playEgg(true)`) === true, 'egg blocked while the switch is off')
    e.run(`notePat('claude'); handleClick('pat')`)
    await e.advance(60000)
    assert(multiMsgs(e).length === 0, `multi-pet messages while off: ${JSON.stringify(multiMsgs(e))}`)
    assert(!e.run(`localStorage.getItem('crosspet-friendship')`), 'friendship recorded with a single pet')
  }],
  ['app_click_asks_shell_to_open_her_app', async e => {
    // macOS 点她打开对应应用：外壳调 appClick(x, y)，页面只回 openApp 和她占着的客户端，不摸头
    await multiOn(e, 'claude')
    e.run(`setSessions('claude', csess(['d1','writing','claude-desktop']))`)
    await e.advance(100)
    const before = e.state().pose
    e.run(`appClick(100, 200)`)
    await e.advance(100)
    const sent = e.msgs().filter(m => m.openApp)
    assert(sent.length === 1 && sent[0].client === 'claude-desktop', `openApp: ${JSON.stringify(sent)}`)
    assert(e.state().pose === before && !e.msgs().some(m => m.patted), `app click also patted: ${e.state().pose}`)
    const c = await rolePage('companion')
    c.run(`appClick(100, 200)`)
    const csent = c.msgs().filter(m => m.openApp)
    assert(csent.length === 1 && csent[0].client === null, `companion openApp: ${JSON.stringify(csent)}`)
  }],
  ['main_emits_companion_for_codex', async e => {
    await multiOn(e, 'claude')
    e.run(`setForeground({ kind: 'ai', character: 'claude', client: 'claude-desktop' })`)
    e.run(`setSessions('claude', csess(['c1','idle','claude-desktop','SessionStart'])); setSessions('gpt', csess(['s1','writing','codex']))`)
    await e.advance(100)
    const list = lastCompanions(e)
    assert(list && list.length === 1, `companions: ${JSON.stringify(companionLists(e))}`)
    const p = list[0]
    assert(p.id === 'gpt@codex' && p.key === 'gpt@codex' && p.character === 'gpt' && p.client === 'codex' && p.quota === true && p.label === '',
      `entry: ${JSON.stringify(p)}`)
    assert(e.state().charId === 'claude', 'main pet switched to GPT')
    // Codex 干完了，你切到浏览器：1 分钟后她走（companionLeave），列表变空
    e.run(`setSessions('gpt', csess(['s1','happy','codex','Stop'])); setForeground({ kind: 'other' })`)
    await e.advance(70000)
    assert(e.msgs().some(m => m.companionLeave === 'gpt@codex'), `no companionLeave: ${JSON.stringify(multiMsgs(e))}`)
    assert(lastCompanions(e).length === 0, `still listed: ${JSON.stringify(lastCompanions(e))}`)
    // 列表没变时不重复发
    const n = companionLists(e).length
    await e.advance(30000)
    assert(companionLists(e).length === n, 'unchanged list was re-sent')
  }],
  ['main_plays_only_claimed_client', async e => {
    await multiOn(e, 'claude')
    e.run(`setForeground({ kind: 'ai', character: 'claude', client: 'claude-desktop' })`)
    e.run(`setSessions('claude', csess(['d1','thinking','claude-desktop'],['c1','writing','claude-cli']))`)
    await e.advance(3000)
    let s = e.state()
    assert(!s.multi && s.cards === 0, `main juggles the other client's sessions: ${JSON.stringify(s)}`)
    const list = lastCompanions(e)
    assert(list.length === 1 && list[0].key === 'claude@claude-cli' && list[0].label === '终端' && list[0].quota === false,
      `companions: ${JSON.stringify(list)}`)
    e.run(`applyClientState('claude', 'claude-cli', { pose: 'running', event: 'PreToolUse', ts: Date.now() / 1000 })`)
    e.run(`applyCharState('claude', { pose: 'running', event: 'PreToolUse', ts: Date.now() / 1000 })`)   // 旧的按角色那份：被终端那只写过
    await e.advance(3000)
    assert(e.state().pose !== 'running', `main played the terminal client: ${e.state().pose}`)
    e.run(`applyClientState('claude', 'claude-desktop', { pose: 'reading', event: 'PreToolUse', ts: Date.now() / 1000 })`)
    await e.advance(3000)
    assert(e.state().pose === 'reading', `main ignores her claimed client: ${e.state().pose}`)
  }],
  ['unknown_model_current_played_by_main', async e => {
    // 多模型宿主里没有对应角色的模型（current-state.json）：开关开着、主桌宠的角色已有按客户端的状态时也由主桌宠演（设计第一节）
    await multiOn(e, 'claude')
    e.run(`setForeground({ kind: 'ai', character: 'claude', client: 'claude-desktop' })`)
    e.run(`setSessions('claude', csess(['d1','idle','claude-desktop']))`)
    e.run(`applyClientState('claude', 'claude-desktop', { pose: 'idle', event: 'Stop', ts: Date.now() / 1000 })`)
    await e.advance(3000)
    e.run(`applyCharState('current', { pose: 'writing', event: 'PreToolUse', ts: Date.now() / 1000 })`)
    await e.advance(500)
    assert(e.state().pose === 'writing', `current swallowed with the switch on: ${e.state().pose}`)
  }],
  ['current_sessions_no_extra_pet', async e => {
    // 开关开着：current 会话（client 是 cursor）不算主桌宠角色的另一个客户端，不冒一只永远没状态的；由主桌宠演
    await multiOn(e, 'claude')
    e.run(`setForeground({ kind: 'ai', character: 'claude', client: 'claude-desktop' })`)
    e.run(`setSessions('claude', csess(['d1','writing','claude-desktop'])); setSessions('current', csess(['x1','reading','cursor']))`)
    await e.advance(3000)
    assert((lastCompanions(e) || []).length === 0, `extra pet for current: ${JSON.stringify(lastCompanions(e))}`)
    const s = e.state()
    assert(s.multi && s.cards === 2, `main does not show current sessions: ${JSON.stringify(s)}`)
  }],
  ['no_client_files_fallback', async e => {
    // 旧钩子：会话没有 client、没有 @ 状态文件 → 只有一只 Claude，主桌宠照旧按 <角色>-state.json 演（Review Focus 1）
    await multiOn(e, 'claude')
    e.run(`setSessions('claude', sess(['c1','writing'])); hook('claude','writing','PreToolUse')`)
    await e.advance(3000)
    assert(e.state().pose === 'writing', `main does not play the old state: ${e.state().pose}`)
    assert((lastCompanions(e) || []).length === 0, `extra Claude appeared: ${JSON.stringify(lastCompanions(e))}`)
  }],
  ['egg_blocked_with_companions', async e => {
    await multiOn(e, 'gpt')
    e.run(`setSessions('claude', csess(['c1','writing','claude-cli']))`)
    await e.advance(500)
    assert(lastCompanions(e).length === 1, `precondition: ${JSON.stringify(lastCompanions(e))}`)
    assert(e.msgs().some(m => m.eggAllowed === false), 'no eggAllowed:false')
    assert(e.run(`playEgg(true)`) === false, 'egg played next to a companion')
    // 只剩主桌宠：彩蛋照旧；正演着时冒出额外那只：彩蛋收掉、换回原来的角色
    const f = await fresh()
    await multiOn(f, 'gpt')
    assert(f.run(`playEgg(true)`) === true, 'egg blocked with nobody around')
    await f.advance(3000)
    assert(f.state().egg, 'egg not playing')
    f.run(`setSessions('claude', csess(['c1','writing','claude-cli']))`)
    await f.advance(1500)
    const s = f.state()
    assert(!s.egg && s.charId === 'gpt' && s.caption === 'GPT' && !s.stageHidden, `egg not ended: ${JSON.stringify(s)}`)
    assert(f.msgs().some(m => m.eggAllowed === false), 'no eggAllowed:false')
    assert(!f.errors.length, `page errors: ${JSON.stringify(f.errors)}`)
  }],
  ['reload_resends_full_list', async e => {
    await multiOn(e, 'claude', `setSessions('gpt', csess(['s1','writing','codex']))`)
    assert(lastCompanions(e).length === 1, `precondition: ${JSON.stringify(companionLists(e))}`)
    // 页面重载（Windows 渲染重启）：新页面，外壳重新交一遍；第一次 companions 就是完整列表，没有先发一个空的
    const f = await fresh()
    f.run(`setCharacter('claude', true)`)
    await f.advance(1000)
    f.run(`setRole('main'); setMultiPets({ on: true, rest: 'auto', mainPet: '' })`)
    await f.advance(300)
    f.run(`setSessions('gpt', csess(['s1','writing','codex'])); setForeground({ kind: 'ai', character: 'claude', client: 'claude-desktop' })`)
    await f.advance(3000)
    assert(f.msgs().some(m => m.eggAllowed === false), 'reloaded page did not re-send eggAllowed')
    const lists = companionLists(f)
    assert(lists.length >= 1 && lists[0].length === 1 && lists[0][0].id === 'gpt@codex', `first list after reload: ${JSON.stringify(lists)}`)
    // 列表没变也会定时算一次，但不重复发
    await f.advance(20000)
    assert(companionLists(f).length === 1, `re-sent: ${JSON.stringify(companionLists(f))}`)
  }],
  ['call_one_companion', async e => {
    // 「叫她出来」：多桌宠开关关着也能叫；只叫来这一个，算集合（菜单显示「解散」），一起在场攒好感
    e.run(`setRole('main'); pageHidden = false`)   // 在场要看得见（测试页默认按看不见跑，见 friendship_together_ten_minutes）
    assert(e.run(`callCompanion('claude')`) === true, 'call refused')
    await e.advance(2000)
    let list = lastCompanions(e)
    assert(list && list.length === 1 && list[0].character === 'claude' && list[0].id === 'claude@gather', `called: ${JSON.stringify(list)}`)
    assert(lastGathering(e) === true, 'not marked as gathering')
    assert(e.run(`callCompanion('claude')`) === false, 'called the same one twice')
    assert(e.run(`callCompanion('gpt')`) === false, 'called the main pet')
    assert(e.run(`callCompanion('egg-gpt')`) === false, 'called an egg')
    await e.advance(11 * 60 * 1000)
    const store = JSON.parse(e.run(`localStorage.getItem('crosspet-friendship')`) || '{}')
    assert(store['claude+gpt']?.points > 0, `no friendship while called out: ${JSON.stringify(store)}`)
    // 让她先回去：走掉、不再算集合
    e.run(`sendHome('claude@gather')`)
    await e.advance(2000)
    assert(lastCompanions(e).length === 0 && lastGathering(e) === false, `still here: ${JSON.stringify(multiMsgs(e).slice(-2))}`)
  }],
  ['called_companions_come_back_after_restart', async e => {
    // 叫出来 / 集合来的记在 crosspet-gathered：重启（新页面、同一份存储）后一只接一只再叫回来；送走的不回来
    e.run(`setRole('main')`)
    e.run(`callCompanion('claude'); callCompanion('grok')`)
    await e.advance(2000)
    e.run(`sendHome('grok@gather')`)
    await e.advance(2000)
    const saved = e.run(`localStorage.getItem('crosspet-gathered')`)
    assert(saved === '["claude"]', `saved: ${saved}`)
    const f = makePage()
    f.run(`localStorage.setItem('crosspet-gathered', ${JSON.stringify(saved)})`)
    f.run(`init(${JSON.stringify(manifest())}); setCharacter('gpt', true)`)
    await f.advance(4000)
    const list = lastCompanions(f)
    assert(list && list.length === 1 && list[0].character === 'claude', `after restart: ${JSON.stringify(list)}`)
    f.run(`init(${JSON.stringify(manifest())})`)   // 换衣服时外壳重新 init：不重复叫
    await f.advance(4000)
    assert(lastCompanions(f).length === 1, `re-init called again: ${JSON.stringify(lastCompanions(f))}`)
    f.run('dismiss()')
    await f.advance(3000)
    assert(f.run(`localStorage.getItem('crosspet-gathered')`) === '[]', 'dismiss did not clear the saved list')
  }],
  ['gather_prepares_before_arriving', async e => {
    // Windows 外壳说能预开（setShellPrepares）：集合先交要来的角色让外壳在屏幕外开好，备好了才一只只登场；
    // 外壳一直不回（崩了、老版本）就等 5 秒照常来。macOS 不说：照旧直接来（gather_staggered 测）
    await multiOn(e, 'gpt')
    e.run(`setShellPrepares(true); gather()`)
    const prep = e.msgs().filter(m => 'companionsPrepare' in m)
    assert(prep.length === 1 && prep[0].companionsPrepare.characters.includes('claude') && !prep[0].companionsPrepare.characters.includes('gpt'), `prepare: ${JSON.stringify(prep)}`)
    assert(e.state().bubble === 'GPT到！', `main did not answer first: ${e.state().bubble}`)
    assert(lastGathering(e) === true, 'menu would not show 解散 while preparing')
    await e.advance(3000)
    assert(!(lastCompanions(e) || []).length, `arrived before prepared: ${JSON.stringify(lastCompanions(e))}`)
    e.run(`companionsPrepared(${prep[0].companionsPrepare.batch})`)
    await e.advance(100)
    assert(lastCompanions(e).length === 1, `first did not arrive right after prepared: ${JSON.stringify(lastCompanions(e))}`)
    await e.advance(1000)
    assert(lastCompanions(e).length === 2, `not one per second: ${JSON.stringify(lastCompanions(e))}`)
    e.run(`companionsPrepared(${prep[0].companionsPrepare.batch})`)   // 重复回：不重新排一遍
    await e.advance(10000)
    const n = prep[0].companionsPrepare.characters.length
    assert(lastCompanions(e).length === n, `expected ${n}: ${JSON.stringify(lastCompanions(e))}`)
    // 叫一只：外壳不回也照样来（等满 5 秒）
    e.run(`dismiss()`)
    await e.advance(15000)
    assert(lastCompanions(e).length === 0, 'dismiss')
    e.run(`callCompanion('claude')`)
    await e.advance(4000)
    assert(!lastCompanions(e).length, 'called one arrived before the timeout')
    await e.advance(1500)
    assert(lastCompanions(e).length === 1 && lastCompanions(e)[0].character === 'claude', `timeout fallback: ${JSON.stringify(lastCompanions(e))}`)
    // 备着的时候解散：那批作废，备好了也不来
    e.run(`dismiss()`)
    await e.advance(3000)
    e.run(`gather()`)
    const b2 = e.msgs().filter(m => 'companionsPrepare' in m).slice(-1)[0].companionsPrepare.batch
    e.run(`dismiss()`)
    e.run(`companionsPrepared(${b2})`)
    await e.advance(8000)
    assert(!lastCompanions(e).length, `cancelled batch still arrived: ${JSON.stringify(lastCompanions(e))}`)
  }],
  ['parked_companion_waits_then_arrives', async e => {
    // 屏幕外备着的那只：悄悄换上、整页藏着、不说话；arriveNow 才噗一下出来答到
    const c = makePage()
    c.run(`setRole('companion', { id: 'claude@gather', key: 'claude@gather', character: 'claude', client: null, label: '', parked: true })`)
    c.run(`init(${JSON.stringify(manifest())})`)
    await c.advance(1000)
    assert(c.run(`document.body.classList.contains('parked')`) === true, 'parked page not hidden')
    assert(c.state().charId === 'claude' && c.state().bubble === '', `parked spoke: ${JSON.stringify(c.state())}`)
    c.run(`setRole('companion', { id: 'claude@gather', key: 'claude@gather', character: 'claude', client: null, label: '' }); arriveNow()`)
    assert(c.run(`document.body.classList.contains('parked')`) === false, 'still hidden after arriveNow')
    await c.advance(500)
    assert(c.state().bubble === 'Claude到！' && !c.state().stageHidden, `arrival: ${JSON.stringify(c.state())}`)
    c.run(`arriveNow()`)   // 已经出来了：不再噗一次
    await c.advance(500)
    assert(!c.state().stageHidden, 'second arriveNow hid her')
  }],
  ['gather_staggered', async e => {
    await multiOn(e, 'gpt')
    e.run(`gather()`)
    // 主桌宠自己也答到（举手的图没有就用 proud）
    assert(e.state().bubble === 'GPT到！' && ['roll_call', 'proud'].includes(e.state().pose), `main roll call: ${e.state().bubble} ${e.state().pose}`)
    await e.advance(10)
    let list = lastCompanions(e)
    assert(list.length === 1, `first one: ${JSON.stringify(list)}`)
    await e.advance(1000)
    list = lastCompanions(e)
    const chars = list.map(p => p.character)
    assert(list.length === 2 && chars.includes('claude') && chars.includes('grok'), `after 1s: ${JSON.stringify(list)}`)
    assert(!chars.includes('gpt') && !chars.includes('egg-gpt'), `main / egg summoned: ${JSON.stringify(list)}`)
    assert(list.every(p => p.id === p.character + '@gather'), `ids: ${JSON.stringify(list)}`)
    assert(lastGathering(e) === true, `gathering while gathered: ${JSON.stringify(multiMsgs(e).slice(-1))}`)
    assert(e.msgs().filter(m => 'companions' in m).every(m => typeof m.gathering === 'boolean'), `shape: ${JSON.stringify(multiMsgs(e))}`)
    // 集合来的 Claude 收编了干活的终端：key 换成那个客户端，id 不变（外壳按 id 认窗口）
    e.run(`setSessions('claude', csess(['c1','writing','claude-cli']))`)
    await e.advance(100)
    const c = lastCompanions(e).find(p => p.character === 'claude')
    assert(c && c.id === 'claude@gather' && c.key === 'claude@claude-cli', `adopted: ${JSON.stringify(lastCompanions(e))}`)
    // 解散：Grok 说 bye 走；Claude 收编的终端还在干活，她不走、不重新冒，窗口 id 不变
    e.run(`dismiss()`)
    await e.advance(3000)
    const leaves = e.shellMsgs.filter(x => 'companionLeave' in x.msg)
    assert(leaves.length === 1 && leaves[0].msg.companionLeave === 'grok@gather', `dismiss: ${JSON.stringify(leaves)}`)
    const after = lastCompanions(e)
    assert(after.length === 1 && after[0].id === 'claude@gather' && after[0].key === 'claude@claude-cli', `left over: ${JSON.stringify(after)}`)
    // 解散完：留下的是干活那只，不算集合了（列表没变也要告诉外壳 gathering 变 false）
    assert(lastGathering(e) === false, `gathering after dismiss: ${JSON.stringify(multiMsgs(e).slice(-3))}`)
  }],
  ['window_ids_stay_unique', async e => {
    // 干活冒出来的 Claude 终端那只被集合接管（id 还是 claude@claude-cli）→ 终端会话结束退回没收编 → 收编桌面 →
    // 终端又开新会话冒出新的一只：新那只的 id 不能和她撞
    await multiOn(e, 'gpt')
    e.run(`setSessions('claude', csess(['c1','writing','claude-cli']))`)
    await e.advance(100)
    e.run(`gather()`)
    await e.advance(1500)
    e.run(`setSessions('claude', {})`)
    await e.advance(100)
    e.run(`setSessions('claude', csess(['d1','writing','claude-desktop']))`)
    await e.advance(100)
    e.run(`setSessions('claude', csess(['d1','writing','claude-desktop'],['c2','writing','claude-cli']))`)
    await e.advance(100)
    const list = lastCompanions(e), ids = list.map(p => p.id)
    assert(list.filter(p => p.character === 'claude').length === 2, `claudes: ${JSON.stringify(list)}`)
    assert(new Set(ids).size === ids.length, `duplicate ids: ${JSON.stringify(list)}`)
  }],
  ['multi_on_while_gathered_and_quick_dismiss', async e => {
    // 关着时集合了，再打开开关：不等 1.5 秒热身，马上按开着算
    e.run(`gather()`)
    await e.advance(1500)
    const n = companionLists(e).length
    e.run(`setSessions('gpt', csess(['s1','writing','codex'])); setCharacter('claude', true)`)
    await e.advance(1000)
    e.run(`setMultiPets({ on: true, rest: 'auto', mainPet: '' })`)
    assert(companionLists(e).length > n && lastCompanions(e).some(p => p.key === 'gpt@codex'), `no immediate update: ${JSON.stringify(lastCompanions(e))}`)
    // 刚打开、还在热身时集合又马上解散：没有可错开的，直接收尾（关着时发空列表、eggAllowed 回 true）
    const f = await fresh()
    f.run(`gather(); dismiss()`)
    await f.advance(100)
    f.run(`setMultiPets({ on: true, rest: 'auto', mainPet: '' })`)
    f.run(`gather()`)
    await f.advance(10)
    f.run(`dismiss()`)
    f.run(`setMultiPets({ on: false, rest: 'auto', mainPet: '' })`)
    await f.advance(30000)
    assert(!f.errors.length, `page errors: ${JSON.stringify(f.errors)}`)
    const last = f.msgs().filter(m => 'companions' in m).slice(-1)[0]
    assert(!last || last.companions.length === 0, `left over: ${JSON.stringify(multiMsgs(f))}`)
  }],
  ['gather_while_off', async e => {
    // 集合不受开关限制：开关关着也能叫；只是不冒干活的那几只
    e.run(`setCharacter('gpt', true)`)
    await e.advance(1000)
    e.run(`setSessions('grok', csess(['g1','writing','grok'])); gather()`)
    await e.advance(1500)
    let list = lastCompanions(e)
    assert(list && list.length === 2 && list.every(p => p.id.endsWith('@gather')), `gathered: ${JSON.stringify(companionLists(e))}`)
    assert(lastGathering(e) === true, `gathering while off: ${JSON.stringify(multiMsgs(e).slice(-1))}`)
    assert(e.run(`playEgg(true)`) === false, 'egg next to gathered pets')
    // 集合来的 Claude 收编干活的终端；GPT 主桌宠没占着的 codex 不冒
    e.run(`setSessions('claude', csess(['c1','writing','claude-cli'])); setSessions('gpt', csess(['s1','writing','codex']))`)
    await e.advance(100)
    list = lastCompanions(e)
    assert(list.length === 2 && list.find(p => p.character === 'claude').key === 'claude@claude-cli' && !list.some(p => p.character === 'gpt'), `off + work: ${JSON.stringify(list)}`)
    // 解散：都走（开关关着不转成干活那只），列表空了发一次空列表，之后不再发
    e.run(`dismiss()`)
    await e.advance(3000)
    const leaves = e.msgs().filter(m => 'companionLeave' in m).map(m => m.companionLeave)
    assert(leaves.length === 2 && leaves.includes('claude@gather'), `leaves: ${JSON.stringify(leaves)}`)
    assert(lastCompanions(e).length === 0 && e.msgs().filter(m => 'eggAllowed' in m).slice(-1)[0].eggAllowed === true, `after dismiss: ${JSON.stringify(multiMsgs(e))}`)
    assert(lastGathering(e) === false, `gathering after dismiss while off: ${JSON.stringify(multiMsgs(e).slice(-3))}`)
    const n = multiMsgs(e).length
    await e.advance(30000)
    assert(multiMsgs(e).length === n, `messages after dismiss: ${JSON.stringify(multiMsgs(e).slice(n))}`)
    assert(e.run(`playEgg(true)`) === true, 'egg still blocked after dismiss')
  }],
  ['send_home_and_switch_off', async e => {
    await multiOn(e, 'claude', `setSessions('gpt', csess(['s1','writing','codex']))`)
    e.run(`sendHome('gpt@codex')`)
    await e.advance(100)
    assert(e.msgs().some(m => m.companionLeave === 'gpt@codex') && lastCompanions(e).length === 0, `sendHome: ${JSON.stringify(multiMsgs(e))}`)
    e.run(`setSessions('grok', csess(['g1','writing','grok']))`)
    await e.advance(100)
    assert(lastCompanions(e).length === 1, `grok: ${JSON.stringify(lastCompanions(e))}`)
    // 关掉开关：发一次空列表让外壳全关，之后不再发
    e.run(`setMultiPets({ on: false, rest: 'auto', mainPet: '' })`)
    await e.advance(100)
    assert(lastCompanions(e).length === 0, 'no empty list on switch off')
    const n = multiMsgs(e).length
    e.run(`setSessions('gpt', csess(['s1','writing','codex']))`)
    await e.advance(30000)
    assert(multiMsgs(e).length === n, `messages after switch off: ${JSON.stringify(multiMsgs(e).slice(n))}`)
  }],
  ['announced_reset_is_shown_and_told_by_the_gpt_standing_beside', async e => {
    const iso = ms => new Date(e.clk.now() + ms).toISOString()
    const data = JSON.stringify({ data: { scheduled_reset: { id: 'r9', announced_at: iso(-60000), scheduled_for: iso(3600e3) } } })
    const notice = p => p.run(`(() => { const el = $('quota'); renderQuota(); return el.children.map(c => c.textContent).join('|') })()`)
    const KEY = 'crosspet-resets-shared', copy = (a, b, k = KEY) => b.run(`localStorage.setItem('${k}', ${JSON.stringify(a.run(`localStorage.getItem('${k}')`) || '')})`)
    await multiOn(e, 'claude', `setSessions('gpt', csess(['s1','writing','codex']))`)
    e.run(`resets.gpt.on = true; resets.gpt.data = CodexResets.parse(${data})`)
    await e.advance(6000)
    const pet = lastCompanions(e).find(p => p.character === 'gpt')
    assert(JSON.parse(e.run(`localStorage.getItem('${KEY}')`)).gpt.pet === pet.id, 'not handed to the GPT beside')
    // 旁边那只 GPT：额度下面多一行，闲着时说一次
    const c = makePage()
    c.run(`setRole('companion', { id: '${pet.id}', key: '${pet.id}', character: 'gpt', client: 'codex', label: '' }); init(${JSON.stringify(manifest())})`)
    await c.advance(1000)
    c.run(`say('')`); copy(e, c)
    await c.advance(6000)
    assert(notice(c).includes('官方已宣布重置'), 'no line on the companion: ' + notice(c))
    await c.advance(60000)
    const told = p => p.says().filter(x => /要重置/.test(x.line || '')).length
    assert(told(c) === 1, 'companion told it ' + told(c) + ' times')
    // 同一个角色的另一只（额度不归她）不显示、不说
    const d = makePage()
    d.run(`setRole('companion', { id: 'gpt@other', key: 'gpt@other', character: 'gpt', client: 'other', label: '' }); init(${JSON.stringify(manifest())})`)
    copy(e, d); await d.advance(60000)
    assert(!notice(d).includes('重置') && told(d) === 0, 'the other GPT showed it too')
    // 关了开关：旁边那只也收起
    e.run(`setCodexResets(false)`); copy(e, c); await c.advance(6000)
    assert(!notice(c).includes('重置'), 'line still there after switching off')
    assert(told(e) === 0, 'the main pet told it as someone else')
  }],
  ['quota_celebration_goes_to_the_companion', async e => {
    await multiOn(e, 'claude', `setSessions('gpt', csess(['s1','writing','codex']))`)
    const now = e.clk.now() / 1000
    e.run(`setQuota('gpt', {text:'5h 20%', windows:[{label:'5h', used:80, reset:${now + 3600}}]})`)
    e.run(`setQuota('gpt', {text:'5h 95%', windows:[{label:'5h', used:5, reset:${now + 3600 + 18000}}]})`)
    await e.advance(100)
    const call = e.msgs().find(m => m.companionCall)
    assert(call && call.companionCall.id === 'gpt@codex' && call.companionCall.fn === 'celebrate' && call.companionCall.args[1] === 'reset',
      `companionCall: ${JSON.stringify(multiMsgs(e))}`)
  }],
]
const multiNames = new Set(multiCases.map(c => c[0]))
cases.push(...multiCases)

;(async () => {
  const failures = []
  for (const [name, fn] of cases) {
    const e = await fresh()
    try {
      await fn(e)
      // 开关默认关：没打开过的场景一条多桌宠消息都不能有
      if (!multiNames.has(name) && multiMsgs(e).length) throw Error(`multi-pet messages with the switch off: ${JSON.stringify(multiMsgs(e))}`)
      if (multiNames.has(name) && e.errors.length) throw Error(`page errors: ${JSON.stringify(e.errors)}`)
    } catch (err) { failures.push({ name, error: err.message }) }
  }
  console.log(JSON.stringify({ file: path.join(WEB, 'index.html'), passed: cases.length - failures.length, failed: failures.length, failures }, null, 2))
  if (failures.length) process.exitCode = 1
})()
