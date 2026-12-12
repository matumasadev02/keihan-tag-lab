"""Offline tests: no Colab account, network, Drive or simulation required."""
import contextlib
import io
import json
import re
import nbformat
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import phase5_common as c

ROOT = Path(__file__).resolve().parent
SHA = "a" * 40
ORIGIN = dict(commit=SHA, protocolHash="b"*64, node="v22.14.0", platform="linux", arch="x64")

class NotebookTests(unittest.TestCase):
    def test_notebooks_are_standalone_and_in_sync(self):
        common = (ROOT / "phase5_common.py").read_text(encoding="utf-8")
        names = ("prediction_budget", "development", "analysis", "balanced_development")
        for name in names:
            n = json.loads((ROOT / f"phase5_{name}.ipynb").read_text(encoding="utf-8"))
            self.assertEqual(n["nbformat"], 4)
            self.assertEqual(n["nbformat_minor"], 5)
            ids = [x["id"] for x in n["cells"]]
            self.assertEqual(len(ids), len(set(ids)))
            self.assertTrue(all(re.fullmatch(r"[A-Za-z0-9_-]{1,64}", x) for x in ids))
            nbformat.validate(nbformat.from_dict(n))
            self.assertEqual(n["metadata"]["kernelspec"]["name"], "python3")
            cells = [x for x in n["cells"] if x["cell_type"] == "code"]
            self.assertEqual(len(cells), 4)
            pins = {"prediction_budget": "7fa622e7f24f978f4e43be719d84f2d850da3a85",
                    "development": "0711d6176c80f8b4fa0470d671a0366110e26d21",
                    "analysis": "0711d6176c80f8b4fa0470d671a0366110e26d21",
                    "balanced_development": "fb343d9fb1e4a789e227ef841dceafd12ba6842a"}
            self.assertIn(f'os.environ.get("KEIHAN_COMMIT", "{pins[name]}")', "".join(cells[0]["source"]))
            self.assertEqual("".join(cells[1]["source"]), common)
            for x in cells:
                self.assertEqual(x["outputs"], [])
                self.assertIsNone(x["execution_count"])
                compile("".join(x["source"]), name, "exec")
        analysis = json.loads((ROOT / "phase5_analysis.ipynb").read_text())
        self.assertIn("result = analyze(", "".join(analysis["cells"][5]["source"]))

    def test_origin_and_invalid_commit(self):
        c.assert_origin(ORIGIN, SHA, "b"*64)
        with self.assertRaises(RuntimeError):
            c.assert_origin(ORIGIN, "c"*40, "b"*64)
        with self.assertRaises(ValueError):
            c.prepare("main", "test")
        with self.assertRaises(ValueError):
            c.prepare(SHA, "../bad")

    def test_atomic_save_and_lock(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            c.atomic_json(p / "result.json", {"result": 1})
            self.assertEqual(json.loads((p / "result.json").read_text()), {"result": 1})
            with self.assertRaises(ValueError):
                c.atomic_json(p / "result.json", {"result": float("nan")})
            self.assertEqual(list(p.iterdir()), [p / "result.json"])
            with c.writer_lock(p):
                with self.assertRaises(RuntimeError):
                    with c.writer_lock(p):
                        self.fail("second writer")
            self.assertFalse((p / ".notebook-writer").exists())

    def test_lock_loss_and_foreign_owner(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            lock = p / ".notebook-writer"
            with self.assertRaisesRegex(RuntimeError, "cleanup failed"):
                with c.writer_lock(p):
                    next(lock.iterdir()).unlink()
                    lock.rmdir()
            with self.assertRaisesRegex(RuntimeError, "ownership changed"):
                with c.writer_lock(p):
                    next(lock.iterdir()).unlink()
                    (lock / "owner-foreign").write_text("foreign")
            self.assertEqual([x.name for x in lock.iterdir()], ["owner-foreign"])
            (lock / "owner-foreign").unlink()
            lock.rmdir()
            with self.assertRaisesRegex(ValueError, "worker failure") as raised:
                with c.writer_lock(p):
                    next(lock.iterdir()).unlink()
                    lock.rmdir()
                    raise ValueError("worker failure")
            self.assertTrue(any("cleanup also failed" in n for n in raised.exception.__notes__))

    def test_report_readback_failure(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "report.json"
            real_replace = c.os.replace
            def corrupt(src, dst):
                real_replace(src, dst)
                Path(dst).write_text("corrupt")
            with patch.object(c.os, "replace", corrupt):
                with self.assertRaisesRegex(RuntimeError, "readback mismatch"):
                    c.atomic_json(path, {"result": 1})

    def test_parallel_progress_and_failure(self):
        out = io.StringIO()
        seen = []
        with contextlib.redirect_stdout(out):
            c.parallel_tasks([1,2,3], seen.append, completed=1, workers=2, units=4)
        self.assertEqual(sorted(seen), [1,2,3])
        self.assertIn("Saved: 16/16", out.getvalue())
        with self.assertRaises(RuntimeError):
            c.parallel_tasks([1], lambda _: (_ for _ in ()).throw(RuntimeError("worker")))
        with self.assertRaises(ValueError):
            c.worker_count(0)

    def test_development_resume_and_provenance(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            records, reports = root / "records", root / "reports"
            records.mkdir(); reports.mkdir()
            groups = [{"id": f"{i:024x}"} for i in range(64)]
            for g in groups[:62]:
                c.atomic_json(records / (g["id"] + ".json"), {})
            called = []
            plan = {"protocol": {"final": {"locked": True}, "predictionOptions": {
                "aggregatePredictionContext": True, "maxPredictionStates": 20000
            }}, "developmentGroups": 64, "protocolHash": "b"*64}
            def node(repo, script, action, out, *args):
                if action == "plan":
                    return plan
                if action == "collect":
                    n = len(list(records.glob("*.json")))
                    return {"origin": ORIGIN, "complete": n, "expected": 64}
                self.assertEqual(action, "run")
                self.assertEqual(args[0], "64")
                i = int(args[1]); called.append(i)
                c.atomic_json(records / (groups[i]["id"] + ".json"), {})
                return {}
            with patch.object(c, "node_json", node), patch.object(c, "json_command", return_value=groups):
                result = c.run_development(root, records, reports, SHA)
                self.assertEqual(result["complete"], 64)
                self.assertEqual(sorted(called), [62,63])
                c.run_development(root, records, reports, SHA)
                self.assertEqual(sorted(called), [62,63])
                with self.assertRaises(RuntimeError):
                    c.run_development(root, records, reports, "c"*40)
                plan["protocol"]["final"]["locked"] = False
                with self.assertRaises(RuntimeError):
                    c.run_development(root, records, reports, SHA)
            self.assertTrue((reports / "development-collection.json").exists())

    def test_budget_resume_and_case_validation(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            records, reports = root / "records", root / "reports"
            records.mkdir(); reports.mkdir()
            cases = [{"id": str(i), "teamCount": 2, "seed": i} for i in range(16)]
            for case in cases[:15]:
                c.atomic_json(records / (case["id"] + ".json"), {})
            called = []
            def node(repo, script, action, *args, **kwargs):
                if action == "plan":
                    return {"cases": cases, "protocolHash": "b"*64}
                if action == "collect":
                    n = len(list(records.glob("*.json")))
                    return {"origin": ORIGIN, "received": n, "complete": n == 16}
                i = int(args[0]); called.append(i)
                return {"schema": "phase5-budget-case-v1", "origin": ORIGIN, "id": str(i),
                        "row": {"teamCount": 2, "seed": i, "profile": "reference",
                                "mode": "avoidance", "encounter": "verified"}}
            with patch.object(c, "node_json", node):
                self.assertTrue(c.run_budget(root, records, reports, SHA)["complete"])
                self.assertEqual(called, [15])
                c.run_budget(root, records, reports, SHA)
                self.assertEqual(called, [15])
            self.assertTrue((reports / "prediction-budget-summary.json").exists())

if __name__ == "__main__":
    unittest.main()
