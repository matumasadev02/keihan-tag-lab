# G1 採用済み設計判断と研究実装の対応表（確認案）

対象 main `3f6438c4c1346e8fe5545d4870f871af704233fb`（初版 `fcd4ff5fdfaa06848695d29e78d2e3441faa4177` からの #382/#383/#384 反映同期）、2026-12-11 JST。#312 G1、#53/#313/#314/#40。正本は [rules.md](../docs/rules.md) と [設計判断一覧](../decisions/2026-11-30-initial-design.md)。D001〜D036の採用範囲を変えない。以下の「対応」は記載の合成条件に限り、全条件の実装完了や正式数値採用を意味しない。「一部」は固定入力/部分接続で残件あり。「改訂先」は後続判断が優先。「範囲外」はPhase4の実装必須範囲外。短い実装ファイル名は engine/phase4-baseline/ 内、adjudicate.mjs は engine/adjudication/ 内、stop-input/bridge.mjs は experiments/phase4-baseline/ 内。PR番号は追加確認の参照先であり、行全体を網羅した実行証拠とは限らない。

| ID | 採用範囲の要約 | 確認段階 | 実装・証拠の参照先 | 未接続・条件 |
|---|---|---|---|---|
| D001 | GMなしのWeb公開目標 | 範囲外 | docs/architecture.md、#299 | 研究エンジンのみ。認証・同期・公開はPhase 6 |
| D002 | 数理・アルゴリズム・LLM統合 | 一部 | engine/routing/、engine/adjudication/、#341/#369 | LLM・学習・探索方策はPhase 5 |
| D003 | 仕様・判断・研究・実装の分離 | 対応 | docs/architecture.md、#319/#344 | 構成の採用。公開アプリの技術選定は別 |
| D004 | 義務メイン・任意サブ | 一部 | vertical-slice.mjs、sub-admission.mjs、#352/#364/#373 | 59駅メイン固定例、4駅サブ。正式報酬未決 |
| D005 | 初期は逃走者のみミッション | 対応（合成） | contract.mjs、sub-admission.mjs、#341 | 鬼独立ミッションは実装しない |
| D006 | 固定周期発令・早期達成で前倒ししない | 一部 | adjudicate.mjs の mainPlan、#352/#373 | 59駅は1件固定。周期的計画生成は未接続 |
| D007 | 個別期限・周期内・重複禁止 | 一部 | adjudicate.mjs、board-match.mjs、#352 | 固定1件と判定境界。周期・期限の正式値未決 |
| D008 | サブ任意要求・独立/メイン連動 | 一部 | sub-admission.mjs、adjudicate.mjs、#341 | 4駅は独立固定候補。連動条件の動的生成は未接続 |
| D009 | カテゴリ選択・具体1件提示 | 一部 | sub-admission.mjs、p04-sub-policy.mjs | 固定1候補。カテゴリ別抽選と対照Aは未接続 #22 |
| D010 | 生成/提示/挑戦を1枠・固有期限 | 一部 | sub-admission.mjs、adjudicate.mjs、#341 | 固定独立サブの受付、親終了の判定。59駅受付未接続 |
| D011 | メイン条件等公開・進捗/経路/サブ秘匿 | 一部 | contract.mjs、main-notice.mjs、vertical-slice.mjs、#321/#361/#362/#383 | 許可入力境界。59駅固定メイン通知は明示設定のみ（達成/保留） |
| D012 | 任意受諾・拒否・放棄・終了理由/責任区別 | 一部 | sub-admission.mjs、mission-resource.mjs、adjudicate.mjs | 合成分類・免責・終了。実地証拠・動的生成は未接続 |
| D013 | 確保または時間上限で終了 | 対応（合成） | vertical-slice.mjs、clocked-pair.mjs、three-cycle.mjs、#363 | 安全/未確定は通常勝敗にしない |
| D014 | 2/3チーム・逃走1組 | 対応（合成） | board-match.mjs、#341/#363 | 4組以上/複数逃走は範囲外 |
| D015 | 交代順（後続で改訂） | 改訂先 | D018/D021、clocked-pair.mjs、three-cycle.mjs | 旧確保者優先を通常巡に適用しない |
| D016 | 残時間と逃走機会予約（後続で改訂） | 改訂先 | D018/D021、adjudicate.mjs の canReservePair、#341 | 通常ペア/巡単位。例外再計画未実装 |
| D017 | 得点と資源の完全分離 | 対応（無ポイント） | mission-rows.mjs、mission-rank.mjs、board-match.mjs、#364/#382 | 59駅通常対戦に移動監査接続、得点と分離。有料資源は無効 |
| D018 | 2チーム完全ペア・役割平均・厳密同点 | 対応（合成） | clocked-pair.mjs、adjudicate.mjs の comparePairs、#363 | 例外順位・正式ミッション点は未決 |
| D019 | 2チーム時間比例相補型 | 対応（合成） | adjudicate.mjs の baseScore、#363 | L/Tの正確な比較、係数の正式値未決 |
| D020 | 判定・時刻・保留・観測・確定記録 | 一部 | adjudicate.mjs、stop-input/bridge.mjs、#308/#341/#363 | 通常確定のみ、B+C自動確定無効。全組合せ/実通信未確認 |
| D021 | 3チーム均等巡・役割平均・独立競争・確保配分 | 対応（合成） | three-cycle.mjs、experiments/three-team-d021-contract/contract.mjs、#363 | 単独/同時配分の参照処理。実地協力/通信は別 |
| D022 | 提示起算待ち・1枠・直接減点なし | 一部 | sub-admission.mjs、mission-resource.mjs、#341 | 固定待ち時間、役割初期化。動的候補と59駅受付は未接続 |
| D023 | 無料基礎移動・費用導入時の予約と分割不変 | 一部 | mission-rows.mjs、board-match.mjs、D027、#297/#382 | 59駅通常対戦も課金0監査。実運賃/有料費用の正式運用なし |
| D024 | 固定時刻区域公開・不明処理・鬼間対称 | 一部 | region-evidence.mjs、p03-policy.mjs、#354/#355/#362/#384 | 合成区域・欠測。逃走P03は合成公開入力限定（エンジン未接続）。正式区域/周期/実通信未決 |
| D025 | 駅内確保・証拠・安全停止 | 一部 | contract.mjs、vertical-slice.mjs、#341/#363 | 固定施設許可/合成遭遇。実地条件 #41 |
| D026 | 競技時計・通常確定移行・発令打ち切り | 一部 | clocked-pair.mjs、three-cycle.mjs、board-match.mjs、#341/#365 | 固定メイン1件、開始時刻と期限範囲。連続発令・正式時計未決 |
| D027 | 初期無ポイント・安全離脱 | 対応（無ポイント） | mission-rows.mjs、board-match.mjs、#364/#355〜#373/#382 | 59駅通常出力の無ポイント移動監査接続済み。有料資源を通常導入しない。安全な実地離脱は別 |
| D028 | 責任確定したメイン失敗時のみ追加情報 | 一部 | main-notice.mjs、vertical-slice.mjs、#308/#361/#383 | 許可属性の固定例。59駅は追加属性空配列で失敗確定のオンライン生成未接続、具体属性未決 |
| D029 | 期限以降の固定時刻結果通知 | 一部 | main-notice.mjs、vertical-slice.mjs、board-match.mjs、#361/#383 | 合成結果/保留通知。59駅固定メイン通知は明示設定で接続済み、実地配信は別 |
| D030 | 3チーム時間比例配点 | 対応（合成） | three-cycle.mjs、mission-rank.mjs、#363 | K/Qは研究値、正式数値未決 |
| D031 | 承認待ち訂正は監査のみ | 一部 | adjudicate.mjs、mission-rank.mjs、#364 | 得点変更せず保留。承認後差分反映無効 |
| D032 | 終了時刻以降メイン新規通知停止 | 一部 | main-notice.mjs、vertical-slice.mjs、#361/#383 | 4駅・59駅固定メイン通知の終了時刻以降停止境界。実通信は別 |
| D033 | 免責確定で当該提示待ちだけ取り消す | 一部 | mission-resource.mjs の projectSubWait、sub-admission.mjs | 事後記録と同期固定例。実通信/遡及受付無効 |
| D034 | 通常確定・有効準備・例外再開なし | 対応（合成） | readiness.mjs、clocked-pair.mjs、three-cycle.mjs、#365 | 信頼済み固定準備記録。認証/再計画未実装 |
| D035 | 継続確認不能なら通知見送り | 一部 | main-notice.mjs、vertical-slice.mjs、#308/#361/#383 | 受信済み継続確認、未確定確保時の見送り。59駅固定メイン通知は明示設定で接続済み |
| D036 | 信頼済み申告・施設/遭遇/位置証拠で暫定停止 | 一部 | contract.mjs の syntheticReport、stop-input/bridge.mjs、#308/#341 | 合成分類と受信時停止。実測誤差/通信/認証未検証 |

## 数値と版の区別

正式値ではなく、59駅の基準実行例で使用する設定を固定する。出典は `experiments/phase4-baseline/board-match/run.mjs`（blob 71f9140f98bb65ae0b88ed380ac5244535159bb3）と `board-match.mjs`。4駅例・個別実験・D026の仮値候補と混同しない。

| 項目 | 基準59駅の値・単位 | 根拠・限界 |
|---|---|---|
| 盤面 | 59駅、合成周期ダイヤ42方向 | data/keihan-3way/、engine/routing/periodic-schedule.mjs、#343/#345/#369。原典精度 #227 |
| ダイヤ時計 | 0〜23400秒、停車20秒、seed 20261202 | scheduleOptions。実ダイヤではない |
| 乗換余裕 | 初期0/徒歩後120/同一ホーム60/異なるホーム180秒 | scheduleOptions。ホームは合成 |
| 競技時計 | 全体6460、準備300、上限1800、W30/V20、待機60秒 | clock。D026の全体390分・120/90分・W30/V15は別の仮値候補 |
| 配点 | K8/Q16、2チームbaseScoreは正規化比、3チーム整数化の分母2T | #363。正式係数・ミッション報酬未決 |
| 確保 | 申告受信遅延1秒、標準施設JR高槻/JR京都/JR大阪、verified/denied/unknown | createBoardMatch。施設は固定合成許可で実地の許可ではない |
| 配置 | 逃走JR高槻、鬼JR京都/JR大阪 | starts。2チームは鬼1組 |
| 区域 | ID順の30/29駅、公開1680/1740秒、観測遅延30秒、鮮度300秒 | syntheticRegionConfig。欠測・未確認は明示設定 |
| 固定メイン | 高槻30/60秒、茨木600/660秒（確認/期限）、明示通知 mainNoticeOffsets | #373/#383。動的発令・候補生成・失敗確定の追加属性・実地証拠は未接続 |
| サブ | 4駅固定例の待ち時間6秒、提示期限2秒、挑戦3秒 | sub-admission.mjs、vertical-slice.mjs。59駅通常対戦では未接続。600秒等の設計仮値とは別 |
| 移動資源 | 課金0、得点と別記録（movementAuditVersion: 1） | D027、mission-rows.mjs、#382。59駅通常出力に resourceLedger 常時接続済み |
| 版 | phase4-step1-v1、phase4-board-{policy}-v1、phase4-board-main-visit-v1、movementAuditVersion: 1、mainNoticeVersion: 1 | contract.mjs、board-match.mjs、#382/#383。実行HEAD・入力hash・設定を各ログと併記 |

## 検証・残件

設計判断一覧からD001〜D036のIDを機械抽出し、この表のID列が順序・件数とも一致（36/36）することを確認。docs/rules.md、docs/architecture.md、step2-exit.md、契約、ミッション受付/通知/資源、開始確認、基準実行設定と関連PR（#382/#383/#384 を含む）の記録を照合した。全行の関連テストを新規実行したわけではない。G1の正式完了判定は独立レビューと最終mainの検証後とする。G4〜G6・G9の不足は別PR、#227は未完、#22/#41/#299は後続。設計判断・正式値・既存エンジンを変更しない。
