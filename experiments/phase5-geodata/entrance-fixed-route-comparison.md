# E版の固定端点経路比較

#412 F5、#513/#527/#528。実測報告のSHA・サイズとE版SQLiteを固定。既存B2/B3の同一7組をB2E/B3Eで再探索する。計14比較、駅候補の追加選択なし。既存経路の長さと到達状態を比較し、探索上限による結果差も保持する。駅所属・通行許可・正式採用は未確認。

```bash
python3 -B experiments/phase5-geodata/entrance-fixed-route-comparison.py "$OUT" "$HOME/keihan-tag-validation/entrance-route-comparison-$(date -u +%Y%m%dT%H%M%SZ).json"
```

OUTは今回の#528実行ディレクトリ。比較出力はその外。実データ未実行。正式規則変更なし。
