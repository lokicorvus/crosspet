#!/usr/bin/env bash
# CrossPet Linux 卸载脚本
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
cd "$ROOT"

BIN_DIR="$HOME/.local/bin"
if [ -x "$BIN_DIR/crosspet" ]; then
  "$BIN_DIR/crosspet" --quit >/dev/null 2>&1 || true
elif command -v crosspet >/dev/null 2>&1; then
  crosspet --quit >/dev/null 2>&1 || true
fi
STATE_DIR="${CROSSPET_STATE_DIR:-/tmp/crosspet}"
if [ -r "$STATE_DIR/pet.pid" ]; then
  pid="$(tr -d '[:space:]' < "$STATE_DIR/pet.pid" 2>/dev/null || true)"
  if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then
    if [ -r "/proc/$pid/cmdline" ] && tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null | grep -q 'app\.linux\.main'; then
      kill -TERM "$pid" 2>/dev/null || true
      for _ in $(seq 1 20); do
        kill -0 "$pid" 2>/dev/null || break
        sleep 0.1
      done
    fi
  fi
fi
if [ -z "${CROSSPET_STATE_DIR:-}" ]; then
  pkill -TERM -f 'python3.*-m[[:space:]]+[a]pp\.linux\.main' 2>/dev/null || true
fi

for t in claude-hooks claude-mod codex deepseek gemini antigravity workbuddy zcode hermes qwen qoder kimi cursor grok opencode trae ccgui minimax; do
  python3 tools/integrate.py uninstall "$t" || true
done

DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/crosspet"
rm -f "$HOME/.local/bin/crosspet"
rm -f "${XDG_DATA_HOME:-$HOME/.local/share}/applications/crosspet.desktop"
rm -f "${XDG_CONFIG_HOME:-$HOME/.config}/autostart/crosspet.desktop"
rm -f "${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/256x256/apps/crosspet.png"
rm -f "$DATA_DIR/launcher"

printf "要删除你的角色和设置吗（%s，包括自己加的角色和本地插件）？[y/N] " "$DATA_DIR"
read -r a
if [ "$a" = "y" ] || [ "$a" = "Y" ]; then
  rm -rf "$DATA_DIR"
fi
rm -rf "${CROSSPET_STATE_DIR:-/tmp/crosspet}"
echo "已卸载 CrossPet。"
