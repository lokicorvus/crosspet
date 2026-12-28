// Execute real functions extracted from staged installed HTML. DOM and time are isolated fakes.
// This is deterministic reducer/timer regression evidence, never a native GUI test.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto')
const root = __dirname
function fn(html, name, optional = false) {
  const singleLine = html.match(new RegExp('^function ' + name + '\\([^\\r\\n]*\\}$', 'm'))
  const re = new RegExp('^function ' + name + '\\([^]*?^\\}', 'm'), match = singleLine || html.match(re)
  if (!match && !optional) throw Error('Cannot extract actual function: ' + name)
  return match?.[0] || ''
}
function clock() {
  let now = 1000000, next = 1
  const timers = new Map()
  return {
    now: () => now,
    set: (cb, delay) => { const id = next++; timers.set(id, { at: now + Math.max(0, Number(delay) || 0), cb }); return id },
    clear: id => timers.delete(id),
    advance: ms => {
      const target = now + ms
      for (let count = 0; count < 5000; count++) {
        const due = [...timers].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]
        if (!due) { now = target; return }
        timers.delete(due[0]); now = due[1].at; due[1].cb()
      }
      throw Error('Timer loop')
    }
  }
}
function makeEnv(html) {
  const t = clock()
  class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [t.now()])) } static now() { return t.now() } }
  const context = vm.createContext({ Companions: require('../app/web/companions.js'), Date: FakeDate, setTimeout: t.set, clearTimeout: t.clear,
    setInterval: t.set, clearInterval: t.clear, console })
  const setup = `
    let charId = 'gpt', pose = 'idle', poseSince = Date.now(), currentUrl = '', swappedAt = 0
    let shownAt = 0, pending = null, thinkTimer = null, revertTimer = null, stuckTimer = null, edgeInteract = null, tucked = null, clickFx = null
    let characterGeneration = 0, characterTimer = null, characterTarget = null
    let lastActive = Date.now(), egg = null, multi = null, shakingUntil = 0, updatingNow = false, farewellLine = null
    let sulking = false, codexBusyAt = null, arrivingTimer = null
    const charState = {}, quota = {}, seenTool = {}, lastTrouble = {}, pendingCelebration = {}, sessions = {}, clientQuitAt = {}
    const DWELL = 2500, BACK_TO_THINKING = 1500, LISTEN_TO_THINKING = 1800, STUCK_AFTER = 180000
    const TRANSIENT = { happy:5000, proud:6000, oops:4000, surprised:3000, pat:4000 }
    const NOT_WORKING = new Set(['idle','sleeping','asking','tired','hungry','happy','proud','oops','surprised'])
    const manifest = { characters: {gpt:{name:'GPT',greeting:'GPT hello',poses:{}},grok:{name:'Grok',greeting:'Grok hello',poses:{}},claude:{name:'Claude',greeting:'Claude hello',poses:{}}} }
    const history = [], effectHistory = [], refreshes = [], petVerdicts = []
    const elements = new Map()
    function element(id) {
      if(elements.has(id)) return elements.get(id)
      const classes=new Set(); const el={id, children:[], textContent:'',src:'',complete:true,style:{},removeAttribute(n){if(n==='src')this.src=''},classList:{add:(...a)=>a.forEach(x=>classes.add(x)),remove:(...a)=>a.forEach(x=>classes.delete(x)),contains:x=>classes.has(x)}}
      let value='';Object.defineProperty(el,'innerHTML',{get:()=>value,set:v=>{value=v;if(id==='fx')effectHistory.push({at:Date.now(),charId,pose,html:v})}})
      elements.set(id,el);return el
    }
    const $=element, active=element('a'),spare=element('b')
    const document={documentElement:{style:{setProperty(){}}},body:element('body')}
    const CrossFx={CW:250,CH:300,surroundings:p=>'FX:'+p,named:{}},window={CrossFx}
    const fxPool=new Map(),compositesStars=()=>false
    const char=()=>manifest.characters[charId]
    const pick=a=>a[0],linesOf=p=>[charId+':'+p]
    const standsIn=id=>id!==charId && (char()?.reactTo||[]).includes(id)
    function setPose(p){if(p===pose)return;pose=p;poseSince=Date.now();history.push({at:Date.now(),charId,pose});setFx(p)}
    let bubbleRevision=0;function say(line){bubbleRevision++;$('bubble').textContent=line||'';if(line)$('bubble').classList.remove('hide');else $('bubble').classList.add('hide')}
    function applyLook(){} function renderQuota(){} function preloadEdges(){} function preloadArrival(){} function clearEggTimers(){} function companionsRunning(){return false} function updateCompanions(){}
    function timeGreet(){return false}function greetDue(){return true}function announceReset(){}const resets={};
    const role='main',roleInfo=null,mods=null,pluginManager=null
    function angerLevel(){return null}function angerNow(){return 0}function react(){}
    function celebrate(id){if(id===charId)show('happy',true)}
    function refreshMulti(){refreshes.push({at:Date.now(),charId,map:currentSessions()})}
    function currentSessions(){const out={...(sessions[charId]||{})};for(const [host,map]of Object.entries(sessions))if(standsIn(host))Object.assign(out,map);return out}
    function capture(){return {charId,pose,bubble:$('bubble').textContent,fx:$('fx').innerHTML,fxHidden:$('fx').classList.contains('hide'),charState:JSON.parse(JSON.stringify(charState)),history:[...history],effectHistory:[...effectHistory],generation:characterGeneration}}
    function hook(id,p,event,extra={}){applyCharState(id,{pose:p,event,ts:Date.now()/1000,...extra})}
    const agentVisibility = { enabled: false }, untrackedAgents = new Map(); function trackAgentState(){}
    function playsByClient(){return false}function updateCompanions(){}function noteNotebookEvent(){}function noteTaskSound(){}
  `
  const funcs = ['setBlinkSrc','characterTimeout','clearCharacterTimers','rewindFx','swapFx','drawFx','setFx','restPose','finishPose','show','arrivalGreeting','busyNow','setCharacter','whenImagesReady','revealStage','holdForArrival','watchStuck','applyCharState','playCharState','aiActivity','setSessions','noteVerdict'].map(n => fn(html,n,n==='setBlinkSrc'||n==='characterTimeout'||n==='clearCharacterTimers')).join('\n')
  vm.runInContext(setup + '\n' + funcs, context)
  const run = code => vm.runInContext(code, context)
  run(`hook('grok','idle','SessionStart');hook('claude','idle','SessionStart')`)
  return { advance:t.advance, run, state:()=>run('capture()') }
}
function assert(condition,detail){if(!condition)throw Error(detail)}
const cases=[
 ['post_tool_switch_then_hidden_stop',e=>{
  e.run(`hook('gpt','running','PreToolUse');hook('gpt','thinking','PostToolUse')`)
  e.advance(100);e.run(`setCharacter('grok',true)`);e.advance(400)
  e.run(`hook('gpt','happy','Stop')`);e.advance(2000)
  assert(e.state().charId==='grok'&&e.state().pose==='idle','GPT delayed thinking changed idle Grok')
 }],
 ['subagent_timer_switch_then_hidden_stop',e=>{
  e.run(`hook('gpt','thinking','SubagentStop')`);e.advance(100);e.run(`setCharacter('grok',true)`);e.advance(400)
  e.run(`hook('gpt','happy','Stop')`);e.advance(2000)
  assert(e.state().pose==='idle','SubagentStop timer leaked into Grok')
 }],
 ['after_tool_dwell_switch_hidden_stop',e=>{
  e.run(`hook('gpt','thinking','PreInvocation',{after:'reading',afterTs:999})`)
  e.advance(100);e.run(`setCharacter('grok',true)`);e.advance(400);e.run(`hook('gpt','happy','Stop')`);e.advance(2600)
  assert(e.state().pose==='idle','after-tool pending dwell leaked into Grok')
 }],
 ['minimum_dwell_work_pose_switch',e=>{
  e.run(`hook('gpt','reading','PreToolUse')`);e.advance(50);e.run(`hook('gpt','writing','PreToolUse')`)
  e.advance(50);e.run(`setCharacter('grok',true)`);e.advance(3000)
  assert(e.state().pose==='idle','queued GPT writing pose changed Grok')
 }],
 ['transient_revert_does_not_clear_other_greeting',e=>{
  e.run(`hook('gpt','happy','Stop')`);e.advance(100);e.run(`setCharacter('grok',false)`);e.advance(5500)
  assert(e.state().bubble==='Grok hello','GPT celebration revert cleared Grok greeting')
 }],
 ['fx_render_during_switch_has_owner',e=>{
  e.run(`setCharacter('grok',true)`);e.advance(300);e.run(`hook('gpt','thinking','BeforeModel')`)
  e.advance(235)
  const s=e.state()
  assert(s.charId==='grok'&&s.pose==='idle','Grok failed to restore own idle')
  assert(!s.effectHistory.some(x=>x.charId==='grok'&&x.html.includes('FX:thinking')),'old GPT thinking FX rendered on idle Grok')
 }],
 ['same_character_obsolete_fx_cannot_overwrite',e=>{
  e.run(`hook('gpt','thinking','BeforeModel')`);e.advance(100);e.run(`show('happy',true)`);e.advance(130)
  assert(!e.state().fx.includes('FX:thinking'),'obsolete thinking FX rendered after pose changed')
 }],
 ['latest_character_switch_wins',e=>{
  e.run(`setCharacter('grok',true)`);e.advance(100);e.run(`setCharacter('claude',true)`);e.advance(240)
  assert(!e.state().history.some(x=>x.charId==='grok'),'superseded Grok switch committed before Claude')
  e.advance(100);assert(e.state().charId==='claude','latest switch did not commit')
 }],
 ['switch_back_to_current_cancels_pending_switch',e=>{
  e.run(`setCharacter('grok',true)`);e.advance(100);e.run(`setCharacter('gpt',true)`);e.advance(500)
  assert(e.state().charId==='gpt','pending Grok switch survived request to stay GPT')
 }],
 ['hidden_subagent_event_caches_only_own_state',e=>{
  e.run(`setCharacter('grok',true)`);e.advance(500);e.run(`hook('gpt','thinking','SubagentStop')`);e.advance(2000)
  let s=e.state();assert(s.charId==='grok'&&s.pose==='idle','hidden GPT event changed Grok')
  assert(s.charState.gpt.event==='SubagentStop','hidden GPT cache was discarded')
  e.run(`setCharacter('gpt',true)`);e.advance(500);assert(e.state().pose==='thinking','switch back did not restore GPT own work')
 }],
 ['hidden_stop_then_return_restores_idle',e=>{
  e.run(`hook('gpt','thinking','BeforeModel');setCharacter('grok',true)`);e.advance(500)
  e.run(`hook('gpt','happy','Stop')`);e.advance(50);e.run(`setCharacter('gpt',true)`);e.advance(2000)
  assert(e.state().charId==='gpt'&&e.state().pose==='idle','completed GPT restored obsolete work')
 }],
 ['genuine_grok_work_survives_hidden_gpt_event',e=>{
  e.run(`setCharacter('grok',true)`);e.advance(500);e.run(`hook('grok','writing','PreToolUse')`)
  e.advance(100);e.run(`hook('gpt','thinking','SubagentStop')`);e.advance(3000)
  assert(e.state().pose==='writing','background GPT damaged genuine Grok writing')
 }],
 ['grok_own_after_tool_returns_to_thinking',e=>{
  e.run(`setCharacter('grok',true)`);e.advance(500);e.run(`hook('grok','reading','PreToolUse')`)
  e.advance(2600);e.run(`hook('grok','thinking','PostToolUse')`);e.advance(2000)
  assert(e.state().pose==='thinking','Grok own genuine work lost valid delayed thinking')
 }],
 ['current_stop_cancels_thinking_and_returns_idle',e=>{
  e.run(`hook('gpt','thinking','PostToolUse')`);e.advance(500);e.run(`hook('gpt','happy','Stop')`)
  e.advance(1000);assert(e.state().pose==='happy','Stop celebration overridden by thinking')
  e.advance(5000);assert(e.state().pose==='idle','Stop did not return to idle')
 }],
 ['new_current_tool_replaces_old_delay',e=>{
  e.run(`hook('gpt','thinking','PostToolUse')`);e.advance(100);e.run(`hook('gpt','writing','PreToolUse')`);e.advance(3000)
  assert(e.state().pose==='writing','stale timer overrode new same-character tool')
 }],
 ['react_to_explicit_stand_in_is_preserved',e=>{
  e.run(`setCharacter('grok',true)`);e.advance(500);e.run(`manifest.characters.grok.reactTo=['gpt'];hook('gpt','thinking','PostToolUse')`);e.advance(2000)
  assert(e.state().pose==='thinking','explicit reactTo behavior unexpectedly disabled')
 }],
 ['background_sessions_are_not_current_character_sessions',e=>{
  e.run(`setCharacter('grok',true)`);e.advance(500);e.run(`setSessions('gpt',{a:{pose:'thinking',event:'SubagentStop',ts:Date.now()/1000}})`)
  assert(e.run(`Object.keys(currentSessions()).length`)===0,'GPT sessions leaked into Grok without reactTo')
  assert(e.state().pose==='idle','background sessions changed idle Grok')
 }],
 ['return_to_existing_grok_work_uses_grok_state',e=>{
  e.run(`hook('grok','reading','PreToolUse');hook('gpt','happy','Stop');setCharacter('grok',true)`);e.advance(2500)
  assert(e.state().pose==='reading','switch did not restore Grok own existing work')
 }],
 ['restored_cached_work_gets_own_stuck_fallback',e=>{
  e.run(`hook('grok','thinking','PostToolUse');setCharacter('grok',true)`);e.advance(500)
  assert(e.state().pose==='thinking','cached Grok work was not restored')
  e.advance(181000)
  assert(e.state().pose==='idle','cached work had no own 180s fallback after switching')
 }],
 ['model_call_thinking_waits_10_minutes',e=>{
  // Antigravity / Gemini CLI 一次模型调用里不发事件，深度思考能想 6 分钟以上：3 分钟兜底不能把她送回待机
  e.run(`hook('gpt','thinking','BeforeModel')`);e.advance(500)
  assert(e.state().pose==='thinking','model-call thinking was not shown')
  e.advance(367000)
  assert(e.state().pose==='thinking','long model-call thinking fell back to idle after 3 minutes')
  e.advance(240000)
  assert(e.state().pose==='idle','model-call thinking had no 10-minute fallback')
 }],
 ['old_stuck_timeout_cannot_cancel_new_character_work',e=>{
  e.run(`hook('gpt','thinking','BeforeModel')`);e.advance(179000);e.run(`setCharacter('grok',true)`);e.advance(500)
  e.run(`hook('grok','writing','PreToolUse')`);e.advance(600)
  assert(e.state().pose==='writing','old GPT stuck timeout canceled new Grok work')
 }]
]
function runSuite(file) {
 const html=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),results=[]
 for(const [name,test]of cases){const env=makeEnv(html);try{test(env);results.push({name,passed:true})}catch(e){results.push({name,passed:false,error:e.message,state:env.state()})}}
 return {file,sha256:crypto.createHash('sha256').update(html).digest('hex'),passed:results.filter(x=>x.passed).length,failed:results.filter(x=>!x.passed).length,results}
}
// 额外那只（companion）的页面不弹「新功能」卡片：刚更新完那一下由主桌宠弹。主桌宠页面作对照
function newsCardShown(html, role) {
  const t = clock()
  class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [t.now()])) } static now() { return t.now() } }
  const context = vm.createContext({ Companions: require('../app/web/companions.js'), Date: FakeDate, setTimeout: t.set, clearTimeout: t.clear, setInterval: t.set, clearInterval: t.clear, console })
  const setup = `
    let role = ${JSON.stringify(role)}, pose = 'idle', egg = null, farewellLine = null, updatingNow = false, tucked = null
    let newsTimer = null, newsShown = 0
    const elements = new Map()
    function element(id) {
      if (elements.has(id)) return elements.get(id)
      const classes = new Set(id === 'newsCard' ? ['hidden'] : [])
      const el = { id, textContent: '', classList: { add: (...a) => a.forEach(x => classes.add(x)), remove: (...a) => a.forEach(x => classes.delete(x)), contains: x => classes.has(x) } }
      elements.set(id, el); return el
    }
    const $ = element
    const WhatsNew = { LIST: [], since: () => ['a', 'b'] }, window = { WhatsNew }
    function show() {} function say() {} function aiActivity() { return null }
  `
  const funcs = ['justUpdated', 'queueNews', 'showNews', 'hideNews'].map(n => fn(html, n)).join('\n')
  vm.runInContext(setup + '\n' + funcs, context)
  vm.runInContext(`justUpdated('1.3.8', '1.3.6')`, context)
  t.advance(7000)
  return !vm.runInContext(`$('newsCard').classList.contains('hidden')`, context)
}
const page = path.join(root, '..', 'app', 'web', 'index.html')
const current = runSuite(page)
{
  const html = fs.readFileSync(page, 'utf8').replace(/\r\n/g, '\n')
  const check = (name, ok, error) => { current.results.push(ok ? { name, passed: true } : { name, passed: false, error }); if (ok) current.passed++; else current.failed++ }
  check('main_shows_news_card', newsCardShown(html, 'main'), 'control: main page did not show the news card')
  check('companion_has_no_news_card', !newsCardShown(html, 'companion'), 'companion page showed the news card')
}
// 换衣服 / 换角色后，新立绘还没加载完时不能先淡入（Windows 上立绘由外壳异步读文件，慢于 0.16 秒，会先露出旧衣服）
async function revealWaitsForImage(html) {
  const e = makeEnv(html)
  const flush = () => new Promise(r => setImmediate(r))
  e.run(`var decodeDone; active.complete = false; active.src = 'new.webp'; active.decode = () => new Promise(r => { decodeDone = () => { active.complete = true; r() } })`)
  e.run(`setCharacter('grok', true)`); e.advance(330 + 200); await flush()
  const hiddenWhileLoading = e.run(`$('stage').classList.contains('swap')`)
  const textHiddenWhileLoading = e.run(`document.body.classList.contains('arriving')`)   // 名字、气泡跟着人一起出来（#59）
  e.run(`if (decodeDone) decodeDone()`); await flush()
  const shownAfterLoad = !e.run(`$('stage').classList.contains('swap')`)
  const textShownAfterLoad = !e.run(`document.body.classList.contains('arriving')`)
  // 一直加载不完：最多等 1.5 秒也要露出来
  const e2 = makeEnv(html)
  e2.run(`active.complete = false; active.src = 'stuck.webp'; active.decode = () => new Promise(() => {})`)
  e2.run(`setCharacter('grok', true)`); e2.advance(330 + 1400); await flush()
  const stillHidden = e2.run(`$('stage').classList.contains('swap')`)
  e2.advance(200); await flush()
  const shownByCap = !e2.run(`$('stage').classList.contains('swap')`)
  return { hiddenWhileLoading, shownAfterLoad, stillHidden, shownByCap, textHiddenWhileLoading, textShownAfterLoad }
}
;(async () => {
  const html = fs.readFileSync(page, 'utf8').replace(/\r\n/g, '\n')
  const r = await revealWaitsForImage(html)
  const check = (name, ok, error) => { current.results.push(ok ? { name, passed: true } : { name, passed: false, error }); if (ok) current.passed++; else current.failed++ }
  check('reveal_waits_for_new_image', r.hiddenWhileLoading && r.shownAfterLoad, `stage revealed before the new image loaded: ${JSON.stringify(r)}`)
  check('name_and_bubble_wait_for_figure', r.textHiddenWhileLoading && r.textShownAfterLoad, `name/bubble not in step with the figure: ${JSON.stringify(r)}`)
  check('reveal_gives_up_after_1500ms', r.stillHidden && r.shownByCap, `stage reveal cap wrong: ${JSON.stringify(r)}`)
  const failed = current.results.filter(item => !item.passed)
  console.log(JSON.stringify({file: page, passed: current.passed, failed: current.failed, failures: failed}, null, 2))
  if (current.failed) process.exitCode = 1
})()
