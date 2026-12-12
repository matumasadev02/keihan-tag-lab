import importlib.util
from pathlib import Path
import tempfile
import unittest
spec=importlib.util.spec_from_file_location("runner",Path(__file__).with_name("geodata-local-validation.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class RunnerTest(unittest.TestCase):
    def test_failure_is_recorded_and_independent_tasks_continue(self):
        with tempfile.TemporaryDirectory() as path:
            out=Path(path)
            r=m.Runner(out,out)
            def fail():
                raise ValueError("test")
            r.task("failed",fail)
            r.task("blocked",lambda:self.fail("must not call"),requires=("failed",))
            p=out/"report.json"
            p.write_text("{}",encoding="utf-8")
            r.task("ok",lambda:[p])
            self.assertEqual([x["status"] for x in r.tasks],["failed","blocked","completed"])
            self.assertEqual(r.tasks[-1]["reports"][0]["bytes"],2)
            r.task("missing",lambda:[out/"missing.json"])
            self.assertEqual(r.tasks[-1]["status"],"failed")
            r.task("escape",lambda:[Path(__file__)])
            self.assertEqual(r.tasks[-1]["status"],"failed")
if __name__=="__main__":
    unittest.main()
