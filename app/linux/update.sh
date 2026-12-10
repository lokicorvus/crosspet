#!/usr/bin/env bash
# CrossPet Linux 更新（从源码安装的用户用）：拉取最新代码 → 刷新启动命令与已接入 AI → 重启桌宠
set -euo pipefail

cd "$(dirname "$0")/../.."
git pull --ff-only
CROSSPET_CONNECT=none exec "$(pwd)/app/linux/install.sh"
