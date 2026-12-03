# 実験

比較実験の設定、乱数シード、ルール版、結果・評価を記録する予定。現段階では対戦・実地実験は未実施。以下の数理実験は仮定下の有限列挙。

- [追加イニング境界の有限全列挙](scoring-inning-boundaries/README.md)（Issue #16、得点・集計別の反例探索、未採用）

- [戦略的得点モデルの有限確率ゲーム](strategic-scoring-game/README.md)（Issue #16、最適応答・ミニマックスの比較、未採用）

- [戦略的得点モデルの逆誘因の原因分離](scoring-incentive-isolation/README.md)（Issue #16、共通遷移×停止規則の対応比較、未採用）

- [逆誘因の発生確率・効用改善幅・同値選択感度](scoring-incentive-metrics/README.md)（Issue #16、前向き確率伝播、未採用）

- [試合全体の片側・両側行動制約](scoring-action-restrictions/README.md)（Issue #16、全試合の再最適化による防衛損失、未採用）

- [長時間対戦の追加ペア開始境界](scoring-paired-long-horizon/README.md)（#16、未採用）
- [追加回開始境界・停止規則の比較](scoring-stopping-boundary/README.md)（#16、未採用）
- [得点候補の残存反例](scoring-residual-counterexamples/README.md)（#16、未採用）
- [得点候補の限定交互作用確認](scoring-interaction-confirmation/README.md)（#16、未採用）
- [得点・集計・時間予算の感度](scoring-parameter-sensitivity/README.md)（#16、未採用）
- [E3b 共通便利用制約と感度比較](routing-e3b/README.md)（#38、未採用）
- [確保成功確率の感度](scoring-capture-sensitivity/README.md)（#16、未採用）
- [初期確保機会の感度](scoring-initial-opportunity/README.md)（#16、未採用）
- [全網の時間依存比較 E3a](routing-time-dependent-baseline/README.md)（#38、未採用）

鉄道モデルの静的比較: [transport-state-baseline.mjs](transport-state-baseline.mjs) は入力データに依存する。PR #30の表を再現する場合は旧版 `7feb886` のデータディレクトリを明示する（[研究記録](../research/2026-12-01-transport-state-model.md#8-再現方法限界)）。


基礎移動網・北浜徒歩候補（未採用）: [再現コード](base-mobility.mjs)、[候補](base-mobility-candidates.json)、[結果](base-mobility-results.json)、[研究記録・固定版再現手順](../research/2026-12-02-base-mobility-and-walks.md)。

## 得点実験のCI・再現

`Scoring experiments` ワークフローは、PRおよびmainへのpushで得点実験12種類のエントリーポイントの構文検査と追加イニング境界の有限全列挙（保存JSONとの完全一致）を行う。これは軽量なスモーク検証であり、戦略的得点ソルバーの全条件を毎回再計算したことを意味しない。

Actionsの手動実行（workflow_dispatch、main反映後に利用可能）では上記に加えて最新の行動制約実験を `node experiments/scoring-action-restrictions/solve.mjs --verify` で全条件再計算し、既存の参照結果と数値・符号分類・件数を照合する。旧実験JSONは参照入力として使用し、旧実験全件の再生成は行わない。ローカルでは各実験READMEの手順も参照する。

今後の実験は固定条件の軽量回帰（正常例・反例・閾値境界）、全規模再現コマンド、保存結果・比較許容差・計算時間をPRに明記し、必要な自動検証を追加する。GitHubの必須チェック設定はこの変更では変更しない。

## D018採用後の具体得点関数（#16）

- [paired / role50 の得点関数比較](scoring-d018-score-functions/README.md)（#82、7モデル・80条件、得点関数は未採用）。専用 `D018 score function reproduction` は Node22 で構文検査と固定ログ集計・保存全80行・全集計・メタデータを照合する。既存 `Scoring experiments` の成功だけではこの照合済みとみなさない。

- [得点関数の追加感度](scoring-d018-score-sensitivity/README.md)（#86、162条件、未採用）
- [順位逆転構造・確保基礎点感度](scoring-d018-rank-structure/README.md)（#16、固定ログ研究、未採用）

- [S4/H3 β=.1の追加内生均衡感度](scoring-d018-beta-point-one/README.md)（#16、70条件・うち新規62、未採用）
