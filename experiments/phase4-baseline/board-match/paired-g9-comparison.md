# G9競技端点の59駅対戦比較（試行）

[#40](https://github.com/matumasadev02/keihan-tag-lab/issues/40)・[#316](https://github.com/matumasadev02/keihan-tag-lab/issues/316) の最初の接続確認。G9は [G9-WALKS.md](../../board-station-access/G9-WALKS.md) の未採用候補を用い、[groups-rhk.json](../../board-station-access/groups-rhk.json) のG9 9駅を競技対象から外す。物理停車・時刻表・乗降・徒歩接続は全59駅で保つ。

両側でP01逃走者・P03鬼、同じ全駅区域、時計、開始配置、施設、得点、合成遭遇条件を使う。変更するのは競技対象の9端点だけ。既定の開始駅・確保施設は両側で競技対象内であり、対戦中の接触判定が競技対象を参照する唯一の箇所である。したがって、今回の固定条件では結果への影響が構造上なく、これは比較機能と区域観測の接続確認である。ゲーム上の効果を示すものではない。

実行はリポジトリのルートから行う。

```sh
node experiments/phase4-baseline/board-match/paired-board-comparison.mjs > /tmp/paired-board-comparison.json
node experiments/phase4-baseline/board-match/board-region-scope.test.mjs
```

コマンドは `defaultBoardScenarios(5)` に従い、2・3チームそれぞれ5シード、遭遇条件 `verified`・`denied`・`unknown` を含む計10組を実行する。JSONには基準コミット、G9ファイルのSHA-256、合成ダイヤの設定と入力、歩行接続、両側の競技対象駅、設定、各試合の結果を記録する。実行失敗は `failure`、通常の保留は `pending`、試合内で記録された例外終局は `exception`、通常終局は `completed` と分ける。対応する比較の分母は実行失敗のない組数で、結果一致数はその中で双方の結果が同一だった組数。失敗か結果不一致があれば終了コード1。

`board-region-scope.test.mjs` は、G9で競技対象外になる北新地ではなく、実際の固定シード軌跡で競技対象外駅 `hk_juso` に到着した位置観測を使う。59駅条件とG9条件の両方で同じ区域通知を生成し、通知に駅IDを含めないことを対戦全体で確認する。区域対応表は競技対象駅に加えて同じ時刻表に存在する駅を含められる。従来のように競技対象駅だけを列挙した対応表も引き続き使える。

この試行はG9の競技端点除外を、物理停車の削除・乗降禁止に置き換えない。施設・開始配置を変えた比較、実停車・実歩行の確認、実地の安全確認、統計的に広い試行は後続作業とする。合成区域は位置漏えいや実地安全を検証しない。
