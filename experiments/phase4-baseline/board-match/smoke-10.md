# 59駅 P01の10試合実行記録

[#312](https://github.com/matumasadev02/keihan-tag-lab/issues/312) の Step 3 と [#316](https://github.com/matumasadev02/keihan-tag-lab/issues/316) の動作確認。2026-12-09 JST、対象 main は `cfd6f60956b1cf272e026e5c985183e8360bbe9d`（#345、#346反映済み）。実行前後で対象SHAと作業ツリーを確認した。

既定の59駅合成盤面と P01（`phase4-board-p01-v1`）を使った。ダイヤ用シードは `20261202`。開始配置、許可施設、時計、得点は[単発対戦の設定](README.md)と同じ。2チームと3チームそれぞれでシード0〜4を実行した。遭遇分類は各シードに固定した。使った盤面とダイヤの入力ファイルのハッシュは各試合のJSONに含まれる。

## 結果

初回の10試合はすべて終了コード0で、再実行した10試合とJSONがバイト単位で一致した。いずれも通常終了し、全25イニングが時間上限に達した。この配置とシードでは、確保や保留を伴う試合の実行時間は測れていない。表のハッシュは標準出力の末尾の改行を含むSHA-256。

| チーム数 | シード | 合成遭遇 | 出力のSHA-256 |
| --- | --- | --- | --- |
| 2 | 0 | `verified` | `a3211d0d268abd854e0f6a30c5fe10b7f8c061db047f9cff5d636f3ba55e8f79` |
| 2 | 1 | `denied` | `6b0c3996deeb32529587b9ca4af56cfda9c0f620aa179c0f422d660031cca6c7` |
| 2 | 2 | `unknown` | `4b17540fa24abd27ed81912d3ceb9956b35c00694a2c5801f6fd5c0a5c950a85` |
| 2 | 3 | `verified` | `911ecf17fe047df7cbe09136989271db0cedceeff59e8d90288356419584ed7b` |
| 2 | 4 | `denied` | `654ee97b25db3bc00f1b958141c8b7d6deea62577c4e133b1a386e845c62cd6c` |
| 3 | 0 | `verified` | `564885bcb17c771d4ca4da3085ff93e084f750f43f2f8d7d82da91d78714ff94` |
| 3 | 1 | `denied` | `c3133625fe45fbdc51cd681cbc374096286f504abf590a963fe0a3e0ccd0ce6b` |
| 3 | 2 | `unknown` | `b792e1ea5b32ff0fbb11d37586f0e5cd322d6a7e1e3acf8fbaedd078dc2bdf41` |
| 3 | 3 | `verified` | `4b9e7cdfb55451e6616c79cabe2f09041b791e431dd7e30e8da9dc8987e40796` |
| 3 | 4 | `denied` | `ee350e3447841913c2d0826af902dce7a2bd505143e4e1bf41f0fb8f86ae5f69` |

WSL2（Linux 6.18.58.1、x86_64、AMD Ryzen AI 9 HX 370）、Node.js v22.14.0、Python 3.13.15で計測した。最初の10試合を1試合ずつ別の Node.js プロセスで起動した。計測には起動、ダイヤ準備、対戦、JSONの書き出しを含む。再実行は計測後に行った。

- 経過時間は **3.66秒**。子プロセスのCPU時間の合計はユーザー3.78秒、システム1.20秒。
- 子プロセス1つあたりの最大常駐メモリは **86,292 KiB**（約84.3 MiB）。
- 実行失敗は **0/10試合**。この1回の計測から並列実行の効率や100試合の所要時間は判定しない。次の計測では同じ条件で直列と複数ワーカーを比べる。外部計算の要否は100試合の測定結果を見て判断する。

## 再現手順

対象コミットの作業ツリーのルートから、Linux または WSL2 上で実行する。一時ディレクトリに初回と再実行のJSONを保存し、比較とハッシュの計算を行う。別の環境では計測値が変わり得る。

```sh
out=$(mktemp -d)
python3 - "$out" <<'PYTHON' && printf '保存先 %s\n' "$out"
import hashlib
import itertools
import json
from pathlib import Path
import resource
import subprocess
import sys
import time

root = Path(sys.argv[1])
cases = list(itertools.product((2, 3), enumerate(
    ("verified", "denied", "unknown", "verified", "denied")
)))
before = resource.getrusage(resource.RUSAGE_CHILDREN)
rows = []
started = time.perf_counter()
for teams, (seed, encounter) in cases:
    run = subprocess.run(
        ["node", "experiments/phase4-baseline/board-match/run.mjs",
         str(teams), str(seed), encounter],
        capture_output=True,
    )
    key = f"{teams}-{seed}"
    (root / f"{key}.first.json").write_bytes(run.stdout)
    (root / f"{key}.stderr").write_bytes(run.stderr)
    rows.append([teams, seed, encounter, run.returncode])
elapsed = time.perf_counter() - started
after = resource.getrusage(resource.RUSAGE_CHILDREN)
print(json.dumps({"wall_seconds": elapsed, "user_cpu_seconds": after.ru_utime - before.ru_utime,
                  "system_cpu_seconds": after.ru_stime - before.ru_stime,
                  "peak_child_rss_kib": after.ru_maxrss}), flush=True)
for teams, seed, encounter, status in rows:
    key = f"{teams}-{seed}"
    args = ["node", "experiments/phase4-baseline/board-match/run.mjs",
            str(teams), str(seed), encounter]
    replay = subprocess.run(args, capture_output=True)
    (root / f"{key}.replay.json").write_bytes(replay.stdout)
    first = (root / f"{key}.first.json").read_bytes()
    if status or replay.returncode or first != replay.stdout:
        raise SystemExit(f"{key}: exit {status}/{replay.returncode}, outputs equal: {first == replay.stdout}")
    match = json.loads(first)
    result = match["result"]
    print(json.dumps({"teams": teams, "seed": seed, "encounter": encounter,
                      "status": result["kind"], "reason": result["reason"],
                      "innings": [i["reason"] for i in result["innings"]],
                      "sha256": hashlib.sha256(first).hexdigest()}))
PYTHON
```
