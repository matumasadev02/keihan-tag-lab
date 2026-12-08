# R4b-1 局面内共同逸脱の計測関数（未採用）
基準 `62d96dab6fdd0834c022f51946a3f1c41d0e732c`、[R4a](../../research/phase1-r4-vulnerability-design.md)（#146独立レビュー済み）。純粋/独立混合の選択方策、同一後続方策での目的・首位・順位の利得表を入力し、第三者方策固定で2者の全決定論的行動を評価。弱/厳密共同改善・両鬼・両者変更、第三者差、局面内優勝不能・数値境界・単独無差別順位操作を返す。強い優勝不能と相関混合は未検証と明示。局面内の結果で全残試合の共同最適化を主張しない。
`node --test tests/three-team-agreement-vulnerabilities-local.test.mjs`。今回は計測関数と合成回帰のみ。#87の全60行再現、36条件の継続価値接続・前向き発生確率、相関凸包、R3/R5連携は後続。ソルバー・保存値・正式仕様・CI不変。
V8合成テスト関数3/3成功、Nodeテスト未実施。

## R4b-2 B13継続価値接続
#152独立テスト3/3成功。#87の旧60行をV8全キー再現。optional onState hookは同一後続方策のwin/rankを同時伝播し、選択・元の効用を変更しない。B13 L1の12条件を実行、旧保存値の全キー一致。到達可能状態（発生確率ではない）の集計 {"states":6510,"weakPair":2952,"strictPair":201,"hunterWeakPair":1082,"hunterStrictPair":20,"king":1098,"localImpossible":4626}。鬼2者の厳密共同改善20状態、M0 share0/3で発見。局面内の単独無差別順位操作も残る。強い優勝不能・相関混合・初回到達確率・B19 L2/L3は未検証。追加hookは内部研究専用、監視付きCLI・Node回帰・独立レビュー未実施。`node experiments/three-team-agreement-vulnerabilities/reproduce.mjs` と `node --test tests/three-team-agreement-vulnerabilities-local.test.mjs tests/three-team-agreement-vulnerabilities-measure.test.mjs`。既存stage vulnerabilities CIの既存ジョブに軽量回帰を追加、ジョブ数不変。

## R4b-3a B19 M1/M2診断（独立レビュー待ち）
#158独立再現12/12・対象9/9・CI5/5。事前登録L2のうちM1/M2×share0/3/5×pursue/waitの12条件をV8計算、旧保存値の全キー一致。集計（状態×条件、発生確率ではない） {"states":97974,"weakPair":43941,"strictPair":1941,"hunterWeakPair":17756,"hunterStrictPair":64,"king":14707,"localImpossible":64458}。share0でも待機優先のM1/M2それぞれ3状態で鬼2者厳密共同改善が存在。協定なしの候補でも共同逸脱は消えない。M0の6条件一括実行は実行環境の時間制限により中断、結果なし。研究上の計算ガード変更なし。L2 M0とL3 6条件は未実施・後続バッチ、初回到達確率・強い優勝不能・相関混合・R3比較は未検証。再現 node experiments/three-team-agreement-vulnerabilities/reproduce.mjs 19（B13旧引数互換）。Node/OS外部監視・CI・独立再現未確認。既存ソルバー・正式仕様不変。

## R4b-3b B19 M0 L2/L3（独立レビュー待ち）
#162独立再現12/12・テスト2/2・CI成功。先行一括タイムアウトを分配率・選択別バッチに変更し、残12条件すべてV8 verified、旧保存値全キー一致。M0集計（状態×条件、発生確率ではない） {"states":151476,"weakPair":73392,"strictPair":4717,"hunterWeakPair":30169,"hunterStrictPair":934,"king":34558,"localImpossible":117518}。M0 share5の同一構造・選択別比較で、鬼2者厳密共同改善はroleRank 135/146、roleWin 65/131、sumRank 21/48、sumWin 14/19（pursue/wait）。いずれも残存反例あり。異なる効用尺度の改善幅の直接比較はしない。L1/L2/L3計36条件の状態集計 {"states":255960,"weakPair":120285,"strictPair":6859,"hunterWeakPair":49007,"hunterStrictPair":1018,"king":50363,"localImpossible":186602}。初回到達確率、相関混合、強い優勝不能、任意協定比較は未検証。再現 node experiments/three-team-agreement-vulnerabilities/reproduce.mjs 19-M0。Node/CI/外部監視/独立再現未確認。既存ソルバー・計算ガード・正式仕様不変。
