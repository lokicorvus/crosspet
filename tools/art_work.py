#!/usr/bin/env python3
"""为美术生产线生成小工单、接续检查和文字回执；不生成图片或修改任务状态。"""
import argparse
import collections
import contextlib
import hashlib
import importlib.util
import json
import os
import re
import shlex
import subprocess
import sys
import uuid
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PENDING = {"待画", "机检不过", "退回"}
MIB = 1024 * 1024


def read_json(path):
    return json.loads(Path(path).read_text())


def snapshot(path):
    path = Path(path)
    if not path.is_file():
        return {"path": str(path), "exists": False}
    return {"path": str(path), "exists": True, "bytes": path.stat().st_size,
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}


def batch_path(root, batch):
    if not batch or Path(batch).name != batch or batch in {".", ".."}:
        raise ValueError("批次必须是 art/任务/ 下的一个文件夹名")
    path = root / "art" / "任务" / batch
    if not (path / "状态.json").is_file():
        raise ValueError(f"没有批次状态文件：{path / '状态.json'}")
    return path


def versions(directory, char, pose):
    found = []
    legacy = directory / f"{char}__{pose}.png"
    if legacy.is_file():
        found.append((0, legacy))
    for p in directory.glob(f"{char}__{pose}__v*.png"):
        m = re.fullmatch(rf"{re.escape(char)}__{re.escape(pose)}__v(\d+)\.png", p.name)
        if m and p.is_file():
            found.append((int(m[1]), p))
    return sorted(found)


def prompt_paths(text):
    """只取提示词文件明确列出的附件，不根据角色/姿态模板另加参考图。"""
    header = text.split("## 提示词", 1)[0]
    output = re.search(r"保存到[：:]\s*`([^`]+)`", header)
    attached, active = [], False
    for line in header.splitlines():
        if line.lstrip().startswith("-") and "附件" in line:
            active = True
            attached.extend(re.findall(r"`([^`]+)`", line))
        elif active and re.match(r"^\s+\d+[.、)]", line):
            attached.extend(re.findall(r"`([^`]+)`", line))
        elif active and line.strip() and not line.startswith(" "):
            active = False
    return output[1] if output else None, attached


def resolve_reference(root, declared):
    p = Path(declared)
    p = (p if p.is_absolute() else root / p).resolve()
    m = re.fullmatch(r"(.+)__(.+)__vN\.png", p.name)
    if not m:
        return {"declared": declared, "dynamic": False, **snapshot(p)}
    char, pose = m.groups()
    vs = versions(p.parent, char, pose)
    state_file = p.parent.parent / "状态.json"
    st = read_json(state_file) if state_file.is_file() else {"items": []}
    item = next((i for i in st["items"] if i["char"] == char and i["pose"] == pose), {})
    picked = [v for v in vs if v[0] == item.get("pick")]
    chosen = (picked or vs or [None])[-1]
    ref = {"declared": declared, "dynamic": True, "pattern": str(p),
           **snapshot(chosen[1] if chosen else p)}
    if item.get("state") in PENDING:
        ref["dependency"] = {"batch": p.parent.parent.name, "key": f"{char}:{pose}"}
    return ref


def describe_item(root, batch, item, number):
    directory = batch_path(root, batch)
    key = f"{item['char']}:{item['pose']}"
    prompt = directory / "提示词" / f"{item['char']}__{item['pose']}.md"
    info = {"key": key, "number": number, "char": item["char"], "pose": item["pose"],
            "state": item["state"], "notes": item.get("notes", []),
            "prompt": snapshot(prompt), "issues": []}
    if not prompt.is_file():
        info.update(references=[], versions=[], next_output=None)
        info["issues"].append("缺少提示词文件；不得自行重写后开画")
        return info
    output, attachments = prompt_paths(prompt.read_text())
    info["references"] = [resolve_reference(root, x) for x in attachments]
    if not attachments:
        info["issues"].append("未识别到明确附件；先核对原提示词，不能默认为无参考图")
    for ref in info["references"]:
        if not ref["exists"] and not ref.get("dependency"):
            info["issues"].append(f"附件缺失：{ref['declared']}")
    vs = versions(directory / "成品", item["char"], item["pose"])
    info["versions"] = [{"version": n, "path": str(p)} for n, p in vs]
    info["baseline_version"] = max((n for n, _ in vs), default=-1)
    next_number = max(1, info["baseline_version"] + 1)
    if output:
        p = Path(output)
        p = (p if p.is_absolute() else root / p).resolve()
        expected = (directory / "成品").resolve()
        if p.parent != expected or not re.fullmatch(
                rf"{re.escape(item['char'])}__{re.escape(item['pose'])}__vN\.png", p.name):
            info["issues"].append("保存路径不符合本批次版本命名；请核对原提示词")
            info["next_output"] = None
        else:
            info["next_output"] = str(p.with_name(p.name.replace("__vN.png", f"__v{next_number}.png")))
    else:
        info["next_output"] = None
        info["issues"].append("未识别到保存路径；先核对原提示词")
    return info


def reference_bytes(items):
    """原附件一次以 base64 回传时的估算量；不是模型实际请求体测量值。"""
    unique = {r["path"]: r for i in items for r in i["references"] if r.get("exists")}
    return sum(4 * ((r["bytes"] + 2) // 3) for r in unique.values())


def build_plan(root, batch, max_items=2, reference_budget=6 * MIB, worker_python=None):
    if max_items < 1 or reference_budget <= 0:
        raise ValueError("每单项目数和参考图预算必须为正数")
    root = root.resolve()
    directory = batch_path(root, batch)
    st = read_json(directory / "状态.json")
    items = [describe_item(root, batch, item, n) for n, item in enumerate(st["items"], 1)
             if item["state"] in PENDING]
    packets, current = [], []
    for item in items:
        if current and (len(current) >= max_items or current[0]["char"] != item["char"]
                        or reference_bytes(current + [item]) > reference_budget):
            packets.append(current)
            current = []
        current.append(item)
    if current:
        packets.append(current)
    return {"schema": 1, "root": str(root), "batch": batch,
            "worker_python": str(Path(worker_python or sys.executable).absolute()),
            "created_at": datetime.now().astimezone().isoformat(),
            "max_items": max_items, "reference_budget_bytes": reference_budget,
            "state_snapshot": snapshot(directory / "状态.json"),
            "state_counts": dict(collections.Counter(i["state"] for i in st["items"])),
            "pending_count": len(items),
            "packets": [{"number": n, "items": group,
                         "reference_bytes_estimate": reference_bytes(group),
                         "reference_budget_exceeded": reference_bytes(group) > reference_budget}
                        for n, group in enumerate(packets, 1)]}


def packet_markdown(plan, packet, packet_path):
    root = Path(plan["root"])
    python = plan.get("worker_python", "python3")
    helper = root / "tools" / "art_work.py"
    inspect_command = shlex.join([python, str(helper), "inspect", str(packet_path)])
    receipt_command = shlex.join([python, str(helper), "receipt", str(packet_path)])
    verify_command = shlex.join([python, str(helper), "verify", str(packet_path)])
    check_command = shlex.join([python, str(root / "tools/art.py"), "check", plan["batch"]])
    lines = [f"# 绘图工单 {packet['number']:03d} · {plan['batch']}", "",
             f"只处理本单 {len(packet['items'])} 项，按下列顺序逐张进行；完成后回总控，不继续扫整批。",
             f"先读 `{root / 'art/AGENTS.md'}` 和 `{root / 'art/批量绘图流程.md'}`。",
             f"开始前运行 `{inspect_command}`；存在旧工单、缺图或未完成依赖时先处理报告项。",
             "提示词与附件都以原文件为准。本单不内嵌图片；路径本身不代表工具已收到附件。",
             "生成必须使用原提示词列出的原图、顺序及透明设置，审阅缩略图不得替代生成附件。", ""]
    if packet["reference_budget_exceeded"]:
        lines += ["**本单必需参考图已超过软预算。不要少附图或静默压缩原参考；先回总控确定输入方案。**", ""]
    for item in packet["items"]:
        baseline = item.get("baseline_version", -1)
        baseline_label = f"v{baseline}" if baseline >= 0 else "尚无版本"
        lines += [f"## {item['number']}. {item['key']}", "",
                  f"- 状态快照：{item['state']}；执行前重新检查当前状态。",
                  f"- 原提示词：`{item['prompt']['path']}`。",
                  f"- 下一保存路径提示：`{item.get('next_output')}`；这不是预留，写入前重新查版本且禁止覆盖。",
                  f"- 工单创建时最高版本：{baseline_label}。本单每项最多新画 3 次（首次加 2 次机检重画），断线接续不重置次数。",
                  "- 附件（保持顺序，当前动作才读取）："]
        for n, ref in enumerate(item["references"], 1):
            suffix = "；动态版本，生成前重新解析用户 pick／最新版本" if ref["dynamic"] else ""
            if ref.get("dependency"):
                dep = ref["dependency"]
                suffix += f"；先完成 {dep['batch']} / {dep['key']}，不得把过期底图当作新成果"
            lines.append(f"  {n}. `{ref['path']}`{suffix}")
        lines += [f"- 注意：{issue}" for issue in item["issues"]]
        if item["notes"]:
            lines += ["- 退回原因见原提示词与状态文件，不得在接续时丢失。"]
        lines += ["", f"保存后运行 `{check_command}`。",
                  f"再运行 `{verify_command}`，逐版检查本单新增文件而不修改 pick 或任务状态。",
                  "确认检查实际覆盖本次新增版本。机检不等于用户验收；不改 pick、不验收、不导入。", ""]
    lines += ["## 接续与回执", "",
              "发生断线时，先 inspect 同一份工单，检查文件是否已落盘，不能直接重复生成。",
              "inspect 要求先补机检时，先运行原有 check；达到本单重画上限时回报总控，不能新建工单绕过上限。",
              "每项至少看一张适合审阅的预览；只有细节不足时再看局部或原图，不为了减流量跳过视觉检查。",
              f"结束后运行 `{receipt_command}`，向总控仅返回回执文件路径、完成/未完成项目与需要用户判断的问题。",
              "不要向总控重新发送全部原图、参考图、浏览器截图或整套工具输出。", ""]
    return "\n".join(lines)


def write_plan(plan, out):
    out = Path(out).resolve()
    out.mkdir(parents=True, exist_ok=False)
    (out / "manifest.json").write_text(json.dumps(plan, ensure_ascii=False, indent=2) + "\n")
    summary = [f"# 绘图总控 · {plan['batch']}", "",
               f"状态：{json.dumps(plan['state_counts'], ensure_ascii=False)}；待执行 {plan['pending_count']} 项。",
               "工单是只读快照；状态.json、原提示词及用户当前决定为准。总控默认用全新子 agent 执行，用户不必手工开绘图聊天。",
               "每批次只允许一个绘图子 agent 工作；新 agent 使用 fork_turns=none，只收工单路径和最小约束。总控不批量打开图片。", "",
               "## 自动接单", "",
               f"总控运行 `{shlex.join([plan.get('worker_python', 'python3'), str(Path(plan['root']) / 'tools/art_work.py'), 'dispatch', str(out / 'manifest.json')])}`。",
               "返回 ready 时，使用 spawn_arguments 调用当前环境的子 agent 工具；不要把本对话完整历史带过去。",
               "等待子 agent 结束，核对文字回执及当前文件后，再执行返回的 release_command 并接下一单。",
               "busy 时等待已有工作，blocked 时处理具体阻碍，done 时汇总；不能循环新建 agent 绕过问题。", ""]
    for packet in plan["packets"]:
        sub = out / f"{packet['number']:03d}"
        sub.mkdir()
        data = {k: v for k, v in plan.items() if k != "packets"}
        data["packet"] = packet
        (sub / "packet.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
        (sub / "工单.md").write_text(packet_markdown(plan, packet, sub / "packet.json"))
        summary.append(f"- [工单 {packet['number']:03d}]({packet['number']:03d}/工单.md)："
                       + "、".join(i["key"] for i in packet["items"]))
    if not plan["packets"]:
        summary.append("没有待画、机检不过或退回的项目；不要重画待验收、通过、已导入的图片。")
    summary += ["", "工单完成后收取文字回执，再根据当前状态决定是否需要重新编单。",
                "已有工单部分执行或断线时，接续同一份 packet.json，勿用重新编单重置本轮尝试次数。", ""]
    (out / "总控.md").write_text("\n".join(summary))
    return out / "总控.md"


def inspect_packet(path):
    packet = read_json(path)
    root, batch = Path(packet["root"]), packet["batch"]
    st = read_json(batch_path(root, batch) / "状态.json")
    current = {f"{i['char']}:{i['pose']}": (n, i) for n, i in enumerate(st["items"], 1)}
    result = {"batch": batch, "packet": str(Path(path).resolve()), "items": []}
    for old in packet["packet"]["items"]:
        if old["key"] not in current:
            result["items"].append({"key": old["key"], "action": "stop", "issues": ["项目已不在当前状态中"]})
            continue
        number, item = current[old["key"]]
        now = describe_item(root, batch, item, number)
        new = [v for v in now["versions"] if v["version"] > old.get("baseline_version", -1)]
        now.update(new_versions=new, attempts_used=len(new), attempts_remaining=max(0, 3 - len(new)),
                   checked_version=item.get("version"), checks=item.get("checks", []))
        now["reference_bytes_estimate"] = reference_bytes([now])
        changed = now["prompt"].get("sha256") != old["prompt"].get("sha256")
        for before, after in zip(old["references"], now["references"]):
            if not before["dynamic"] and before.get("sha256") != after.get("sha256"):
                changed = True
        if item["state"] not in PENDING:
            action = "skip"
        elif changed:
            action = "stale"
            now["issues"].append("提示词或固定附件已变化；回总控核对后重新编单")
        elif now["issues"]:
            action = "stop"
        elif new and (item["state"] == "待画" or new[-1]["version"] != item.get("version")):
            action = "check_existing_first"
        elif len(new) >= 3:
            action = "attempt_limit"
        elif any(r.get("dependency") for r in now["references"]):
            action = "wait_dependency"
        elif now["reference_bytes_estimate"] > packet["reference_budget_bytes"]:
            action = "reference_budget"
            now["issues"].append("单项必需参考超过软预算；先回总控确定输入方式，不减少或降质生成附件")
        else:
            action = "draw"
        now["action"] = action
        result["items"].append(now)
    return result


def coordination_path(root, batch):
    key = hashlib.sha256(str(batch_path(root, batch).resolve()).encode()).hexdigest()[:20]
    return root / "output" / "art-work" / ".dispatch" / f"{key}.json"


@contextlib.contextmanager
def coordination_guard(path):
    """串行化预约和解除操作；工作占用本身由持久记录表示，不依赖 CLI 存活。"""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.with_suffix(".mutex").open("a+b") as handle:
        if os.name == "nt":
            import msvcrt
            handle.seek(0, 2)
            if handle.tell() == 0:
                handle.write(b"0")
                handle.flush()
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl
            fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
        try:
            yield
        finally:
            if os.name == "nt":
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(handle.fileno(), fcntl.LOCK_UN)


def worker_message(root, packet_path, owner):
    return (f"你是本份绘图工单的独立执行 agent，不是总控，不再递归派发绘图 agent。项目目录：{root}。\n"
            f"只处理这份工单：{packet_path.parent / '工单.md'}\n"
            f"调度占用标识：{owner}；总控已预留本批次，不要自行解除占用。\n"
            f"先读 {root / 'art/AGENTS.md'}、{root / 'art/批量绘图流程.md'} 和工单。"
            "先确认内置生图工具实际可用，再执行工单内的 inspect。"
            "只按当前有效的提示词和规定原图附件逐张生成，保留透明设置与所有旧版。"
            "依赖未完成时不越过顺序，已有文件先补检查，不重新编单重置次数。"
            "完成必要视觉检查、批次 check、逐版 verify 和 receipt。"
            "不改 pick、不验收或导入、不改网络与防漏配置。\n"
            "本单结束即停止。最终只返回：结果状态 completed/blocked/failed、回执绝对路径、新增文件路径、检查与视觉结论、未完成项和需用户决定的问题。"
            "不得回传图片、base64、整页截图或生图工具原始结果；工具不可用或有阻碍时如实返回文字原因。")


def progress_snapshot(status):
    return [{k: item.get(k) for k in ("key", "state", "versions", "checked_version", "checks")}
            for item in status["items"]]


def dispatch_manifest(path, resume_reason=None):
    """为下一单预留批次并产生 spawn 参数；实际派发由总控的协作工具完成。"""
    path = Path(path).resolve()
    plan = read_json(path)
    root, batch = Path(plan["root"]), plan["batch"]
    lease_path = coordination_path(root, batch)
    with coordination_guard(lease_path):
        if lease_path.exists():
            lease = read_json(lease_path)
            return {"status": "busy", "batch": batch, "owner": lease["owner"],
                    "packet": lease["packet"], "created_at": lease["created_at"],
                    "advice": "先等待并核对原子 agent；占用不自动超时，避免仍在生图时重复派发。"}
        halt_path = lease_path.with_suffix(".halt.json")
        if halt_path.exists():
            halt = read_json(halt_path)
            if not resume_reason or not resume_reason.strip():
                return {"status": "blocked", "batch": batch, "action": "dispatch_paused",
                        "previous_result": halt,
                        "advice": "上轮无进展或有未解决阻碍。处理具体原因后，用 --resume-reason 说明处理结果；新建清单不会清除暂停。"}
            with lease_path.with_suffix(".resolutions.jsonl").open("a") as log:
                log.write(json.dumps({"time": datetime.now().astimezone().isoformat(),
                                      "reason": resume_reason.strip(), "previous_result": halt},
                                     ensure_ascii=False) + "\n")
            halt_path.unlink()
        for packet in plan["packets"]:
            packet_path = path.parent / f"{packet['number']:03d}" / "packet.json"
            status = inspect_packet(packet_path)
            remaining = [i for i in status["items"] if i["action"] != "skip"]
            if not remaining:
                continue
            first = remaining[0]
            if first["action"] not in {"draw", "check_existing_first"}:
                return {"status": "blocked", "packet": str(packet_path), "key": first["key"],
                        "action": first["action"], "issues": first.get("issues", []),
                        "advice": "按原工单解决阻碍；不得用新建工单清零重画次数或绕过依赖。"}
            owner = f"art_{packet['number']:03d}_{uuid.uuid4().hex[:10]}"
            lease = {"owner": owner, "batch": batch, "manifest": str(path),
                     "packet": str(packet_path), "created_at": datetime.now().astimezone().isoformat(),
                     "progress_before": progress_snapshot(status)}
            pending = lease_path.with_suffix(".pending")
            pending.write_text(json.dumps(lease, ensure_ascii=False, indent=2) + "\n")
            pending.replace(lease_path)
            python = plan.get("worker_python", sys.executable)
            return {"status": "ready", "batch": batch, "packet": str(packet_path), "owner": owner,
                    "spawn_arguments": {"task_name": owner, "fork_turns": "none",
                                        "message": worker_message(root, packet_path, owner)},
                    "release_command": shlex.join([python, str(root / "tools/art_work.py"),
                                                   "release", str(path), "--owner", owner]),
                    "blocked_release_command": shlex.join([python, str(root / "tools/art_work.py"),
                                                           "release", str(path), "--owner", owner,
                                                           "--outcome", "blocked"]),
                    "after_spawn": "等待该 agent 结束并核对回执/文件后解除占用。下一单必须新建 agent，不复用视觉上下文。"}
        return {"status": "done", "batch": batch, "advice": "没有剩余可执行项目，汇总当前状态，用户仍负责验收和导入。"}


def release_dispatch(path, owner, outcome="completed", reason=""):
    if outcome not in {"completed", "blocked", "failed"}:
        raise ValueError("未知执行结果")
    plan = read_json(path)
    lease_path = coordination_path(Path(plan["root"]), plan["batch"])
    with coordination_guard(lease_path):
        if not lease_path.exists():
            return {"status": "already_released"}
        lease = read_json(lease_path)
        if lease["owner"] != owner or lease["manifest"] != str(Path(path).resolve()):
            raise ValueError("占用标识或清单不匹配，不能解除另一个工作的占用")
        current = progress_snapshot(inspect_packet(lease["packet"]))
        progress = current != lease["progress_before"]
        paused = outcome != "completed" or not progress
        result = {"status": "released", "owner": owner, "outcome": outcome,
                  "progress": progress, "paused": paused,
                  "reason": reason.strip() or ("no_progress" if not progress else outcome),
                  "packet": lease["packet"], "finished_at": datetime.now().astimezone().isoformat()}
        if paused:
            lease_path.with_suffix(".halt.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
        lease_path.unlink()
    return result


def check_context(item):
    value = {"prompt": item.get("prompt", {}).get("sha256"),
             "references": [(r["path"], r.get("sha256")) for r in item.get("references", [])]}
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def verify_packet(path, checker=None):
    """复用原有逐图检查函数，证据只写在工单目录，选版和状态完全不变。"""
    result, packet = inspect_packet(path), read_json(path)
    state = read_json(batch_path(Path(packet["root"]), packet["batch"]) / "状态.json")
    if checker is None:
        source = Path(packet["root"]) / "tools" / "art.py"
        spec = importlib.util.spec_from_file_location("_crosspet_art_checks", source)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)

        def checker(item, version):
            return module.check_image(Path(version["path"]), item["char"], item["pose"],
                                      batch=packet["batch"], st=state)
    evidence_path = Path(path).resolve().parent / "机检记录.json"
    records = read_json(evidence_path).get("files", {}) if evidence_path.is_file() else {}
    checked = []
    for item in result["items"]:
        context = check_context(item)
        for version in item.get("new_versions", []):
            image = snapshot(version["path"])
            old = records.get(version["path"], {})
            if old.get("sha256") == image.get("sha256") and old.get("context_sha256") == context:
                checked.append(old)
                continue
            record = {**image, "version": version["version"], "context_sha256": context,
                      "checked_at": datetime.now().astimezone().isoformat(),
                      "checker": "tools/art.py check_image"}
            try:
                record["checks"] = checker(item, version)
                if snapshot(version["path"]).get("sha256") != image.get("sha256"):
                    raise ValueError("检查期间文件发生变化")
            except Exception as error:
                record["checks"] = [{"level": "fail", "msg": f"无法完成逐版机检：{error}"}]
            records[version["path"]] = record
            checked.append(record)
    evidence = {"files": records}
    pending = evidence_path.with_suffix(".json.pending")
    pending.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n")
    pending.replace(evidence_path)
    return {"evidence": str(evidence_path), "checked_files": len(checked),
            "failed_files": sum(any(c["level"] == "fail" for c in r["checks"]) for r in checked)}


def receipt(path):
    result = inspect_packet(path)
    evidence_path = Path(path).resolve().parent / "机检记录.json"
    verified = read_json(evidence_path).get("files", {}) if evidence_path.is_file() else {}
    lines = [f"# 绘图回执 · {result['batch']}", "",
             f"记录时间：{datetime.now().astimezone().isoformat()}",
             "此回执反映当前文件和状态，不代表用户验收或导入。", ""]
    for i in result["items"]:
        lines += [f"## {i['key']}", "", f"- 当前状态：{i.get('state', '未知')}；接续动作：{i['action']}。"]
        for v in i.get("new_versions", []):
            covered = v["version"] == i.get("checked_version")
            proof = verified.get(v["path"], {})
            if (proof.get("sha256") == snapshot(v["path"]).get("sha256")
                    and proof.get("context_sha256") == check_context(i)):
                checks = proof.get("checks", [])
                status = "不通过" if any(c["level"] == "fail" for c in checks) else "通过（仍需视觉检查及用户验收）"
                lines.append(f"- 新增 v{v['version']}：`{v['path']}`；逐版机检{status}。")
                lines += [f"  - {c['level']}：{c['msg']}" for c in checks]
            else:
                lines.append(f"- 新增 v{v['version']}：`{v['path']}`；"
                             + ("当前机检覆盖该版。" if covered else "当前状态里的机检未覆盖该版，不能宣称机检通过。"))
        if "attempts_used" in i:
            lines.append(f"- 本单已新增 {i['attempts_used']} 版；剩余尝试 {i['attempts_remaining']} 次。")
        for c in i.get("checks", []):
            lines.append(f"- 机检 {c.get('level', '')}：{c.get('msg', '')}")
        lines += [f"- 待处理：{x}" for x in i.get("issues", [])] + [""]
    return "\n".join(lines)


def audit_rollout(path):
    """只统计 response_item 中的视觉块，避免把 event_msg 的重复副本也计入。"""
    count = visual_bytes = payload_bytes = invalid = compactions = 0
    unique = set()
    with Path(path).open() as source:
        for line in source:
            try:
                obj = json.loads(line)
            except ValueError:
                invalid += 1
                continue
            if obj.get("type") == "compacted":
                compactions += 1
            if obj.get("type") != "response_item":
                continue
            item = obj.get("payload", {})
            payload_bytes += len(json.dumps(item, ensure_ascii=False, separators=(",", ":")).encode())
            for field in ("content", "output"):
                blocks = item.get(field)
                if not isinstance(blocks, list):
                    continue
                for block in blocks:
                    if not isinstance(block, dict) or block.get("type") not in {"input_image", "image"}:
                        continue
                    url = block.get("image_url", block.get("url", ""))
                    if isinstance(url, dict):
                        url = url.get("url", "")
                    if not isinstance(url, str) or not url.startswith("data:image/"):
                        continue
                    count += 1
                    visual_bytes += len(url.encode())
                    unique.add(hashlib.sha256(url.encode()).hexdigest())
    return {"image_blocks": count, "unique_images": len(unique), "inline_image_bytes": visual_bytes,
            "response_payload_bytes": payload_bytes, "compaction_records": compactions, "invalid_lines": invalid,
            "measurement": "本地累计记录；不是当前有效上下文、单次请求大小、WebSocket 帧大小或服务端限制测量。",
            "advice": "已有大量视觉记录时，保留原聊天，在短绘图会话接续；不要通过增加重试次数解决相同请求反复断开。"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    plan = commands.add_parser("plan", help="读取待执行项目，生成总控清单与小工单")
    plan.add_argument("batch")
    plan.add_argument("--max-items", type=int, default=2)
    plan.add_argument("--reference-budget-mib", type=float, default=6,
                      help="单工单参考图回传软预算，非服务端限制；不自动压缩或删除必需参考图")
    plan.add_argument("--out", type=Path)
    plan.add_argument("--python", type=Path, default=Path(sys.executable),
                      help="绘图机检使用的现有 Python，需含 Pillow 和 NumPy；不安装依赖或修改系统环境")
    inspect = commands.add_parser("inspect", help="接续前重读真实状态、依赖及新增版本")
    inspect.add_argument("packet", type=Path)
    verify = commands.add_parser("verify", help="逐版机检新增文件，只写工单证据，不改 pick 或任务状态")
    verify.add_argument("packet", type=Path)
    report = commands.add_parser("receipt", help="生成文字回执，不发送图片")
    report.add_argument("packet", type=Path)
    audit = commands.add_parser("audit", help="只统计已有聊天记录的视觉数据，不输出内容")
    audit.add_argument("rollout", type=Path)
    dispatch = commands.add_parser("dispatch", help="预留下一工单，给总控生成全新子 agent 的启动参数")
    dispatch.add_argument("manifest", type=Path)
    dispatch.add_argument("--resume-reason", help="上轮暂停的原因已处理时，明确记录处理结果后恢复")
    release = commands.add_parser("release", help="子 agent 已结束且回执核对完成后，解除对应批次占用")
    release.add_argument("manifest", type=Path)
    release.add_argument("--owner", required=True)
    release.add_argument("--outcome", choices=["completed", "blocked", "failed"], default="completed")
    release.add_argument("--reason", default="")
    args = parser.parse_args()
    try:
        if args.command == "plan":
            probe = subprocess.run([str(args.python), "-c", "import PIL, numpy"],
                                   capture_output=True, text=True, timeout=10)
            if probe.returncode:
                raise ValueError("所选 Python 缺少 Pillow/NumPy；请用 --python 指向现有美术运行环境。未安装或修改任何依赖。")
            result = build_plan(ROOT, args.batch, args.max_items, int(args.reference_budget_mib * MIB), args.python)
            out = args.out or ROOT / "output" / "art-work" / args.batch / datetime.now().strftime("%Y%m%d-%H%M%S-%f")
            path = write_plan(result, out)
            print(f"待执行 {result['pending_count']} 项，生成 {len(result['packets'])} 个工单。\n总控清单：{path}")
        elif args.command == "inspect":
            print(json.dumps(inspect_packet(args.packet), ensure_ascii=False, indent=2))
        elif args.command == "verify":
            result = verify_packet(args.packet)
            print(json.dumps(result, ensure_ascii=False, indent=2))
            if result["failed_files"]:
                return 1
        elif args.command == "receipt":
            path = args.packet.resolve().parent / ("回执-" + datetime.now().strftime("%Y%m%d-%H%M%S-%f") + ".md")
            text = receipt(args.packet)
            with path.open("x") as output:
                output.write(text)
            print(f"文字回执：{path}")
        elif args.command == "dispatch":
            print(json.dumps(dispatch_manifest(args.manifest, args.resume_reason), ensure_ascii=False, indent=2))
        elif args.command == "release":
            print(json.dumps(release_dispatch(args.manifest, args.owner, args.outcome, args.reason), ensure_ascii=False, indent=2))
        else:
            print(json.dumps(audit_rollout(args.rollout), ensure_ascii=False, indent=2))
    except (OSError, ValueError, KeyError, subprocess.TimeoutExpired) as error:
        parser.exit(1, f"未执行：{error}\n")


if __name__ == "__main__":
    sys.exit(main())
