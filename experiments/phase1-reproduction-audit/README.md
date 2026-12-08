# Phase 1 残66条件の独立再現依頼（R7ゲート）
基準 5a2f2ef466056bdb6714f95f1df8009f90b82fe9。#140 B19 sumRank/sumWin各24条件と#151 B19 equal verified18条件。既存保存値のmanifest抽出は再計算ではない。equalの6 preflight unresolvedは旧証拠を維持し、verifiedに数えない。独立レビュアーはPRのHEADと実行環境（Linux、Node版）を記録し、以下の9グループを別バッチとして実行。既存runnerが条件ごとにworkerを起動し外部時間/RSSを監視、全キー照合、上限不変。失敗・停止を成功と記録しない。全体一括CIには重い66条件を追加しない。

```sh
node experiments/phase1-reproduction-audit/audit.mjs --list
node experiments/phase1-reproduction-audit/audit.mjs sumRank-M0
node experiments/phase1-reproduction-audit/audit.mjs sumRank-M1
node experiments/phase1-reproduction-audit/audit.mjs sumRank-M2
node experiments/phase1-reproduction-audit/audit.mjs sumWin-M0
node experiments/phase1-reproduction-audit/audit.mjs sumWin-M1
node experiments/phase1-reproduction-audit/audit.mjs sumWin-M2
node experiments/phase1-reproduction-audit/audit.mjs equal-M0
node experiments/phase1-reproduction-audit/audit.mjs equal-M1
node experiments/phase1-reproduction-audit/audit.mjs equal-M2
```

|グループ|期待verified|独立実測|
|---|---:|---|
|sumRank-M0|8|未実施|
|sumRank-M1|8|未実施|
|sumRank-M2|8|未実施|
|sumWin-M0|8|未実施|
|sumWin-M1|8|未実施|
|sumWin-M2|8|未実施|
|equal-M0|2|未実施|
|equal-M1|8|未実施|
|equal-M2|8|未実施|
|合計|66|未実施|

レビューでは各groupのverified、最大RSS、elapsed、未実施/不一致を記録し、合計66成功時のみゲートを完了扱い。別レビューで分割報告可。#184 P3対応として既存referencesへkingテストを列挙。CI成功と本再現は別記録。正式仕様・ソルバー・保存値・上限不変。

## 独立再現結果（2026-12-08）
[#190 独立レビュー](https://github.com/matumasadev02/keihan-tag-lab/pull/190#pullrequestreview-6233731703)、HEAD f76e7d552f956b0c1285f9d98319739d0ed556d8、merge cd3d74f7b7fa92c609ca94a4a7620f41330678a8、Node v18.20.4 / linux / x64。全66/66一致。CI4/4成功（別記録）。

|group|verified|peak MiB|sumElapsedMs|
|---|---:|---:|---:|
|sumRank-M0|8|186.3046875|70629|
|sumRank-M1|8|143.8828125|37673|
|sumRank-M2|8|147.90234375|39352|
|sumWin-M0|8|186.3125|71302|
|sumWin-M1|8|142.21484375|39373|
|sumWin-M2|8|143.8359375|39762|
|equal-M0|2|138|14134|
|equal-M1|8|188.9296875|92640|
|equal-M2|8|201.6640625|99396|
|合計|66|201.6640625（最大）|504261|

不一致/失敗/未実施0。6 preflight unresolvedは維持。R7再現ゲート達成。全体回帰未実施。上記未実施表は依頼時点の記録。
