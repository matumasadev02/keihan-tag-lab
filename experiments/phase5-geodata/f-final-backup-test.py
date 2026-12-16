import importlib.util
import tempfile
from pathlib import Path
import unittest
import sys
import io
from contextlib import redirect_stdout
from unittest.mock import patch
spec=importlib.util.spec_from_file_location("final",Path(__file__).with_name("f-final-backup.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class FinalBackupTest(unittest.TestCase):
    def test_fixed_artifact_and_restore(self):
        with tempfile.TemporaryDirectory() as a,tempfile.TemporaryDirectory() as b:
            roots=dict(geodata=Path(a),validation=Path(b))
            p=roots["validation"]/"report-20261216T021539Z.json"
            p.write_text('{"head":"fixture"}',encoding="utf-8")
            trees={k:m.backup.inventory(v) for k,v in roots.items()}
            req=[("report.json",m.stage.file_hash(p),"fixture","script.py")]
            artifacts=m.require_artifacts(roots,trees,req)
            self.assertEqual(artifacts[0]["executionHeads"],["fixture"])
            self.assertEqual(artifacts[0]["matches"][0]["tree"],"validation")
            data=dict(trees=trees,core={},requiredArtifacts=artifacts)
            m.compare(data,data)
            p.write_text("{}",encoding="utf-8")
            changed={k:m.backup.inventory(v) for k,v in roots.items()}
            with self.assertRaises(ValueError):m.require_artifacts(roots,changed,req)
            with self.assertRaises(ValueError):m.compare(data,dict(data,trees=changed))
            self.assertFalse(m.artifact_name("report-other.json","report.json"))
    def test_cli_create_verify_guards(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d).resolve()
            geo=root/"geo"; val=root/"val"; manifest=root/"inventory.json"
            geo.mkdir(); val.mkdir()
            fixture=dict(trees={"geodata":[],"validation":[]},core={},requiredArtifacts=[])
            def run(mode,g=geo,v=val,mf=manifest,expected=None):
                argv=["f-final-backup.py",mode,str(g),str(v),str(mf)]
                if expected is not None: argv+=["--expected-manifest-sha256",expected]
                with patch.object(sys,"argv",argv), patch.object(m,"capture",return_value=fixture), \
                     patch.object(m.stage,"run_git",side_effect=lambda repo,*args: "a"*40 if args[0]=="rev-parse" else ""), redirect_stdout(io.StringIO()):
                    m.main()
            run("create")
            digest=m.stage.file_hash(manifest)
            run("verify",expected=digest)
            for mode,kw in [("create",{}),("verify",{"expected":"0"*64}),
                            ("verify",{}),("create",{"g":Path("relative")}),
                            ("create",{"v":geo}),("create",{"mf":geo/"inventory.json"})]:
                with self.assertRaises(ValueError):run(mode,**kw)
            link=root/"link"; link.symlink_to(geo,target_is_directory=True)
            with self.assertRaises(ValueError):run("create",g=link)
            self.assertEqual(m.stage.file_hash(manifest),digest)
if __name__=="__main__":unittest.main()
