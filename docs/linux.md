# CrossPet Linux 版（实验性，由社区维护）

CrossPet Linux 版基于 **Python 3 + GTK 3 + WebKit2GTK 4.1 + `gtk-layer-shell` + `AyatanaAppIndicator3`** 构建，与 macOS / Windows 版共用全部网页层（`app/web/`）、角色立绘（`characters/`）和 AI 接入层（`integrations/`）。

> **维护说明与测试情况**：Linux 版目前为**实验性支持，由社区（[@msksbr515](https://github.com/msksbr515)）维护**。已在 **Arch Linux + Hyprland** 和 **Fedora 44 KDE Plasma + Wayland** 真机，以及 **Arch Linux 虚拟机（XFCE、LXQt、labwc、KWin Wayland）** 上实测。

## 平铺式窗口管理器兼容设计

1. **Wayland Layer-Shell 透明悬浮（Hyprland / Sway / River 等）**
   - 桌宠主窗口、多桌宠伙伴窗口和小本子使用 `zwlr-layer-surface-v1`（`gtk-layer-shell`），**完全不进入平铺树**，不会挤压终端或编辑器的窗口布局。
   - 主桌宠和伙伴按立绘的透明度裁剪鼠标可点区域。气泡、名牌、额度等仍按矩形响应。图片尚未载入、无法读取像素或轮廓过于复杂时回退到矩形，仍能拖动和打开菜单。
   - **显示层级**直接映射到 Layer-Shell 层级：
     - `始终在最上层` → `Layer.OVERLAY`
     - `跟着 AI` → 前台为 AI 应用 / 等你回答 / 刚完成任务时在 `OVERLAY`，其余时候沉到 `BOTTOM`
     - `普通窗口` → `Layer.BOTTOM`
   - **多显示器 & HiDPI**：通过 Hyprland IPC（`j/monitors`）读取逻辑分辨率、缩放比、屏幕旋转（`transform`）和 Waybar/顶栏 `reserved` 区域，自动避让状态栏并支持跨屏拖动与贴边。
   - **全屏自动隐藏**：通过合成器 IPC 检测当前显示器是否全屏；全屏看视频/演示时自动隐藏桌宠，全屏使用 AI 工具时照常保留。
2. **Niri / i3 / bspwm / dwm / 传统桌面兼容**
   - 原生支持 **Hyprland**（`.socket.sock` / `.socket2.sock` 事件流）、**Sway / i3**（`SWAYSOCK` / `I3SOCK`）、**Niri**（`NIRI_SOCKET`）和 **X11 EWMH**（`xprop` + `XGrabKey`）。
   - 在 X11 桌面（XFCE / LXQt / Openbox / KDE / i3）上，桌宠窗口使用无边框 RGBA 透明、`NORMAL` 类型 + `SKIP_TASKBAR` / `SKIP_PAGER` / `STICKY` + 输入区域裁剪（避免被 KWin / Openbox 等在失焦时自动隐藏），并支持置顶 / 沉底层级切换。
   - 设置、换角色、反馈、开发者控制台、卡册等辅助窗口均为标准可调大小的 `Gtk.Window`（`WM_CLASS` 分别为 `crosspet-settings`、`crosspet-characters`、`crosspet-feedback`、`crosspet-devconsole`、`crosspet-cards`）。

## 依赖安装

### Arch Linux
```bash
sudo pacman -S python-gobject python-cairo gtk3 webkit2gtk-4.1 gtk-layer-shell libayatana-appindicator
```

### Ubuntu / Debian
```bash
sudo apt install python3-gi python3-gi-cairo gir1.2-gtk-3.0 gir1.2-webkit2-4.1 gir1.2-gtklayershell-0.1 gir1.2-ayatanaappindicator3-0.1
```

### Fedora
```bash
sudo dnf install python3-gobject python3-cairo gtk3 webkit2gtk4.1 gtk-layer-shell libayatana-appindicator-gtk3
```

在 **Fedora 44 KDE Plasma 6.8.4 / KWin Wayland**（150% 缩放）真机验证了启动、托盘、Codex Desktop 与 CLI 的任务事件及额度读取。点击穿透、跨屏拖动和贴边另用 KWin 虚拟输出测试（100% 和 150%）。未验证 GNOME。

- 如果报 `Namespace GtkLayerShell not available`，先确认装的是 GTK 3 使用的 `gtk-layer-shell`。若在 Python 虚拟环境里找不到 `gi`，退出该环境，让安装脚本和启动命令使用系统 Python。
- 安装后运行 `crosspet --wm-info` 查看后端，在 KDE Wayland 下应显示 `kwin`。GTK 3 的 `scale` 是整数缓冲区倍率，系统设为 150% 时可能显示 2。
- 接入 Codex 后，在 Codex CLI 输入 `/hooks`，逐项审查并信任 CrossPet 的钩子。开启一个新对话测试。额度在设置中单独开启，读取额度不依赖钩子。

## 安装与启动

```bash
git clone https://github.com/lokicorvus/crosspet.git
cd crosspet
./install.sh
```

安装脚本会检查依赖、把 `crosspet` 命令装到 `~/.local/bin/crosspet`、创建桌面快捷方式，自动刷新已接入的 AI 并逐个询问新接入（与 macOS 版一致；如果想跳过询问直接安装，可运行 `CROSSPET_CONNECT=none ./install.sh`，之后在桌宠右键 →「设置…」→「接入 AI」里按需接入）。

确保 `~/.local/bin` 在你的 `PATH` 中，然后直接运行：
```bash
crosspet
```

## 更新与卸载

官方 Releases 只提供 macOS 和 Windows 安装包，不提供 Linux 安装包；Linux 版检测到新版本时，点菜单顶部的更新提示只会打开 GitHub 发布页查看更新说明，**不会自动下载安装**。

- **从源码更新（推荐，保留已有设置、自定义角色与小本子记录）**：
  ```bash
  cd crosspet
  ./update.sh
  ```
  `./update.sh` 会自动拉取最新代码（`git pull --ff-only`）、刷新启动命令与已接入的 AI 钩子并重启桌宠；如果新版增加了你想接入的 AI，更新后可在桌宠右键 →「设置… → 接入 AI」中开启，或运行 `git pull --ff-only && ./install.sh` 逐个询问。
- **从发布压缩包（`CrossPet-Linux.tar.gz`）更新**：下载新版压缩包解压后重新运行 `./install.sh`（想跳过新 AI 询问可加 `CROSSPET_CONNECT=none ./install.sh`），会覆盖 `~/.local/share/crosspet/bundle` 并保留你的设置、自定义角色与小本子记录。
- **卸载**：
  ```bash
  cd crosspet
  ./uninstall.sh
  ```
  压缩包安装的则运行 `bash ~/.local/share/crosspet/bundle/uninstall.sh`。

## KDE Plasma 6 / KWin Wayland

在设置里打开「跟随前台 AI 应用」或在右键菜单把层级设为「跟着 AI」，再切到 ChatGPT 等已映射的桌面应用。普通应用在桌宠所在屏幕全屏时会触发全屏避让，切到其他屏幕或退出全屏即可恢复。全屏的 AI 应用仍保留桌宠。终端里的 Codex 任务通过 Hooks 识别，不需要把整个终端映射给 GPT。

桌宠运行时通过会话 D-Bus 临时加载 `app/linux/kwin.js`。只传前台应用标识、进程号、全屏状态和输出信息，不读取窗口标题或内容。正常退出时卸载，不修改 `kwinrc`。不需要安装额外的 KWin 插件。

- **检查**：启动桌宠后运行 `crosspet --wm-info`，应看到 `backend` 为 `kwin`、`kwinScript` 为 `running`。没有前台窗口时 `activeWindow` 为 `null`。Wayland 下不读取全局鼠标坐标。
- **关闭或排错**：退出桌宠后运行 `CROSSPET_KWIN_SCRIPT=0 crosspet` 即可停用前台检测（`disabled`）。脚本接口不可用时（`unavailable`）仍能拖动、使用托盘和接收 AI 任务事件。只运行诊断命令不会加载脚本（`not-running`）。
- **快捷键**：重新运行安装脚本更新桌面入口。在「系统设置 → 键盘 → 快捷键」中添加 CrossPet，给「显示或隐藏桌宠」（Show or hide CrossPet）分配空闲按键。也可以直接绑定命令 `~/.local/bin/crosspet --toggle`。安装时不占用快捷键。

## Hyprland 推荐配置

在 `~/.config/hypr/hyprland.conf` 中添加：

```ini
# 开机自启（也可在 CrossPet 设置 → 通用中开启「登录时自动启动」）
exec-once = crosspet

# 全局隐藏 / 显示快捷键（Wayland 下由合成器触发，不抢焦点）
bind = CTRL ALT, P, exec, crosspet --toggle

# 可选：禁止合成器对桌宠层窗口播放开关动画或模糊透明背景
layerrule = no_anim on, match:namespace crosspet
layerrule = no_anim on, match:namespace crosspet-companion
layerrule = no_anim on, match:namespace crosspet-notebook
```

> **提示**：如果你希望设置窗口在 Hyprland 中浮动打开，可以加：
> ```ini
> windowrule = float on, match:class ^(crosspet-settings|crosspet-devconsole)$
> ```

### 可用的 CLI 控制命令

| 命令 | 说明 |
|---|---|
| `crosspet` | 启动 CrossPet（若已在运行则呼出到前台） |
| `crosspet --toggle` | 切换显示 / 隐藏（适合绑定到 KDE / Hyprland / Sway 快捷键） |
| `crosspet --show` / `--hide` | 显示 / 隐藏桌宠 |
| `crosspet --bring-to-front` | 叫到最前面（拖出屏幕时重置回右下角） |
| `crosspet --settings` | 打开设置窗口 |
| `crosspet --status` | 输出运行状态 JSON |
| `crosspet --quit` | 优雅退出（挥手道别） |
| `crosspet --wm-info` | 打印当前检测到的 WM 后端、显示器、前台窗口和鼠标坐标（排查问题用） |

## 交互说明

- **单击**：摸摸头（生气时是哄她）
- **左键拖动**：移动位置；拖到屏幕左/右边缘松手即可**贴边**
- **快速左右甩**：把她甩晕 / 红温赌气
- **让开（临时点击穿透）**：鼠标停在她身上时按住 **Ctrl** 或 **Alt**，她会变半透明并让鼠标穿透到后面的窗口。在无法读取全局鼠标位置的 Wayland 环境中，穿透后可能收不到松键通知，约 2.5 秒后自动恢复。
- **右键**：打开菜单（包含「卡册」，有可领卡包时显示「卡册 ●」；按住 **Shift** 再右键可打开「开发者控制台」和「卡册（测试模式）」）
- **托盘图标**：支持 Waybar Tray / StatusNotifierItem，可呼出桌宠或打开完整菜单
- **卡册与弹包下载**：弹包支持 HTTP `Range` 断点续传与 SHA-256 校验，装入数据目录 `cards/<弹>/`；打开卡册时桌宠临时置顶避免被遮挡。卡册大图支持缩放、拖动、纯净看图和左右切卡；社区创作投稿页选完图后会把焦点交回网页，按 `Esc` 可直接关闭投稿框。Linux 版随源码 / 压缩包自带 `characters/`，皮肤无需按需下载。
- **本地插件与节日集合（1.4.5+）**：支持设置 → 通用 → 本地插件（`plugins/` 放 `plugin.js`，启用状态与数据备份在 `plugins-state.json`，`./update.sh` 更新时完整保留）、声明式插件面板和右键「插件」分组子菜单（`menuGroup`）。节日当天右键「集合！」会切换为节日按钮并同步刷新托盘菜单；皮肤未画节日装时自动借用原版节日立绘。
- **贴边互动与 Gemini 额度缓存（1.4.6+）**：贴边时支持摸头、戳一下走出来演动作并冒气泡与小道具（主桌宠与多桌宠同伴均可），可在设置中开关「贴边时允许互动与气泡」。Gemini 额度会缓存至 `agy-quota-last.json` 供重启后先显示，Antigravity 启动时 30 秒内仅重试 hub 快速拉取。已在 **Arch Linux Hyprland**、**Kubuntu 26.04.1 LTS（KDE Plasma / KWin Wayland，含官方 WorkBuddy 5.11.8 `.deb`）** 及 **Arch Linux 虚拟机（XFCE、Openbox、labwc、KWin Wayland）** 完成 1.4.6 端到端实测。
- **存档导出 / 导入**：设置 → 通用 → 高级支持把小本子、卡册、好感度、改名和换装导出/导入为三端通用 JSON 文件；导入前自动备份至 `backups/`，支持断电续做与失败回滚。
- **外壳代码结构**：`app/linux/app.py` 已按功能拆分为 `app/linux/app_*.py`（`app_characters.py`、`app_cards.py`、`app_companions.py`、`app_dock.py`、`app_feedback.py`、`app_integrations.py`、`app_layer.py`、`app_menu.py`、`app_notebook.py`、`app_quota.py`、`app_save.py`、`app_settings.py`、`app_state.py`、`app_click.py`、`app_helpers.py`），与 macOS `App+*.swift` 和 Windows `Pet.*.cs` 一一对应。
- **提示音与抽卡音效**：使用系统 `pw-play` / `paplay` / `aplay` 播放，优先级为「等你选择 > 任务完成 > 抽卡音效」；设置 → 通用 → 声音中可开关与试听。
- **自动收起与 Hermes 兜底角色**：支持「所有 AI 关闭后自动收起」（`followAgentVisibility`，手动隐藏优先级更高）与「Hermes 认不出模型时」（写入 `hermes-fallback.json`）。

## 数据与配置路径

| 内容 | 路径 |
|---|---|
| 配置、日志、自定义角色 | `~/.local/share/crosspet/`（可通过 `CROSSPET_DATA_DIR` 或 `XDG_DATA_HOME` 修改） |
| 卡册存档 / 弹包 | `~/.local/share/crosspet/cards.json`、`~/.local/share/crosspet/cards/<弹>/` |
| 本地插件与状态备份 | `~/.local/share/crosspet/plugins/`、`~/.local/share/crosspet/plugins-state.json` |
| 存档导入前自动备份 | `~/.local/share/crosspet/backups/` |
| Hermes 未识别模型兜底角色 | `~/.local/share/crosspet/hermes-fallback.json` |
| 程序映射表（窗口 class → 角色） | `~/.local/share/crosspet/linux-apps.json` |
| 运行日志 | `~/.local/share/crosspet/linux.log` |
| AI 状态目录 | `/tmp/crosspet/`（可通过 `CROSSPET_STATE_DIR` 修改） |

## 常见问题

- **WebKit 透明窗口黑底或闪烁（部分 NVIDIA / 老旧驱动）**：尝试使用环境变量启动：
  ```bash
  CROSSPET_WEBKIT_DISABLE_DMABUF=1 crosspet
  ```
- **切换窗口时没有自动换角色**：运行 `crosspet --wm-info` 查看前台窗口的 `class` / `initialClass`，将其添加到 `~/.local/share/crosspet/linux-apps.json`（小写）。
- **Antigravity / Codex 额度**：与 macOS / Windows 版一致，从本机 Antigravity daemon 或 `codex app-server` 读取，不读取登录凭据。
