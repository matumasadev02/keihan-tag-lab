# 得点候補の残存反例（未採用、#16）

#65と同じ48対応条件（p/a=.25/.75、B=18/19/21、S1_H2/S4_H3、lossy/sticky、D016）に限定し、role50とextra10を比較。original/commonMiss/commonWait × wait/withdraw の6変種、96条件/変種=576条件。wait優先3変種は5制約×片側A/B/双方×初回交換＋無制約交換を計算（288×32=9216値）。withdraw優先は均衡値・発生確率・局所幅の比較のみ。#65のgridや既存evaluateの既定出力は不変。evaluateにextra10と任意traceを追加し、最大局所幅の到達履歴・現在時刻・状態・到達確率質量・行列と方策を保存する。到達質量は特定の均衡選択下での当該状態への到達確率であり、実地頻度ではない。全同値方策の極値は未保証。

実行: `node experiments/scoring-residual-counterexamples/run.mjs original wait`。モード・同値優先を変更可能。全行はCLIで再生成。#65のrole50対応値・基準制約値の照合、交換・前向き・単調性の検査を実施済み（次節）。正式採用・閾値設定なし。

## 初回結果（V8、独立レビューで反例検算・CI・コード監査確認済み）

全576条件・1152前向き検証・576初回交換、wait優先288条件で9216制約値計算を完了。original/waitのrole50 48条件を#65保存値と1152項目照合（効用、発生確率5、局所幅3、制約15、許容差1e-10）。各変種の全条件主要値と最大反例を [original/wait](original-wait.json)、[commonMiss/wait](commonMiss-wait.json)、[commonWait/wait](commonWait-wait.json)、[original/withdraw](original-withdraw.json)、[commonMiss/withdraw](commonMiss-withdraw.json)、[commonWait/withdraw](commonWait-withdraw.json) に保存。全詳細はCLI再生成。

| 集計・遷移（wait） | 逆誘因発生率最大 | 先攻効果最大 | 局所幅最大 | 片側防衛損失最大 |
|---|---:|---:|---:|---:|
| role50 original | .108351 | .088300 | .772461 | .002792 |
| role50 commonMiss | .108351 | .088300 | .772461 | .002792 |
| role50 commonWait | .094943 | .091209 | .773486 | .003156 |
| extra10 original | .537605 | .281684 | .622461 | .171426 |
| extra10 commonMiss | .537605 | .279100 | .601016 | .159560 |
| extra10 commonWait | .538130 | .284372 | .620361 | .172878 |

3遷移すべてで同値優先変更前後の対応条件の均衡効用・anyStrictは完全一致。role50の行動別局所幅対応差最大.4890625、各条件の最大局所幅の対応差最大.1375。extra10では今回の2方策間でいずれも差0。全同値方策に対する保証ではない。

## role50の具体的反例

original/waitでp=.75,a=.75,B=21,S1_H2,sticky。完了イニング時間[2,4]、第3イニングのt=4、強機会z=1、hunter=B。現在確保で残時間6、時間切れで5、次イニングを始められる条件は残6以上。hunter視点の順位効用行列（行: attempt/wait/withdraw、列: evade/yield）は[[.2275390625,.1171875],[1,1],[1,1]]。選択方策はwait/evade。確保試行は今のイニングを早く終えて追加回を可能にするため、hunterに不利になる。この最大局所反例の状態到達確率質量は.00080553817749（約.0806%）、当該条件のanyStrictは.00148021030426（約.148%）、最大片側防衛損失は.00011457189446。commonWaitでは最大局所幅.773486まで増える。小さい到達質量だけを理由に反例を無視しない。値は抽象モデルの順位効用、現実の勝率・確保時刻ではない。

## 限界と結論

extra10は一因子重み比較の優位性が交互作用格子全体では保証されず、今回の3遷移における最大先攻効果・発生率・防衛損失はrole50より大きい。role50を優先評価、extra10を予備候補とする提案（正式除外・採用なし）。局所反例の構造はD016の追加開始境界と役割平均の組合せに関係する。得点・停止規則の変更は別decision PRでowner合意後のみ。Node独立再現、全同値方策の最悪範囲、実地/Phase4対戦、正式許容基準は未実施。#16 Open維持。
