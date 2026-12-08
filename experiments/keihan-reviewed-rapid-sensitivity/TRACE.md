# #212 P3対応：固定入力再計算・差分経路保存

固定基準 main `9b95a4ceaa936442ac46e6986928636e1477f6cf`（#212マージ）。[#212独立レビュー](https://github.com/matumasadev02/keihan-tag-lab/pull/212#pullrequestreview-6237041812) は静的監査成功、独立Node実行は環境制約で未実施。作成側でコミット済みソースをV8再実行し、さらに差分行に経路詳細を追加して再計算した。

`sample-results.json` に72 OD条件の全elapsed、11差分行（いずれかの方式でbaselineと異なる行）の3方式の採用経路actions/metrics、入力blob14件を保存。比較はbaseline/rapid3/reviewedの順。旧compare.mjsは履歴・比較対象として維持。trace-compare.mjsは旧compare.mjsの経路取得・保存箇所だけ変更。verify-trace.mjsで結果ファイルとtraceソースを含め16 blobをSHA-1のGit blob形式で照合し、再計算全体をdeepEqualする。入力に変更があると失敗する意図的な固定実験であり、最新盤面への自動移行ではない。

```sh
node experiments/keihan-reviewed-rapid-sensitivity/verify-trace.mjs
```

## 結果

rapid3 改善9/悪化0/不変63、reviewed 改善5/悪化2/不変65、双方到達性変化0。72条件216探索。悪化2件はseed 20261202 / ALL / 枚方市→寝屋川市、開始3900秒・4200秒。3方式とも同じ下り快速急行（起点発4485秒）に乗車し乗換0、待ち585秒・285秒（開始時刻別）は不変。到着4885→4945秒、乗車400→460秒。モデルの発→発7→8分から合成中間停車20秒を引くため、発→着は400→460秒。純粋に対象区間の時分延長による+60秒であり、乗換機会喪失ではない。

作成時は取得ソースのimport/export除去・依存注入によるV8実行、全行保存まで実施。コミット後のNode検証CLI・CI・独立再現は未実施。選択ODのみ、同着代替経路を全列挙しない。実ダイヤ位相・全盤面・他10枠は未検証。正式ルール・本番データ・compiler不変。#39 Open。後続は固定条件の全盤面比較（分割実行）と別シード・開始時刻への拡張、追加原典採録。
