# R4b-1 局面内共同逸脱の計測関数（未採用）
基準 `62d96dab6fdd0834c022f51946a3f1c41d0e732c`、[R4a](../../research/phase1-r4-vulnerability-design.md)（#146独立レビュー済み）。純粋/独立混合の選択方策、同一後続方策での目的・首位・順位の利得表を入力し、第三者方策固定で2者の全決定論的行動を評価。弱/厳密共同改善・両鬼・両者変更、第三者差、局面内優勝不能・数値境界・単独無差別順位操作を返す。強い優勝不能と相関混合は未検証と明示。局面内の結果で全残試合の共同最適化を主張しない。
`node --test tests/three-team-agreement-vulnerabilities-local.test.mjs`。今回は計測関数と合成回帰のみ。#87の全60行再現、36条件の継続価値接続・前向き発生確率、相関凸包、R3/R5連携は後続。ソルバー・保存値・正式仕様・CI不変。
V8合成テスト関数3/3成功、Nodeテスト未実施。

## R4b-2 B13継続価値接続
#152独立テスト3/3成功。#87の旧60行をV8全キー再現。optional onState hookは同一後続方策のwin/rankを同時伝播し、選択・元の効用を変更しない。B13 L1の12条件を実行、旧保存値の全キー一致。到達可能状態（発生確率ではない）の集計 {"states":6510,"weakPair":2952,"strictPair":201,"hunterWeakPair":1082,"hunterStrictPair":20,"king":1098,"localImpossible":4626}。鬼2者の厳密共同改善20状態、M0 share0/3で発見。局面内の単独無差別順位操作も残る。強い優勝不能・相関混合・初回到達確率・B19 L2/L3は未検証。追加hookは内部研究専用、監視付きCLI・Node回帰・独立レビュー未実施。`node experiments/three-team-agreement-vulnerabilities/reproduce.mjs` と `node --test tests/three-team-agreement-vulnerabilities-local.test.mjs tests/three-team-agreement-vulnerabilities-measure.test.mjs`。既存stage vulnerabilities CIの既存ジョブに軽量回帰を追加、ジョブ数不変。
