# CrossPet

[中文](README.md) | **English**

![CrossPet: chibi versions of Claude, GPT, DeepSeek and Gemini](docs/images/cover.webp)

[![Latest release](https://img.shields.io/github/v/release/lokicorvus/crosspet?label=release)](https://github.com/lokicorvus/crosspet/releases/latest)
![macOS 13+](https://img.shields.io/badge/macOS-13%2B-lightgrey)
![Windows 10+](https://img.shields.io/badge/Windows-10%2B-lightgrey)
![Linux: experimental](https://img.shields.io/badge/Linux-experimental-lightgrey)
[![Code: MIT](https://img.shields.io/badge/code-MIT-blue)](LICENSE)
[![Art: CC BY-NC-SA 4.0](https://img.shields.io/badge/art-CC%20BY--NC--SA%204.0-orange)](characters/LICENSE.md)

A small desktop pet for people who work with AI. **Switch to another AI and she turns into that AI's character. When the AI gets to work, she acts out what it's doing.**

The app is available in English and Japanese (translated by [こねくたん](https://github.com/Connectan)), including the characters' lines. It follows your system language, or you can choose one in Settings → General → Language. The pictures on this page still show the Chinese version.

![Claude, GPT, DeepSeek, Gemini and GLM, with usage or balance shown under some name tags](docs/images/characters.webp)

> CrossPet is an unofficial fan project. It is not affiliated with Anthropic, OpenAI, DeepSeek, Google, Zhipu, Tencent, Alibaba, xAI or any other company whose product appears here.

## What she does

- **Works along with your AI.** She has poses for thinking, reading files, writing code, running commands, searching the web, errors and finished jobs. With AIs that report it, she also looks at you when a question or permission request is waiting.
- **Shows your usage.** See your Claude, Codex and Antigravity limits, or your DeepSeek balance, under her name tag.
- **Brings friends.** Turn on "One pet per AI" to give each running AI its own pet. They chat and become friends over time.
- **Reacts to you.** Click to pat her, double-click to open her AI's app, or drag her to a screen edge to tuck her away. Shake her and she'll get dizzy, then angry.
- **Stays out of the way.** She hides while you're in full screen. Press ⌃⌥P (Ctrl+Alt+P on Windows) to hide her yourself.
- **Has outfits and cards.** Download extra outfits in Settings → Characters, or open packs and collect character cards. Packs can't be bought with money.

![Characters thinking, reading, running commands, painting, celebrating and more](docs/images/actions.webp)

## Supported AIs

There are eleven characters: Claude, GPT, DeepSeek, Gemini, GLM, Qwen, Kimi, Grok, Doubao, MiniMax and Hunyuan.

| Works with | Shows usage or balance |
|---|---|
| Claude Code | Yes, with the enhanced mod |
| Codex | Yes, optional |
| DeepSeek Harness | Yes, balance |
| Antigravity | Yes, optional |
| Cursor, OpenCode, Hermes Agent, Qwen Code, Kimi Code, Grok Build, ZCode, WorkBuddy, Qoder, TRAE, MiniMax Code, CC GUI | No |

In most tools that support several models, the character follows the model you're using. Some connections, including Cursor, Qwen Code and Grok Build, haven't been fully tested in real sessions. The [Chinese README](README.md#支持的-ai) lists the status of each one.

## Install

### macOS 13 or later

Works on Apple silicon and Intel. Paste this into Terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/lokicorvus/crosspet/main/get.sh | CROSSPET_CONNECT=none bash
```

The script's messages are in Chinese. `CROSSPET_CONNECT=none` skips its questions about which AIs to connect, so you can do that in the app instead. You can read [get.sh](get.sh) before running it.

You can also download `CrossPet-macOS.zip` from [Releases](https://github.com/lokicorvus/crosspet/releases/latest) and move the app to Applications. The app isn't signed with a paid Apple developer certificate, so macOS blocks the first launch:

- **macOS 15 or later:** try to open it once, then go to System Settings → Privacy & Security and click **Open Anyway**.
- **macOS 13 or 14:** right-click the app and choose **Open**.

### Windows 10 (1903 or later) or Windows 11

1. Download `CrossPet-Windows.zip` from [Releases](https://github.com/lokicorvus/crosspet/releases/latest) and extract the whole ZIP.
2. Double-click `install.cmd`. You don't need admin rights.

### Linux (experimental)

The community maintains Linux support for Wayland and X11. Check the dependencies in the [Linux guide](docs/linux.md) (in Chinese), then run:

```bash
git clone https://github.com/lokicorvus/crosspet.git
cd crosspet
./install.sh
```

### Connect your AI

Right-click her, open **Settings… → Connect AI**, and click **Connect** next to each AI you use. Without this step, she can change character when you switch apps, but she can't follow the AI's work.

- Connecting requires Python 3. If macOS offers to install the command line developer tools, accept.
- For **Codex**, type `/hooks` in Codex afterwards and trust the new hooks once.
- CrossPet backs up each config file before changing it and only adds its own entries. Disconnecting removes them.

## Privacy

- CrossPet doesn't save your conversations. Connections use details such as event names, tool names and the current model, and activity status is kept on your computer.
- GPT and Gemini usage are off by default. When you turn them on, CrossPet asks the Codex or Antigravity app on your computer. It doesn't read your OpenAI or Google login.
- For your DeepSeek balance, the plugin gets your API key through DeepSeek Harness and uses it only to call DeepSeek's official balance API. The key isn't saved.
- CrossPet contacts GitHub to check for updates and to download updates, outfits and cards. The optional reset alerts also read public data from codex-resets.com and [Gemini Resets](https://gemini-resets.com/).
- Feedback and community card submissions are sent only when you submit them. Card images may contain metadata such as location, so check them first.

The [Chinese README](README.md#隐私) has details for each AI.

## Update and uninstall

**Update:** when a new version is out, right-click her and choose **Update to …**. On Linux, run `./update.sh` in the source folder.

**Uninstall:**

- **Windows:** run `uninstall.cmd` in `%LOCALAPPDATA%\Programs\CrossPet`.
- **Linux:** run `./uninstall.sh` in the source folder.
- **macOS:** run the command below. It asks, in Chinese, whether to delete your characters and settings too. Type `y` to delete them, or press Return to keep them.

```bash
curl -fsSL https://raw.githubusercontent.com/lokicorvus/crosspet/main/get.sh | bash -s -- uninstall
```

## Help and contributing

Bug reports and questions are welcome in English in [Issues](https://github.com/lokicorvus/crosspet/issues). The detailed docs are in Chinese.

Send pull requests to the `dev` branch. For a new character or outfit, open an issue with a few sample images before drawing the full set. For a large feature, open an issue to discuss it first.

## Credits and license

Many of the character designs come from the Chinese fan community. The original DeepSeek character is by **上善无形**. The whale-maid DeepSeek and the GPT, GLM, Qwen, Kimi, Grok, Doubao, MiniMax and Hunyuan designs are by **ZipZipPipe** on Bilibili. CrossPet's own artwork is made with AI image tools, based on these designs and other community sources. See the [full credits](characters/LICENSE.md) (in Chinese).

- **Code:** [MIT](LICENSE)
- **Character art, character writing and prompts:** [CC BY-NC-SA 4.0](characters/LICENSE.md). Credit is required and commercial use is not allowed.

Product names and trademarks belong to their respective owners. If you're an original artist and have a concern about how your work is used, please open an issue.

## Star history

<a href="https://star-history.com/#lokicorvus/crosspet&amp;Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=lokicorvus/crosspet&amp;type=Date&amp;theme=dark">
    <img alt="Line chart of CrossPet stars over time" src="https://api.star-history.com/svg?repos=lokicorvus/crosspet&amp;type=Date" width="700">
  </picture>
</a>
