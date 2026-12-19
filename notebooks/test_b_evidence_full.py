import contextlib
import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from make_phase5_b_evidence_full import make


class Notebook(unittest.TestCase):
    def test_restore(self):
        with tempfile.TemporaryDirectory() as folder:
            base = Path(folder)
            reports = base / 'reports'
            reports.mkdir()
            records = base / 'records'
            calls = []
            ns = {}
            def node(repo, script, action, directory, *args, **kwargs):
                if action == 'run':
                    key, = args
                    if len(calls) == 2 and not ns.get('resume'):
                        raise RuntimeError('interrupted')
                    calls.append(key)
                    raw = key.encode()
                    (directory/(key+'.json')).write_bytes(raw)
                    return dict(id=key, bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())
                return dict(origin=dict(commit='0'*40, protocolHash=ns['protocol'], node='v22.14.0',
                                        platform='linux', arch='x64'), expectedGroups=64,
                            finalLocked=True, authorization=False, entries=[dict(id=k) for k in calls],
                            missing=[k for k in ns['ids'] if k not in calls])
            def inspect(args, **kwargs):
                return json.dumps(dict(matches=256, inventoryComplete=True, authorization=False,
                                       decision='hold', finalLocked=True, reasons=[],
                                       contents=sorted(p.read_text() for p in args[2].glob('*.json'))))
            def execute(stage):
                cells = make('0'*40, 'phase5-b-evidence-full-test', stage)['cells']
                for cell in cells[:2]:
                    exec(''.join(cell['source']), ns)
                ns.update(prepare=lambda *a: (base, records, reports), node_json=node, command=inspect)
                with contextlib.redirect_stdout(io.StringIO()):
                    exec(''.join(cells[2]['source']), ns)
            with self.assertRaisesRegex(RuntimeError, 'interrupted'):
                execute('run')
            ns['resume'] = True
            execute('run')
            execute('verify')
            self.assertEqual(len(set(calls)), 64)
            self.assertEqual(len(calls), 64)
            next(records.glob('*.json')).write_text('changed')
            with self.assertRaisesRegex(RuntimeError, 'differs'):
                execute('verify')
