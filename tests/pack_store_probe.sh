#!/bin/bash
# 皮肤包（macOS 外壳 PackStore）：版本算法、记号、该不该同步、安装、中断恢复。先 app/build.sh 编译，再 tests/pack_store_probe.sh
# 期望值和 tests/packs_test.py、tests/windows/LogicTests 一样
set -u
cd "$(dirname "$0")/.."
REPO=$(pwd); BIN="$REPO/build/CrossPet.app/Contents/MacOS/CrossPet"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
fail=0
run() { perl -e 'alarm 10; exec @ARGV' "$BIN" --pack-probe "$@" 2>/dev/null; }
check() { if [ "$3" = "$2" ]; then echo "PASS $1"; else echo "FAIL $1：期望 $2，得到 $3"; fail=1; fi; }
sample() { mkdir -p "$1"; printf '{"skinOf":"gpt"}\n' > "$1/character.json"; printf A > "$1/idle.webp"; printf B > "$1/idle-2.webp"; printf x > "$1/.DS_Store"; }
stamp() { printf '{"id":"gpt-x","version":"%s"}' "$2" > "$1/.crosspet-pack.json"; }
tree() { (cd "$1" 2>/dev/null && find . -type f ! -name .DS_Store | sort | xargs shasum) | shasum | cut -c1-12; }

sample "$T/s"
check version 63ff95b4 "$(run version "$T/s")"
check stamp 63ff95b4 "$(run installed "$T/s")"
check stamp-written '{"id":"s","version":"63ff95b4"}' "$(cat "$T/s/.crosspet-pack.json" 2>/dev/null)"
stamp "$T/s" abcd1234
check stamp-read abcd1234 "$(run installed "$T/s")"
check names "yes no no no no" "$(run names gpt-x .. . a/b "")"

# 启动同步：安装目录里的这个文件夹该不该盖到数据目录
CAT='{"skins":[{"id":"gpt-x","version":"63ff95b4"}]}'
mkdir -p "$T/b/gpt"; echo '{"name":"GPT"}' > "$T/b/gpt/character.json"; sample "$T/b/gpt-x"
check sync-base yes "$(run sync "$T/b/gpt" "$CAT")"
check sync-leftover no "$(run sync "$T/b/gpt-x" "$CAT")"
stamp "$T/b/gpt-x" 63ff95b4; check sync-local yes "$(run sync "$T/b/gpt-x" "$CAT")"
stamp "$T/b/gpt-x" 00000000; check sync-old no "$(run sync "$T/b/gpt-x" "$CAT")"

# 安装
sample "$T/src/gpt-x"
python3 - "$T" <<'PY'
import sys; from pathlib import Path
sys.path.insert(0, "tools"); import packs
t = Path(sys.argv[1]); packs.build(t / "src", t / "zip")
PY
ZIP=$(ls "$T"/zip/gpt-x-*.zip)
R="$T/root"; old() { rm -rf "$R"; mkdir -p "$R/characters/gpt-x"; echo old > "$R/characters/gpt-x/gone.webp"; }
old; check install ok "$(run install "$R" gpt-x 63ff95b4 "$ZIP")"
check install-files ".crosspet-pack.json character.json idle-2.webp idle.webp" "$(ls -A "$R/characters/gpt-x" | LC_ALL=C sort | xargs)"
check install-stamp 63ff95b4 "$(run installed "$R/characters/gpt-x")"
check install-clean "" "$(find "$R/downloads" -type f 2>/dev/null)"
rm -rf "$R"; check install-fresh ok "$(run install "$R" gpt-x 63ff95b4 "$ZIP")"
old; B=$(tree "$R/characters"); head -c 100 "$ZIP" > "$T/broken.zip"
check install-broken failed "$(run install "$R" gpt-x 63ff95b4 "$T/broken.zip")"
check install-broken-kept "$B" "$(tree "$R/characters")"
check install-wrong failed "$(run install "$R" gpt-x 11111111 "$ZIP")"
check install-wrong-kept "$B" "$(tree "$R/characters")"

# 换到一半被杀
rm -rf "$R"; mkdir -p "$R/characters" "$R/downloads/old/characters/gpt-x"; echo old > "$R/downloads/old/characters/gpt-x/a"
check recover-missing ok "$(run recover "$R")"; check recover-missing-back old "$(cat "$R/characters/gpt-x/a" 2>/dev/null)"
mkdir -p "$R/downloads/old/characters/gpt-x"; echo older > "$R/downloads/old/characters/gpt-x/a"
check recover-done ok "$(run recover "$R")"; check recover-done-kept old "$(cat "$R/characters/gpt-x/a" 2>/dev/null)"
check recover-clean no "$([ -e "$R/downloads" ] && echo yes || echo no)"
# 校验过的卷（downloads/keep）留着下次接着下，别的临时文件清掉
rm -rf "$R"; mkdir -p "$R/downloads/keep/cards/CP-T" "$R/downloads/skin"; echo z > "$R/downloads/keep/cards/CP-T/a.zip"; echo p > "$R/downloads/x.part"; echo p > "$R/downloads/skin/y.zip.part"
check recover-keeps ok "$(run recover "$R")"; check recover-keeps-kept z "$(cat "$R/downloads/keep/cards/CP-T/a.zip" 2>/dev/null)"
check recover-keeps-clean "keep" "$(ls -A "$R/downloads" 2>/dev/null | xargs)"
# 续传卷 7 天没人动就清掉（loki 定的），不到 7 天的留着；清空了 keep 和 downloads 一起删
D8=$(date -v-8d +%Y%m%d%H%M); D1=$(date -v-1d +%Y%m%d%H%M)
rm -rf "$R"; mkdir -p "$R/downloads/keep/cards/OLD" "$R/downloads/keep/cards/NEW"; echo o > "$R/downloads/keep/cards/OLD/a.zip"; echo n > "$R/downloads/keep/cards/NEW/a.zip"
touch -t "$D8" "$R/downloads/keep/cards/OLD/a.zip" "$R/downloads/keep/cards/OLD"; touch -t "$D1" "$R/downloads/keep/cards/NEW/a.zip"
check recover-stale ok "$(run recover "$R")"
check recover-stale-gone no "$([ -e "$R/downloads/keep/cards/OLD" ] && echo yes || echo no)"
check recover-fresh-kept n "$(cat "$R/downloads/keep/cards/NEW/a.zip" 2>/dev/null)"
rm -rf "$R/downloads/keep/cards/NEW"; mkdir -p "$R/downloads/keep/skin/S" "$R/downloads/keep/cards/OLD"; echo o > "$R/downloads/keep/skin/S/a.zip"; touch -t "$D8" "$R/downloads/keep/skin/S/a.zip" "$R/downloads/keep/skin/S"
mkdir -p "$R/downloads/keep/cards/OLD"; echo o > "$R/downloads/keep/cards/OLD/a.zip"; touch -t "$D8" "$R/downloads/keep/cards/OLD/a.zip" "$R/downloads/keep/cards/OLD"
check recover-stale-all ok "$(run recover "$R")"
check recover-stale-empty no "$([ -e "$R/downloads" ] && echo yes || echo no)"
# 皮肤包的发布页 tag 叫 packs，检查更新时不能当成新版本
check newer "no no yes" "$("$BIN" --pack-probe newer packs 1.4.3) $("$BIN" --pack-probe newer packs 1.5.0-beta.1) $("$BIN" --pack-probe newer v1.5.0 1.4.3)"
exit $fail
