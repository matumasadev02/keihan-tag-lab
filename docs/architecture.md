# Phase 4 研究用エンジンの構成

採用済み規則は rules.md。現在はNode.jsのES modulesを維持し、Pythonは結果分析に使用する。4駅と59駅の入口を混同しない。

| 層 | 主なファイル | 責務 |
|---|---|---|
| 基準データ | data/keihan-3way/ | 59駅の合成盤面用グラフ・来歴 |
| 経路 | engine/routing/earliest-arrival.mjs、periodic-schedule.mjs | E1候補探索、E2周期便生成 |
| 盤面入力 | engine/phase4-baseline/board-input.mjs、board-actions.mjs | 59駅入力と競技駅、絶対時刻の候補生成 |
| 位置・行動 | contract.mjs、rail-transitions.mjs | 位置、許可入力、乗車/継続/下車 |
| 小盤面対戦 | vertical-slice.mjs | 4駅、相対時計、P01/02/04/03。固定合成遭遇・観測・ミッション |
| 59駅対戦 | board-match.mjs | 合成ダイヤを試合全体で共有し、既存の移動・判定・得点処理で2・3チームのP01対戦を実行 |
| 方策 | p02-policy.mjs、p03-policy.mjs、p04-policy.mjs、p04-sub-policy.mjs | 許可済み情報からの行動選択。P01はvertical-slice内 |
| 観測 | main-notice.mjs、region-evidence.mjs | 公開情報と合成証拠の分離 |
| ミッション | sub-admission.mjs、mission-resource.mjs、mission-rows.mjs | 受け付け、通常確定用記録、免責・移動監査 |
| 試合 | clocked-pair.mjs、three-cycle.mjs、readiness.mjs、mission-rank.mjs | 全体時計、役割、準備、通常確定、研究用順位 |
| 判定 | engine/adjudication/adjudicate.mjs、experiments/phase4-baseline/stop-input/bridge.mjs | D020/D036、通常確定の保存、保留 |
| 実験 | fixture-run-output.mjs、fixture-checkpoint.mjs、fixture-parallel.mjs | 4駅の試合単位実行、ハッシュ、並列実行と途中結果の保存・再開 |

4駅の実験は `await resumeFixtureBatchParallel(input, {directory, maxNew, workers})` で再開できる。保存先と入力をそろえると、保存済みの試合を読み込み、残りの試合から最大 `maxNew` 件を割り当てる。親プロセスがワーカーの処理が終わるたびに結果を照合して保存する。試合の実行失敗とワーカーの異常終了は別々に記録し、次回の実行で再試行できる。同じプロセス内で同じ保存先と入力の処理が重なった場合、後から始めた処理は先の処理が終わるまで保留となる。

表の短いファイル名は engine/phase4-baseline/ 内。依存順はデータ→経路候補→合法行動→状態更新→観測/証拠→判定→保存→得点・順位→実験出力。実験ワーカーは状態と結果を他ワーカーと共有せず、親が結果を照合する。経路候補や方策の予測を移動・確保証拠にしない。内部ログは公開しない。

59駅のP01対戦の条件と実行方法は[対戦の再現手順](../experiments/phase4-baseline/board-match/README.md)を参照。正式な地域区分、実ダイヤ、実通信は未確認。
