# 59駅の比較記録を集計する

[#40](https://github.com/matumasadev02/keihan-tag-lab/issues/40)・[#316](https://github.com/matumasadev02/keihan-tag-lab/issues/316) に関係する比較出力を、実験ごとに1ファイルずつ集計する補助コマンド。既存の比較実行やゲーム判定は変更しない。

```sh
node experiments/phase4-baseline/board-match/paired-metrics.mjs /tmp/paired-physical-stops.json > /tmp/paired-physical-stops-metrics.json
```

入力は #355〜357 の比較コマンドが出すJSONファイル1つ。`pairs` に各試合のチーム数・seed・遭遇条件と、`sides.baseline` / `sides.treatment` が必要。実行結果の scenario が外側の試合条件と合わない場合、試合の重複、結果の形の不整合、状態と結果の矛盾、片側の欠落がある場合はエラーで止まる。複数の比較結果を一緒に数えない。

出力はチーム数ごとに、両側の状態数と結果の種類・理由・勝者の組み合わせを数える。両側とも通常の判定結果がある組だけを対応比較に含め、確保終了と時間上限終了のイニング数、処置側から対照側を引いた差、および差の分母（両側通常の試合数）を示す。差は1試合あたりの値と、確保・時間上限のイニング率差を分子・分母とともに記録する。率は各側の確定イニング数を分母とし、分母が0なら `null` とする。両側通常終了の組が0件なら試合あたりの差も `null`、分母は0となる。状態が保留・例外・実行失敗の組は `excludedPairs` に個別記録する。通常終了の組の判定結果（終局・勝者・順位・各イニングの理由と得点配分）が異なる場合は `mismatchedOutcomes` に別記録する。

この集計は固定した合成シナリオの記録であり、一般的な効果や実地の安全性を示さない。0件は今回の条件で観測されなかったことを表し、起きない証明ではない。試合シナリオの偏りや少ない試行数も結果の限界として残る。

```sh
node --test experiments/phase4-baseline/board-match/paired-metrics.test.mjs
```

テストは保存済み比較出力と同じ側別実行結果・判定結果の形を使い、通常差分、非対称な保留・失敗、重複・欠損を確認する。
