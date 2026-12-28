#!/bin/bash
# 导入存档整条流程（macOS）：真实页面和外壳代码，数据在临时目录。bash tests/mac_save.sh
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
files=()
for file in app/mac/*.swift; do
  [[ "$file" == app/mac/main.swift ]] || files+=("$file")
done
swiftc "${files[@]}" tests/MacSaveProbe.swift -o "$tmp/MacSaveProbe"
TMPDIR="$tmp/" "$tmp/MacSaveProbe"
