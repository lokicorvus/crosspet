#!/bin/sh
# Mac：WorkBuddy、Qoder 桌面版的包名认得对不对；它们自带的小工具、子进程不能算。用的是 App+Characters.swift 里真实的两个函数
#   sh tests/host_bundle_probe.sh
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
{ echo 'enum P {'; sed -n -e '/static func isWorkBuddy/,/^    }/p' -e '/static func isQoder/,/^    }/p' app/mac/App+Characters.swift; echo '}'
cat <<'S'
var bad = 0
func check(_ id: String, _ workbuddy: Bool, _ qoder: Bool) {
    if P.isWorkBuddy(id) != workbuddy || P.isQoder(id) != qoder { print("没过 \(id)"); bad += 1 }
}
check("com.tencent.workbuddy.mac", true, false)      // 国内版 5.13.2
check("com.workbuddy.workbuddy-ai", true, false)     // 国际版：按前缀
for id in ["com.tencent.workbuddy.mac.helper", "com.tencent.workbuddy.mac.helper.GPU", "com.tencent.workbuddy.mac.office",
           "com.tencent.workbuddy.mac.update-progress", "com.workbuddy.repair", "com.workbuddy.app.helper", "com.tencent.xinWeChat"] { check(id, false, false) }
check("com.qoder.app", false, true); check("com.qodercn.app", false, true); check("com.qoder.app.helper", false, false)
print(bad == 0 ? "全部通过" : "\(bad) 项没过"); if bad > 0 { fatalError() }
S
} > "$T/main.swift"
swiftc "$T/main.swift" -o "$T/probe" && "$T/probe"
