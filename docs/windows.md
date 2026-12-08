# Windows 版

支持 Windows 10（1903 及以上）和 Windows 11，x64 和 ARM64 共用一个安装包。需要系统里有「Microsoft Edge WebView2 运行时」（Windows 11 自带，Windows 10 一般已经通过系统更新装好），没有的话第一次打开会提示去微软官网装。

> 为什么是 1903：桌宠的透明窗口用到了 Windows 10 1903（2019 年 5 月更新）起才有的屏幕捕获接口。

## 测试情况

作者手边没有 Windows 电脑，这一版是在 Apple 芯片 Mac 上的 Parallels 虚拟机（Windows 11 ARM64）里测试的。

| 功能 | 状态 |
|---|---|
| 透明显示、拖动、置顶、托盘、右键菜单、设置窗口、改名、开机启动 | ✅ 已测 |
| 跟随前台程序换角色 | ✅ 已测 |
| Codex 接入、DeepSeek Harness 接入、DeepSeek 余额（API Key 和账号登录两种） | ✅ 已测 |
| WorkBuddy、ZCode 接入（按模型换角色） | ✅ 已测 |
| 一键更新 | ✅ 已测 |
| 开发者控制台 | ✅ 已测 |
| Claude Code 标准钩子 / 增强版 mod（额度）、Gemini（Antigravity）额度、Antigravity / Gemini CLI 钩子 | ⚠️ 没测过（虚拟机里没装） |
| 实体 x64 电脑、多显示器、Windows 10 | ⚠️ 没测过 |

遇到问题欢迎提 Issue，附上 `%LOCALAPPDATA%\CrossPet\windows.log`。

## 安装

1. 运行 `CrossPet-Windows-Setup.exe`。默认装到 `%LOCALAPPDATA%\Programs\CrossPet`，也可以选其他盘的独立文件夹；不需要管理员权限。
2. 安装后从开始菜单打开 CrossPet，右键 →「设置…」→「接入 AI」，按需接入。

**从旧 ZIP 版迁移**：先运行旧安装目录里的 `uninstall.cmd`，再运行 Setup。旧卸载器会保留设置和自定义角色，但会撤销已接入的 AI；迁移后需要重新接入。

**更新**：Setup 版有更新时会引导到发布页，下载新的 Setup 后选原目录覆盖安装；程序会保留设置和自定义角色，并刷新已经接入的 AI。不要用旧版 ZIP 脚本覆盖 Setup 安装。ZIP 版仍可解压直接运行，原有 ZIP 更新流程不变。

**卸载**：Setup 版用 Windows「设置 → 应用 → 已安装的应用 → CrossPet → 卸载」。它撤销 AI 接入并删除程序，保留 `%LOCALAPPDATA%\CrossPet` 下的用户数据。旧 ZIP 安装版应运行自己的 `uninstall.cmd`。

## 使用

- 单击摸头；拖动换位置（会记住）；右键菜单；按住 **Shift** 再右键，菜单里多一项「开发者控制台」。
- 双击桌宠可以回到对应的桌面应用（连着快速摸两下也算双击）。在「设置 → 角色 → 点她打开对应应用」里可以改成单击或关掉；选单击时，从右键菜单摸头。如果窗口已最小化，会先还原；应用没开时，会尝试从 Windows 已安装的应用中启动。多桌宠按各自的客户端判断，例如代表 Cursor 的 Claude 会打开 Cursor。角色与程序的对应关系沿用 `windows-apps.json`。此操作定位到应用窗口，不定位聊天、浏览器标签页或终端会话。
- 任务栏右下角的托盘图标：右键是同一个菜单，双击让桌宠回到右下角。
- 切到 Claude、ChatGPT / Codex、DeepSeek Harness、Antigravity、WorkBuddy、ZCode 时自动换角色（后三个按它们当前用的模型）。按程序名识别，对照表在 `%LOCALAPPDATA%\CrossPet\windows-apps.json`，可以自己改：键是程序名（小写，带 `.exe`），值是角色 id；值留空（`""`）表示切到这个程序时不换角色。DeepSeek Harness 里用的是别家模型时，切过去会换成那个模型的角色。
- 在终端里用 AI 时，没有对应的窗口：桌宠跟着最新一条工作事件换角色（右键可以关掉）。
- 桌宠始终在最上层，切换窗口时会重新置顶。
- 每 3 小时（以及电脑从睡眠中醒来时）检查一次新版本，有新版时她会举着礼物提醒，右键菜单顶上出现「更新到 …」。

## 接入 AI

| AI | 接入后 |
|---|---|
| Claude Code | 标准钩子：跟着工作状态动。增强版 mod：另外显示 5 小时 / 每周额度、识别被打断（需要支持 mod 的 Claude Code 版本），两者选一个 |
| Codex | 跟着工作状态动。新钩子要在 Codex 里输入 `/hooks` 亲自信任一次 |
| DeepSeek Harness | 工作状态 + 余额。余额优先用你填的 API Key 查；没填 Key 就用 Harness 里登录的账号查。接入后要从托盘完全退出 Harness 再打开 |
| Antigravity | 跟着工作状态动 |
| Gemini CLI | 跟着工作状态动 |
| WorkBuddy、ZCode、Hermes Agent | 按当前模型换角色，跟着工作状态动 |
| Qwen Code | 使用千问模型时切换为千问角色，跟着工作状态动；新开的会话生效 |
| Cursor | 按当前模型换角色，认不出的模型（Composer、Auto）由当前角色来演；也可以在命令末尾指定一个角色来演认不出的模型，新开的会话生效。需要先打开桌宠；真实 Cursor 会话及自动启动链尚未验证 |

- GPT 额度：右键 →「设置…」里打开「显示 GPT 额度」，从 Codex 会话记录里只读额度数字。
- Gemini 额度：右键 →「设置…」里打开「显示 Gemini 额度」，需要 Antigravity 开着。和 macOS 版一样，只在本机向 Antigravity 后台服务问额度（用它每次启动随机生成、只在本机有效的令牌），不碰账号凭据。
- 钩子命令用随包的 Python 运行，不需要另装 Python。用户名里没有空格时，命令里不带任何引号，cmd、PowerShell、Git Bash 都能直接跑。

## 数据在哪

| 内容 | 位置 |
|---|---|
| 程序、网页、内置角色和皮肤 | 所选安装目录（默认 `%LOCALAPPDATA%\Programs\CrossPet`） |
| 设置、自定义角色（`characters`）、日志、WebView2 数据 | `%LOCALAPPDATA%\CrossPet`（可用环境变量 `CROSSPET_DATA_DIR` 改） |
| AI 写给桌宠的状态 | `%LOCALAPPDATA%\CrossPet\state`（可用 `CROSSPET_STATE_DIR` 改，桌宠和 AI 两边要一致） |
| 日志 | `%LOCALAPPDATA%\CrossPet\windows.log` |

内置角色直接读取安装目录，不再在启动时复制。想改内置角色，复制到用户数据目录后换个文件夹名再改，见 [自定义角色](自定义角色.md)。旧版留下的内置同名副本会被忽略，不会自动删除；确认未修改后再手动清理。

## 从源码打包

在 Windows 上安装 .NET 8 SDK 和 Inno Setup 6.7，然后在仓库根目录运行（按实际路径替换 `ISCC.exe`）：

```powershell
.\tools\build-windows-setup.ps1 -Iscc 'C:\Program Files (x86)\Inno Setup 6\ISCC.exe'
```

产物为 `build\windows-setup\CrossPet-Windows-Setup.exe`。

ZIP 版在 macOS 上就能打（不需要 Windows）：先装 .NET 8 SDK（`curl -sSL https://dot.net/v1/dotnet-install.sh | bash -s -- --channel 8.0`，装到 `~/.dotnet`），然后：

```bash
tools/build-windows.sh
```

输出 `build/CrossPet-Windows.zip`。外壳在 `app/windows/`（C# + WPF，跑在 Windows 自带的 .NET Framework 4.8 上），桌宠画面、开发者控制台、钩子脚本、接入工具都和 macOS 版共用。
