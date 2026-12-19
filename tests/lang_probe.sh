#!/bin/sh
# 「跟随系统」时选哪种语言（Mac 版 Lang.forSystem），先 app/build.sh 编译，再 tests/lang_probe.sh；样本三端共用 fixtures/system-language.txt
set -eu
cd "$(dirname "$0")/.."
BIN=build/CrossPet.app/Contents/MacOS/CrossPet
fail=0
check() {   # 5 秒超时：参数不认识时 App 会当成正常启动，别真开出一只桌宠来
  got=$(perl -e 'alarm 5; exec @ARGV' "$BIN" --lang-probe "$1" 2>/dev/null || true)
  if [ "$got" = "$2" ]; then echo "PASS  ${1:-（读不到）} → $2"; else echo "FAIL  ${1:-（读不到）}：要 $2，得到 ${got:-空}"; fail=1; fi
}
while read -r tag want; do
  case $tag in ''|'#'*) continue ;; esac
  check "$tag" "$want" </dev/null
done < tests/fixtures/system-language.txt
check "" zh-Hans
exit $fail
