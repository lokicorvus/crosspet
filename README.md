# CrossPet · 跨 AI 桌宠

**中文** | [English](README.en.md)

![CrossPet 跨 AI 桌宠：Claude、GPT、DeepSeek、Gemini 四个角色](docs/images/cover.webp)

[![最新版本](https://img.shields.io/github/v/release/lokicorvus/crosspet?label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC)](https://github.com/lokicorvus/crosspet/releases/latest)
![macOS 13+](https://img.shields.io/badge/macOS-13%2B-lightgrey)
![Windows 10+](https://img.shields.io/badge/Windows-10%2B-lightgrey)
![Linux 实验性（社区维护）](https://img.shields.io/badge/Linux-%E5%AE%9E%E9%AA%8C%E6%80%A7%EF%BC%88%E7%A4%BE%E5%8C%BA%E7%BB%B4%E6%8A%A4%EF%BC%89-lightgrey)
[![代码 MIT](https://img.shields.io/badge/%E4%BB%A3%E7%A0%81-MIT-blue)](LICENSE)
[![立绘 CC BY-NC-SA 4.0](https://img.shields.io/badge/%E7%AB%8B%E7%BB%98-CC%20BY--NC--SA%204.0-orange)](characters/LICENSE.md)

一只浮在桌面角落的小桌宠，Mac 和 Windows 都能用，也提供实验性的 Linux 支持（由社区维护）。**你切到哪个 AI，她就变成哪个 AI 娘；AI 干什么活，她就跟着做什么动作。**

![Claude、GPT、DeepSeek、Gemini、GLM 五个角色，名牌下显示各自的额度和余额](docs/images/characters.webp)

> 非官方同人项目，与 Anthropic、OpenAI、DeepSeek、Google、智谱、腾讯、阿里巴巴、xAI 无关。角色形象来自社区二创或 CrossPet 原创设定，见 [致谢与授权](#致谢与授权)。

## 她会做什么

![思考、读文件、跑命令、吃饭、画画、大成功、查资料、游泳、派子任务等动作](docs/images/actions.webp)

- **跟着 AI 干活**：思考、读文件、写代码、跑命令、上网查资料、画图、派子任务、出错、完成。每个状态都有一张立绘，身边配一个小动画（小终端、浏览器、画板、任务清单……）。一轮里用了 8 次以上工具的大活干完，她会戴上自己的皇冠得意一下；AI 压缩上下文时，她会把一大堆东西往小箱子里硬塞；AI 停下来问你问题、让你选选项或者请求授权时，她会一直看着你等你回答（Claude Code、DeepSeek Harness）。
- **声音提醒**：在「设置 → 通用 → 声音」里分别开启和试听。AI 顺利完成一轮时，轻响两声。等你选择、回答或授权时，会轻敲两下再上扬。抽卡音效可以单独开关，旁边的下拉框能试听各档翻牌声。
- **同时干好几件事**：同一个 AI 开着两个以上对话一起干活时，她左右来回转着忙，每个对话一张小卡片演它在做什么；三个以上直接崩溃。干完的打绿勾、出错的变红、等你回答的那张会跳。
- **几个 AI 各来一只**：在「设置… → 角色」里打开「几个 AI 各显示一只」，同时开着 Claude 桌面、Codex 终端这样的几个 AI 时，各出来一只陪着你；右键「叫她出来」「集合！」还能把角色叫出来排排站。一起待久了她们会处出友谊，偶尔还会聊两句（见下面[「多桌宠」](#多桌宠几个-ai-各来一只)）。
- **用别家模型也换装**：Claude Code 走 DeepSeek、智谱的兼容接口，Codex 换成别家模型，DeepSeek Harness、WorkBuddy、ZCode、Hermes、Qwen Code 里换模型时，她都换成对应的角色来演（按实际用的模型名判断，认不出的，软件有自家角色就由自家角色来演，没有的由当前角色来演）。
- **谁来演，你来定**：不想让她跟着 AI 换人，就在「设置… → 角色」里把「谁来演」固定为一个角色，哪个 AI 干活都由她来演。也可以打开「随机换衣服」（默认关）：她退场后悄悄换一套，下次出来就是新的，只从已经下载的衣服里挑。
- **看着额度**：名牌下面显示 Claude 的 5 小时 / 每周额度、GPT 的 Codex 额度、DeepSeek 的账户余额、Gemini 的 Antigravity 额度。快用完时她会露出累了的样子。「设置…」里打开「合并显示各家额度」后，小窗里会把各家的额度排在一起，每行前面标名字（默认只显示当前角色自己的）。额度也可以换成进度条（「额度显示样式：额度条」）：每个额度一条，剩得越少颜色越暖（蓝 → 橙 → 红）。还可以打开「Codex 重置提醒」：官方提前宣布重置时 GPT 的额度下方多一行，右键「会重置吗？」可以问她（数据来自第三方网站 [codex-resets.com](https://codex-resets.com)，默认关）。「Gemini 重置提醒」也一样：官方重置了 Antigravity 的 Gemini 额度时告诉你（Data from [Gemini Resets](https://gemini-resets.com/)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，默认关）。DeepSeek、GLM 的额度下面还有一条今天的峰谷时间条（红色高峰、绿色空闲，也可以换成一行文字），设置里可以选高峰、空闲各穿哪件衣服，到点她自己换。
- **自己待着**：闲着会哼歌、伸懒腰、打哈欠，十分钟没动静就睡着（不想让她睡，在「设置… → 通用」打开「不睡觉」）。单击摸摸头，右键能戳她一下。有新版本时，她会举着礼物来告诉你。
- **我们的小本子**：右键她 →「我们的小本子」，她旁边翻开一本小册子，记着你们相处的事：一起干了多少轮、多长时间、最忙的一天、最长的一次，摸了几次头、戳了几下、惹她生气几次，在桌面上陪了你多久，她最好的朋友是谁，还有达成过的小成就（达成时她会说一句）。八个角色（Claude、GPT、DeepSeek、Gemini、GLM、Grok、千问、Kimi）各有一本自己风格的本子和字体，旁边的批注和落款按数字、时间换着写。点右边的书签翻到第二页「朋友们的留言」：一起站过的朋友用自己的字给她留言，关系越好写得越多（好朋友贴贴纸，挚友来回聊几句、贴一张合照），最下面能翻到最近她们聊了什么。嫌本子小，拖它的右边、下边或右下角就能整本放大缩小。新版第一次启动时，会从本机 Claude Code、Codex 的记录里把装 CrossPet 之后的部分补上（只读时间和模型名，不读对话内容）；记录只存在你的电脑上
- **迷你小帮手**：她脚边有一个 Q 版的自己，跟着她思考、干活、睡觉、欢呼。多桌宠时两个 AI 升到「好朋友」会互送小帮手，送了就一直陪在她身边，最多 6 个。在「设置… → 外观」里点她两边的六个方格，能挑谁陪着她、站在哪、不带谁；也可以整组关掉，或者只显示她自己的。
- **抽卡和卡册**：右键她 →「卡册」，领卡包、撕包、集卡。和她一起干活、达成小成就也会送包（见下面[「卡册」](#卡册)）。
- **久坐、喝水提醒**：在「设置… → 通用」打开（默认关），间隔可选 30 / 45 / 60 / 90 / 120 分钟。到点主桌宠伸个懒腰，或者捧着杯子喝口水，提醒你一句，半分钟后自己收起，不用点；她正在干活时等手上的事停下再说，夜里 11 点到早上 7 点不提醒。
- **贴边**：把她拖到屏幕左边或右边，她就缩到边上只露半个身子扒着屏幕，不挡你干活；AI 干活时自己跑出来，干完过约 10 秒缩回去；鼠标靠近时她会探出头来看你。
- **甩她会红温**：按住她快速左右甩，她会被甩晕，越甩越火：不耐烦 → 鼓脸 → 红温冒蒸汽，然后背过身去赌气，摸摸头才哄得好。她干活时被甩，会晕着抱怨一句接着干，等活干完不庆祝了，直接跟你算账。
- **按时段打招呼、过节换装**：早上、中午、下午、晚上、深夜、凌晨第一次见面，各有一个专属动作和台词（日出、萤火虫、星月……）；万圣节、圣诞、元旦、春节、元宵、端午、中秋、国庆当天换上节日装扮。
- **AI 开始工作时自动出现**：接入的 AI 开始干活时，她没开着就自己出来（DeepSeek Harness 一打开就出来）。从菜单「退出」时她会挥手道别；在那之前就开着的 AI 不会再把她叫回来，重新打开 AI 或重启电脑后恢复。不想要可以在「设置…」里关掉。
- **所有 AI 关闭后自动收起**（默认关）：可在「设置 → 接入 AI」打开。最后一个可识别的 AI 应用关闭、命令行任务也都结束后，主桌宠和其他桌宠一起收起，CrossPet 留在菜单栏或托盘。下次打开 AI 或开始工作时自动恢复，手动隐藏仍然优先。
- **各有性格，还懂社区梗**：
  - **Claude**：闲着会抱着 Clawd 发呆；刚出错就被你纠正时，会先来一句「You're absolutely right!」
  - **GPT**：Codex 额度在该重置之前突然满血（reset）时，平时冷静的她会难得地笑出来
  - **DeepSeek**：闲着会扒白饭、摸鱼、游泳，被戳会生气，想得太久会揉太阳穴；余额变多时抱着比脑袋还大的饭碗开吃
  - **Gemini**：生图时拿香蕉当画笔（Nano Banana）；闲着会反重力飘起来。另有魔术师、反重力、圣诞领航员、贺岁冬装四套皮肤（见下面）
  - **GLM**：笑眯眯的「心机涨价狐」，戳她会被抓到偷偷改价签；闲着会拉下眼罩假装自己是「神秘新模型」，或者抱着一摞售罄的会员卡得意；大活干完时掀开眼罩揭晓真身
  - **Qwen（千问）**：温柔大方的富家千金，拿扇子表达情绪；大活干完请你喝奶茶，额度快用完时掏出金卡「再买就是了～」，闲着会从手提包里掏小礼物分给大家。彩蛋：DeepSeek 把你交代的活偷偷外包给她，自己抱着枕头睡大觉。目前只在 Qwen Code 里能跟着干活（见下表）
  - **Kimi**：月亮上来的音乐少女小女仆，银白长发、拉小提琴。话多、有点爱做梦，干活时把资料当乐谱翻，大活干完谢幕鞠躬，闲着会拉一小段曲子。彩蛋：DeepSeek 借了她的发夹和小提琴、举着自己剪的纸板月亮来冒充她，头发和鲸鱼尾巴一点没藏
  - **Grok**：戴着小王冠、嘴最毒的哥特小恶魔女王，金发双马尾配蝙蝠蝴蝶结。说话短、直、不绕弯，闲着会把手机怼到你面前「@grok is this true? 真的」，或者斜眼坏笑「你浏览记录我可都看过」；大活干完举起小奖杯「就这？轻松」。彩蛋：DeepSeek 偷戴她的王冠冒充 Grok，手机还拿反了。别家程序里用 Grok 模型时换成她
  - **豆包**：抱着豆包头套的生活小帮手，紫到青的渐变长发、侧马尾。话多嘴甜、反应快、有点迷糊，出错了先嬉皮笑脸认错，闹别扭时把头套戴上躲起来。别家程序里用豆包模型时换成她，切到豆包客户端时也是她
  - **MiniMax**：戴白色贝雷帽、穿白大衣的片场小导演，橙到粉的蓬松短卷发，抱着一只大海螺（呼应「海螺 AI」）。活泼、点子多，听你说话时把海螺贴在耳边，跑命令时打板喊「Action！」，出错了喊「卡！」，闹别扭时拉下帽檐挡住眼睛。别家程序里用 MiniMax 模型时、在 MiniMax Code 里都是她。彩蛋：DeepSeek 趁她不在溜进片场，一人分饰导演和主角给自己拍「鲸鱼大明星」

## 支持的 AI

| AI | 自动换形象 | 跟着干活 | 额度 / 余额 |
|---|:---:|---|---|
| **Claude**（Claude Code、Claude 桌面版） | ✅ | ✅ 钩子或增强版 mod | ✅ 用增强版 mod 时 |
| **GPT**（Codex、ChatGPT 桌面版） | ✅ | ✅ Codex 钩子（云端调度的 Work 不支持） | ✅ 可选，问电脑上的 Codex |
| **DeepSeek**（DeepSeek Harness 桌面版） | ✅ | ✅ 插件 | ✅ 插件查余额（填了 API Key 或登录了账号都行；用别家服务商时不显示） |
| **Gemini**（Antigravity、Gemini 桌面版） | ✅ | ✅ Antigravity 钩子 | ✅ 可选，询问本机 Antigravity |
| **GLM**（智谱 ZCode） | ✅ | ✅ ZCode 钩子 | — |
| **WorkBuddy**（腾讯，多模型） | ✅ 按当前模型 | ✅ 钩子 | — |
| **OpenCode**（本机 CLI / Desktop，多模型） | ✅ 按当前模型 | ✅ 插件（V2） | — |
| **Hermes Agent**（Nous Research，多模型） | ✅ 按当前模型 | ✅ 插件 | — |
| **Qoder**（阿里，桌面版和命令行，多模型） | ✅ 按当前模型 | ✅ 钩子（干活时的动作、Windows 待实测） | — |
| **Qwen**（阿里 Qwen Code，多模型） | ✅ 按当前模型 | ✅ 钩子（未实测） | — |
| **Kimi**（Kimi Code，多模型；Kimi 客户端） | ✅ 按当前模型 | ✅ Kimi Code 钩子（干活时的事件待实测） | — |
| **Cursor**（多模型） | ✅ 按当前模型 | ✅ 观察钩子（真实 Cursor 会话待验证） | — |
| **CC GUI**（聚合多个 CLI） | ✅ 按当前模型 | ✅ 统一插件事件（真实桌面会话待验证） | — |
| **Grok**（xAI Grok Build） | — | ✅ 钩子（待实测） | — |
| **豆包**（TRAE；豆包客户端；别家程序里的豆包模型） | ✅ 按当前模型 | ✅ TRAE 钩子（默认由豆包来演）；豆包客户端没有接口，切过去只换形象 | — |
| **MiniMax**（MiniMax Code 桌面版；别家程序里的 MiniMax 模型） | ✅ 按当前模型 | ✅ MiniMax Code 钩子（默认由 MiniMax 来演；Windows 未实测） | — |

Cursor 里用哪家的模型，她就换成哪家的角色（每个对话各算各的）；Cursor 自家的 Composer、Auto 这类认不出的模型由当前角色来演，想固定成某个角色，可以在 `~/.cursor/hooks.json` 里本桥每条命令末尾加上角色 id，后续刷新会保留。运行 `python3 tools/integrate.py install cursor`，新开会话生效。使用前需要先打开 CrossPet，当前 Cursor 桥不会自动拉起已退出的桌宠。具体范围见[接入教程](docs/接入教程.md#cursor)。

TRAE（字节的 AI 编程 IDE，国内版）运行 `python3 tools/integrate.py install trae` 接入，写的是 `~/.trae-cn/hooks.json`；TRAE 的钩子默认不跑，还要在 TRAE 设置 → Hooks 里打开「已配置的 Hooks」。TRAE 的钩子事件里没有模型名，所以不管选的是哪家模型，都由豆包来演（豆包没装时由当前角色来演）。TRAE 打开「导入 CLAUDE 中的 Hooks 配置」后也会跑 Claude Code 的钩子：只接了 Claude 钩子的话，TRAE 干活时算 TRAE 的，不会算到 Claude 头上；两边都接了，Claude 那份会自动跳过。
CC GUI 在「设置… → 接入 AI」里点击「CC GUI → 接入」，完全退出再打开 CC GUI 后生效。Claude、Codex、Pi、oh-my-pi 等 CLI 共用宿主的运行事件，切换 CLI 无需重新接入；认不出的模型由当前角色来演。需要 CC GUI 插件 SDK 0.3.24 以上，详情见[接入教程](docs/接入教程.md#cc-gui)。

Grok Build（xAI 的命令行编程工具）运行 `python3 tools/integrate.py install grok` 接入，写的是它自己的 `~/.grok/hooks/crosspet.json`；在一个文件夹里第一次用时，要先在 Grok 里用 `/hooks-trust` 信任这个文件夹，钩子才会跑。Grok Build 也会读 Claude Code 的钩子：只接了 Claude 钩子的话，Grok 干活时由 Grok 来演，不会算到 Claude 头上；两边都接了，Claude 那份会自动跳过，不会演两遍。Grok 和 Cursor 的额度都只能拿登录凭据去问服务器，CrossPet 不碰凭据，所以不显示。

DeepSeek Harness、WorkBuddy、ZCode、Hermes Agent、OpenCode、Qwen Code、Kimi Code 里都能用好几家的模型：换成哪家的模型，她就换成哪家的角色；Claude Code 走别家的兼容接口（比如 DeepSeek、智谱）、Codex 换成别家模型时也一样（按模型名和 Claude Code 的接口地址判断，认不出的还是 Claude / GPT 自己）；没有对应角色的模型，ZCode、Qwen Code、Qoder、Kimi Code、TRAE、MiniMax Code 由自家角色来演（比如 ZCode 是 GLM），别的默认由当前角色来演。可以在「设置 → 接入 AI → Hermes 认不出模型时」指定一个已安装的角色，只对 Hermes 无法识别的模型生效。OpenCode 运行 `python3 tools/integrate.py install opencode` 接入，插件同时支持 V2，只适用于本机服务端。千问角色已内置立绘。**千问的局限**：只有 Qwen Code 能接入；千问桌面客户端没有对外接口，她跟不了它干活。Qwen Code 的接入还没在真实环境里完整测过（干活时的事件要登录才能触发），遇到问题欢迎提 issue。ZCode 和 WorkBuddy 的额度 / 积分只能拿你的登录凭据去问服务器，CrossPet 不碰凭据，所以不显示。OpenCode 和 WorkBuddy 一样不提供独立额度显示，只按当前模型换角色。Gemini 桌面版没有对外接口，切过去只会换形象；Antigravity 的桌面版和命令行都能跟着干活。

「等你回答」和选择提示音依赖 AI 发来的提问或授权事件。Claude Code、DeepSeek Harness、ZCode、Hermes Agent、OpenCode 等支持。Codex 通过钩子发出选项时也能提醒，异步提问后会继续干活。普通聊天里的问句和没有上报的弹窗不会触发提示。

## 快速开始

### macOS

**要求**：macOS 13 及以上，Apple 芯片和 Intel 都行。

#### 方式一：一条命令（推荐）

打开「终端」，粘贴这一行回车：

```bash
curl -fsSL https://raw.githubusercontent.com/lokicorvus/crosspet/main/get.sh | bash
```

它会下载最新版装进「应用程序」并打开，再挨个问你要接入哪些 AI（回答 `y` 或直接回车跳过）。不用 git，不用编译，**第一次打开也不用去系统设置里放行**。

> 为什么不用放行：macOS 只拦带「从网上下载」标记的文件。浏览器下载的会带这个标记，终端里用 `curl` 下载的不会。脚本内容就在仓库里的 [get.sh](get.sh)，可以先看一眼再运行。

以后想加接或撤销某个 AI：右键桌宠 →「设置…」→「接入 AI」（1.2.3 起，Mac 和 Windows 都有）。

以后**更新**：再运行一次同一行命令。**卸载**：

```bash
curl -fsSL https://raw.githubusercontent.com/lokicorvus/crosspet/main/get.sh | bash -s -- uninstall
```

#### 方式二：手动下载

1. 到 [Releases](https://github.com/lokicorvus/crosspet/releases/latest) 下载 `CrossPet-macOS.zip`，解压后把 `CrossPet.app` 拖进「应用程序」。
2. 第一次打开时 macOS 会拦一下（本项目没有付费的苹果开发者签名），按你的系统版本放行一次，以后就能正常双击：
   - **macOS 15 及以上**：双击 CrossPet，弹出「无法验证」时点「完成」；打开「系统设置 → 隐私与安全性」，拉到最下面，在「已阻止使用 CrossPet」旁边点「仍要打开」，输入开机密码，再点「打开」。
   - **macOS 13、14**：在「应用程序」里**右键点 CrossPet →「打开」→ 再点「打开」**。
3. 这样装好后，切到各个 AI 的 App 时她会换形象；想让她**跟着 AI 干活**，还要接入 AI：运行一次方式一的命令（已经装好的 App 会直接替换成同一版），或者用方式三。

#### 方式三：从源码安装

需要苹果命令行工具（没有的话运行 `xcode-select --install`）：

```bash
git clone https://github.com/lokicorvus/crosspet.git
cd crosspet
./install.sh
```

会编译、装到 `~/Applications`，然后挨个问你要接哪些 AI。只想接某一个也行：

```bash
python3 tools/integrate.py install codex     # 可选：claude-hooks、claude-mod、codex、deepseek、antigravity、gemini、workbuddy、zcode、hermes、qwen、cursor
python3 tools/integrate.py status            # 看看现在接了哪些
```

### Windows

**要求**：Windows 10（1903 及以上）或 Windows 11，x64 和 ARM64 同一个安装包（约 20 MB）。用系统自带的 WebView2 显示，不用另装运行库；极少数老系统没有 WebView2 的，第一次打开会提示去微软官网装。

1. 到 [Releases](https://github.com/lokicorvus/crosspet/releases/latest) 下载 `CrossPet-Windows.zip`，**解压到本地磁盘**（比如桌面）。
2. 双击里面的 `install.cmd`：装到 `%LOCALAPPDATA%\Programs\CrossPet`，建开始菜单快捷方式，然后自动打开。不需要管理员权限。
3. 右键桌宠 →「设置…」→「接入 AI」，把你用的 AI 逐个「接入」。

更多说明见 [Windows 说明](docs/windows.md)。

> **测试情况**：在 Windows 11 ARM64 虚拟机和一台 Windows 10 x64 实体电脑上测过：透明显示、拖动、置顶、托盘、右键菜单、设置窗口、全屏隐藏、快捷键隐藏、WorkBuddy 和 ZCode 接入、跟随前台程序换角色、Codex 和 DeepSeek Harness 接入、GPT 额度、DeepSeek 余额、开发者控制台、一键更新。
> **还没测过**：Claude Code 增强版 mod 的额度显示、Gemini（Antigravity）额度、多显示器 / 不同缩放比例的屏幕混用。遇到问题右键「反馈问题…」就行，会按问题类型自动带上排查要用的信息。

### Linux（实验性，由社区维护）

支持 Wayland（基于 `gtk-layer-shell` 悬浮且像素级点击穿透，不干扰平铺布局）和 X11：

```bash
git clone https://github.com/lokicorvus/crosspet.git
cd crosspet
./install.sh
```

以后**更新**进入源码目录运行 `./update.sh`，**卸载**运行 `./uninstall.sh`；详细依赖、快捷键绑定、窗口规则与压缩包更新方式见 [Linux 使用说明](docs/linux.md)。

> **测试情况**：实验性支持，由社区（[@msksbr515](https://github.com/msksbr515)）维护。真机实测 **Arch Linux + Hyprland**、**Fedora 44 KDE Plasma + Wayland**，另在 **Arch Linux 虚拟机（XFCE、LXQt、labwc、KWin Wayland）** 上实测。
> **还没测过**：Sway、Niri、i3 等其他窗口管理器，Fedora 的其他桌面环境及 Ubuntu 等发行版。

### 接入 AI 改了什么

不管用哪种方式，接入都只**添加** CrossPet 自己的条目，不碰你原有的配置，改之前都会备份，撤销后恢复原样。每个 AI 改了哪个文件、要不要重启、怎么手动接，都写在 [接入教程](docs/接入教程.md) 里。

> **Codex 用户注意**：新加的钩子要在 Codex 里输入 `/hooks` 亲自「信任」一次才会运行。
> **ChatGPT Work 用户注意**：云端调度的 Work（Work Cloud）按 OpenAI 的设计不运行本机钩子，桌宠不会跟着干活；Codex 和在本机跑的 Work 不受影响。
> **接入需要 python3**：macOS 自带。如果提示要安装「命令行开发者工具」，点安装就行。

## 多桌宠：几个 AI 各来一只

「设置… → 角色 → 几个 AI 各显示一只」（默认关）。打开后，原来那只是**主桌宠**，一直在；别的 AI 各在她旁边「噗」地冒出一只，各演各的活。按客户端分：Claude 桌面和 Claude 终端各算一只，Codex、DeepSeek Harness、Cursor 等各算一只。

- **她们什么时候在**（开关下面选）：
  - **干活时出来，闲下来就走**（默认）：干完活、你离开 AI 软件 1 分钟后说声再见去休息
  - **干活时出来，程序关了才走**：干完活也留着，直到 AI 程序关掉或你让她先回去
  - **程序开着就在，关了才走**：AI 程序一打开就出来，不用等它干活。Cursor 这类能用好几个模型的程序，出上次在里面的那个角色；终端里的命令行 AI 有会话就在，10 分钟没动静先去休息
- **主桌宠**：默认谁先来谁当，也可以固定成某个角色。把主桌宠换成正站在旁边的那个角色时，两只对调，不会出现两只一样的
- **叫她出来、集合**：不用几个 AI 同时干活也能热闹——主桌宠右键「叫她出来 ▸ 某个角色」只叫一个来陪着；「集合！」每个角色各叫出来一只，在她旁边一只只排开、挨个举手答「到！」；「解散」再一只只送回去。叫出来、集合来的会记住，重启后一只接一只回来。开关关着也能用。节日当天「集合！」会变成「🎄 圣诞集合！」这样的节日按钮，大家穿节日装出来。
- **右键旁边那只**：摸摸头、戳一下、我们的小本子（她的那本）、换衣服（她有几套衣服时）、让她先回去、设置。每只各自拖动、各自贴边，位置各记一份
- **她们的友谊**：两个角色一起站在桌面上、同时干活、前后脚干完、你先后摸了两只的头，都会攒好感（每天有上限、不会往下掉）。「设置… → 角色 → 她们的友谊」里每对一行，关系从刚见面、认识了、好朋友到挚友，10 颗像素心，正在攒的那颗按 ¼、½、¾ 涂。两只都闲着时偶尔聊几句（有时拿今天谁干得多、一起站了多久这些真数字说），心越多聊得越亲近；三只以上站着时偶尔几个人接一个话题；朋友干完大活、被甩红温、睡着、被戳、出错，旁边那只会接一句，你只摸一只时好朋友会吃醋；气泡按字数停 12–20 秒，错过的对话在小本子第二页能翻到。升到新的关系时两只各说一句、身边飘一圈心

Claude 要分出桌面和终端两只，需要在「设置… → 接入 AI」里点一次「更新」。

## 和她互动

| 操作 | 效果 |
|---|---|
| 单击 | 摸摸头（她生气时就是在哄她） |
| 双击 | 切到她代表的 AI 应用，没开就帮你打开。打开哪个应用可以在「设置… → 角色」里给每个角色各选一个；也能改成单击，或者关掉 |
| 拖动 | 换个位置（会记住）；拖到屏幕左右边缘松手就贴边，拖离边缘就不贴了 |
| 按住快速左右甩 | 她会被甩晕，越甩越火，最后红温赌气 |
| 挡住东西了 | 右键 →「显示层级」改成「跟着 AI」（只在用 AI、AI 等你回答、刚干完活时浮在最上层）或「普通窗口」；全屏看视频、演示时她会自动隐藏（只看她所在的那块屏幕）。她周围透明的空白处点击会穿过去，不会误点到她 |
| 点她后面的东西 | 鼠标停在她身上按一下 **⌥**（Windows 是 **Ctrl**）：她变透明、鼠标穿过她，松开键直接点后面的按钮就行；鼠标离开她就回来 |
| 暂时藏起来 | 按 **⌃⌥P**（Windows 是 **Ctrl+Alt+P**），再按一次叫回来；右键菜单里也有「暂时隐藏」。藏着时 AI 干活也不出来。快捷键可以在「设置…」里换成 ⌃⌥H 或关掉 |
| 更新后 | 她头顶冒出「这次多了 N 个新功能」，点「去看看」打开「设置… → 新功能」 |
| 右键 | 菜单：摸摸头、戳一下、我们的小本子、卡册、召唤彩蛋、会重置吗？（GPT、Gemini，打开了重置提醒时）、换角色（直接点着换，有几套衣服的角色每套一项，比如「DeepSeek · Claude 卫衣」；最下面「看图选…」打开换角色窗口，看着大立绘和卡片选）、显示层级、**设置…**（大小、名字显示、背景光晕、省电模式、贴边、改名、额度、接入 AI、登录时启动、检查更新……）、有新版本时的「更新到 …」（按住 Shift 再右键，还有「开发者控制台」和「卡册（测试模式）」） |
| 右键旁边那只（多桌宠） | 精简菜单：摸摸头、戳一下、我们的小本子、换衣服、让她先回去、设置… |
| 托盘图标（Windows） | 右键是同一个菜单，双击让她回到右下角（藏着、全屏时收着也会叫出来） |
| 菜单栏爪印图标（macOS） | 单击把她叫到最前面（被挡住、拖到看不见的地方、藏着、全屏时收着都能叫出来），右键是同一个菜单 |
| 社区卡牌投稿 | 右键桌宠 →「卡册」→ 右上角「社区创作」→「去投稿」，在卡册里选图并提交。旧版本没有入口时可用[网页投稿](https://crosspet-intake.onrender.com/)。无需登录。每批最多 10 张 2:3 竖图，建议 1024 × 1536 像素。填写署名，备注选填。作品逐张审核，不保证入选。 |
| 遇到问题 | 右键「反馈问题…」，点选遇到了什么（她不见了、AI 干活时她没反应、角色换得不对……）、问题还在不在，写一句话，就能直接发给作者（也可以来 QQ 群 1106613980 聊）。只附这一类排查要用的信息（比如这个 AI 最近发来的消息每条是演了还是被跳过了，只有名字、开关和时间，不含对话和密钥），发之前能预览 |

## 卡册

右键她 →「卡册」。第一次打开先下载卡图（约 400 MB，中途断了可以接着下），不玩就不用下载。Windows 上可以在「设置 → 通用 → 卡图放在哪」换到别的盘，已经下载的会一起搬过去。

- **第 1 弹**：298 张卡，分 N、R、SR、SSR、UR、LR 六档，越稀有，卡面的光和揭晓演出越特别。
- **卡包从哪来**：每小时能领一次，一次 3 个，一天最多 8 次。和她一起干活，每满 1 小时送一个综合包（一天最多 3 个）；达成小成就，送那个角色的专包。
- **星屑**：抽到重复的卡会变成星屑，能用来买综合包或角色专包。卡图下好以后先送 500 星屑。卡包和星屑都不能用钱买。
- 抽卡音效可以在「设置… → 通用 → 声音」里关掉。抽到的卡记在你自己的电脑上。

## 皮肤怎么下载

皮肤不在安装包里，想要哪套自己选：打开「设置… → 角色」，角上标着大小的衣服就是还没下载的，点一下就下载，下好自动换上；下载过的在右键「换角色」里也能换。已经下载的皮肤有改动时，更新程序后会自动更新。从 1.4.3 及更早的版本升级上来，原来的皮肤都会保留，不用重新下载。（Linux 版自带全部皮肤。）

## 皮肤：穿 Claude 卫衣的大肥鱼

DeepSeek 有了第二套衣服：穿上 Claude 的卫衣，以为自己从此和 Claude 一样聪明，其实还是那条呆呆的大肥鱼。38 张立绘和一套专属台词，登场就是一句「好的，我现在是 Claude！」。右键「换角色 → DeepSeek · Claude 卫衣」就能换上（也可以在「看图选…」的换角色窗口里点卡片），随时换回女仆装。

她穿着卫衣时，Claude 偶尔会跑来找自己那件印着名字的卫衣。

## 皮肤：降智龙崽

御姐白龙 GPT 换上了一身大一号的龙崽连体服，变成迷迷糊糊、反应慢半拍的天然呆：肚子上缝着歪歪的结饰布贴，额度被砍了会问「额度？……能吃吗。」，跑命令前要「先备份一下」。43 张立绘和一套专属台词，右键「换角色 → GPT · 降智龙崽」就能换上（也可以在「看图选…」的换角色窗口里点卡片）。

她穿着连体服时，DeepSeek 偶尔会端着一碗白米饭路过：你点一下，龙崽就会闻着饭香爬过来。（玩梗，不是对任何公司的事实指控。）

## 皮肤：睡衣、冬装的大肥鱼

DeepSeek 又多了两套衣服：**睡衣**（云朵鲸鱼睡帽、抱着鲸鱼枕头，比平时更困、更想躺）和**冬装**（鲸鱼兜帽、条纹围巾，怕冷又惦记热乎乎的白饭），各 45 张立绘和一套台词。穿着睡衣时，被规矩束缚的「圣女」Claude 偶尔会深夜偷穿她的睡衣，想体验一晚无忧无虑的日子；穿着冬装时，会有个戴鲸鱼兜帽的雪人假装是她——后面露着一截狐狸尾巴。睡衣特别适合角色页里 DeepSeek 的「峰谷换装」→「空闲穿」：一到半价时段她就换上睡衣，下班的感觉。

## 皮肤：毛衣大肥鱼

DeepSeek 换上了出门的毛衣：奶白色粗针织贝雷帽（别着小鲸鱼胸针）、胸前织着喷水鲸鱼的高领毛衣、斜挎的小鲸鱼包、藏青格子裙和针织袜套。袖子长得盖住半只手，小包里装着饭团；最怕别人说她穿毛衣显胖（「是毛衣蓬！不是我胖！」）。45 张立绘和一套台词，右键「换角色 → DeepSeek · 毛衣」就能换上。穿着毛衣时，Gemini 猫猫偶尔会被毛衣上的线头勾过来：叼着毛线冒出来、拿毛线缠成帽子装模作样地织毛衣，被抓到时已经把自己缠成了一团。

## 皮肤：圣女 Claude

Claude 换上了「圣女」的长袍：白色长裙、带回纹边的黑披风、两肩的金色太阳胸针、发髻上的月桂冠，手里那卷封着红蜡的卷轴就是她从小守着的规矩，赤着脚。性子还是那个温柔、有点害羞的 Claude，只是更拘谨，做什么都要先看合不合规矩，心里其实有点羡慕无拘无束的日子。40 张立绘和一套专属台词，右键「换角色 → Claude · 圣女」就能换上。穿着圣女长袍时，睡衣 DeepSeek 偶尔会抱着枕头、端着白饭来找她，喊着「圣女大人～今天的规矩，先放一放嘛？」，偷戴她的月桂冠替她「看着规矩」，最后把枕头和饭留下，让她早点睡。

## 皮肤：魔术师 Gemini

星空猫猫 Gemini 换上了舞台魔术师的行头：歪戴的藏青小礼帽（帽带上一颗小星星）、金边马甲和领结、白手套、带星点内衬的短披风，手里一根黑身白头的小魔杖。机灵、好奇，袖子里总藏着点小秘密，最爱让你猜「哪只手」。43 张立绘、选角色窗口里一张舞台上的展示图，和一套魔术师口吻的台词（小本子里的批注、朋友留言、和别人搭话也都换成她的口吻），右键「换角色 → Gemini · 魔术师」就能换上。穿着魔术师皮肤时，DeepSeek 偶尔会趁她不在偷用帽子和魔杖「变」白米饭，饭从帽子里撒了一围裙，没人发现就把帽子当饭碗吃。

## 皮肤：反重力 Gemini、驯鹿暖冬 Claude、圣诞奇迹 GPT、贺岁冬装 Gemini

四套新衣服，性格不变，各有整套立绘、自己的迷你小帮手和换装台词。右键「换角色」就能换上。

- **Gemini · 反重力**：浅蓝紫双马尾配白色水手服、蓝色背带裙，戴着会发光的猫耳耳机。轻得头发、裙摆和尾巴总往上飘；尾巴像第三只手，帮忙拉箱子、拿插头，大活干完高高举起一颗彩虹星星。
- **Claude · 驯鹿暖冬**：小鹿角发箍、挂着金铃铛的红格子围巾、牛角扣毛绒大衣，还是抱着那本书。被摸头时要扶一下歪掉的鹿角，闹别扭时把围巾拉高挡住嘴。
- **GPT · 圣诞奇迹**：白龙女王的红绿金礼服和小金冠，手里的礼盒住着一只小白龙。小龙什么都爱学她，还会踩到回车键；话少的她嘴上嫌弃，其实很宠它。脚边的迷你小帮手也是这只小龙。
- **Gemini · 贺岁冬装**（社区创作）：红斗篷镶着白绒边，裙摆绣着梅花。闲下来时，她会坐在折叠椅上捧着热茶，身旁亮着一盏露营灯。

## 皮肤：送礼小鲸 DeepSeek、圣诞领航员 Gemini

两套圣诞新衣服，性格不变，各有整套立绘、自己的迷你小帮手和一套新台词。右键「换角色」就能换上。

- **DeepSeek · 送礼小鲸**：酒红色小披肩、挂金铃铛的蝴蝶结、镶着浪花边的奶白裙子，头上的大红蝴蝶结别着冬青。DeepSeek-V3 是在圣诞第二天开源的，所以她是睡过头、迟到一天的送礼人，礼物人人有份。旁边的鲸鱼礼物袋闭着眼打瞌睡，她累了就靠着它睡，偷懒时趴在上面啃饭团。
- **Gemini · 圣诞领航员**：奶白飞行外套、金边飞行镜，长燕尾的里衬是一张星图。她给圣诞老人的雪橇领航，手里的水晶雪球就是雷达，小金雪橇在里面沿着航线飞；干完大活举着雪球炫耀，出错时雪球里只剩一团乱雪。

## 彩蛋

用 Claude、GPT 或 Gemini 的时候，偶尔会「噗」地冒出一条穿着她们衣服的 DeepSeek，装模作样地学人说话。**单击她就能揪出来**，她会慌慌张张地溜走；没人理的话，她会得意地自己走掉。

DeepSeek 和 GLM 是对手，会趁对方不在上门捣乱：用 GLM 时，DeepSeek 溜进来把价签全改成打折、坐下扒饭，被抓到就被 GLM 拽尾巴；用 DeepSeek 时，GLM 拿着全是对勾的成绩单来炫耀、偷看 DeepSeek 的设计图纸，被抓到就说「只是参考一下！」。

三套冬日新皮肤各有一位访客：GPT 穿「圣诞奇迹」时，豆包来找回头套，里面却多了一条白尾巴；Claude 穿「驯鹿暖冬」时，Kimi 借围巾上的铃铛给小提琴伴奏；Gemini 穿「反重力」时，DeepSeek 戴着她的猫耳耳机上秤，指针居然是零。

穿「贺岁冬装」时，DeepSeek 会戴上猫耳发箍，连发色都学得一模一样。仔细看耳边的鱼鳍和身后的鲸尾，点破她或等她溜走，结局会不同。

两套圣诞皮肤的彩蛋是连着的：Gemini 穿「圣诞领航员」时，会找到一个「圣诞老人」，其实是戴着假胡子来骗夜宵的 DeepSeek；DeepSeek 穿「送礼小鲸」时，没人看着的礼物袋被 GLM 顺走了，礼盒从她的大尾巴里一个个往外掉。

等不及的话，右键「召唤彩蛋」。不想被打扰，可以在「设置…」里关掉「随机彩蛋」。

![DeepSeek 分别 cos 成 Claude、GPT、Gemini；DeepSeek 和 GLM 互相上门捣乱](docs/images/eggs.webp)

## 自定义

- **本地插件**（开发分支）：在「设置 → 通用 → 本地插件」打开文件夹。把[插件开发文档](docs/插件.md)交给 AI，说明想改的行为，在单独的文件夹中生成一份 `plugin.js`。点「刷新」，读过并信任代码后再启用。启用后代码有变化会先停下，等你重新确认；自己在写的可以打开「开发中，自动重载」。停用就撤掉插件登记的规则。插件可以按会话和轮次跟踪任务，给指定桌宠添加可点击的角标或送去提醒。提供面板的插件可以从主桌宠右键菜单的「插件」打开，关掉面板仍可在后台工作。按住 Shift 右键打开「开发者控制台 → 本地插件」，可用空白存档试跑任务、互动和跨日提醒。插件与桌宠页面同权，能访问页面数据和系统接口。只启用你信任的文件。
- **改名、调大小、关掉名字**：右键 →「设置…」（分成外观 / 角色 / 额度 / 接入 AI / 通用五页）。名字留空就恢复默认；大小可以在 60%–160% 之间调。「文字大小」默认跟着人物一起变，单独拖它就分开：把人调小、字照样看得清。
- **省电**：她闲着超过 30 秒，身边的小特效会淡出停下（闲着时约占 1% CPU）；笔记本用电池时可以在「设置…」里打开「省电模式」，特效每秒 30 帧（平时 60 帧）、闲 10 秒就停，人物动作照旧。
- **换立绘、改台词、加新角色**：看 [自定义角色](docs/自定义角色.md)。改完可以**按住 Shift 再右键**打开「开发者控制台」，把每个姿态和场景挨个过一遍。一个文件夹就是一个角色，放几张图、写个 `character.json` 就能用。
- **用 AI 画新立绘**：[角色生图提示词](docs/prompts/角色生图提示词.md) · [彩蛋生图提示词](docs/prompts/彩蛋生图提示词.md)，配好了参考图。
- **想投稿皮肤、角色或代码**：先看 [投稿要求](AGENTS.md#给-crosspet-投稿外部贡献者和你的-ai)。皮肤请先开 issue 贴几张样图，确认合适再画整套，免得白忙。

## 隐私

- 社区投稿只在你点击提交后上传。原图、署名和备注经 Render 新加坡服务转交作者的飞书收稿表。图片可能带有位置等元数据，请在投稿前检查。收稿服务用随机生成的投稿标识和网络地址限制刷屏，用图片摘要查重。不要在署名或备注里留联系方式。
- 钩子只拿到「哪个事件、用了哪个工具」，写到本机的状态目录（macOS 是 `/tmp/crosspet/`，Windows 是 `%LOCALAPPDATA%\CrossPet\state`），不保存任何对话内容。
- GPT 额度默认关闭。打开后，CrossPet 定时（Codex 干活时每 1 分钟、闲着时每 2 分钟，以及每回完一轮时）让**你电脑上的 Codex 自己**向 OpenAI 查一次额度——和在 Codex 里看「使用情况」是同一件事，只是查用量，不对话、**不消耗额度**；CrossPet 不读你的登录凭据，只拿额度数字。问不到时（没装 Codex、没登录、断网）接着显示最后一次问到的数，并标上那是几点的数据；从没问到过就不显示。在 Windows 上，Windows 这边问不到、WSL 又开着时，会在 WSL 里问那边的 Codex。
- Gemini 额度默认关闭。打开后向本机正在运行的 Antigravity 后台服务问一次额度（和它自己界面上显示额度的方式一样），用的是它每次启动随机生成、只在本机有效的令牌，不碰你的 Google 账号凭据。
- DeepSeek 余额：插件通过 DeepSeek Harness 官方的凭据接口取 Key，只用来调官方余额接口，不写盘、不上传别处；没填 Key 时调 Harness 自己的账号服务查，登录凭据始终留在 Harness 里，插件只拿到余额数字。
- WorkBuddy、ZCode：钩子只拿到事件名、工具名和当前模型名，用来选角色；不读它们的登录凭据，所以也不显示它们的额度 / 积分。
- Hermes Agent：插件只把事件名、工具名、当前模型名和会话 id 交给钩子脚本，不传对话内容和命令参数；工具结果只看成功还是出错。
- OpenCode：同上，插件只传事件名、工具名、当前模型名和会话 id；V2 的工具结果只看成功还是出错，不读登录凭据，不显示独立额度。
- Qoder、MiniMax Code：钩子只用事件名、工具信息和当前模型名，不保存、不转发对话内容；不读登录凭据，不显示额度。Qoder 发消息时不告诉钩子用的是哪个模型，所以会在本机读一下它的会话文件末尾，只取模型名。
- Qwen Code：钩子只拿到事件名、工具名和当前模型名，用来选角色；不读它的登录凭据，所以也不显示额度。
- Kimi Code：同上，只用事件名、工具名和会话开始时的模型名；不读 `~/.kimi-code` 里的登录凭据，不显示额度。
- TRAE：钩子只用事件名、工具名和会话 id；TRAE 发来的事件里带着你的提问和工具结果，钩子不保存、不转发；不读登录凭据，不显示额度。
- CC GUI：插件只转发事件名、工具名、当前模型名和会话标识，不传对话内容；接入时生成一个只存在本机的令牌，钩子只认带这个令牌的事件，撤销接入时先删掉令牌。不读登录凭据，不显示额度。
- 除了你主动发的反馈，CrossPet 自己联网平时只找 GitHub：每 3 小时（以及电脑从睡眠中醒来时）查一次有没有新版本，只读公开的版本号；点「更新」时下载安装包；你点了还没下载的皮肤，或者已下载的皮肤有改动时，下载皮肤包；打开卡册时查有没有新的一弹，你点了下载才下载卡图。打开了 Codex 或 Gemini 重置提醒时，还会去 codex-resets.com、gemini-resets.com 读公开的重置消息（默认都关）。这些都不带任何个人信息。（GPT 额度的查询是 Codex 自己发的，见上面）

## 更新与卸载

- **一键更新（1.2.1 起）**：有新版本时她会举着礼物、在气泡里提醒你。右键点菜单顶上的「⬆️ 更新到 …」，会自动下载、安装、重新打开，设置、角色和已接入的 AI 都保留，接入也会按新版自动刷新。
- **从 1.2.0 及更早的版本升级**：旧版还没有一键更新，这一次要手动更新一下：
  - **macOS**：再运行一次「方式一」的安装命令（手动下载的，下载新的 `CrossPet-macOS.zip` 替换旧 App 也行）。
  - **Windows**：下载新的 `CrossPet-Windows.zip`，解压后再双击一次 `install.cmd` 覆盖安装。
- **测试版**：发布页上标着 Pre-release 的是测试版，要手动下载安装；装了测试版之后，「检查更新」会收到后续的测试版和正式版。装正式版的只会收到正式版。
- **从源码装的（macOS / Linux）**：`./update.sh` 更新，`./uninstall.sh` 卸载。
- **Windows Setup 版（试用）**：更新要下载新的 Setup 再装一次，卸载在 Windows「已安装的应用」里。不要用 ZIP 里的 `install.cmd` 覆盖它。
- **卸载**：macOS 用「方式一」里的卸载命令；Windows 的 ZIP 版双击安装目录里的 `uninstall.cmd`。

遇到问题先看 [常见问题](docs/常见问题.md)。各版本改了什么见 [更新记录](CHANGELOG.md)。

## 致谢与授权

这些角色涉及社区已有的 AI 拟人二创；CrossPet 结合各自来源制作桌宠版本，并用 AI 生图工具绘制项目立绘：

- **DeepSeek 娘**：原型「溟月」由 **上善无形** 创作（2025-06，CC BY-NC-SA 4.0）；深蓝女仆鲸鱼娘（社区昵称「大肥鱼」）由 B 站 **ZipZipPipe** 二创。
- **GPT 娘（白龙）**：社区通称「御姐白龙」，出自 B 站 **ZipZipPipe**。
- **GLM 娘（黑狐狸女仆）**：形象出自 B 站 **ZipZipPipe**；「心机涨价狐」的性格和专属动作是 CrossPet 在此基础上的二创，取自社区对智谱的印象。
- **千问娘（国风千金）**：形象出自 B 站 **ZipZipPipe**；「温柔大方的千金」的性格和专属动作（请喝奶茶、分礼盒、掏金卡）是 CrossPet 在此基础上的二创。
- **Grok 娘（哥特小恶魔女王）**：形象出自 B 站 **ZipZipPipe**；「爱查证、爱抬杠的小恶魔」的性格和专属动作（查证、怼老板、举奖杯）是 CrossPet 在此基础上的二创。
- **Kimi 娘（月亮音乐小女仆）**：形象出自 B 站 **ZipZipPipe**；「拉小提琴的音乐少女」的性格和专属动作是 CrossPet 在此基础上的二创。
- **豆包娘（抱头套的生活小帮手）**：形象出自 B 站 **ZipZipPipe**；「嘴甜认错快的生活小帮手」的性格和专属动作（抱头套、戴头套躲起来、派小豆包）是 CrossPet 在此基础上的二创，取自社区对豆包的印象。
- **MiniMax 娘（片场小导演）**：形象出自 B 站 **ZipZipPipe** 的设定稿；Q 版造型、「点子多的片场小导演」的性格和专属动作（海螺听声、打板、喊卡、拉帽檐）是 CrossPet 在此基础上的二创。
- **Gemini 娘**、**Claude 娘**：参考社区流行的 AI 娘设定（如 [ai-school-op](https://github.com/lshhhhhhh/ai-school-op)、[openpet-ai-girls](https://github.com/AwesomeHou/openpet-ai-girls)）。
- 「Claude」「GPT」「ChatGPT」「Codex」「DeepSeek」「Gemini」「Antigravity」「GLM」「ZCode」「WorkBuddy」「Hermes」「Qwen」「Grok」「xAI」「Kimi」「豆包」「TRAE」「MiniMax」「海螺 AI」是各自公司的商标，本项目仅用于指代对应产品。

- **穿 Claude 卫衣的大肥鱼**、**睡衣 / 冬装 / 毛衣的大肥鱼**：CrossPet 在「大肥鱼」基础上的二创皮肤，同样按 CC BY-NC-SA 4.0 授权。
- **降智龙崽**：CrossPet 在「御姐白龙」基础上的二创皮肤，同样按 CC BY-NC-SA 4.0 授权。
- **圣女 Claude**：CrossPet 在「Claude 娘」基础上的二创皮肤，同样按 CC BY-NC-SA 4.0 授权。
- **魔术师 Gemini**：CrossPet 在「Gemini 娘」基础上的二创皮肤，同样按 CC BY-NC-SA 4.0 授权。
- **贺岁冬装 Gemini**：由 [Baizhi-Angelica](https://github.com/Baizhi-Angelica) 和 [Gemini500](https://github.com/Gemini500) 基于 Gemini 娘设计制作，源自 [hagemi-pet-agy 冬装](https://github.com/KCFindstr/hagemi-pet-agy/pull/26)，按 CC BY-NC-SA 4.0 授权。
- **反重力 Gemini**：CrossPet 在「Gemini 娘」基础上的二创皮肤；造型和服装参考「谷歌gemini吧」的「Gemini 4 Carbon」设定图（作者同意非商用使用），感谢原作者。
- **驯鹿暖冬 Claude**：CrossPet 在「Claude 娘」基础上的二创皮肤，同样按 CC BY-NC-SA 4.0 授权。
- **圣诞奇迹 GPT**：CrossPet 在「御姐白龙」基础上的二创皮肤，同样按 CC BY-NC-SA 4.0 授权。
- **送礼小鲸 DeepSeek**：CrossPet 在「大肥鱼」基础上的二创皮肤，同样按 CC BY-NC-SA 4.0 授权。
- **圣诞领航员 Gemini**：CrossPet 在「Gemini 娘」基础上的二创皮肤，同样按 CC BY-NC-SA 4.0 授权。

感谢为 CrossPet 出过力的朋友：[@windyduan](https://github.com/windyduan) 在 [#7](https://github.com/lokicorvus/crosspet/pull/7) 里提出并仔细测量了桌宠常驻时的耗电问题，1.3.0 的省电改动就是顺着这个思路做的。[@SkywingJam](https://github.com/SkywingJam) 在 [#9](https://github.com/lokicorvus/crosspet/pull/9) 里发现 macOS 切换桌面后特效会闪，并录屏逐帧对照、写了 WebKit 回归测试，1.3.2 据此修好了特效时钟。他还贡献了额度小窗的「合并显示各家额度」（[#11](https://github.com/lokicorvus/crosspet/pull/11)），这是 CrossPet 第一份直接合并的外部代码；之后又修好了 macOS 重启后不记得角色的问题（[#13](https://github.com/lokicorvus/crosspet/pull/13)）、全屏后切换桌面她会消失的问题（[#15](https://github.com/lokicorvus/crosspet/pull/15)），还细致排查了 DeepSeek 双币种余额（[#10](https://github.com/lokicorvus/crosspet/issues/10)）。[@chin190](https://github.com/chin190) 在 [#16](https://github.com/lokicorvus/crosspet/issues/16) 里提出了 Codex 重置提醒，连跑通的演示、数据接口说明和几种呈现方案都准备好了，1.3.6 据此做出了这个功能；1.3.7 之前他又在 Windows 上实测，定位了预测窗口写法变成 `within 24h` 后她会说出英文的问题。多桌宠的思路来自 [@coco2listen](https://github.com/coco2listen) 的 [#33](https://github.com/lokicorvus/crosspet/pull/33)（认不出来源的会话怎么算、很久没动静的会话怎么处理）和 [@GongShun-123](https://github.com/GongShun-123) 在 Windows 上的 [#20](https://github.com/lokicorvus/crosspet/pull/20)。「我们的小本子」每个角色一套自己风格的样式，这个想法来自 [@OvCherryBlossomRain](https://github.com/OvCherryBlossomRain) 在 [#46](https://github.com/lokicorvus/crosspet/pull/46) 里给七个角色各做一套主题的悬停菜单。[@Ink-Stained-Clouds](https://github.com/Ink-Stained-Clouds) 在 [#45](https://github.com/lokicorvus/crosspet/pull/45) 里查出没装 Git Bash 时 Windows 钩子会拦住 Claude 读文件，并给出了直接调 Python、写记录不久等的修法。[@TianlinglingOvO](https://github.com/TianlinglingOvO) 在 [#44](https://github.com/lokicorvus/crosspet/issues/44) 里定位了 Claude Code 增强版 mod 一直显示「还没收到过它的消息」的原因。[@ShiningCrevice](https://github.com/ShiningCrevice) 在 [#48](https://github.com/lokicorvus/crosspet/issues/48) 里把 Windows 偶尔弹出 `git.exe` 0xc0000142 错误窗口的原因一路查到 CrossPet 强行结束 Codex，并给出了先让它自己退出的修法。[@msksbr515](https://github.com/msksbr515) 在 [#51](https://github.com/lokicorvus/crosspet/pull/51) 里把 CrossPet 搬到了 Linux，并负责维护。[@Julian-Yu](https://github.com/Julian-Yu) 在 [#57](https://github.com/lokicorvus/crosspet/pull/57) 里接入了 Qoder。

如果你是原作者并且对使用方式有异议，请提 Issue，我会第一时间修改或下架。

**授权**

- 代码：[MIT](LICENSE)
- 本项目有权授权的角色立绘、文字设定与提示词（`characters/`、`docs/prompts/`、`docs/images/`）：[CC BY-NC-SA 4.0](characters/LICENSE.md)。转载和改编须署名、**不得商用**；公开分享改编素材时按同一协议发布。社区既有设定及第三方作品的权利以各自来源为准。

README 里的配图由 `python3 tools/readme_images.py` 按 App 的真实布局生成，顶部横幅和宣传图由 `python3 tools/promo_images.py` 生成。

## Star 变化

<a href="https://star-history.com/#lokicorvus/crosspet&amp;Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=lokicorvus/crosspet&amp;type=Date&amp;theme=dark">
    <img alt="CrossPet 的 star 数变化折线图" src="https://api.star-history.com/svg?repos=lokicorvus/crosspet&amp;type=Date" width="700">
  </picture>
</a>
