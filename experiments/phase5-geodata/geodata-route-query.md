# 駅周辺意味検索への経路条件接続

#412 F5/F6、#518/#527/#532/#534。B3を研究用の基本比較候補、B2を保守対照とする。E版は固定14件で改善/悪化0、追加出入口自体の接続評価用に保持。正式採用なし。

```bash
python3 -B experiments/phase5-geodata/geodata-route-query.py --snapshot
python3 -B experiments/phase5-geodata/geodata-route-query.py --query "$HOME/route-query.json"
```

```json
{"queryId":"route-artwork","snapshotId":"REPLACE_WITH_SNAPSHOT_ID","scope":{"stationIds":["jr_kyoto","jr_takatsuki"],"radiusM":1000},"limit":10,"filters":{"tag":{"key":"tourism","value":"artwork"}},"route":{"variant":"B3","startPolicy":"adjacent-hint-research-only","maxDistanceM":5000,"maxVisitedVertices":50000}}
```

confirmed-only は明示駅接続の確定まで全てunknown。adjacent-hint-research-only は#527の隣接頂点仮定を使う研究用診断。点のみ、3駅まで、駅ごと意味一致の直線距離順先頭20件だけ経路探索、未試行件数を明記。経路距離順は試行内のみ。面のbboxを経路端点とせず、通行許可・実際の駅からの時間を保証しない。実DB未実行、正式規則変更なし。
