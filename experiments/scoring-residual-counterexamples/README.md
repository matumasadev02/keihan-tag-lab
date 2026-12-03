# 得点候補の残存反例（未採用、#16）

#65と同じ48対応条件（p/a=.25/.75、B=18/19/21、S1_H2/S4_H3、lossy/sticky、D016）に限定し、role50とextra10を比較。original/commonMiss/commonWait × wait/withdraw の6変種、96条件/変種=576条件。wait優先3変種は5制約×片側A/B/双方×初回交換＋無制約交換を計算（288×32=9216値）。withdraw優先は均衡値・発生確率・局所幅の比較のみ。#65のgridや既存evaluateの既定出力は不変。evaluateにextra10と任意traceを追加し、最大局所幅の到達履歴・現在時刻・状態・到達確率質量・行列と方策を保存する。到達質量は特定の均衡選択下での当該状態への到達確率であり、実地頻度ではない。全同値方策の極値は未保証。

実行: `node experiments/scoring-residual-counterexamples/run.mjs original wait`。モード・同値優先を変更可能。全行はCLIで再生成。#65のrole50対応値・基準制約値の照合、交換・前向き・単調性の検査を実施予定。正式採用・閾値設定なし。
