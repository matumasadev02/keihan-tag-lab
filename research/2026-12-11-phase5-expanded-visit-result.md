# Phase 5 D — 64組の単独訪問比較結果

#396/#395/#433/#422。対象実行HEAD `d114dd8bfd4c928b2087ff40622c5fced4783b9f`。
[Node22 regression](https://github.com/matumasadev02/keihan-tag-lab/actions/runs/48743456121/job/149841133775) の成功と `EXPANDED_VISIT_SUMMARY` を確認した。

| 指標 | 結果 |
|---|---:|
| 対応組（両側通常終了） | 64 |
| P02標本時刻在席 | 8/64 (12.5%) |
| C1標本時刻在席 | 20/64 (31.25%) |
| 対応差平均 | 0.1875 |
| 探索上限1（32組）の対応差平均 | 0 |
| 探索上限1000（32組）の対応差平均 | 0.375 |

集計ログ: `{"pairs":64,"achieved":{"P02":8,"C1":20},"meanDifference":0.1875,"strata":[{"maxNodes":1,"pairs":32,"meanDifference":0},{"maxNodes":1000,"pairs":32,"meanDifference":0.375}]}`

4条件、開発シード100010〜100017、探索上限2種。全128実行は単独訪問の合成例であり、確保・得点・試合ではない。シード間と条件間の独立性を仮定しない。探索上限1で差がないことはこの条件内の結果であり、一般の探索打ち切り効果とは断定しない。最終評価、区間推定、実対戦への接続、生結果JSONの外部保管・再取得、ローカル再実行は未実施。

再現: 対象実行HEADで Node22 を用い `node experiments/phase5-design/expanded-visit-report.mjs > report.json`。上記の結果は文書追加前のHEADに対応する。F・正式規則は変更しない。
