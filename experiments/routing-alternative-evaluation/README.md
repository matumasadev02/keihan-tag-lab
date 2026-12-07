# E4候補: 代替旅程の盤面評価（#38、未採用）

入力版 `fc7aced113227e146d3e27039712813b36725778` の59駅・合成周期便・基礎移動候補を利用。固定seed20261202、開始3600秒、horizon23400秒、buffer180秒。実時刻表ではない。比較対象はまずRHKとALL、全3422順序ペアを辞書順に分割。結果は標準出力、時間・終了時RSSは標準エラー。

```sh
node experiments/routing-alternative-evaluation/run.mjs RHK 3600 20261202 0 58 16
node experiments/routing-alternative-evaluation/run.mjs ALL 3600 20261202 58 58 16
```

offset/countは重複しない範囲で実行する。全件は0〜3421を漏れなく分割し、同じ設定のrowsを連結して分位点を再計算（分割のp50/p90を平均しない）。候補数、代替到達率、最短代替遅延、同着、除外試行・未試行・到達不能を比較する。代替到達率は基準到達ペアを分母にすること。計算量は除外試行数に依存し、全件探索は未実測。結果は最早経路との差であり厳密k最短や追跡安全性を保証しない。

#123のP3に対応し、徒歩上限と同着署名順の合成回帰を追加。既存5件と追加2件をV8の同一関数で実行し7/7成功（Node test/assertは簡易代替）。全盤面のNode実験・回帰・CIは未確認。正式採用・既存エンジン本体の変更なし。

## 分割出力の結合

各CLI実行を同じコード・データ版、同じケース・シード・開始時刻・除外上限で行い、標準出力を別々のJSONへ保存する。例:

```sh
node experiments/routing-alternative-evaluation/run.mjs RHK 3600 20261202 0 58 16 > slice-0000.json
node experiments/routing-alternative-evaluation/run.mjs RHK 3600 20261202 58 58 16 > slice-0058.json
node experiments/routing-alternative-evaluation/aggregate-cli.mjs slice-0000.json slice-0058.json
```

`--complete` は全3422ペアが揃っている場合のみ成功。通常は欠落offsetを明示して部分集計する。分割の重複・順序違い・混在設定・集計値不一致・不整合な除外数や時刻を拒否し、全行から分位点を再計算する。入力報告のSHA256を記録するが、実際に同一ソース版から生成されたことや報告の真正性を証明するものではない。旧sample JSON（独自のキー体系）はこのCLIに直接入力できない。

`node --test tests/routing-alternative-aggregation.test.mjs`。V8簡易テスト 4/4 成功、Node CLI・全回帰は独立レビュー待ち。全盤面の計算結果は未完成。既定countを58に修正（#131 P3）。
