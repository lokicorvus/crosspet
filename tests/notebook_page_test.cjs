// 小本子在主桌宠页面里的记账：一轮、摸头 / 戳 / 生气、在桌面上的分钟、备份、补算、小成就说一句。
//   node tests/notebook_page_test.cjs
'use strict'
const { makePage } = require('./page_harness.cjs')
const POSES = ['idle', 'thinking', 'listening', 'reading', 'writing', 'happy', 'oops', 'surprised', 'pat', 'sleeping', 'annoyed', 'puffed', 'redhot', 'sulk']
const frames = id => Object.fromEntries(POSES.map(p => [p, [`${id}/${p}.webp`]]))
const manifest = (more = []) => ({ characters: {
  ...Object.fromEntries(more.map(id => [id, { name: id, greeting: 'hi', lines: {}, poses: frames(id) }])),
  claude: { name: 'Claude', greeting: 'hi', lines: {}, poses: frames('claude'), milestones: { round1: 'Claude 的第一轮！' },
    notebook: { notes: ['一', null, '三'], sign: '今天也加油' } },
  gpt: { name: 'GPT', greeting: 'hi', lines: {}, poses: frames('gpt') },
} })

async function page(role = 'main', saved, more) {
  const e = makePage()
  if (role === 'companion') e.run(`setRole('companion', { id: 'gpt@codex', key: 'gpt@codex', character: 'gpt', client: 'codex', label: '终端' })`)
  if (saved !== undefined) e.run(`restoreNotebook(${JSON.stringify(saved)})`)
  e.run(`init(${JSON.stringify(manifest(more))})`)
  await e.advance(1000)
  if (role === 'main' && e.state().charId !== 'claude') { e.run(`setCharacter('claude', true)`); await e.advance(1000) }
  return e
}
const nb = (e, ch = 'claude') => e.run(`notebookFor('${ch}')`)
const hookAt = (e, id, pose, event, ts) => e.run(`applyCharState('${id}', { pose: '${pose}', event: '${event}', ts: ${ts} })`)

const cases = [
  ['stop_after_prompt_records_round', async e => {
    const T = e.clk.now() / 1000
    hookAt(e, 'claude', 'listening', 'UserPromptSubmit', T)
    await e.advance(60000)
    hookAt(e, 'claude', 'happy', 'Stop', T + 60)
    const v = nb(e)
    assert(v.rounds === 1, `rounds ${v.rounds}`)
    assert(v.workMs === 60000, `workMs ${v.workMs}`)
  }],
  ['round_without_prompt_starts_at_first_work_event', async e => {
    const T = e.clk.now() / 1000
    hookAt(e, 'claude', 'writing', 'PreToolUse', T)
    hookAt(e, 'claude', 'happy', 'Stop', T + 30)
    assert(nb(e).rounds === 1 && nb(e).workMs === 30000, JSON.stringify(nb(e)))
  }],
  ['current_counts_for_main_character', async e => {
    const T = e.clk.now() / 1000
    hookAt(e, 'current', 'listening', 'UserPromptSubmit', T)
    hookAt(e, 'current', 'happy', 'Stop', T + 5)
    assert(nb(e).rounds === 1, JSON.stringify(nb(e)))
  }],
  ['reload_does_not_double_count', async e => {
    const T = e.clk.now() / 1000
    hookAt(e, 'claude', 'listening', 'UserPromptSubmit', T)
    hookAt(e, 'claude', 'happy', 'Stop', T + 60)
    hookAt(e, 'claude', 'listening', 'UserPromptSubmit', T)
    hookAt(e, 'claude', 'happy', 'Stop', T + 60)
    assert(nb(e).rounds === 1, `rounds ${nb(e).rounds}`)
  }],
  ['pat_poke_angry_counted', async e => {
    e.run(`handleClick('pat')`)
    await e.advance(3000)
    e.run(`handleClick('poke')`)
    e.run(`notePoke('claude'); noteAngry('claude')`)
    const v = nb(e)
    assert(v.pats === 1 && v.pokes === 2 && v.angry === 1, JSON.stringify([v.pats, v.pokes, v.angry]))
  }],
  ['redhot_counts_angry', async e => {
    e.run(`addAnger(90); react()`)
    assert(nb(e).angry === 1, `angry ${nb(e).angry}`)
  }],
  ['minutes_tick_while_visible', async e => {
    e.run('setPageHidden(false)')
    await e.advance(180000)
    const m = nb(e).minutes
    assert(m === 3, `minutes ${m}`)
    e.run('setPageHidden(true)')
    await e.advance(180000)
    assert(nb(e).minutes === 3, `minutes while hidden ${nb(e).minutes}`)
  }],
  ['store_written_and_sent_to_shell', async e => {
    e.run(`notePoke('claude')`)
    const raw = e.run(`localStorage.getItem('crosspet-notebook')`)
    assert(raw && JSON.parse(raw).chars.claude.pokes === 1, `localStorage ${raw}`)
    const sent = e.msgs().filter(m => m.notebookStore).slice(-1)[0]
    assert(sent && sent.notebookStore.chars.claude.pokes === 1, 'no notebookStore message')
  }],
  ['restore_merges_saved', async () => {
    const saved = { v: 1, installedAt: 0, liveSince: 1, backfilled: true, chars: { claude: { rounds: 5, firstMet: 1 } } }
    const e = await page('main', saved)
    assert(nb(e).rounds === 5, `rounds ${nb(e).rounds}`)
    assert(!e.msgs().some(m => m.notebookBackfill), 'asked to backfill again')
  }],
  ['asks_backfill_once', async e => {
    assert(e.msgs().filter(m => m.notebookBackfill).length === 1, JSON.stringify(e.msgs().filter(m => m.notebookBackfill)))
    const T = e.clk.now()
    e.run(`applyNotebookBackfill({ installedAt: ${T - 30 * 86400000}, files: [{ source: 'codex', events: [{ t: ${T - 86400000}, k: 'r', m: 'gpt-5', end: ${T - 86400000 + 60000} }] }] })`)
    assert(nb(e, 'gpt').rounds === 1, JSON.stringify(nb(e, 'gpt')))
    assert(nb(e, 'gpt').backfilled === true, 'not marked backfilled')
    e.run(`setCharacter('gpt')`)
    await e.advance(2000)
    assert(e.msgs().filter(m => m.notebookBackfill).length === 1, 'asked twice')
    assert(!e.says().some(s => /第一轮/.test(s.line)), 'said a backfilled milestone')
  }],
  ['milestone_reached_says_line', async e => {
    const T = e.clk.now() / 1000
    hookAt(e, 'claude', 'listening', 'UserPromptSubmit', T)
    hookAt(e, 'claude', 'happy', 'Stop', T + 5)
    await e.advance(500)
    assert(e.says().some(s => s.line === 'Claude 的第一轮！'), JSON.stringify(e.says().slice(-3)))
    assert(nb(e).milestones.some(m => m.id === 'round1'), 'milestone not stored')
  }],
  ['notebookFor_has_notes_and_sign', async e => {
    const v = nb(e)
    assert(JSON.stringify(v.notes) === '["一",null,"三"]' && v.sign === '今天也加油', JSON.stringify([v.notes, v.sign]))
    assert(nb(e, 'gpt').notes === null && nb(e, 'gpt').name === 'GPT', JSON.stringify(nb(e, 'gpt')))
  }],
  ['notebookFor_friend_has_image', async e => {
    e.run(`localStorage.setItem('crosspet-friendship', JSON.stringify({ 'claude+gpt': { points: 40 } }))`)
    const f = nb(e).friend
    assert(f && f.id === 'gpt' && f.image === 'gpt/idle.webp', JSON.stringify(f))
  }],
  ['companion_page_forwards', async () => {
    const c = await page('companion')
    c.run(`handleClick('poke')`)
    assert(c.msgs().some(m => m.poked === true), 'no poked message')
    c.run(`addAnger(90); react()`)
    assert(c.msgs().some(m => m.angered === true), 'no angered message')
    assert(c.run(`localStorage.getItem('crosspet-notebook')`) === null, 'companion wrote the notebook')
    assert(!c.msgs().some(m => m.notebookStore || m.notebookBackfill), 'companion did notebook work')
  }],
  ['pair_chat_logged_and_lingers', async e => {
    e.run(`gather()`)
    await e.advance(1500)
    e.run(`pageHidden = false; Math.random = () => 0; pairChatAt = 0; tryPairChat()`)
    await e.advance(11000)
    const st = e.state()
    assert(st.bubble !== '', 'bubble gone before 11s')
    await e.advance(30000)
    const chats = e.run(`noteStore().chats`)
    assert(chats && chats.length === 1 && chats[0].lines.length >= 2, JSON.stringify(chats))
    const calls = e.msgs().filter(m => m.companionCall && m.companionCall.fn === 'chat')
    assert(calls.length >= 1 && calls[0].companionCall.args[3] >= 12000, JSON.stringify(calls))
  }],
  ['poke_companion_triggers_reaction', async e => {
    // 认识了的两只：外壳转来「额外那只被戳了」，主桌宠 1.5 秒后说一句，被戳的那只回一句，记进小本子
    e.run(`friendStoreWrite(${JSON.stringify({ 'claude+gpt': { points: 1e6, shown: 3 } })})`)
    e.run(`gather()`)
    await e.advance(1500)
    e.run(`pageHidden = false; notePoke('gpt')`)
    await e.advance(1000)
    assert(!e.run(`noteStore().chats`)?.length, '说之前要等 1.5 秒')
    await e.advance(20000)
    const chats = e.run(`noteStore().chats`)
    assert(chats && chats.length === 1, JSON.stringify(chats))
    assert(JSON.stringify(chats[0].lines.map(l => l[0])) === '["claude","gpt"]', JSON.stringify(chats[0]))
    assert(e.run(`PetTalk.REACT.poke.claude[2]`).includes(chats[0].lines[0][1]), chats[0].lines[0][1])
  }],
  ['no_reaction_while_busy', async e => {
    e.run(`friendStoreWrite(${JSON.stringify({ 'claude+gpt': { points: 1e6, shown: 3 } })})`)
    e.run(`gather()`)
    await e.advance(1500)
    e.run(`pageHidden = false`)
    const T = e.clk.now() / 1000
    hookAt(e, 'claude', 'writing', 'PreToolUse', T)
    e.run(`notePoke('gpt')`)
    await e.advance(20000)
    assert(!e.run(`noteStore().chats`)?.length, '主桌宠在干活时不该说')
    hookAt(e, 'claude', 'idle', 'SessionEnd', T + 21)
    await e.advance(1000)
    e.run(`notePoke('gpt')`)
    await e.advance(20000)
    assert(e.run(`noteStore().chats`)?.length === 1, '没说成的那次不该记冷却')
  }],
  ['main_done_gets_praise', async e => {
    // 主桌宠自己干完一轮大活（3 分钟）：旁边的朋友夸一句，她回一句
    e.run(`friendStoreWrite(${JSON.stringify({ 'claude+gpt': { points: 1e6, shown: 3 } })})`)
    e.run(`gather()`)
    await e.advance(1500)
    e.run(`pageHidden = false`)
    const T = e.clk.now() / 1000
    hookAt(e, 'claude', 'listening', 'UserPromptSubmit', T)
    await e.advance(180000)
    hookAt(e, 'claude', 'happy', 'Stop', T + 180)
    await e.advance(20000)
    const chats = e.run(`noteStore().chats`) || []
    const said = chats.find(c => c.lines[0][0] === 'gpt' && c.lines[1]?.[0] === 'claude')
    assert(said && e.run(`PetTalk.REACT.done.gpt[2]`).includes(said.lines[0][1]), JSON.stringify(chats))
  }],
  ['notebook_for_picks_notes_and_sign', async e => {
    const T = e.clk.now() / 1000
    hookAt(e, 'claude', 'listening', 'UserPromptSubmit', T)
    hookAt(e, 'claude', 'happy', 'Stop', T + 30)
    const v = nb(e)
    assert(Array.isArray(v.notesPicked) && v.notesPicked.length === 3, JSON.stringify(v.notesPicked))
    assert(e.run(`NotebookLines.NOTES.claude.rounds[1]`).includes(v.notesPicked[0]), v.notesPicked[0])
    assert(typeof v.signPicked === 'string' && v.signPicked, v.signPicked)
    assert(v.notes[0] === '一' && v.sign === '今天也加油', 'character.json 的照旧带上')
  }],
  ['notebookFor_has_page2', async e => {
    // 一起站过（集合出来站一会儿）、是好朋友：第二页有她，留言用的是挑好的文案；刚说过的一段在「最近聊了什么」里
    e.run(`friendStoreWrite(${JSON.stringify({ 'claude+gpt': { points: 1e6, shown: 3 } })})`)
    e.run(`gather()`)
    await e.advance(1500)
    e.run(`pageHidden = false`)
    await e.advance(120000)
    e.run(`noteChat([['claude', '你好'], ['gpt', '嗯。']])`)
    const p = nb(e).page2
    assert(p && p.friends.length === 1 && p.friends[0].id === 'gpt', JSON.stringify(p))
    assert(p.friends[0].levelName === '挚友' && p.friends[0].block.lines.length >= 2, JSON.stringify(p.friends[0]))
    assert(p.friends[0].image === 'gpt/idle.webp' && p.ownerImage === 'claude/idle.webp', JSON.stringify(p))
    assert(p.chats.length === 1 && p.chats[0].lines[1].name === 'GPT', JSON.stringify(p.chats))
    const empty = nb(e, 'grok')
    assert(empty.page2 && empty.page2.friends.length === 0, JSON.stringify(empty.page2))
  }],
  ['group_chat_when_gathered', async e => {
    // 三只两两都是挚友（升级、送礼都演过了），集合出来、闲着：群聊三句，各说一句，整段记进小本子
    const max = 1e6
    e.run(`friendStoreWrite(${JSON.stringify({ 'claude+gpt': { points: max, shown: 3, giftShown: true }, 'claude+grok': { points: max, shown: 3, giftShown: true }, 'gpt+grok': { points: max, shown: 3, giftShown: true } })})`)
    e.run(`gather()`)
    await e.advance(1500)
    e.run(`pageHidden = false; Math.random = () => 0; pairChatAt = 0; tryPairChat()`)
    await e.advance(40000)
    const chats = e.run(`noteStore().chats`)
    assert(chats && chats.length === 1, JSON.stringify(chats))
    const who = chats[0].lines.map(l => l[0])
    assert(who.length === 3 && new Set(who).size === 3, JSON.stringify(chats[0]))
    const calls = e.msgs().filter(m => m.companionCall && m.companionCall.fn === 'chat')
    assert(calls.length === 2, `额外那两只各说一句：${JSON.stringify(calls)}`)
  }, ['grok']],
  ['chat_becomes_today_event', async e => {
    // 两只说过的一段：第二页「今天的事」里有一条 chat，写的人是对方，引着她当时说的那句
    e.run(`noteChat([['claude', '你好'], ['gpt', '嗯。']])`)
    const today = nb(e).page2.today
    assert(Array.isArray(today) && today.length === 1, JSON.stringify(today))
    assert(today[0].kind === 'chat' && today[0].id === 'gpt' && today[0].name === 'GPT' && today[0].block.quote === '嗯。', JSON.stringify(today[0]))
    assert(today[0].block.lines[0].who === 'gpt', JSON.stringify(today[0].block))
  }],
  ['yesterday_events_show_in_history', async e => {
    const y = e.run(`Notebook.localDay(Date.now() - 86400000)`)
    e.run(`noteStoreWrite({ ...noteStore(), events: [{ day: '${y}', kind: 'levelup', owner: 'claude', friend: 'gpt', n: 2 }] })`)
    const p = nb(e).page2
    assert(p.today.length === 0, JSON.stringify(p.today))
    assert(p.history.length === 1 && p.history[0].day === y && p.history[0].items[0].kind === 'levelup', JSON.stringify(p.history))
    assert(/^\d+ 月 \d+ 日$/.test(p.history[0].label), p.history[0].label)
  }],
  ['history_label_names_festival', async e => {
    const y = e.run(`Notebook.localDay(Date.now() - 86400000)`)
    e.run(`noteStoreWrite({ ...noteStore(), events: [{ day: '${y}', kind: 'fest', owner: 'claude', friend: 'gpt', n: 'midautumn' }] })`)
    const label = nb(e).page2.history[0].label
    assert(label.endsWith(' · 中秋节'), label)
  }],
  ['tick_records_levelup', async e => {
    // 每分钟的计时：第一次只记下关系，之后升了级才记一条
    e.run(`friendStoreWrite(${JSON.stringify({ 'claude+gpt': { points: 20 } })})`)
    e.run(`pageHidden = false`)
    await e.advance(61000)
    e.run(`friendStoreWrite(${JSON.stringify({ 'claude+gpt': { points: 1e6 } })})`)
    await e.advance(61000)
    const ups = (e.run(`noteStore().events`) || []).filter(x => x.kind === 'levelup')
    assert(ups.length === 2 && ups.every(x => x.n === 3), JSON.stringify(ups))
  }],
  // ---- 干活送卡包（rewards.js）----
  ['work_hour_gives_pack', async e => {
    spyGift(e)
    const T = e.clk.now() / 1000
    round(e, 'claude', T, 1800)      // 第一轮：顺带达成 round1，得她的专包
    await e.advance(500)
    const says = e.says().length
    round(e, 'claude', T + 1900, 1800)
    await e.advance(500)
    const r = e.run('noteStore().rewards')
    assert(r.work.got === 1 && r.work.ms === 0, JSON.stringify(r))
    assert(JSON.stringify(gifts(e)) === '[["claude","claude"],["claude","all"]]', JSON.stringify(gifts(e)))
    assert(!e.says().slice(says).some(s => /包|小时/.test(s.line)), '满一小时不该另说话')
  }],
  ['old_milestones_give_one_pack', async () => {
    const e = await page('main', { v: 1, installedAt: 0, liveSince: 1, backfilled: true, chars: { claude: { rounds: 5, firstMet: 1, milestones: { round1: '2026-01-01', days7: '2026-01-08' } } } })
    assert(packs(e).claude === 1, JSON.stringify(packs(e)))
    assert(e.msgs().filter(m => m.notebookStore).slice(-1)[0]?.notebookStore.rewards?.pets.claude.length === 2, '补的账没交给外壳')
  }],
  ['old_milestones_not_regranted', async () => {
    const e = await page('main', { v: 1, installedAt: 0, liveSince: 1, backfilled: true, chars: { claude: { rounds: 5, firstMet: Date.UTC(2026, 9, 18), milestones: { round1: '2026-10-18' } } } })
    round(e, 'claude', e.clk.now() / 1000, 60)
    assert(packs(e).claude === 1, JSON.stringify(packs(e)))
  }],
  ['new_milestone_gives_pet_pack', async e => {
    spyGift(e)
    round(e, 'gpt', e.clk.now() / 1000, 60)
    assert(packs(e).gpt === 1, JSON.stringify(packs(e)))
    assert(JSON.stringify(gifts(e)) === '[["gpt","gpt"]]', JSON.stringify(gifts(e)))
  }],
  ['custom_character_gives_mixed_pack', async e => {
    spyGift(e)
    round(e, 'my-cat', e.clk.now() / 1000, 60)
    assert(e.run('Rewards.totals(noteStore().rewards).all') === 1, JSON.stringify(e.run('noteStore().rewards')))
    assert(JSON.stringify(gifts(e)) === '[["my-cat","all"]]', JSON.stringify(gifts(e)))
  }, ['my-cat']],
  ['quiet_companion_milestone_gives_pack', async e => {
    // 额外那只「认识 N 天」是每分钟悄悄补上的，不走 noteCommit
    e.run('gather()')
    await e.advance(1500)
    e.run(`noteStoreWrite({ ...noteStore(), chars: { gpt: { ...Notebook.empty(0).chars.gpt, rounds: 0, firstMet: Date.now() - 7 * 86400000 } } }); pageHidden = false`)
    spyGift(e)
    await e.advance(61000)
    assert(packs(e).gpt === 1, JSON.stringify(e.run('noteStore().rewards')))
    assert(gifts(e).some(g => g[0] === 'gpt' && g[1] === 'gpt'), JSON.stringify(gifts(e)))
  }],
  ['backfill_counts_as_old', async e => {
    spyGift(e)
    const T = e.clk.now(), ev = i => `{ t: ${T - 40 * 86400000 + i * 600000}, k: 'r', m: 'gpt-5', end: ${T - 40 * 86400000 + i * 600000 + 60000} }`
    e.run(`applyNotebookBackfill({ installedAt: ${T - 50 * 86400000}, files: [{ source: 'codex', events: [${Array.from({ length: 101 }, (_, i) => ev(i))}] }] })`)
    const got = Object.keys(e.run('noteStore().chars.gpt.milestones')).length
    assert(got >= 2, `补算出 ${got} 个成就`)
    assert(packs(e).gpt === 1, JSON.stringify(packs(e)))
    assert(gifts(e).length === 0, JSON.stringify(gifts(e)))
  }],
  ['backfill_day_milestones_count_as_old', async e => {
    // 最后一轮在 104 天前：「认识 7 / 30 / 100 天」补算时还没到，下一分钟才到，也算以前的事
    const T = e.clk.now(), t = T - 104 * 86400000
    e.run(`applyNotebookBackfill({ installedAt: ${t - 86400000}, files: [{ source: 'codex', events: [{ t: ${t}, k: 'r', m: 'gpt-5', end: ${t + 60000} }] }] })`)
    e.run('gather()')
    await e.advance(1500)
    e.run('pageHidden = false')
    await e.advance(61000)
    assert(packs(e).gpt === 1, JSON.stringify(e.run('noteStore().rewards')))
  }],
  ['old_backup_restored_after_upgrade', async e => {
    // 新电脑先开过一次（账已经建好、是空的），再拷回更新前的备份
    e.run(`restoreNotebook({ v: 1, installedAt: 0, liveSince: 1, backfilled: true, chars: { claude: { rounds: 9, firstMet: 1, milestones: { round1: '2026-01-01', days7: '2026-01-08' } } } })`)
    assert(packs(e).claude === 1, JSON.stringify(e.run('noteStore().rewards')))
  }],
  ['stop_replay_gives_nothing', async e => {
    const T = e.clk.now() / 1000
    round(e, 'claude', T, 1800); round(e, 'claude', T, 1800)
    assert(e.run('noteStore().rewards.work.ms') === 1800000, JSON.stringify(e.run('noteStore().rewards')))
  }],
  ['round_before_install_gives_nothing', async e => {
    const T = e.clk.now()
    e.run(`noteStoreWrite({ ...noteStore(), installedAt: ${T + 3600000} })`)
    round(e, 'claude', T / 1000, 1800)
    assert(e.run('noteStore().rewards.work.ms') === 0, JSON.stringify(e.run('noteStore().rewards')))
  }],
  ['badge_lights_for_unseen_packs', async e => {
    e.run(`localStorage.setItem('crosspet-cards', JSON.stringify(CardsStore.claim(CardsStore.empty(), Date.now())))`)
    assert(e.run('cardsBadge()') === false, '刚领过包不该亮')
    round(e, 'gpt', e.clk.now() / 1000, 60)
    assert(e.run('cardsBadge()') === true, '有没收下的包该亮')
  }],
  // ---- 头顶的卡包 ----
  ['pack_gift_needs_opened_cards', async e => {
    e.run(`packGift('claude', 'all')`)
    assert(!giftOn(e), '没打开过卡册也冒了')
    openedCards(e)
    e.run(`packGift('claude', 'claude')`)
    assert(giftOn(e), '没冒出来')
    assert(e.run(`$('packGiftImg').src`) === 'c.webp', '封面不对')
    e.run(`packGift('claude', 'kimi')`)
    assert(e.run(`$('packGiftImg').src`) === 'img/card-back.webp', '没有封面时该用卡背')
  }],
  ['pack_gift_hides_after_30s', async e => {
    openedCards(e)
    e.run(`packGift('claude', 'all')`)
    await e.advance(29000)
    assert(giftOn(e), '收早了')
    await e.advance(1500)
    assert(!giftOn(e), '没收起')
  }],
  ['pack_gift_click_opens_cards', async e => {
    openedCards(e)
    for (const click of [`handleClick('pat', 50, 50)`, `appClick(50, 50)`]) {
      e.run(`packGift('claude', 'all')`)
      const before = e.msgs().length
      e.run(click)
      const sent = e.msgs().slice(before)
      assert(sent.some(m => m.openCards === true), click + ' 没打开卡册')
      assert(!sent.some(m => m.openApp), click + ' 还开了应用')
      assert(!giftOn(e), click + ' 没收起')
      // 双击的第二下：不摸头，也不打开 AI 应用
      const again = e.msgs().length
      e.run(`handleClick('pat', 50, 50); appClick(50, 50)`)
      assert(!e.msgs().slice(again).some(m => m.openApp || m.openCards), click + ' 的第二下又开了东西')
      await e.advance(700)
    }
    assert(nb(e).pats === 0, '点卡包记成了摸头')
    e.run(`handleClick('pat', 50, 50)`)
    assert(nb(e).pats === 1, '收起以后点她该算摸头')
  }],
  ['pack_gift_hit_area', async e => {
    openedCards(e)
    const n = () => JSON.parse(e.run('hitRects()')).length, before = n()
    e.run(`packGift('claude', 'all')`)
    assert(n() === before + 1, '卡包点不到')
  }],
  ['pack_gift_goes_to_companion', async e => {
    openedCards(e)
    e.run('gather()')
    await e.advance(1500)
    e.run(`packGift('gpt', 'gpt')`)
    const call = e.msgs().map(m => m.companionCall).filter(c => c?.fn === 'showPackGift')
    assert(call.length === 1 && call[0].args[0] === 'g.webp', JSON.stringify(call))
    assert(!giftOn(e), '主桌宠也冒了')
  }],
  ['pack_gift_absent_character_uses_main', async e => {
    openedCards(e)
    e.run(`packGift('gpt', 'gpt')`)
    assert(giftOn(e), '她不在场，该由主桌宠冒')
  }],
  ['pack_gift_not_while_away', async e => {
    openedCards(e)
    for (const [on, off] of [[`tucked = 'left'`, `tucked = null`], [`egg = {}`, `egg = null`], [`pageHidden = true`, `pageHidden = false`],
      [`updatingNow = true`, `updatingNow = false`], [`$('newsCard').classList.remove('hidden')`, `$('newsCard').classList.add('hidden')`]]) {
      e.run(on); e.run(`packGift('claude', 'all')`); e.run(off)
      assert(!giftOn(e), on + ' 时不该冒')
    }
  }],
  ['pack_gift_hides_when_tucked', async e => {
    openedCards(e)
    e.run(`packGift('claude', 'all'); setTucked('left')`)
    assert(!giftOn(e), '缩回边上没收起')
    e.run(`setTucked(null)`)
    await e.advance(2000)
    assert(!giftOn(e), '出来后不该再冒')
  }],
]
const openedCards = e => { e.run(`pageHidden = false; localStorage.setItem('crosspet-cards', '{"v":1,"gift":500}'); localStorage.setItem('crosspet-card-art', '{"all":"img/card-back.webp","pets":{"claude":"c.webp","gpt":"g.webp"}}')`) }
const giftOn = e => !e.run(`$('packGift').classList.contains('hidden')`)
const round = (e, ch, t, sec) => { hookAt(e, ch, 'listening', 'UserPromptSubmit', t); hookAt(e, ch, 'happy', 'Stop', t + sec) }
const packs = e => e.run('Rewards.totals(noteStore().rewards).pets')
const spyGift = e => e.run('var __gifts = []; packGift = (ch, kind) => { __gifts.push([ch, kind]) }')
const gifts = e => e.run('__gifts')

function assert(ok, msg) { if (!ok) throw Error(msg) }
;(async () => {
  const failures = []
  for (const [name, fn, more] of cases) {
    try {
      const e = await page('main', undefined, more)
      await fn(e)
      if (e.errors.length) throw Error(`page errors: ${JSON.stringify(e.errors)}`)
    } catch (err) { failures.push({ name, error: err.message }) }
  }
  console.log(JSON.stringify({ passed: cases.length - failures.length, failed: failures.length, failures }, null, 2))
  if (failures.length) process.exitCode = 1
})()
