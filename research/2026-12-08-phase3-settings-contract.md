# Phase 3 固定基準と設定契約の準備（G1/G7/T02）

基準main `48de1a7dad4bd4872c6795d0cf2e71510e17c174`。D022〜D026の正式反映を確認。採用済みの方式と未採用の設定を区別する研究文書で、オーナーの追加合意なしに値や機能を有効化しない。

## 固定基準（G1の部分証拠）

[Phase 2終了証拠](2026-12-08-phase2-exit-evidence.md) の固定10 blobを上記mainのGit treeと照合し、10/10一致。#227/#228の実データ残件を維持。以下は仕様・判断・参考実装の固定版。最終統合時に最新mainで差分を確認する。

| パス | blob |
|---|---|
| docs/rules.md | a463cc0d8dfd1e6d4fddddbac2c60f51bac898e2 |
| decisions/2026-11-30-initial-design.md | 4f74c71cedaf71d9a7141aef78ff580d897d22a0 |
| decisions/2026-12-08-d023-mobility.md | a393226ec6ff4e084727d39fbffee2a36ed23bfe |
| decisions/2026-12-08-d024-observation.md | ac9f7c91563a019104ad32b014055c1f8968a1cc |
| decisions/2026-12-08-d025-capture.md | 9c6778d1f1037e341f501354fccc7798b557cb85 |
| decisions/2026-12-08-d026-clock.md | 2ff7896bc4056345e7805e61585aee27c37b49a2 |
| engine/adjudication/adjudicate.mjs | f9d035897fea067e323bb83c98c61ddd08019040 |
| tests/event-adjudication-d020.test.mjs | 1a26fb93f73cfbaa5b97bf124e56917a61052fe4 |
| research/2026-12-08-phase3-exit-gates.md | c40a09bf5890f3def08fedbf934c50a1c91b79b3 |
| experiments/phase3-submission-r4/R4-consultation.md | 6b8aee79cff22a6c3e1b522353bcfdf5c614a0fa |

## 設定表の初版

nullは未決定で、0・空・機能無効と同義ではない。仮値はPhase 4の基準対戦候補であり、設定の了承、許容範囲、採用前検証が必要。実地の許可や安全の数値ではない。

| 項目 | 型/単位 | 仮値または状態 | 適用・例外・確認 |
|---|---|---|---|
| teamCount | 整数 | 2/3（採用） | D018/D021、完全ペア/巡のみ通常順位 |
| totalDuration | 秒 | 23400（仮） | 実時計、最終期限超過は例外 |
| inningCap | 秒 | 7200/5400（仮、2/3チーム） | 同一試合で共通、半開区間 |
| fixedReserve / unusedBuffer | 秒 | 900/600（仮） | 最終集合・調整用に区別 |
| h0 | 秒 | 600（仮、#256） | 初回/移行の準備・集合・逃走猶予の合計上限。安全余裕が足りなければ通常開始しない |
| W / V / tick | 秒・時刻単位 | 30/15/null | D020の受信・検証、単位換算と整数化は未決 |
| startArea / headStart | 区域ID・秒 | null/null | D025の許可範囲・準備完了の証拠が必要 |
| baseRail / paidEnabled | 区分ID・真偽 | RHK（仮）/ false（初期研究用） | D023、無料離脱。導入採否・価格・供給・役割引継ぎは未決 |
| locationGrain / period / delay / maxAge | 区域IDの対応・秒 | 区域（方式採用）/null/null/null | D024、鬼双方同じ公開入力、欠測・矛盾は不明 |
| captureEvidence / eligibility | 証拠ID・判定 | null/駅内のみ（初期方式） | D025、施設許可・遭遇・誤差の検証、候補と確定を分離 |
| mainFirst / mainPeriod / mainDeadline | 秒 | null/null/null | D006/D007/D026、期限が通常上限内、非重複 |
| subWait / subSlot | 秒・整数 | null/1（採用） | D022、提示完了起算。枠解放・回復・訂正を分離 |
| K / Q / missionEffects | 正確な数値・効果型 | null/null/null | D019/D021/D022、資源直接順位なし、期限前後の反例を解消してから採否 |
| publicMainResult / publicEffects | 公開属性 | null/null | D011/D024、意図した公開と漏洩を分離 |

## T02の相談範囲

準備・集合、移行、逃走猶予を別の変数として扱い、合計がh0の予約枠以内であることを確認する。例えば準備・移行の合計300秒と猶予300秒は600秒の仮の内訳に過ぎない。実際の集合が遅れれば余裕を減らして強行せず、残余時間と安全を再確認する。開始区域は安全に集合可能で無料基礎移動へ接続できる許可範囲から事前決定する候補とし、実際の駅・猶予値を確定しない。次の逃走担当はD018/D021に従い確保者から独立。競技時計・メイン時計・サブの枠/待ち時間を初期化し、旧イニングの確定待ちや訂正と新担当を混ぜない。位置の公開初期値・資源持ち越し・通信不能時の具体処理は未決。

## G7の最小統合例の準備

2/3チームそれぞれ正常確保・通常上限・保留から正常確定・安全例外、3チーム同時確保、残高不足の安全離脱、非公開サブを変えた同一公開履歴の対を用意する。共通入力は設定版、役割、時刻/受信順、証拠分類、世代、終了理由/責任の区分、公開入力。期待結果は確定集合、確定記録の版、効果ID、役割・順位の許可、公開出力。安全例外・未確定は通常得点/移行を出さない。実際の点数・価格・周期が未決の場合はnullのままにし、仮値を明示した実験だけで具体出力を比較する。#53に引き継ぐ前に残件の採否と証拠契約を確認する。既存D020テストの合格を今回主張しない。

本PRは固定版の照合と設定表の初版のみ。Node CLI・全関連テストCI・実地未実施。G1/G7の最終充足、仮値のオーナー了承、Phase 3の終了は未完了。