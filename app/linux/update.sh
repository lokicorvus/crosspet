#!/usr/bin/env bash
# CrossPet Linux 更新（从源码安装的用户用）：拉取最新代码 → 刷新启动命令与已接入 AI → 重启桌宠
set -euo pipefail

SOURCE="${BASH_SOURCE[0]}"
while [ -L "$SOURCE" ]; do
  DIR="$(cd -P "$(dirname "$SOURCE")" && pwd)"
  TARGET="$(readlink "$SOURCE")"
  case "$TARGET" in
    /*) SOURCE="$TARGET" ;;
    *) SOURCE="$DIR/$TARGET" ;;
  esac
done
ROOT="$(cd -P "$(dirname "$SOURCE")/../.." && pwd)"

if ! git -C "$ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "当前目录不是 git 仓库，无法使用 update.sh 更新。" >&2
  echo "如果你是用发布压缩包安装的，请下载新版 CrossPet-Linux.tar.gz 解压后运行 ./install.sh。" >&2
  exit 1
fi

if ! git -C "$ROOT" diff --quiet || ! git -C "$ROOT" diff --cached --quiet; then
  echo "本地有未提交的修改，已停止更新以免覆盖你的改动。" >&2
  echo "请先在 $ROOT 运行 git status 查看，或 git stash 后再运行 ./update.sh。" >&2
  exit 1
fi

if ! git -C "$ROOT" pull --ff-only; then
  echo "无法快进更新（可能分支有分叉或网络异常），请检查后重试。" >&2
  exit 1
fi

CROSSPET_CONNECT="${CROSSPET_CONNECT:-none}" CROSSPET_UPDATING=1 exec bash "$ROOT/app/linux/install.sh" "$@"
