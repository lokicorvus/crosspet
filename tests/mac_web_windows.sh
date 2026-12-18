#!/bin/bash
# 需要 macOS 图形会话。编译实际窗口代码，替换入口，使用临时网页和独立程序标识。
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
files=()
for file in app/mac/*.swift; do
  [[ "$file" == app/mac/main.swift ]] || files+=("$file")
done
swiftc "${files[@]}" tests/MacWebWindowTests.swift -o "$tmp/WebWindowTests"
TMPDIR="$tmp/" "$tmp/WebWindowTests"
