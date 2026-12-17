#!/bin/bash
# 皮肤包下载（macOS 外壳 PackDownloader）：本地起服务器，试正常、两卷、校验不对、404、连不上、空间不够、名字不对。
# 先 app/build.sh 编译，再 tests/pack_download_probe.sh
set -u
cd "$(dirname "$0")/.."
BIN="$(pwd)/build/CrossPet.app/Contents/MacOS/CrossPet"
T=$(mktemp -d); PORT=$((20000 + RANDOM % 20000)); fail=0
mkdir -p "$T/web/packs" "$T/src/gpt-x"
printf '{"skinOf":"gpt"}\n' > "$T/src/gpt-x/character.json"; printf A > "$T/src/gpt-x/idle.webp"; printf B > "$T/src/gpt-x/idle-2.webp"
python3 - "$T" <<'PY'
import sys, zipfile; from pathlib import Path
sys.path.insert(0, "tools"); import packs
t = Path(sys.argv[1]); packs.build(t / "src", t / "web/packs")
next((t / "web/packs").glob("gpt-x-*.zip")).rename(t / "web/packs/one.zip")
for name, files in (("two-1.zip", ["character.json"]), ("two-2.zip", ["idle.webp", "idle-2.webp"])):   # 分成两卷
    with zipfile.ZipFile(t / "web/packs" / name, "w") as z:
        for f in files: z.write(t / "src/gpt-x" / f, "gpt-x/" + f)
PY
(cd "$T/web" && exec python3 -m http.server "$PORT" --bind 127.0.0.1 >"$T/log" 2>&1) & SERVER=$!
trap 'kill $SERVER 2>/dev/null; rm -rf "$T"' EXIT
for _ in $(seq 50); do curl -s "http://127.0.0.1:$PORT/" >/dev/null && break; sleep 0.1; done
check() { if [ "$3" = "$2" ]; then echo "PASS $1"; else echo "FAIL $1：期望 $2，得到 $3"; fail=1; fi; }
part() { printf '{"file":"%s","size":%s,"sha256":"%s"}' "$1" "${3:-$(stat -f %z "$T/web/packs/$1" 2>/dev/null || echo 9)}" "${2:-$(shasum -a 256 "$T/web/packs/$1" 2>/dev/null | cut -d' ' -f1)}"; }
R="$T/root"
old() { rm -rf "$R"; mkdir -p "$R/characters/gpt-x"; echo old > "$R/characters/gpt-x/a"; }
get() { CROSSPET_PACK_BASE="${BASE:-http://127.0.0.1:$PORT}" perl -e 'alarm 20; exec @ARGV' "$BIN" --pack-download-probe "$R" "{\"kind\":\"${KIND:-skin}\",\"id\":\"gpt-x\",\"version\":\"63ff95b4\",\"tag\":\"packs\",\"parts\":[$1]}" 2>/dev/null | uniq | xargs; }
kept() { check "$1-kept" "old" "$(cat "$R/characters/gpt-x/a" 2>/dev/null)"; check "$1-clean" "" "$(find "$R/downloads" -type f 2>/dev/null)"; }

old; check one "downloading installing done" "$(get "$(part one.zip)")"
check one-installed "A" "$(cat "$R/characters/gpt-x/idle.webp" 2>/dev/null)"; check one-clean "" "$(find "$R/downloads" -type f 2>/dev/null)"
old; check two "downloading installing done" "$(get "$(part two-1.zip),$(part two-2.zip)")"
old; check checksum "downloading failed checksum" "$(get "$(part one.zip 00ff)")"; kept checksum
old; check notfound "downloading failed network" "$(get "$(part none.zip ff)")"; kept notfound
old; check offline "downloading failed network" "$(BASE=http://127.0.0.1:1 get "$(part one.zip)")"; kept offline
# 数据目录在别的卷上（外接盘）：系统给的「可用空间」在这种卷上是 0，不能当成真的没空间
hdiutil create -quiet -size 40m -fs APFS -volname cp-probe "$T/v.dmg" && mkdir "$T/vol" && hdiutil attach -quiet -nobrowse -mountpoint "$T/vol" "$T/v.dmg"
R="$T/vol/root"; old; check othervolume "downloading installing done" "$(get "$(part one.zip)")"
R="$T/root"; hdiutil detach -quiet "$T/vol"
old; check space "failed space" "$(get "$(part one.zip ff 900000000000000000)")"; kept space
: > "$T/log"; old; check badname "failed install" "$(get '{"file":"../one.zip","size":9,"sha256":"ff"}')"; kept badname
check badkind "failed install" "$(KIND=web get "$(part one.zip)")"
check badname-norequest "" "$(cat "$T/log")"
check otherhost-ignored yes "$(CROSSPET_PACK_BASE=http://example.com perl -e 'alarm 5; exec @ARGV' "$BIN" --pack-base-probe 2>/dev/null | grep -q '^https://github.com/' && echo yes)"
exit $fail
