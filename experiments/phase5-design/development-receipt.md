# 開発原本64組の再集計

対象は #628 の開発試合。予約シードを実行しない。再集計で採用や最終評価を許可することはない。

## 入力を確認する

- 非公開の保存先から復元した、書き込みを停止した原本のコピーを使う。試行用の少数組や集計表だけでは全件検証にならない。
- 原本の直下に `DEVELOPMENT-EVIDENCE.marker` と開発64組の JSON を置く。4設定、2種類のチーム数、100054〜100061の8シードで、各組に4条件が入る。検証結果は別の場所に出す。
- 生成時の記録から40桁のコミットを確認する。検査対象のマーカーから転記すると、取り違えを検出できない。別に保存したファイルごとの SHA-256 があれば、結果の `rawHashes` と全件照合する。再計算だけでは出所を証明できない。
- Linux x64、Node.js v22.14.0、Python 3.11 以上を推奨する。原本の実行環境と再集計時の環境を区別し、下記の版と検査用コミットを控える。

## リポジトリ直下で実行する

Bash の環境変数 `EVIDENCE_DIR` には復元した原本の絶対パス、`SOURCE_COMMIT` には生成時のコミットを指定する。

```bash
git rev-parse HEAD
node --version
python3 --version
(
  set -eu
  umask 077
  cd experiments/phase5-design
  python3 -m unittest test_development_statistics test_development_receipt
  output=$(mktemp "${TMPDIR:-/tmp}/development-receipt.XXXXXXXX")
  printf '%s\n' "$output"
  python3 development_receipt.py "${EVIDENCE_DIR:?}" --origin-commit "${SOURCE_COMMIT:?}" > "$output"
)
```

| 終了値 | 意味 | 確認事項 |
|---|---|---|
| 0 | 全64組の集計が一致 | 256試合、完全シード数、異常、予測分母、未検証数を確認する |
| 2 | 一部の原本が不足 | `statistics.missing` の組を復元する。別実行の原本を混ぜない |
| 1 | 原本や照合の検査に失敗 | 出力を採用せず、由来、破損、残ったロック、実行環境を確認する |

全件受領と全試合正常は別に記録する。完全シードが8個未満なら区間は出さない。予測分母0は未評価。H4は #624 の原本監査と同じ組、条件、原本ハッシュに基づく。旧原本に含まれない行動記録は未検証のまま残す。別途生成した移動再生の結果を自動で充当しない。出力は非公開で保管する。
