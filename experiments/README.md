# 実験

比較実験の設定、乱数シード、ルール版、結果・評価を記録する予定。現段階では対戦・実地実験は未実施。以下の数理実験は仮定下の有限列挙。

- [追加イニング境界の有限全列挙](scoring-inning-boundaries/README.md)（Issue #16、得点・集計別の反例探索、未採用）

- [戦略的得点モデルの有限確率ゲーム](strategic-scoring-game/README.md)（Issue #16、最適応答・ミニマックスの比較、未採用）

- [戦略的得点モデルの逆誘因の原因分離](scoring-incentive-isolation/README.md)（Issue #16、共通遷移×停止規則の対応比較、未採用）

- [逆誘因の発生確率・効用改善幅・同値選択感度](scoring-incentive-metrics/README.md)（Issue #16、前向き確率伝播、未採用）

- [試合全体の片側・両側行動制約](scoring-action-restrictions/README.md)（Issue #16、全試合の再最適化による防衛損失、未採用）

鉄道モデルの静的比較: [transport-state-baseline.mjs](transport-state-baseline.mjs) は入力データに依存する。PR #30の表を再現する場合は旧版 `7feb886` のデータディレクトリを明示する（[研究記録](../research/2026-12-01-transport-state-model.md#8-再現方法限界)）。


基礎移動網・北浜徒歩候補（未採用）: [再現コード](base-mobility.mjs)、[候補](base-mobility-candidates.json)、[結果](base-mobility-results.json)、[研究記録・固定版再現手順](../research/2026-12-02-base-mobility-and-walks.md)。
