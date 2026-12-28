// 「新功能」（What's New）：每版的新功能，写给普通用户看的短文案——只写新功能，不写修了什么（修复看 CHANGELOG）。
// 更新后桌宠头顶的卡片（index.html）数条数，设置里的「新功能」页（settings.html）列出来。两个平台共用，随包发布。
// 发版前在最上面加一版（没有新功能的版本不写），en 是英文版的 [标题, 正文]；QQ 群不写在这里，设置页「新功能」最下面一直有一行（1.3.8 时写在那一版里，收起来就看不到了）；go：「去设置 ›」跳到哪个标签页、哪个开关（key 是设置页里 data-key 的名字）。
// 设计见 docs/superpowers/specs/2026-10-16-whats-new-design.md；测试 tests/whats_new.test.js
;(function (root) {
  const LIST = [
    { version: '1.4.6', items: [
      { icon: '🧋', title: '职场正装 Qwen', text: '千问转正啦：扎起低马尾、穿上深蓝西装、挂好 Qwen 工牌，带着平板和珍珠奶茶去上班。她爱学「开个小会」「我记一下」，说完又是那个大方的大小姐，大活干完举起小金奖杯，还请全组喝奶茶。穿着它时，DeepSeek 会挂着纸板工牌、装成新同事混进来蹭奶茶。在「角色」页点一下就能换上。', en: ['Office Wear Qwen', 'Qwen just went full-time: low ponytail, navy blazer, a Qwen ID badge, a tablet and a cup of bubble tea. She loves office talk like "quick sync" and "let me note that", then she is her generous self again: a gold trophy for big jobs, bubble tea for the whole team. While she wears it, DeepSeek sneaks in with a cardboard badge, posing as a new colleague to grab some tea. Switch to it on the Characters page.'] },
      { icon: '🧮', title: '新角色：混元', text: '围大红围巾、捧着小算盘的书香小姐，慢性子，被催也只说「莫急」，大活干完在账本上盖个红印。她的小本子是一扇老式聊天窗口。别家程序里用混元模型时换成她；偶尔 DeepSeek 会围上她的围巾来冒充她。', en: ['New character: Hunyuan', 'A bookish young lady in a big red scarf with a little abacus. She takes her time: hurry her and she just says "no rush", and when a big job is done she stamps her ledger in red. Her notebook looks like an old-school chat window. She shows up whenever another app runs a Hunyuan model, and now and then DeepSeek borrows her scarf to pretend to be her.'] },
      { icon: '🫖', title: '贺岁冬装 Gemini（社区创作）', text: '换上梅花红斗篷，和 Gemini 坐在露营灯旁喝杯热茶。如果她长出了一条蓝色鲸尾，点一下看看是谁。作者：Baizhi-Angelica、Gemini500。', en: ['Festive Winter Gemini (Community)', 'Join Gemini in her plum-blossom cape for tea by lantern light. If you spot a blue whale tail, tap to see who’s visiting. By Baizhi-Angelica and Gemini500.'], go: { tab: 'character' } },
      { icon: '🎧', title: '装酷卫衣 Kimi', text: 'Kimi 的新皮肤：黑卫衣、口罩、白耳机，帽子戴得严严实实。她想装酷，话少、手插兜、什么都无所谓；可你一夸她就破功，笑出来以后再假装刚才那句不是她说的。穿着它时，DeepSeek 会偷穿同款来学她装酷，口罩里还藏着饭团。在「角色」页换上她。', en: ['Cool-Act Hoodie Kimi', 'Kimi\'s new skin: black hoodie, face mask, white earbuds, hood pulled up tight. She tries so hard to act cool: few words, hands in pockets, totally unbothered. Compliment her once and the act cracks. Then she pretends that wasn\'t her. While she wears it, DeepSeek sneaks in dressed the same to copy her cool act, a rice ball hidden in her mask.'], go: { tab: 'character' } },
      { icon: '👋', title: '贴边也能陪她玩', text: '她缩在屏幕边上时，也能摸头、戳一下了：她会走出来做自己的动作，冒出小道具，再缩回去。和朋友关系升级，也会在边上演给你看。想让她安静待着，可以在「外观」页关掉。', en: ['Play with her at the edge', 'Pat or poke her while she is tucked at the edge of the screen: she steps out, does her own little move with her own prop, then tucks back in. Friendship level-ups play there too. Prefer her quiet? Turn it off under Look.'], go: { tab: 'look', key: 'edgeDockInteract' } },
      { icon: '🎴', title: '卡册：看大图、攒卡包', text: '点开卡片能放大、拖着看、左右切卡，也能把字藏起来只看画；SSR 以上的卡，鼠标划过会泛起淡淡的镭射光。没空领的卡包也会替你攒着，最多 12 包，不用每小时回来点。', en: ['Cards: closer looks, saved-up packs', 'Open a card to zoom in, drag it around, flip to the next one, or hide the text and just enjoy the art. SSR and rarer cards shimmer softly as your mouse moves over them. Unclaimed packs now wait for you, up to 12, so there is no need to come back every hour.'] },
      { icon: '💾', title: '导出存档、导入存档', text: '换电脑时可以把进度带过去了：小本子、卡册、好感度，还有改的名字和穿的衣服。在「通用」页最下面「高级」里导出一个文件，到新电脑上导入就行。', en: ['Export and import your save', 'Take your progress to a new computer: notebook, card album, friendship, custom names and outfits. Export a file under Advanced at the bottom of the General page, then import it on the new one.'] },
    ] },
    { version: '1.4.5', items: [
      { icon: '🐳', title: '送礼小鲸 DeepSeek', text: 'DeepSeek 的新皮肤：酒红小披肩、大红蝴蝶结，带着一只打瞌睡的鲸鱼礼物袋。她睡过头迟到了一天，礼物人人有份。穿着它时，GLM 会来打礼物袋的主意……在「角色」页点一下就能下载。', en: ['Gift Whale DeepSeek', 'A new DeepSeek outfit: a crimson cape, a big red bow and a sleepy whale gift sack. She overslept and is a day late, but there are gifts for everyone. GLM may have her eye on that sack… Click it under Characters to download.'], go: { tab: 'character' } },
      { icon: '🔮', title: '圣诞领航员 Gemini', text: 'Gemini 的新皮肤：奶白飞行外套、金边飞行镜，水晶雪球是她的雷达，能看到小雪橇飞到哪了。穿着它时，她会找到一个很可疑的「圣诞老人」……在「角色」页点一下就能下载。', en: ['Christmas Navigator Gemini', 'A new Gemini outfit: a cream flight coat, gold goggles and a snow globe radar that tracks a tiny sleigh. She may track down a very suspicious Santa… Click it under Characters to download.'], go: { tab: 'character' } },
      { icon: '🎄', title: '节日集合', text: '节日当天，右键她，「集合！」会变成「🎄 圣诞集合！」这样的节日按钮。按一下，大家穿着节日装一只只出来，一起站到解散或当天结束。', en: ['Festive gatherings', 'On a holiday, right-click her and Gather! becomes a festive button, such as 🎄 Christmas gathering! Everyone comes out in holiday outfits and stays dressed up until you dismiss them or the day ends.'] },
      { icon: '🎨', title: '社区创作', text: '可以把自己画的卡面投给我们。右键她 →「卡册」→ 右上角「社区创作」，选图、填署名就能提交，不用登录。每批最多 10 张 2:3 竖图，逐张审核，不保证入选。', en: ['Community art', 'Send us your own card art. Right-click her → Cards → Community art, choose images, add a credit and submit. No sign-in needed. Up to 10 portrait images (2:3) per batch. Each is reviewed, and selection is not guaranteed.'] },
    ] },
    { version: '1.4.4', items: [
      { icon: '🎴', title: '卡册', text: '可以抽卡了。右键她 →「卡册」，第 1 弹有 298 张卡，从铅笔背景的小卡到会发光的稀有卡。每小时能领 3 个卡包，一天最多领 8 次；和她一起干活、达成小成就也送包，重复的卡会变成星屑，能拿去买包。第一次打开要先下载卡图，约 400 MB。', en: ['Cards', 'Collect cards! Right-click her → Cards. Set 1 has 298 cards, from simple pencil-backdrop cards to glowing rares. Claim 3 packs an hour, up to 8 times a day, and earn more by working together and unlocking achievements. Duplicates turn into stardust for buying packs. The first visit downloads about 400 MB of art.'] },
      { icon: '🪐', title: '反重力 Gemini', text: 'Gemini 的新皮肤：浅蓝紫双马尾、水手服、会发光的猫耳耳机，轻得头发和裙摆总往上飘，尾巴还会帮忙拿东西。穿着它时，DeepSeek 会戴上她的耳机去称体重……在「角色」页点一下就能下载。', en: ['Antigravity Gemini', 'A new Gemini outfit: sailor uniform, long twin tails and glowing cat-ear headphones. Everything floats a little, and her tail lends a hand. DeepSeek may borrow the headphones to weigh herself… Click it under Characters to download.'], go: { tab: 'character' } },
      { icon: '🦌', title: '驯鹿暖冬 Claude', text: 'Claude 的新皮肤：小鹿角发箍、挂着金铃铛的红格子围巾、毛绒大衣。摸她的头，她会扶一下歪掉的鹿角。穿着它时，Kimi 会来借铃铛伴奏……在「角色」页点一下就能下载。', en: ['Reindeer Winter Claude', 'A new Claude outfit: an antler headband, a plaid scarf with a golden bell and a fluffy coat. Pat her head and she straightens her antlers. Kimi may borrow the bell to play along… Click it under Characters to download.'], go: { tab: 'character' } },
      { icon: '🎁', title: '圣诞奇迹 GPT', text: 'GPT 的新皮肤：红绿金礼服和小金冠，礼盒里住着一只小白龙，什么都爱学她，还会踩到回车键。穿着它时，豆包会来找丢了的头套……在「角色」页点一下就能下载。', en: ['Christmas Miracle GPT', 'A new GPT outfit: a royal red, green and gold gown, and a gift box with a baby dragon inside. It copies everything she does and steps on Enter. Doubao may come looking for her lost headpiece… Click it under Characters to download.'], go: { tab: 'character' } },
      { icon: '👗', title: '随机换衣服', text: '打开以后，她每次退场都会悄悄换一套，下次出来就是新的。只从你下载过的衣服里挑。在「角色」页打开（默认关）。', en: ['Random outfits', 'She slips into another outfit each time she leaves, so she comes back in something new. Only outfits you have downloaded are used. Turn it on under Characters (off by default).'], go: { tab: 'character', key: 'randomOutfit' } },
      { icon: '🧸', title: '小帮手自己排', text: '「外观」页里她两边的六个格子，就是桌面上的六个位置。点一下，选谁站在那儿；不想看到谁，选「不带她」。每个角色各记各的。', en: ['Arrange your minis', 'The six slots around her under Look match the six spots on your desktop. Click one to choose who stands there, or leave someone out. Each character keeps her own lineup.'], go: { tab: 'look' } },
      { icon: '📌', title: '谁来演，你来定', text: '可以固定一个角色，哪个 AI 干活都由她来演。双击她打开哪个应用也能自己选，比如让 Kimi 打开 OpenCode。都在「角色」页。', en: ['You pick who plays', 'Keep one character for every AI instead of switching. You can also choose which app a double-click opens, such as OpenCode for Kimi. Both are under Characters.'], go: { tab: 'character' } },
      { icon: '🔔', title: '提示音', text: 'AI 干完活轻响两声；停下来等你选择、回答或授权时，轻敲两下再上扬。两个开关分开，都能先试听。在「通用」页打开（默认关）。', en: ['Sounds', 'Two soft notes when an AI finishes, and two taps with a rising tone when it needs your choice, answer or approval. Preview and switch each one under General (off by default).'], go: { tab: 'general', key: 'askSound' } },
      { icon: '✨', title: 'Gemini 重置提醒', text: '官方重置了 Antigravity 的 Gemini 额度时，Gemini 会告诉你；右键「会重置吗？」也可以问她。在「额度」页打开（默认关）。', en: ['Gemini reset alerts', 'Gemini tells you when Google resets Gemini usage in Antigravity. You can also right-click and ask her. Turn it on under Usage (off by default).'], go: { tab: 'quota', key: 'geminiResets' } },
      { icon: '🌙', title: 'AI 都关了，她也去休息', text: '最后一个 AI 关掉以后，桌宠自动收起来，下次打开 AI 再出来。在「接入 AI」页打开（默认关）。', en: ['She rests when your AIs do', 'When your last AI closes, the pets tuck themselves away and return when you open one again. Turn it on under Connect AI (off by default).'], go: { tab: 'ai', key: 'followAgentVisibility' } },
    ] },
    { version: '1.4.3', items: [
      { icon: '🌏', title: '繁體中文和 English', text: '在「通用」页的「语言」里可以换成繁体中文或英文，默认跟随系统。界面、菜单、台词、小本子都跟着换。', en: ['Traditional Chinese and English', 'Change the language under General → Language; by default it follows your system. Menus, lines and the notebook all switch.'], go: { tab: 'general' } },
      { icon: '🖱️', title: '双击打开她的 AI', text: '双击桌宠，切到她代表的 AI 应用，没开就帮你打开；单击还是摸头。在「角色」页可以改成单击，或者关掉。', en: ['Double-click to open her AI', 'Double-click her to jump to the AI app she stands for, opening it if needed; a single click is still a head pat. Change it under Characters.'], go: { tab: 'character', key: 'appClick' } },
      { icon: '🪞', title: '新的设置窗口', text: '顶上是当前角色，整页颜色跟着她；换角色、换衣服、改名、反馈都并进了设置，换衣服时旁边就是整张立绘。', en: ['A new settings window', 'Your current character sits on top and colors the whole page. Switching characters and outfits, renaming and feedback all live here now.'], go: { tab: 'character' } },
      { icon: '🎬', title: '新的小动作', text: '闲着时 Kimi 拿琴弓当指挥棒、豆包在指尖转星星、MiniMax 把海螺当摄像机拍你。', en: ['New idle moves', 'When idle, Kimi conducts with her bow, Doubao spins a star on her fingertip, and MiniMax films you with her conch.'] },
    ] },
    { version: '1.4.2', items: [
      { icon: '🐚', title: '新角色：MiniMax', text: '抱着大海螺的片场小导演：白色贝雷帽、橙到粉的蓬松短卷发，活泼、点子多，跑命令时打板喊「Action！」，大活干完拿海螺当喇叭宣布「年度大片出炉！」。用 MiniMax 的模型时她来演。她在桌面上时，DeepSeek 偶尔会溜进片场给自己拍大片……', en: ['New character: MiniMax', 'A tiny film director hugging a big conch shell: white beret, fluffy orange-to-pink curls, full of ideas. She snaps the clapperboard for commands and plays MiniMax models. Sometimes DeepSeek sneaks onto her set…'], go: { tab: 'character' } },
      { icon: '🔌', title: '接入 MiniMax Code、Qoder', text: 'MiniMax Code 和 Qoder（阿里，国际版、国内版都行）里干活时她也会跟着动，按当前模型换角色。在「接入 AI」页点一下就好，新开的对话生效。', en: ['Connect MiniMax Code and Qoder', 'She now follows along in MiniMax Code and Qoder (both editions), switching with the current model. Connect them under Connect AI; applies to new chats.'], go: { tab: 'ai' } },
    ] },
    { version: '1.4.1', items: [
      { icon: '🫘', title: '新角色：豆包', text: '抱着豆包头套的生活小帮手：紫到青的渐变长发、侧马尾，话多嘴甜、反应快，出错了先「我错了我错了，嘿嘿」，闹别扭时把头套戴上躲起来。用豆包的模型时（TRAE、DeepSeek Harness、WorkBuddy、OpenCode、Cursor 里）她来演。她在桌面上时，DeepSeek 偶尔会偷戴她的头套来冒充……', en: ['New character: Doubao', 'A chatty everyday helper with a bean-bun headpiece and violet-to-teal hair. She hides inside the headpiece when she sulks, and plays Doubao models. Sometimes DeepSeek borrows it to impersonate her…'], go: { tab: 'character' } },
      { icon: '🧸', title: '迷你小帮手', text: '她脚边多了一个 Q 版的自己，跟着她思考、干活、睡觉、欢呼。两个 AI 升到「好朋友」时会互送小帮手，送了就一直留在她身边，最多 6 个围着她。不想要可以在「角色」页关掉，或者只显示她自己的。', en: ['Minis', 'A tiny version of herself now keeps her company, thinking, working and sleeping along. Good friends give each other theirs, up to 6. Turn them off under Characters.'], go: { tab: 'character', key: 'showMinis' } },
      { icon: '🔭', title: '群星 GPT', text: 'GPT 的新皮肤：观星者，拿着黄铜小望远镜和星图，腰上一圈星环。右键「换角色 → GPT · 群星」。穿着它时，DeepSeek 会趁她不在溜进观星台找「鲸鱼座」……', en: ['Stargazer GPT', 'A new GPT outfit: an astronomer with a brass telescope, star chart and a ring of stars. Right-click → Switch character. DeepSeek may sneak into the observatory…'], go: { tab: 'character' } },
      { icon: '🔌', title: '接入 OpenCode、TRAE、CC GUI', text: 'OpenCode、TRAE（字节的 AI 编程 IDE，国内版）和 CC GUI 里干活时她也会跟着动，按当前模型换角色。在「接入 AI」页点一下就好；TRAE 还要在它的设置 → Hooks 里打开「已配置的 Hooks」，CC GUI 要完全退出再打开。', en: ['Connect OpenCode, TRAE and CC GUI', 'She follows along in all three, switching with the current model. Connect them under Connect AI. TRAE also needs configured hooks turned on in its Hooks settings; CC GUI needs a full restart.'], go: { tab: 'ai' } },
      { icon: '📊', title: 'Gemini 额度只看 Gemini 的', text: 'Gemini 的额度默认只显示它自己的 5 小时和本周，排法和 GPT、Claude 一样；想看 Antigravity 里 Claude、GPT 模型的额度，在「额度」页换成「5小时和 Claude/GPT」。关掉 Antigravity 后也接着显示最后一次的数。', en: ['Gemini usage shows only Gemini', 'By default you now see Gemini\'s own 5-hour and weekly limits. Want Claude and GPT models in Antigravity too? Change it under Usage. The last numbers stay after you close Antigravity.'], go: { tab: 'quota', key: 'agyQuotaMode' } },
    ] },
    { version: '1.4.0', items: [
      { icon: '🎻', title: '新角色：Kimi', text: '从月亮上来的音乐少女小女仆：银白长发、拉小提琴，话多、有点爱做梦，大活干完谢幕鞠躬。用 Kimi 的模型时（ZCode、WorkBuddy、Cursor 里，或者 Claude Code 走 Kimi 的接口）她来演。Kimi 在桌面上时，DeepSeek 偶尔会借了她的发夹和小提琴、举着纸板月亮来冒充她……', en: ['New character: Kimi', 'A musical maid from the moon: silver hair, a violin and a dreamy streak. She takes a bow after big tasks and plays Kimi models. Sometimes DeepSeek shows up with a cardboard moon…'], go: { tab: 'character' } },
      { icon: '🔌', title: '接入 Kimi Code', text: 'Kimi Code（月之暗面的命令行编程工具）里干活时她也会跟着动，按会话的模型换角色。在「接入 AI」页点一下 Kimi Code 就好。', en: ['Connect Kimi Code', 'She follows along in Kimi Code, Moonshot\'s coding CLI, switching with the session\'s model. Connect it under Connect AI.'], go: { tab: 'ai' } },
      { icon: '📖', title: '我们的小本子', text: '右键她 →「我们的小本子」，旁边翻开一本小册子：一起干了多少轮、多长时间、最忙的一天，摸了几次头、戳了几下，还有小成就和纪念日。每个角色一本自己风格的本子。翻到第二页是朋友们的留言，发生过事的日子（升级成好朋友、一起聊过天、过节……）能往回翻。拖本子的边缘可以整本放大缩小。', en: ['Our Notebook', 'Right-click her → Our Notebook for tasks and time together, your busiest day, head pats, achievements and anniversaries. Every character has her own style. Page two holds notes from friends. Drag an edge to resize.'] },
      { icon: '🥤', title: '久坐、喝水提醒', text: '到点主桌宠伸个懒腰，或者捧着杯子喝口水，提醒你一句，半分钟后自己收起。间隔可选 30–120 分钟；她正在干活时等手上的事停下再说，夜里不提醒。在「通用」页打开（默认关）。', en: ['Stand-up and water reminders', 'She stretches or sips a drink to remind you, every 30–120 minutes. She waits until work pauses and stays quiet at night. Turn it on under General.'], go: { tab: 'general', key: 'sitRemind' } },
      { icon: '👻', title: '让开', text: '她挡住按钮时，鼠标停在她身上按一下 ⌥（Windows 是 Ctrl）：她变成半透明，鼠标穿过她，直接点后面的东西；鼠标离开她就恢复。', en: ['Step aside', 'She is covering a button? Point at her and press ⌥ (Ctrl on Windows): she turns see-through and clicks pass through until your pointer leaves.'] },
      { icon: '🎩', title: '魔术师 Gemini', text: 'Gemini 的新皮肤：小礼帽、短披风、黑白小魔杖，机灵爱让你猜「哪只手」，有一整套魔术师口吻的台词。右键「换角色 → Gemini · 魔术师」。穿着它时，DeepSeek 会偷偷借走她的帽子……', en: ['Magician Gemini', 'A new Gemini outfit: top hat, short cape and wand, with a full set of magician lines. Right-click → Switch character. DeepSeek may borrow the hat…'], go: { tab: 'character' } },
      { icon: '💬', title: '她们聊得更多了', text: '几只桌宠在一起时，每对能聊的话多了好几倍，会拿真实的数字聊天（今天谁干得多、认识几天），三只以上还会轮流接一个话题；气泡停得更久，看得出在对话。降智龙崽、Claude 卫衣、圣女、魔术师这几套性格不同的皮肤，说话也换成各自的口吻。', en: ['They chat more', 'Pairs have several times more to say, use real numbers from your day, and three or more share a topic. Outfits with their own personality speak in their own voice.'], go: { tab: 'character', key: 'multiPets' } },
    ] },
    { version: '1.3.9', items: [
      { icon: '👯', title: '多桌宠', text: '同时开着几个 AI（比如 Claude 和 Codex）时，干活的那几个各出来一只，各演各的；你离开 AI 软件一会儿，干完活的就先去休息。在「角色」页打开「几个 AI 各显示一只」，还能固定主桌宠、选她们什么时候在（干活时才来，或者程序开着就在）。想热闹一下，右键「集合！」把每个角色都叫出来排排站，「解散」再送回去（开关关着也能用）。Claude 要分出桌面和终端两只，需要在「接入 AI」页点一次「更新」。', en: ['Multiple pets', 'With several AIs open, each working one gets its own pet. Turn on One pet per AI under Characters, fix a main pet and choose when they show up. Right-click → Gather! calls everyone, Dismiss sends them home.'], go: { tab: 'character', key: 'multiPets' } },
      { icon: '💞', title: '她们的友谊', text: '一起站在桌面上、一起干活、前后脚干完、你先后摸了两只的头，她们都会慢慢亲近起来。一起站过的每一对会列在「角色」页下面的「她们的友谊」里，最多 10 颗心；涨得不快，也不会往下掉。两只都闲着时偶尔会聊两句，心越多聊得越亲近。', en: ['Friendships', 'Standing together, working together and getting patted together slowly brings them closer, up to 10 hearts. See every pair under Characters. Hearts never drop.'], go: { tab: 'character' } },
    ] },
    { version: '1.3.8', items: [
      { icon: '😈', title: '新角色：Grok', text: '戴着小王冠、爱查证爱抬杠的哥特小恶魔女王：说话直、敢怼，闲着会把手机怼到你面前「@grok is this true? 真的」。Grok Build 里干活时跟着做动作（在「接入 AI」页接入），别家程序里用 Grok 模型时也自动换成她。还藏着一个彩蛋：DeepSeek 偷戴她的王冠……', en: ['New character: Grok', 'A gothic little demon queen who loves to fact-check and argue. Follows Grok Build (see Connect AI) and plays Grok models elsewhere. There is an easter egg too: DeepSeek steals her crown…'], go: { tab: 'character' } },
      { icon: '🔌', title: '接入 Cursor', text: 'Cursor 里干活时她也会跟着动：用 Claude 模型演 Claude、GPT 模型演 GPT……换模型她就换人，Cursor 自家的模型由当前角色来演。在「接入 AI」页点一下 Cursor 就好，新开的对话生效。', en: ['Connect Cursor', 'She follows along in Cursor and switches with the model. The current character plays Cursor\'s own models. Connect it under Connect AI; applies to new chats.'], go: { tab: 'ai' } },
      { icon: '🃏', title: '换角色窗口', text: '右键「换角色…」打开一个大窗口：左边是这套衣服的大立绘，下面是她的每套衣服和所有角色，鼠标停在卡片上先预览，点一下就换。改名字、峰谷换装也在这里。', en: ['Character browser', 'Switch character with big art on the left and every outfit and character below. Hover to preview, click to switch. Renaming and peak-hour outfits live here too.'], go: { tab: 'character' } },
      { icon: '📊', title: '额度条', text: '额度可以换成进度条显示：每个额度一条，后面是剩余百分比和重置时间，剩得越少颜色越暖（蓝 → 橙 → 红）。在「额度」页把「额度显示样式」换成「额度条」。', en: ['Usage bars', 'Show usage as bars with percent left and reset time, turning warmer as you run out. Change Usage style under Usage.'], go: { tab: 'quota', key: 'quotaStyle' } },
    ] },
    { version: '1.3.7', items: [
      { icon: '🪭', title: '新角色：Qwen（千问）', text: '温柔大方的富家千金：大活干完请你喝奶茶，额度快用完时掏出金卡，闲着会分小礼物给大家。在 Qwen Code 里用千问模型时自动换成她，也可以在「角色」页手动选。千问桌面客户端没有对外接口，她跟不了它干活。', go: { tab: 'character' } },
      { icon: '🔌', title: '接入 Qwen Code', text: '阿里的 Qwen Code 命令行也能接了：她会跟着干活做动作。在「接入 AI」页点一下 Qwen Code 就好，新开的会话生效。这项接入还没在真实的 Qwen Code 里完整测过（干活时的事件要登录才能触发），遇到问题欢迎反馈。', go: { tab: 'ai' } },
      { icon: '⏰', title: '峰谷时段', text: 'DeepSeek、GLM 的额度下面多了一条今天的时间条：红色高峰、绿色空闲，一眼看出现在贵不贵（嫌看不清可以换成一行文字）。还能在「角色」页选高峰、空闲各穿哪件衣服，到点她自己换。', go: { tab: 'quota', key: 'peakStyle' } },
      { icon: '🐳', title: 'DeepSeek 新衣服：睡衣、冬装', text: '两套新皮肤：云朵睡衣（更困、更想躺）和鲸鱼兜帽冬装（怕冷、惦记热乎乎的白饭）。在「角色」页换上；也可以让她空闲时段自动换上睡衣。两套衣服各藏着一个彩蛋：深夜偷穿睡衣的「圣女」Claude，和雪人里的狐狸。', go: { tab: 'character' } },
      { icon: '😴', title: '新彩蛋', text: '千问在场时偶尔会撞见：DeepSeek 把你交代的活偷偷外包给了千问，自己抱着枕头睡大觉。点她一下试试？' },
    ] },
    { version: '1.3.6', items: [
      { icon: '🔔', title: 'Codex 重置提醒', text: '官方提前宣布要重置 Codex 额度时，GPT 的额度下方会多一行；右键「会重置吗？」可以问她，她会按预测的概率回答。默认关着，在「额度」页打开。', go: { tab: 'quota', key: 'codexResets' } },
      { icon: '📱', title: 'GPT 的新动作', text: '被问「会重置吗？」时她会查手机，再摇铃铛、期待、怀疑或者摇头。原版和降智龙崽各一套。' },
      { icon: '✨', title: '「新功能」页', text: '就是这里。以后每次更新，新加的功能都会写在这一页，更新完她也会提醒你来看。' },
    ] },
    { version: '1.3.5', items: [
      { icon: '🔌', title: '插件更新提醒', text: 'DeepSeek Harness 的插件有新版本、或者更新了还没重开 Harness 时，「接入 AI」页会写明怎么做，她也会提一句。只提醒，不会自己改 Harness 的配置。', go: { tab: 'ai' } },
      { icon: '🎭', title: '自定义角色替别的 AI 演', text: '自己画的角色可以替 Claude、GPT 这些 AI 演干活的动作。在角色的 character.json 里写 reactTo，用法见仓库里的「自定义角色」文档。' },
    ] },
    { version: '1.3.4', items: [
      { icon: '🐉', title: '降智龙崽皮肤', text: 'GPT 换上龙崽连体服，变成天然呆。穿着它时有专属彩蛋：DeepSeek 端着白米饭路过，点一下龙崽就闻着饭香爬过来。在「角色」页给 GPT 换衣服。', go: { tab: 'character' } },
      { icon: '🔤', title: '文字大小单独调', text: '人调小了，名牌、气泡、额度的字也能保持看得清：单独拖「文字大小」滑块就和人物分开了，点锁链图标再锁回去。', go: { tab: 'look' } },
      { icon: '📊', title: '合并显示各家额度', text: '额度小窗把各家 AI 的额度排成一张表，每家一行，不用来回切角色。', go: { tab: 'quota', key: 'quotaAggregate' } },
    ] },
  ]

  // 去掉开头的 v 和 - 后面的部分：1.3.6-test.2 按 1.3.6 算
  const base = v => String(v || '').replace(/^v/i, '').split('-')[0]
  const parts = v => base(v).split('.').map(n => parseInt(n, 10) || 0)
  // a 比 b 新（只看正式版本号）
  function newer(a, b) {
    const x = parts(a), y = parts(b)
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
    return false
  }
  // 比 last 新、不比 current 新的版本里的全部条目（从新到旧）；没有 last（新安装）就是空的
  function since(list, last, current) {
    if (!last) return []
    return list.filter(v => newer(v.version, last) && !newer(v.version, current)).flatMap(v => v.items)
  }
  // 「新功能」标签要不要亮红点
  const unseen = (list, seen, current) => since(list, seen, current).length > 0
  // 设置页列哪几版：不比 current 新的前 n 个
  const recent = (list, current, n = 5) => list.filter(v => !newer(v.version, current)).slice(0, n)

  const api = { LIST, base, newer, since, unseen, recent }
  root.WhatsNew = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
