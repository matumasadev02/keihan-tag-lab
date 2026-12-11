# 統合検索の意味属性部分

#412 F6、#518。固定点・境界内面と既存属性を読み取り専用で検索する最初の実装。全域のみ、名前・タグ・分類QID・描写対象QID・記念対象QIDの論理積。名前と対象の名前を混同せず、直接P180/P547を区別する。分類の未取得・上限は不明として集計する。候補の型付きID、根拠、出典、固定SHA、未知件数、返却上限を記録する。属性不一致は検証済みの否定を意味しない。経路・駅範囲・性能測定は後続、発令不可。

```bash
python3 -B experiments/phase5-geodata/geodata-semantic-query.py --snapshot
# 表示された snapshotId を次のJSONの値に設定し、リポジトリ外に保存
python3 -B experiments/phase5-geodata/geodata-semantic-query.py --query "$HOME/geodata-query.json"
```

```json
{"queryId":"artwork-test","snapshotId":"REPLACE_WITH_SNAPSHOT_ID","scope":"all","limit":10,"filters":{"tag":{"key":"tourism","value":"artwork"}}}
```

合成試験は型付きID、直接参照、分類不完全、名前、複合条件、上限、不正入力を検証。実データ未実行。既存CLIと正式規則は変更しない。
