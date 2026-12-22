#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
files=()
for file in app/mac/*.swift; do
  [[ "$file" == app/mac/main.swift ]] || files+=("$file")
done
swiftc "${files[@]}" tests/MacPluginProbe.swift -o "$tmp/PluginProbe"
TMPDIR="$tmp/" "$tmp/PluginProbe"
