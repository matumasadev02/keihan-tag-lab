# Phase 5 D — 16組の単独訪問比較結果

#396/#395/#419/#426。対象実行HEAD `8438757cc68e533c32edcbcff07afabf5f3ee1c6`。
[GitHub Actions regression](https://github.com/matumasadev02/keihan-tag-lab/actions/runs/48741771901/job/149835488632) の成功とログの `VISIT_MATRIX_SUMMARY` を確認した。Node22のPhase 5回帰。fixed-control は設計どおり未実行。

| 指標 | 結果 |
|---|---:|
| 対応組 | 16 |
| 両側通常終了 | 16 |
| P02の標本時刻在席 | 4/16 (25%) |
| C1の標本時刻在席 | 6/16 (37.5%) |
| 対応差平均 (C1 - P02) | 0.125 (12.5パーセントポイント) |

集計ログ: `{"pairs":16,"achieved":{"P02":4,"C1":6},"meanDifference":0.125,"statusCounts":{"normal/normal":16}}`

4条件、開発シード100004/100005、探索上限1/1000の組み合わせ。実行単位は単独訪問であり、鬼・確保・得点・試合・最終評価ではない。同一条件が繰り返されるため16組を独立無作為標本とみなさない。C1の優越や実地達成率を断定しない。生結果の再取得・外部保管、ローカル再実行、区間推定、59駅実験は未実施。

再現: 対象実行HEADで Node22 を使い `node experiments/phase5-design/visit-matrix-report.mjs > report.json`。上記集計は文書追加前の実行SHAに対応し、文書追加後のHEADで実行したと主張しない。レーンF・正式設定変更なし。
