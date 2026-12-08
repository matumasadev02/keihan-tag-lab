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

## 3チーム制の独立競争・停止・得点・戦略（#17、D021採用原則と比較研究）

[研究統合・3C比較基準・独立レビュー台帳](../research/2026-12-03-three-team-3b-synthesis.md) を参照。各実験の保存値は異なる仮定・条件に依存する。[R7最終採用協議](../research/phase1-r7-final-consultation.md)を経てD021では通常均等巡M1・役割別平均・独立競争・単独100%/同時50:50のみを採用。具体配点・実時計・例外・安全/認証等は未決定で、研究モデル・抽象係数・協定機能の有効化を意味しない。M2/E'無効保留、F不採用、期限型保留。

- [D021合成参考契約](three-team-d021-contract/contract.mjs)・[回帰](../tests/three-team-d021-contract.test.mjs)：通常均等巡候補と予約、実D020確定裁定・訂正保留/2チーム入力拒否、奇数原資の厳密均分、役割別平均の厳密順位。信頼済み入力の参考であり本番エンジンではない。

- [3A 固定方策参照](three-team-fixed-policy/README.md)（#79）
- [3B-1 停止・集計](three-team-cycle-aggregation/README.md)（#83）
- [3B-2 最終イニングの純粋均衡](three-team-stage-equilibria/README.md)（#85）
- [3B-3a 共同逸脱・順位操作](three-team-stage-vulnerabilities/README.md)（#87）
- [3B-3b-1 継続価値](three-team-continuation/README.md)（#89）
- [3B-3b-2a 混合均衡](three-team-mixed-equilibria/README.md)（#91）
- [3B-3b-2b 要因比較](three-team-incentive-isolation/README.md)（#94）
- [3B-3b-2c-1 感度](three-team-incentive-sensitivity/README.md)（#96）
- [3B-3b-2c-2 短縮巡](three-team-short-cycle/README.md)（#98）

3A/3B-1/3B-2はScoring experimentsで構文検査と3本の対応回帰テストを明示実行する。3B-3a以降は専用CI。保守同期前のレビュー記録は各実験READMEおよび台帳を参照。独立レビューの具体的検証範囲と保留事項は台帳を参照。研究のマージは正式採用ではない。

- [3C-1a 固定分配の到達状態列挙](three-team-agreement-reachability/README.md)（#103、マージ・独立レビュー済み）
- [3C-1b 固定方策下の得点分配比較](three-team-agreement-fixed-policy/README.md)（#105、マージ・独立レビュー済み、未採用）

- [3C-1c 固定分配の戦略内生化](three-team-agreement-strategy/README.md)（#107初期格子マージ・独立レビュー済み、B19延長24条件マージ・独立再レビュー済み、未採用）
- [3C-1c B13/B16/B19確保ハザード感度](three-team-agreement-hazard/README.md)（B13/B16/B19 各72条件マージ・独立レビュー済み、未採用）
- [3C-1c B13/B16/B19ミッション報酬感度](three-team-agreement-bonus/README.md)（B13/B16/B19 各48条件マージ・独立レビュー済み、未採用）
- [3C-1c B13/B16/B19目的関数感度](three-team-agreement-objective/README.md)（B13/B16 各72条件マージ・独立レビュー済み、B19 72条件マージ・独立レビュー済み（残48条件も#190の監視付き独立再現完了）、未採用）

- [残66条件の独立再現台帳](phase1-reproduction-audit/README.md)（#190、66/66再現完了。固定分配678/684、6未解決）

## イベント裁定・同時刻・遅着・終端（#20、D020構造原則採用・実験値未採用）

- [E1 裁定方式比較](../research/2026-12-03-event-adjudication-proposal.md)（#95、独立レビュー済み）
- [E2 有限裁定reducer](event-adjudication-e2/README.md)（#97、独立再レビュー済み）
- [E3 状態遷移・訂正・公開射影](event-adjudication-e3/README.md)（#99、独立再レビュー済み）
- [E4a 統合adapter](event-adjudication-e4a/README.md)（#102、独立レビュー済み）
- [E4b 通信・検証期限感度](event-adjudication-e4b/README.md)（#104、独立レビュー済み）
- [E4c 例外誘発・証拠影響比較](event-adjudication-e4c/README.md)（#106、独立レビュー済み）
- [E4d 実時計・追加ペア予約](event-adjudication-e4d/README.md)（#108、独立レビュー済み、CI再実行成功）
- [E4e 公開観測・間接漏洩](event-adjudication-e4e/README.md)（#109、マージ・独立レビュー済み）

専用 `Event adjudication E2` CIはNode22でE2/E3/E4a–eおよびD020回帰の構文検査・回帰・保存結果再計算を行う。独立レビュー記録は各PRを参照。研究マージは正式ルール採用を意味しない。[E5a 採用協議案・独立レビュー台帳](../research/2026-12-04-event-adjudication-adoption-consultation.md) に基づき、2026-12-07 に構造原則（A01〜A08）を [D020](../decisions/2026-11-30-initial-design.md#決定事項) として採用済み（リファレンス実装: [adjudicate.mjs](../engine/adjudication/adjudicate.mjs)）。実地検証、具体パラメータ、A04追加検証・A05/A08残課題は継続。
