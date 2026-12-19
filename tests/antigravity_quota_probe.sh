#!/bin/sh
# Gemini（Antigravity）额度排版：先 app/build.sh 编译，再 tests/antigravity_quota_probe.sh
# 样本在 tests/fixtures/antigravity/（只留模型名和额度字段）
set -eu
cd "$(dirname "$0")/.."
BIN=build/CrossPet.app/Contents/MacOS/CrossPet
F=tests/fixtures/antigravity
fail=0
check() {   # 名字 样本 期望（Python 表达式，q 是结果）
  out=$(perl -e 'alarm 5; exec @ARGV' "$BIN" --agy-quota-probe "$F/$2.json" 2>/dev/null || echo '"（没有输出）"')
  python3 - "$1" "$3" "$out" <<'PY' || fail=1
import json, sys
name, expect, out = sys.argv[1:4]
try: q = json.loads(out)
except Exception: q = None
ok = False
try: ok = bool(eval(expect, {"q": q}))
except Exception: pass
print(("PASS" if ok else "FAIL"), name, "" if ok else out)
sys.exit(0 if ok else 1)
PY
}
# 2026-10-14 实测：非 Ultra 账号里「Gemini 4 Argon」标着不可用、额度信息是空的，以前被当成「剩 0%」排在第一行
# 固定两行，和 Antigravity 自己「View Usage」的分组一样：Gemini 一行、Claude/GPT 一行，数字相同也不合并
check "不可用的模型不算进额度" ultra-only-model 'q["text"].split(" ｜ ")[0].startswith("Gemini 剩余 100%") and q["text"].split(" ｜ ")[1] == "Claude/GPT 剩余 100%" and q["low"] is False'
check "真用完了还是 0%" gemini-used-up 'q["text"].startswith("Gemini 剩余 0%") and "重置" in q["text"].split(" ｜ ")[0] and q["text"].split(" ｜ ")[1] == "Claude/GPT 剩余 100%" and q["low"] is True'
check "两个池 + 不可用模型" two-pools-with-unavailable 'q["text"].startswith("Gemini 剩余 52%") and q["text"].split(" ｜ ")[1] == "Claude/GPT 剩余 99%" and " 0%" not in q["text"] and q["low"] is False'
# 主要来源：额度汇总（RetrieveUserQuotaSummary，和 Antigravity 的「View Usage」同一份数据，刚对话完就更新）
check "汇总：两组各一行，98% 是新数据" summary-live 'q["text"].split(" ｜ ")[0].startswith("Gemini 剩余 100%") and "重置" in q["text"].split(" ｜ ")[0] and q["text"].split(" ｜ ")[1].startswith("Claude/GPT 剩余 98% · ") and q["text"].split(" ｜ ")[1].endswith(" 重置") and q["low"] is False'
check "汇总：用完时比例被省略，算 0%" summary-gemini-used-up 'q["text"].startswith("Gemini 剩余 0%") and q["low"] is True'
check "汇总：一组有两个窗口，只留剩余最少的那个" summary-two-windows 'q["text"].split(" ｜ ")[0].startswith("Gemini 今日 剩余 40%") and q["text"].split(" ｜ ")[1].startswith("Claude/GPT 剩余 98% · ") and "本周" not in q["text"]'
check "汇总：独立额度池（Gemini 4 Argon）保留名字，每组一行" summary-multi-pool 'q["text"].split(" ｜ ")[0].startswith("Gemini 本周 剩余 99%") and q["text"].split(" ｜ ")[1].startswith("Gemini 4 Argon 剩余 46% · ") and q["text"].split(" ｜ ")[2].startswith("Claude/GPT") and len(q["text"].split(" ｜ ")) == 3 and "Five Hour" not in q["text"]'
check "汇总：5h 最紧时显示成「5小时」" summary-5h-tightest 'q["text"].split(" ｜ ")[0].startswith("Gemini 5小时 剩余 30%") and q["text"].split(" ｜ ")[1].startswith("Claude/GPT 剩余 100% · ") and "本周" not in q["text"]'
check "汇总：两个窗口一样紧（50%），不管接口顺序都显示 5小时 和它的重置时间" summary-tie-5h-first 'q["text"].split(" ｜ ")[0].startswith("Gemini 5小时 剩余 50% · ") and q["text"].split(" ｜ ")[0].endswith(" 重置")'
check "汇总：同上，周额度排在前面结果一样" summary-tie-weekly-first 'q["text"].split(" ｜ ")[0].startswith("Gemini 5小时 剩余 50% · ")'
check "汇总：5h 满了显示周额度和重置时间" summary-multi-pool 'q["text"].split(" ｜ ")[0].startswith("Gemini 本周 剩余 99% · ") and q["text"].split(" ｜ ")[2].startswith("Claude/GPT 本周 剩余 100% · ")'
check "汇总：周额度 ≤10% 时不被 5h 盖住" summary-weekly-low 'q["text"].split(" ｜ ")[0].startswith("Gemini 本周 剩余 5% · ") and q["low"] is True'
check "汇总：每一行都带重置时间" summary-all-50 'all(seg.endswith(" 重置") for seg in q["text"].split(" ｜ ")) and len(q["text"].split(" ｜ ")) == 3'
# 2026-11-24 实测：Gemini 4 Argon 并进了「Gemini Models」，不再单独一组：回到两行，bars 里没有 Argon
check "汇总：Argon 并进 Gemini 后两组两行" summary-argon-merged 'len(q["text"].split(" ｜ ")) == 2 and q["text"].split(" ｜ ")[0].startswith("Gemini 5小时 剩余 96%") and q["text"].split(" ｜ ")[1].startswith("Claude/GPT 本周 剩余 100%") and "Argon" not in q["text"] and [b["group"] for b in q["bars"]] == ["Gemini", "Gemini", "Claude/GPT", "Claude/GPT"] and q["low"] is False'
# 合并显示用的结构化额度条 bars：每个窗口一项 {label, left, reset?, group}，同一个池的窗口挨着排（短窗口在前）；排版（Gemini + Arg 一行、Agy C/G 另起一行）在网页层
check "bars：每个窗口一项，label = 池名 + 窗口名，同一个池挨着排" summary-multi-pool '[b["label"] for b in q["bars"]] == ["Gemini 5小时", "Gemini 本周", "Argon 本周", "Claude/GPT 5小时", "Claude/GPT 本周"] and [b["group"] for b in q["bars"]] == ["Gemini", "Gemini", "Argon", "Claude/GPT", "Claude/GPT"] and [b["left"] for b in q["bars"]] == [1, 0.99, 0.46, 1, 1] and all(isinstance(b["reset"], int) and b["reset"] > 1.7e9 for b in q["bars"])'
check "bars：窗口名按接口的窗口 id（今日 / 本周），没有 Argon 时只有两个池" summary-two-windows '[b["label"] for b in q["bars"]] == ["Gemini 今日", "Gemini 本周", "Claude/GPT 本周"]'
check "bars：全部用完（比例被省略）= left 0，每项都带 reset" summary-all-used-up 'len(q["bars"]) == 5 and all(b["left"] == 0 and "reset" in b for b in q["bars"])'
check "bars：没有重置时间就不写 reset 字段" summary-no-reset 'q["bars"] == [{"label": "Gemini 本周", "left": 0.7, "group": "Gemini"}]'
check "汇总是空的：不显示（程序会退回查用户状态）" summary-empty 'q == {}'
check "CLI usage JSON：command.data.groups 解析并忽略 1970 重置时间" cli-usage 'q["text"].startswith("Gemini 5小时 剩余 70%") and "Claude/GPT 本周 剩余 50%" in q["text"] and "reset" not in [b for b in q["bars"] if b["label"] == "Claude/GPT 5小时"][0]'
# 令牌在哪：Antigravity 2.34 起不写在启动参数里了，写在 ~/.gemini/antigravity/daemon/hub_<端口>.json（2026-11 实测 2.34.0）
D=$(mktemp -d); trap 'rm -rf "$D"' EXIT
hub() {   # 名字 期望（q 是结果），目录 $D 由调用前准备好
  out=$(perl -e 'alarm 5; exec @ARGV' "$BIN" --agy-hub-probe "$D" 2>/dev/null || echo '"（没有输出）"')
  python3 - "$1" "$2" "$out" <<'PY' || fail=1
import json, sys
name, expect, out = sys.argv[1:4]
try: q = json.loads(out)
except Exception: q = "bad"
ok = False
try: ok = bool(eval(expect, {"q": q}))
except Exception: pass
print(("PASS" if ok else "FAIL"), name, "" if ok else out)
sys.exit(0 if ok else 1)
PY
}
ALIVE=$$; DEAD=2147480
hub "没有 daemon 文件：null（程序退回查启动参数，兼容旧版）" 'q is None'
printf '{"pid":%s,"httpsPort":51880,"httpPort":51881,"lsVersion":"2.34.0","csrfToken":"tok-live"}' $ALIVE > "$D/hub_51881.json"
hub "新版：从 hub 文件取 pid、两种端口、令牌、版本" 'q == {"pid": '$ALIVE', "token": "tok-live", "https": 51880, "http": 51881, "version": "2.34.0"}'
printf '{"pid":%s,"httpsPort":40000,"csrfToken":"tok-dead"}' $DEAD > "$D/hub_40001.json"
hub "进程已经没了的旧文件不认（哪怕更新）" 'q["token"] == "tok-live"'
printf '{"pid":%s,"httpsPort":50000,"csrfToken":"tok-old"}' $ALIVE > "$D/hub_50001.json"; touch -t 202001010000 "$D/hub_50001.json"
hub "几个都活着：取最新改过的那个" 'q["token"] == "tok-live"'
printf '{"pid":%s,"httpsPort":51880,"csrfToken":""}' $ALIVE > "$D/hub_51881.json"
hub "令牌是空的不认，退到别的文件" 'q["token"] == "tok-old"'
printf '{"pid":%s,"csrfToken":"tok-noport"}' $ALIVE > "$D/hub_51881.json"
hub "没写端口：端口不给（程序回头查监听端口）" 'q == {"pid": '$ALIVE', "token": "tok-noport", "version": ""}'
printf '{"pid":%s,"httpsPort":0,"httpPort":60808,"lsVersion":"2.42.0","csrfToken":"tok-http"}' $ALIVE > "$D/hub_51881.json"
hub "2.42 起：httpsPort 是 0 = 没开，不当端口" 'q == {"pid": '$ALIVE', "token": "tok-http", "http": 60808, "version": "2.42.0"}'
echo 'not json' > "$D/hub_51881.json"
hub "坏文件跳过" 'q["token"] == "tok-old"'

cli() {
  out=$(CROSSPET_AGY_BIN="$(pwd)/tests/fake_agy.py" FAKE_AGY_MODE="$2" CROSSPET_AGY_TIMEOUT="${3:-5}" perl -e 'alarm 5; exec @ARGV' "$BIN" --agy-cli-probe 2>/dev/null || echo '{"error":"no output"}')
  python3 - "$1" "$4" "$out" <<'PY' || fail=1
import json, sys
name, expect, out = sys.argv[1:4]
try: q = json.loads(out)
except Exception: q = None
ok = False
try: ok = bool(eval(expect, {"q": q}))
except Exception: pass
print(("PASS" if ok else "FAIL"), name, "" if ok else out)
sys.exit(0 if ok else 1)
PY
}
cli "agy CLI：正常查询" ok 5 'q["text"].startswith("Gemini 5小时 剩余 70%") and q["low"] is False'
cli "agy CLI：夹杂前置日志行也能提取 JSON" noisy 5 'q["text"].startswith("Gemini 5小时 剩余 70%")'
cli "agy CLI：未登录返回错误信息" auth 5 '"error" in q and "not logged" in q["error"]'
cli "agy CLI：stderr 错误回退提示" stderr 5 '"error" in q and "connection refused" in q["error"]'
cli "agy CLI：查额度时关掉 agy 自己的自动更新检查（#95）" updatecheck 5 'q["text"].startswith("Gemini 5小时 剩余 70%")'
cli "agy CLI：超时及时终止" hang 0.2 '"error" in q and "超时" in q["error"]'
test "$("$BIN" --agy-cli-tick-probe 120 30)" = "yes" || { echo "FAIL cli tick busy yes"; fail=1; }
test "$("$BIN" --agy-cli-tick-probe 60 30)" = "no" || { echo "FAIL cli tick busy no"; fail=1; }
test "$("$BIN" --agy-cli-tick-probe 200 -1)" = "no" || { echo "FAIL cli tick idle no"; fail=1; }
test "$("$BIN" --agy-cli-tick-probe 300 -1)" = "yes" || { echo "FAIL cli tick idle yes"; fail=1; }
# 真的去连一个假的 Antigravity 服务：换端口、换协议都要能自己找到（tests/fake_antigravity.py）
live() {   # 名字 模式 期望（q 是 {quota, route, tried}，leaked 是令牌有没有被转走）
  L=$(mktemp -d "$D/live.XXXX"); mkfifo "$L/in"
  python3 tests/fake_antigravity.py "$2" "$L" < "$L/in" > "$L/out" & exec 9> "$L/in"
  for _ in $(seq 100); do [ -s "$L/out" ] && break; sleep .05; done
  out=$(perl -e 'alarm 30; exec @ARGV' "$BIN" --agy-live-probe "$L" 2>/dev/null || true)
  exec 9>&-; wait $! 2>/dev/null || true
  python3 - "$1" "$3" "$out" "$L/leaked" <<'PY' || fail=1
import json, os, sys
name, expect, out, leak = sys.argv[1:5]
try: q = json.loads(out)
except Exception: q = None
ok = False
try: ok = bool(eval(expect, {"q": q, "json": json, "leaked": os.path.exists(leak)}))
except Exception: pass
print(("PASS" if ok else "FAIL"), name, "" if ok else out)
sys.exit(0 if ok else 1)
PY
}
live "连接：2.42 只开 HTTP 也问得到，一次就中" http 'q["quota"]["text"].startswith("Gemini") and q["route"].startswith("http ") and q["tried"] == []'
live "连接：旧版自签名 HTTPS 照旧" https 'q["quota"]["text"].startswith("Gemini") and q["route"].startswith("https ") and q["tried"] == []'
live "连接：文件里的端口不对，查它实际在听的端口" moved 'q["quota"]["text"].startswith("Gemini") and q["route"].startswith("http ") and len(q["tried"]) >= 2'
live "连接：文件里没写端口也找得到" nofields 'q["quota"]["text"].startswith("Gemini")'
live "连接：都不行时写清楚每种连法的结果" denied 'q["quota"] is None and any("HTTP 401" in t for t in q["tried"]) and "tok-fake" not in json.dumps(q)' 
live "连接：不跟着跳转走，令牌不会被带到别处" redirect 'q["quota"] is None and not leaked and any("HTTP 302" in t for t in q["tried"])'
exit $fail
