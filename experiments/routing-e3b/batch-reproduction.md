# E3b 分割再現（#38）

#122 の独立レビューでは initial/L/0 の3422ペア完全一致、生成33.23ms・検索45103.65ms・終了時RSS141651968 bytes (Node18.20.4 linux/x64) を確認。当時は残18条件が未実行だった。現在は独立レビューにより全19条件の再現を確認済み（[独立再現記録](reproduction.md)）。報告JSONの存在とレビュー記録は区別する。

```sh
node experiments/routing-e3b/reproduce-batches.mjs /tmp/e3b-reports 1
node experiments/routing-e3b/reproduce-batches.mjs /tmp/e3b-reports 3
node experiments/routing-e3b/reproduce-batches.mjs /tmp/e3b-reports 0
```

1回の起動で最大指定件数の未処理条件を、既存reproduce.mjsの固定入力照合付きで実行する。成功後に条件ID別のJSONを一時ファイル経由で保存。既存報告は形式、固定base、条件ID、ペア数、計測値を検証して再利用する（既存JSONが真に実行由来であることは証明しない）。失敗した条件の報告は保存しない。報告ディレクトリは同時に複数プロセスから書き込まない。0は進捗集計のみ。実測環境ごとの値を保持し、異なる環境を混ぜて性能集計しない。RSSは終了時点、最大値ではない。

19条件の全報告を保存した時点で65018ペア再現完了。レビュー本文から全条件の独立再現は確認できるが、個別報告JSONを取得してこのディレクトリに保存したわけではないため、自動で既存扱いしない。分割再開機構そのものはPR #130の独立Nodeレビューでlimit=0/1・再開・破損拒否を確認済み。既存モデルと保存値は不変。