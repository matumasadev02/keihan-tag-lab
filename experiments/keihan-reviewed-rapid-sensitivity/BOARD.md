# 快速急行方向別時分・固定条件の全盤面比較（#39）

固定main `2df19a101301985e858afa2258a82183691fd2fb`（#213マージ後）。[独立レビュー](https://github.com/matumasadev02/keihan-tag-lab/pull/213#pullrequestreview-6237197069) のP3（Windows CRLF）を踏まえ、新CLIは生バイトのGit SHA-1一致を優先し、不一致時のみCRLF→LF変換したテキストの固定ハッシュ一致を許容する。既存のverify-trace.mjsは変更せず、そのWindows制約は残る。

59駅、全3422順序付きOD、seed 20261202、開始3600秒、baseline/rapid3/reviewedの3方式。ALLは3分割して直接10266探索。RHKは3方式の制限済み探索入力をJSON完全一致で検査したため、全3422 ODで同一入力による同一結果と判定（RHK全件の個別探索は未実施）。他系統・位相・徒歩・緩衝・駅集合の不変も検査した。

| ALL | 改善 | 悪化 | 不変 | 到達可能化 | 到達不能化 | 最大改善秒 | 最大悪化秒 |
|---|---:|---:|---:|---:|---:|---:|---:|
| rapid3 | 51 | 0 | 3371 | 0 | 0 | 60 | 0 |
| reviewed | 42 | 16 | 3364 | 0 | 0 | 476 | 120 |

各sliceは起点のID昇順、offset 0/count 10（580件）、10/24（1392件）、34/25（1450件）。保存JSONに全行と集計を記録。作成時は取得した固定ソースのimport/export除去・依存注入によりV8で3分割実行。初回集計を再計算したものではなく、新規全盤面の固定条件の比較である。独立Node実行・CIは未確認。

```sh
node experiments/keihan-reviewed-rapid-sensitivity/verify-board.mjs
node experiments/keihan-reviewed-rapid-sensitivity/verify-board.mjs 0
node experiments/keihan-reviewed-rapid-sensitivity/verify-board.mjs 10
node experiments/keihan-reviewed-rapid-sensitivity/verify-board.mjs 34
```

固定ソース12件、board-compare.mjs、選択sliceのGit blobを照合し、全行を再計算してdeepEqual、全実行時は範囲の連続性・OD重複なし・集計一致も確認する。新CLI自体のNode実行・Windows CRLF再現テストは未実施。固定条件の結果であり、全シード・時間帯・対戦・安全性の保証ではない。差分ODの経路追跡（特に476秒改善、120秒悪化）、別seed/開始時刻、残り10枠の原典採録は後続。正式ルール、本番データ、compiler不変。#39 Open。
