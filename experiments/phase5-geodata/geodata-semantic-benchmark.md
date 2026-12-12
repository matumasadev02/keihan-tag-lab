# 意味属性検索の固定性能測定

#412 F7、#511/#520。固定検索10種類を3回ずつ実行。属性/SQLiteを一度だけ開き、検索時間を起動・終了・SHA計算から分ける。全30回の最近順位法p95、各検索の一致・未知件数、結果SHA、RSSを記録。同じ検索の出力SHAが変化すれば停止する。QIDは固定試行条件であり実際の一致を保証しない。最初の検索を除外しない。Linux/WSL想定。2秒は暫定の意味検索目標で、F7全体の達成判定ではない。実データ未実行。

```bash
python3 -B experiments/phase5-geodata/geodata-semantic-benchmark.py "$HOME/keihan-tag-geodata/semantic-benchmark-$(date -u +%Y%m%dT%H%M%SZ).json"
```

空間・徒歩経路・DB構築の性能測定は別途追加する。正式規則変更なし。
