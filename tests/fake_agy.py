#!/usr/bin/env python3
"""假的 agy 命令：模拟 `--version` 和 `usage --json`，给 CrossPet 的测试用。
FAKE_AGY_MODE：ok / noisy / auth / stderr / hang / garbage / updatecheck
（updatecheck：没设 AGY_CLI_DISABLE_AUTO_UPDATE=true 就报错——真的 agy 这时会在后台起一个检查更新的进程，Windows 上闪黑框，#95）
"""
import json
import os
import sys
import time
from pathlib import Path

mode = os.environ.get("FAKE_AGY_MODE", "ok")
if sys.argv[1:] == ["--version"]:
    print("0.0.0-fake")
    sys.exit(0)
if sys.argv[1:3] != ["usage", "--json"]:
    sys.exit(2)

fixture = Path(__file__).resolve().parent / "fixtures" / "antigravity" / "cli-usage.json"
if mode == "updatecheck" and os.environ.get("AGY_CLI_DISABLE_AUTO_UPDATE") != "true":
    print("auto-update check spawned (AGY_CLI_DISABLE_AUTO_UPDATE not set)", file=sys.stderr, flush=True)
    sys.exit(1)
if mode == "hang":
    time.sleep(3600)
elif mode == "auth":
    print(json.dumps({"status": "ERROR", "error": "You are not logged into Antigravity."}), flush=True)
    sys.exit(1)
elif mode == "stderr":
    print("agy failed: connection refused", file=sys.stderr, flush=True)
    sys.exit(1)
elif mode == "garbage":
    print("not json", flush=True)
elif mode == "noisy":
    print("I1207 warning: experimental cli flag", flush=True)
    print("initializing local profile...", flush=True)
    print(json.dumps(json.loads(fixture.read_text(encoding="utf-8"))), flush=True)
else:
    print(json.dumps(json.loads(fixture.read_text(encoding="utf-8"))), flush=True)
