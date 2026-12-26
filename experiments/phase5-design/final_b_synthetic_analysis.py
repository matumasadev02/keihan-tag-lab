"""Rehearse fixed intervals from verified B1 patterns or exactly matched artificial rows."""
import json
import subprocess
from pathlib import Path

from final_b_synthetic_store import SyntheticStore


def analyze(store: SyntheticStore):
    receipt = store.inspect()
    return analyze_receipt(receipt)


def analyze_receipt(receipt, stored=None):
    pattern = {k: receipt[k] for k in ("missing", "abnormal")}
    if stored is not None:
        pattern["stored"] = stored
    script = """
        import {readFileSync} from 'node:fs';
        import {rehearseReceipt} from './phase5-final-b-analysis-gates.mjs';
        console.log(JSON.stringify(rehearseReceipt(JSON.parse(readFileSync(0,'utf8')))));
    """
    result = subprocess.run(["node", "--input-type=module", "-e", script],
                            cwd=Path(__file__).resolve().parent, check=True,
                            input=json.dumps(pattern), text=True, stdout=subprocess.PIPE)
    return json.loads(result.stdout)
