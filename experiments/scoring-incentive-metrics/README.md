# 逆誘因の発生確率・効用改善幅・同値選択感度（未採用、Issue #16）

基準: main `4879851388ed541f46c2230eef2cf11e782870dc`、[PR #44](https://github.com/matumasadev02/keihan-tag-lab/pull/44) の [原因分離実験](../scoring-incentive-isolation/README.md)、[PR #33](https://github.com/matumasadev02/keihan-tag-lab/pull/33)。旧ソルバーと結果は変更しない。旧ソルバーの複製から鬼の同値選択の第二優先順位と局所方策保存だけを変更し、前向き確率伝播を追加した。

## 設定・再現

PR #44の432条件（3予算、2 kernel、3得点、4集計、3遷移操作、2停止規則）を維持。双方最適のみ。鬼はattemptの確率を第一優先、第二優先をwaitまたはwithdrawとする（残りの最適解選択は旧アルゴリズム、逃走者はevade優先）。2設定×432条件=864条件、各条件の初回役割交換も計算。これは均衡集合全体の上下限ではなく、2つの選択規則の感度比較。非一意な均衡の他の混合・逃走者の同値選択は未調査。D016とfixed2、extra0の意味はPR #44と同一。

Node.js 18以降でリポジトリルートから実行:

```sh
node experiments/scoring-incentive-metrics/solve.mjs wait > /tmp/metrics-wait.json
node experiments/scoring-incentive-metrics/solve.mjs withdraw > /tmp/metrics-withdraw.json
node experiments/scoring-incentive-metrics/solve.mjs summary > /tmp/metrics-summary.json
```

保存結果 [wait](results-wait.json)、[withdraw](results-withdraw.json)、[summary](summary.json) と比較（数値許容誤差1e-7、厳密利益閾値1e-9）。旧結果JSON（blob `0a0cd66fb37d14ce79c2a7d36d433ab5a444312c`）を読み、全432条件の効用とwait設定の全11保存統計を回帰照合。今回は同一JavaScript関数をV8で実行。初版は[独立レビュー①](https://github.com/matumasadev02/keihan-tag-lab/pull/45#pullrequestreview-6143577727)でNode.js v22.23.1による3出力のバイト一致・別の後ろ向き再帰による検算（最大絶対誤差約1.11e-15）、[独立レビュー②](https://github.com/matumasadev02/keihan-tag-lab/pull/45#pullrequestreview-6143593450)でNode.js v18.20.4による独立再現を確認。今回の修正では保存済み2設定JSONから集計関数のみを再実行し、旧summary全項目の完全一致を検査した。改訂版のNode CLI独立再現・実験CIは未実施。

## 指標と解法

後退帰納で得た局所方策を使い、完遂回数・現回時刻の昇順に状態への確率質量を前向き伝播。各状態の到達質量mと、イベント別に試合内および現イニング内で未発生の質量u,vを保持する。イベントはstrictWait、strictWithdraw、strictYield、それらの和集合anyStrict、必要混合requiredMixed（旧定義）。各イベントの周辺確率を別々に計算し独立性を仮定しない。イベント成立時に期待訪問回数へm、試合内初回発生確率へu、現回初回発生確率へvを加算し、該当未発生質量だけ0にする。回終了・次回開始時に回内未発生質量を次回到達質量で初期化するが、試合内未発生質量は引き継ぐ。終端時は停止。和集合は各状態でORをとるため重複計上しない。requiredMixedはstrictの和集合には入れない。

- count: イベント別の期待訪問回数。
- matchProbability: 試合内で一度以上当該イベントが成立する確率。
- byRound: 回番号順（配列index 0=第1回）のreach（その回に到達する確率）、hit（その回に到達し、回内で一度以上成立する同時確率）、conditional=hit/reach（到達条件付き確率）。正の到達質量を持つ回だけ記録。
- affectedInnings: hitの回番号和＝該当イニング数の期待値。
- gapSum: strictの3行動ごとに、相手の選択混合を固定した局所改善幅の正値（閾値超えのみ）を訪問質量で重み付けした総和。conditionalMeanGap=gapSum/count（count=0ならnull、訪問点重み付き平均）、maxReachedGap=正の到達質量を持つ状態での最大改善幅（存在しなければ0）。ごく小さい到達質量も含む。これらは局所指標であり試合全体の制約価値差ではない。複数行動のgapは合算しない。
- selected: wait/withdraw/yield選択期待回数の順。全イベント配列はeventNames、gap配列はgapNamesの順。

確率・回数・効用改善幅を区別する。確率は反復訪問を重複計上しないが、訪問分布自体の同値選択依存性は残る。実地発生率ではない。

## 結果（D016、各18条件）

| 集計 | 遷移 | wait優先 最大anyStrict発生確率 | withdraw優先 最大anyStrict発生確率 | 対応条件間の最大確率差 | 最大期待回数差 | 確率差>1e-9の条件数 |
|---|---|---:|---:|---:|---:|---:|
| sum | original | 0.245 | 0.245 | 0 | 0.00868458 | 0/18 |
| sum | commonMiss | 0.245 | 0.245 | 0 | 0.00836805 | 0/18 |
| sum | commonWait | 0.24578125 | 0.24578125 | 0 | 0.00908573 | 0/18 |
| role50 | original | 0.05824436 | 0.05824436 | 0 | 0.02183982 | 0/18 |
| role50 | commonMiss | 0.05824436 | 0.05824436 | 0 | 0.02112405 | 0/18 |
| role50 | commonWait | 0.0660791 | 0.0660791 | 0 | 0.02295056 | 0/18 |
| extra25 | original | 0.125 | 0.125 | 0 | 0 | 0/18 |
| extra25 | commonMiss | 0.125 | 0.125 | 0 | 0 | 0/18 |
| extra25 | commonWait | 0.12655187 | 0.12655187 | 0 | 0 | 0/18 |
| extra0 | original | 0 | 0 | 0 | 0 | 0/18 |
| extra0 | commonMiss | 0 | 0 | 0 | 0 | 0/18 |
| extra0 | commonWait | 0 | 0 | 0 | 0 | 0/18 |

summary.jsonに固定2回対照を含む24群、各イベントの最大発生確率・回数・該当回数、局所改善幅、対応条件間の最大差を記録する。異なる最大値は異なる条件で達成され得る。初回交換は効用補数とイベント統計の一致を検査した。

### 同値選択の対応差（独立レビューP2反映）

同一(B, kernel, model, method, nearMode, stop)・同一回番号を対応させる。試合内anyStrict発生確率は全432対応条件で一致したが、回内条件付きanyStrict発生確率には10条件で1e-9超の差がある。回到達確率とhitの差は片側のみ到達する回も含め、不在回を0として計算する。一方conditionalは両方策でreach>0の回だけ比較し、片側不在を0に置き換えない。両方到達する回がない場合の最大条件付き差はnull。以下の数値は確率・順位効用の単位（1=100ポイント）であり、各最大値の達成条件は異なり得る。

| 集計 | 遷移 | 最大到達確率差 | 最大条件付きanyStrict差 | 条件付き差あり | 最大局所改善幅の最大対応差（3行動中） | gapSumの最大対応差（3行動中） |
|---|---|---:|---:|---:|---:|---:|
| sum | original | 0.0071673 | 0 | 0/18 | 0.15454687 | 0.00071323 |
| sum | commonMiss | 0.00705473 | 0 | 0/18 | 0.15454687 | 0.00069048 |
| sum | commonWait | 0.0069831 | 0 | 0/18 | 0.15671924 | 0.00068888 |
| role50 | original | 0.01047909 | 0 | 0/18 | 0.02625 | 0.00176763 |
| role50 | commonMiss | 0.01008195 | 0 | 0/18 | 0.02625 | 0.00173074 |
| role50 | commonWait | 0.01000952 | 0 | 0/18 | 0.03123047 | 0.00171755 |
| extra25 | original | 0.04078125 | 0.00234826 | 3/18 | 0 | 0 |
| extra25 | commonMiss | 0.03999375 | 0.00230536 | 4/18 | 0 | 0 |
| extra25 | commonWait | 0.04253735 | 0.00240691 | 3/18 | 0 | 0 |
| extra0 | original | 0 | 0 | 0/18 | 0 | 0 |
| extra0 | commonMiss | 0 | 0 | 0/18 | 0 | 0 |
| extra0 | commonWait | 0 | 0 | 0/18 | 0 | 0 |

具体例（D016）:

- B=18, sticky, S4/H3, extra25, commonWait：第4回到達確率 0.75208631 → 0.70954896、到達条件付きanyStrict 0.04014873 → 0.04255564。同じ試合内発生確率・期待訪問回数でも分母が変わる。
- B=22, sticky, S1/H2, sum, commonWait：試合内anyStrict 0.00949073 は両方策で同じだが、wait/withdrawのmaxReachedGapはいずれも 0.1875 → 0.03078076。到達状態の違いにより最大改善幅も変わる。矢印はwait優先→withdraw優先。

summary.jsonの各群にpairedSensitivityを追加。unionRoundPairs/sharedRoundPairs/waitOnlyPairs/withdrawOnlyPairsは対応回の数、maxAbsReachChangeは到達確率の最大絶対差。perEventはeventNames順で条件付き最大差・差のある条件数（重複回を除く）・対応回数・hit最大差、perRoundは1始まりの回番号別に同様の対応回数と最大差を記録する。差ありの閾値は1e-9。maxAbsGapSumChange/maxAbsReachedGapChangeはgapNames順で同一条件間の絶対差を最大化する（別条件の群最大値同士の差ではない）。局所指標の差を試合全体の制約価値差と混同しない。未調査の均衡選択への不変性は主張しない。

## 検証・残課題

全864条件と864初回役割交換で後退帰納の既存アサーション、前向き終端確率1、終端効用、選択行動、確保数、未使用時間、決定点数、イベント訪問回数、イニング到達確率和の一致、各確率の範囲、試合発生確率≤該当回数期待値≤訪問点期待回数、和集合の上下界を検査。旧432条件の効用を両設定で照合し、wait優先で保存全11統計を照合。数値誤差1e-7。正の極小質量がある状態での最大値は頻度を表さない。

次段は片側/両側行動制約の全試合での価値差（局所改善幅と別）、同値な混合解全体への感度、確保確率・初期機会等の感度分析、研究文書への対応差・交互作用数値の統合。本PRで未実装。正式仕様・D001〜D017・既存実験は変更せず、Issue #16はOpen維持。安全停止と競技上のwithdrawは別。LLM・鉄道上対戦・実地検証は未実施。
