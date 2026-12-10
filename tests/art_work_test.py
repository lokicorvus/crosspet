"""工单不能误画已验收项目、丢失底图依赖或在断线恢复后重复生图。"""
import importlib.util
import concurrent.futures
import json
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "tools" / "art_work.py"
SPEC = importlib.util.spec_from_file_location("art_work", SCRIPT)
work = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(work)


class ArtWorkTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.batch = "测试批次"
        self.directory = self.root / "art" / "任务" / self.batch
        (self.directory / "提示词").mkdir(parents=True)
        (self.directory / "成品").mkdir()
        self.ref = self.root / "定妆.png"
        self.ref.write_bytes(b"original reference bytes")

    def state(self, items):
        (self.directory / "状态.json").write_text(json.dumps({"items": items}, ensure_ascii=False))

    def prompt(self, pose, attachment="定妆.png", char="pet", unique=False):
        p = self.directory / "提示词" / f"{char}__{pose}.md"
        refs = f"- 唯一附件：`{attachment}`\n" if unique else f"- 附件（按顺序附上）：\n  1. `{attachment}`\n"
        p.write_text(f"# test\n- 保存到：`art/任务/{self.batch}/成品/{char}__{pose}__vN.png`\n"
                     + refs + "\n## 提示词\n```text\nkeep exact face\n```\n")
        return p

    def packet(self, plan, index=0):
        out = self.root / "work"
        work.write_plan(plan, out)
        return out / f"{index + 1:03d}" / "packet.json"

    def test_plan_preserves_scope_order_and_all_source_bytes(self):
        items = [{"char": "pet", "pose": p, "state": s} for p, s in
                 [("idle", "通过"), ("left", "退回"), ("right", "机检不过"),
                  ("wait", "待验收"), ("run", "待画"), ("old", "已导入")]]
        self.state(items)
        for i in items:
            self.prompt(i["pose"], unique=True)
        before = {p: p.read_bytes() for p in self.root.rglob("*") if p.is_file()}
        plan = work.build_plan(self.root, self.batch)
        self.assertEqual([[x["key"] for x in p["items"]] for p in plan["packets"]],
                         [["pet:left", "pet:right"], ["pet:run"]])
        packet = self.packet(plan)
        self.assertEqual(plan["packets"][0]["items"][0]["references"][0]["path"], str(self.ref.resolve()))
        for p, data in before.items():
            self.assertEqual(p.read_bytes(), data, str(p))
        with self.assertRaises(FileExistsError):
            work.write_plan(plan, packet.parent.parent)

    def test_dynamic_base_waits_and_respects_the_users_selected_version(self):
        items = [{"char": "pet", "pose": "left", "state": "待画", "pick": 1},
                 {"char": "pet", "pose": "right", "state": "待画"}]
        self.state(items)
        self.prompt("left")
        self.prompt("right", f"art/任务/{self.batch}/成品/pet__left__vN.png")
        for n in [1, 2]:
            (self.directory / "成品" / f"pet__left__v{n}.png").write_bytes(f"v{n}".encode())
        packet = self.packet(work.build_plan(self.root, self.batch))
        right = work.inspect_packet(packet)["items"][1]
        self.assertEqual(right["action"], "wait_dependency")
        self.assertTrue(right["references"][0]["path"].endswith("v1.png"))
        items[0]["state"] = "待验收"
        self.state(items)
        right = work.inspect_packet(packet)["items"][1]
        self.assertEqual(right["action"], "draw")
        self.assertTrue(right["references"][0]["path"].endswith("v1.png"))

    def test_disconnect_recovers_existing_file_and_keeps_attempt_limit(self):
        item = {"char": "pet", "pose": "run", "state": "待画"}
        self.state([item])
        self.prompt("run")
        packet = self.packet(work.build_plan(self.root, self.batch))
        (self.directory / "成品" / "pet__run__v1.png").write_bytes(b"saved before disconnect")
        self.assertEqual(work.inspect_packet(packet)["items"][0]["action"], "check_existing_first")
        item.update(state="机检不过", version=1)
        self.state([item])
        self.assertEqual(work.inspect_packet(packet)["items"][0]["attempts_remaining"], 2)
        for n in [2, 3]:
            (self.directory / "成品" / f"pet__run__v{n}.png").write_bytes(b"retry")
        item["version"] = 3
        self.state([item])
        result = work.inspect_packet(packet)["items"][0]
        self.assertEqual(result["action"], "attempt_limit")
        self.assertEqual(result["attempts_remaining"], 0)

    def test_changed_reference_stops_old_packet_but_accepted_item_is_skipped(self):
        item = {"char": "pet", "pose": "run", "state": "待画"}
        self.state([item])
        self.prompt("run")
        packet = self.packet(work.build_plan(self.root, self.batch))
        self.ref.write_bytes(b"a different approved reference")
        self.assertEqual(work.inspect_packet(packet)["items"][0]["action"], "stale")
        item["state"] = "通过"
        self.state([item])
        self.assertEqual(work.inspect_packet(packet)["items"][0]["action"], "skip")

    def test_receipt_does_not_claim_new_version_passed_when_check_covers_old_pick(self):
        item = {"char": "pet", "pose": "run", "state": "退回", "pick": 1, "version": 1}
        self.state([item])
        self.prompt("run")
        (self.directory / "成品" / "pet__run__v1.png").write_bytes(b"picked")
        packet = self.packet(work.build_plan(self.root, self.batch))
        (self.directory / "成品" / "pet__run__v2.png").write_bytes(b"new")
        item.update(state="待验收", checks=[{"level": "ok", "msg": "机检通过"}])
        self.state([item])
        text = work.receipt(packet)
        self.assertIn("机检未覆盖该版，不能宣称机检通过", text)
        self.assertIn("当前状态：待验收", text)

    def test_verify_checks_the_new_file_without_changing_pick_and_invalidates_changed_image(self):
        item = {"char": "pet", "pose": "run", "state": "退回", "pick": 1, "version": 1}
        self.state([item])
        self.prompt("run")
        (self.directory / "成品" / "pet__run__v1.png").write_bytes(b"picked")
        packet = self.packet(work.build_plan(self.root, self.batch))
        image = self.directory / "成品" / "pet__run__v2.png"
        image.write_bytes(b"new")
        before = (self.directory / "状态.json").read_bytes()
        checked = []

        def checker(info, version):
            checked.append(version["path"])
            return [{"level": "ok", "msg": "机检通过"}]

        result = work.verify_packet(packet, checker)
        self.assertEqual(result["failed_files"], 0)
        self.assertEqual(checked, [str(image.resolve())])
        self.assertEqual((self.directory / "状态.json").read_bytes(), before)
        self.assertIn("逐版机检通过", work.receipt(packet))
        image.write_bytes(b"different bytes")
        self.assertNotIn("逐版机检通过", work.receipt(packet))

    def test_soft_budget_stops_a_single_large_reference_without_changing_it(self):
        self.state([{"char": "pet", "pose": "run", "state": "待画"}])
        self.prompt("run")
        before = self.ref.read_bytes()
        plan = work.build_plan(self.root, self.batch, reference_budget=4)
        self.assertTrue(plan["packets"][0]["reference_budget_exceeded"])
        packet = self.packet(plan)
        self.assertEqual(work.inspect_packet(packet)["items"][0]["action"], "reference_budget")
        self.assertEqual(self.ref.read_bytes(), before)

    def test_worker_interpreter_keeps_venv_symlink_instead_of_resolving_to_base_python(self):
        self.state([])
        interpreter = self.root / "venv" / "bin" / "python3"
        interpreter.parent.mkdir(parents=True)
        interpreter.symlink_to(Path(work.sys.executable))
        plan = work.build_plan(self.root, self.batch, worker_python=interpreter)
        self.assertEqual(plan["worker_python"], str(interpreter.absolute()))

    def test_missing_explicit_attachment_does_not_fall_back_to_another_reference(self):
        self.state([{"char": "pet", "pose": "run", "state": "待画"}])
        self.prompt("run", "缺少的定妆.png", unique=True)
        packet = self.packet(work.build_plan(self.root, self.batch))
        result = work.inspect_packet(packet)["items"][0]
        self.assertEqual(result["action"], "stop")
        self.assertEqual(len(result["references"]), 1)
        self.assertTrue(result["references"][0]["path"].endswith("缺少的定妆.png"))

    def test_audit_counts_image_tools_once_and_labels_cumulative_measurement(self):
        image = {"type": "input_image", "image_url": "data:image/png;base64,YQ=="}
        p = self.root / "rollout.jsonl"
        records = [{"type": "event_msg", "payload": {"content": [image]}},
                   {"type": "response_item", "payload": {"type": "message", "content": [image]}},
                   {"type": "response_item", "payload": {"type": "custom_tool_call_output", "output": [image]}},
                   {"type": "compacted", "payload": {}}]
        p.write_text("\n".join(json.dumps(x) for x in records) + "\n{partial")
        result = work.audit_rollout(p)
        self.assertEqual(result["image_blocks"], 2)
        self.assertEqual(result["unique_images"], 1)
        self.assertEqual(result["invalid_lines"], 1)
        self.assertEqual(result["compaction_records"], 1)
        self.assertIn("不是当前有效上下文", result["measurement"])

    def test_dispatch_is_exclusive_and_only_the_matching_owner_can_release(self):
        self.state([{"char": "pet", "pose": "run", "state": "待画"}])
        self.prompt("run")
        packet = self.packet(work.build_plan(self.root, self.batch))
        manifest = packet.parent.parent / "manifest.json"
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            results = list(pool.map(lambda _: work.dispatch_manifest(manifest), range(6)))
        ready = [r for r in results if r["status"] == "ready"]
        self.assertEqual(len(ready), 1)
        self.assertEqual(sum(r["status"] == "busy" for r in results), 5)
        job = ready[0]
        self.assertEqual(job["spawn_arguments"]["fork_turns"], "none")
        self.assertNotIn("model", job["spawn_arguments"])
        self.assertNotIn("reasoning_effort", job["spawn_arguments"])
        self.assertIn(str(packet.resolve()), job["spawn_arguments"]["message"].replace("工单.md", "packet.json"))
        self.assertLess(len(job["spawn_arguments"]["message"]), 2000)
        self.assertNotIn("data:image", job["spawn_arguments"]["message"])
        with self.assertRaises(ValueError):
            work.release_dispatch(manifest, "another_worker")
        self.assertEqual(work.dispatch_manifest(manifest)["status"], "busy")
        self.assertEqual(work.release_dispatch(manifest, job["owner"])["status"], "released")

    def test_dispatch_advances_after_actual_state_changes_and_uses_a_new_agent(self):
        items = [{"char": "pet", "pose": p, "state": "待画"} for p in ["left", "right"]]
        self.state(items)
        for i in items:
            self.prompt(i["pose"])
        packet = self.packet(work.build_plan(self.root, self.batch, max_items=1))
        manifest = packet.parent.parent / "manifest.json"
        first = work.dispatch_manifest(manifest)
        items[0]["state"] = "待验收"
        self.state(items)
        work.release_dispatch(manifest, first["owner"])
        second = work.dispatch_manifest(manifest)
        self.assertTrue(second["packet"].endswith("002/packet.json"))
        self.assertNotEqual(first["spawn_arguments"]["task_name"], second["spawn_arguments"]["task_name"])
        items[1]["state"] = "通过"
        self.state(items)
        work.release_dispatch(manifest, second["owner"])
        self.assertEqual(work.dispatch_manifest(manifest)["status"], "done")

    def test_dispatch_does_not_reserve_or_spawn_when_required_input_is_missing(self):
        self.state([{"char": "pet", "pose": "run", "state": "待画"}])
        self.prompt("run", "not-found.png")
        packet = self.packet(work.build_plan(self.root, self.batch))
        result = work.dispatch_manifest(packet.parent.parent / "manifest.json")
        self.assertEqual(result["status"], "blocked")
        self.assertEqual(result["action"], "stop")
        self.assertNotIn("spawn_arguments", result)
        self.assertFalse(work.coordination_path(self.root, self.batch).exists())

    def test_no_progress_pause_survives_a_different_manifest_and_needs_explicit_resolution(self):
        self.state([{"char": "pet", "pose": "run", "state": "待画"}])
        self.prompt("run")
        plan = work.build_plan(self.root, self.batch)
        packet = self.packet(plan)
        manifest = packet.parent.parent / "manifest.json"
        job = work.dispatch_manifest(manifest)
        finished = work.release_dispatch(manifest, job["owner"])
        self.assertTrue(finished["paused"])
        self.assertFalse(finished["progress"])
        for _ in range(3):
            self.assertEqual(work.dispatch_manifest(manifest)["action"], "dispatch_paused")
        other = self.root / "another-plan"
        work.write_plan(plan, other)
        self.assertEqual(work.dispatch_manifest(other / "manifest.json")["action"], "dispatch_paused")
        resumed = work.dispatch_manifest(manifest, "已找到未落盘结果，并确认可由当前工具恢复")
        self.assertEqual(resumed["status"], "ready")
        self.assertNotEqual(resumed["owner"], job["owner"])

    def test_reported_blocker_pauses_even_if_partial_files_were_saved(self):
        self.state([{"char": "pet", "pose": "run", "state": "待画"}])
        self.prompt("run")
        packet = self.packet(work.build_plan(self.root, self.batch))
        manifest = packet.parent.parent / "manifest.json"
        job = work.dispatch_manifest(manifest)
        (self.directory / "成品" / "pet__run__v1.png").write_bytes(b"partial result")
        finished = work.release_dispatch(manifest, job["owner"], "blocked", "生图工具不可用，已保存先前结果")
        self.assertTrue(finished["progress"])
        self.assertTrue(finished["paused"])
        self.assertEqual(work.dispatch_manifest(manifest)["status"], "blocked")


if __name__ == "__main__":
    unittest.main(verbosity=2)
