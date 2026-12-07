# E3b 分割再現（#38）

#122 の独立レビューでは initial/L/0 の3422ペア完全一致、生成33.23ms・検索45103.65ms・終了時RSS141651968 bytes (Node18.20.4 linux/x64) を確認。残18条件は未実行。既存結果を合成して完了扱いにしない。

```sh
node experiments/routing-e3b/reproduce-batches.mjs /tmp/e3b-reports 1
node experiments/routing-e3b/reproduce-batches.mjs /tmp/e3b-reports 3
node experiments/routing-e3b/reproduce-batches.mjs /tmp/e3b-reports 0
```

1回の起動で最大指定件数の未処理条件を、既存reproduce.mjsの固定入力照合付きで実行する。成功後に条件ID別のJSONを一時ファイル経由で保存。既存報告は形式、固定base、条件ID、ペア数、計測値を検証して再利用する（既存JSONが真に実行由来であることは証明しない）。失敗した条件の報告は保存しない。報告ディレクトリは同時に複数プロセスから書き込まない。0は進捗集計のみ。実測環境ごとの値を保持し、異なる環境を混ぜて性能集計しない。RSSは終了時点、最大値ではない。

19条件の全報告を保存した時点で65018ペア再現完了。外部レビューの代表1件は報告ファイルを未取得のため自動で既存扱いしない。現在のPRは分割再開用の実装であり、実行完了とは別。Node CLI未検証。既存モデルと保存値は不変。