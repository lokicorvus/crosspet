#!/bin/bash
# 导入存档的文件部分（macOS 外壳 SaveFile.swift）：断电接着做、写失败恢复、备份。bash tests/save_file_probe.sh
set -eu
cd "$(dirname "$0")/.."
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
swiftc -swift-version 5 -parse-as-library app/mac/SaveFile.swift tests/SaveFileProbe.swift -o "$T/probe"
"$T/probe" "$T/data"
